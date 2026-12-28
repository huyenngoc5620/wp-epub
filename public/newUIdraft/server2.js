const crypto = require('crypto');
const path = require('path');
const zlib = require('zlib');
const express = require('express');
const cheerio = require('cheerio');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

app.use(express.json({ limit: '3mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const jobs = new Map();

class CanceledError extends Error {
  constructor() {
    super('Đã hủy tác vụ');
    this.isCanceled = true;
  }
}

function addLog(job, text) {
  const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  job.logs.push(`[${time}] ${text}`);
  if (job.logs.length > 60) job.logs.shift();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function rootHost(hostname) {
  return String(hostname || '').toLowerCase().replace(/^www\./, '');
}

function validateHttpUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u.href;
}

function normalizeUrl(raw, base) {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|share$|nb$|fbclid$|gclid$)/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    let pathname = u.pathname.replace(/\/+/g, '/');
    if (pathname.length > 1) pathname = pathname.replace(/\/$/, '');
    u.pathname = pathname;
    return u.href;
  } catch {
    return null;
  }
}

function getCookieHeader(job, urlStr) {
  const host = rootHost(new URL(urlStr).hostname);
  const jar = job.cookies.get(host);
  if (!jar || jar.size === 0) return '';
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function storeCookies(job, urlStr, res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (!list.length) return;
  const host = rootHost(new URL(urlStr).hostname);
  if (!job.cookies.has(host)) job.cookies.set(host, new Map());
  const jar = job.cookies.get(host);
  for (const raw of list) {
    const parts = raw.split(';');
    const first = parts[0] || '';
    const eq = first.indexOf('=');
    if (eq === -1) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    const maxAgeZero = parts.some((p) => /^max-age\s*=\s*0$/i.test(p.trim()));
    if (!name) continue;
    if (maxAgeZero || value === '' || value === 'deleted') {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

async function fetchPage(urlStr, job, options = {}) {
  let currentUrl = urlStr;
  let method = options.method || 'GET';
  let body = options.body;
  const extraHeaders = options.headers || {};

  for (let hop = 0; hop < 10; hop++) {
    if (job.canceled) throw new CanceledError();
    const headers = {
      'User-Agent': UA,
      Accept: options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      'Cache-Control': 'no-cache',
      ...extraHeaders,
    };
    const cookie = getCookieHeader(job, currentUrl);
    if (cookie) headers.Cookie = cookie;

    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(currentUrl, {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : body,
          redirect: 'manual',
          signal: AbortSignal.timeout(25000),
        });
      } catch (err) {
        if (attempt === 0 && !job.canceled) {
          await sleep(1500);
          continue;
        }
        throw err;
      }
      if ((res.status === 429 || res.status >= 500) && attempt === 0 && method === 'GET') {
        await sleep(2000);
        continue;
      }
      break;
    }

    storeCookies(job, currentUrl, res);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) return { res, url: currentUrl };
      const nextUrl = new URL(loc, currentUrl).href;
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
        method = 'GET';
        body = undefined;
        delete extraHeaders['Content-Type'];
      }
      currentUrl = nextUrl;
      continue;
    }
    return { res, url: currentUrl };
  }
  throw new Error(`Chuyển hướng quá nhiều lần: ${urlStr}`);
}

async function fetchHtml(urlStr, job) {
  const { res, url } = await fetchPage(urlStr, job);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} khi tải ${url}`);
  }
  const html = await res.text();
  return { html, url };
}

function detectPasswordForm($, pageUrl) {
  const forms = $('form');
  for (let i = 0; i < forms.length; i++) {
    const form = $(forms[i]);
    const actionAttr = form.attr('action') || '';
    const pwInput = form.find('input[name="post_password"], input[type="password"]').first();
    const isWpPostpass =
      form.hasClass('post-password-form') ||
      /wp-login\.php/i.test(actionAttr) ||
      pwInput.attr('name') === 'post_password';
    if (!isWpPostpass || pwInput.length === 0) continue;

    const action = new URL(actionAttr || pageUrl, pageUrl).href;
    const fieldName = pwInput.attr('name') || 'post_password';
    const hiddenFields = {};
    form.find('input[type="hidden"]').each((_, inp) => {
      const name = $(inp).attr('name');
      if (name) hiddenFields[name] = $(inp).attr('value') || '';
    });
    const submit = form.find('input[type="submit"], button[type="submit"]').first();
    if (submit.attr('name')) {
      hiddenFields[submit.attr('name')] = submit.attr('value') || 'Enter';
    }
    return { action, fieldName, hiddenFields };
  }
  return null;
}

function formatLockedMessage(title) {
  const clean = String(title || '').trim();
  if (/^(chương|trang|ngoại\s*truyện|phiên\s*ngoại|phần|quyển)\b/i.test(clean)) {
    return `${clean} có mật khẩu. Vui lòng nhập mật khẩu để tải tiếp.`;
  }
  return `Chương ${clean} có mật khẩu. Vui lòng nhập mật khẩu để tải tiếp.`;
}

function waitForPasswordUnlock(job, chapterTitle, url, formInfo) {
  job.status = 'need_password';
  job.message = formatLockedMessage(chapterTitle);
  job.passwordPrompt = {
    chapterTitle,
    url,
    wrongCount: 0,
    error: '',
    ...formInfo,
  };
  addLog(job, `Dừng tại ${chapterTitle} — cần mật khẩu.`);

  return new Promise((resolve, reject) => {
    job._pwResolve = resolve;
    job._pwReject = reject;
  });
}

async function fetchWithPassword(url, job, chapterTitle) {
  let { html, url: finalUrl } = await fetchHtml(url, job);
  const $ = cheerio.load(html);
  const formInfo = detectPasswordForm($, finalUrl);
  if (!formInfo) {
    return { html, url: finalUrl, $ };
  }
  const unlocked = await waitForPasswordUnlock(job, chapterTitle, finalUrl, formInfo);
  return {
    html: unlocked.html,
    url: unlocked.url,
    $: cheerio.load(unlocked.html),
  };
}

function getContentRoot($) {
  const selectors = [
    '.entry-content',
    '.post-content',
    '.article-content',
    '.single-content',
    '.td-post-content',
    'article .content',
    'article',
    'main',
    '#content',
    'body',
  ];
  for (const sel of selectors) {
    const el = $(sel).first();
    if (el.length && el.text().trim().length > 0) return el;
  }
  return $('body');
}

function removeNoise($, root) {
  const noise = [
    'script',
    'style',
    'noscript',
    'iframe',
    'svg',
    'form',
    '.sharedaddy',
    '.jp-relatedposts',
    '.wpcnt',
    '.wordads',
    '#jp-post-flair',
    '.sd-sharing-enabled',
    '.share-buttons',
    '.comment-respond',
    '#comments',
    '.post-navigation',
    '.nav-links',
    '.entry-footer',
    '.entry-meta',
    '.post-meta',
    '.ads',
    '.advertisement',
    '.wp-post-navigation',
  ].join(',');
  root.find(noise).remove();
}

function cleanBookTitle(raw) {
  let t = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(?:mục\s*lục|danh\s*sách\s*chương|list\s*chương|toc)\s*[:：\-–—|]+\s*/i, '');
  t = t.replace(/\s*[:：\-–—|]+\s*(?:mục\s*lục|danh\s*sách\s*chương|list\s*chương|toc)\s*$/i, '');
  return t.trim() || String(raw || '').trim();
}

function extractPageTitle($, stripTocSuffix = false) {
  const sels = ['h1.entry-title', 'h1.post-title', 'h1.page-title', 'article h1', 'h1'];
  let result = '';
  for (const sel of sels) {
    const text = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (text) {
      result = text;
      break;
    }
  }
  if (!result) {
    const og = $('meta[property="og:title"]').attr('content');
    if (og && og.trim()) result = og.trim();
  }
  if (!result) {
    const title = $('title').text().replace(/\s+/g, ' ').trim();
    result = title ? title.split(/\s*[|–—-]\s*/)[0].trim() : 'Không rõ tiêu đề';
  }
  return stripTocSuffix ? cleanBookTitle(result) : result;
}

function extractPaginationUrls($, currentUrl, baseUrl) {
  const curNorm = normalizeUrl(currentUrl, currentUrl);
  const baseNorm = normalizeUrl(baseUrl, baseUrl);
  if (!baseNorm) return [];

  const baseObj = new URL(baseNorm);
  const basePath = baseObj.pathname === '/' ? '' : baseObj.pathname;
  const found = new Map();

  const pushIfValid = (href) => {
    const norm = normalizeUrl(href, currentUrl);
    if (!norm || norm === curNorm || norm === baseNorm) return;
    const u = new URL(norm);
    if (rootHost(u.hostname) !== rootHost(baseObj.hostname)) return;

    let pageNum = null;
    if (u.pathname.startsWith(`${basePath}/`) && u.search === baseObj.search) {
      const rest = u.pathname.slice(basePath.length + 1);
      if (/^\d{1,3}$/.test(rest)) pageNum = Number(rest);
    } else if (
      u.pathname === baseObj.pathname &&
      u.searchParams.has('page') &&
      (!baseObj.searchParams.has('p') || u.searchParams.get('p') === baseObj.searchParams.get('p'))
    ) {
      const p = u.searchParams.get('page');
      if (/^\d{1,3}$/.test(p)) pageNum = Number(p);
    }

    if (pageNum !== null && pageNum >= 2) {
      found.set(norm, pageNum);
    }
  };

  const pagSelectors = [
    '.page-links a',
    '.page-link a',
    '.post-pages a',
    'nav.post-pages a',
    'a.post-page-numbers',
    '.entry-content .pagination a',
    '.post-pagination a',
  ].join(',');
  $(pagSelectors).each((_, a) => {
    const href = $(a).attr('href');
    if (href) pushIfValid(href);
  });

  $('article a[href], main a[href], .entry-content a[href], .post-content a[href]').each((_, a) => {
    const href = $(a).attr('href');
    if (href) pushIfValid(href);
  });

  return [...found.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([url, pageNum]) => ({ url, pageNum }));
}

function stripPagination($, root) {
  root
    .find('.page-links, .page-link, .post-pages, .post-page-numbers, .pagination, .post-pagination')
    .remove();
}

function isNonChapterUrl(norm, tocNormSet) {
  if (!norm || tocNormSet.has(norm)) return true;
  if (/^https?:\/\/[^/]+\/(tag|category|author|feed|wp-login|wp-admin|xmlrpc|comments)\b/i.test(norm)) {
    return true;
  }
  if (/[?&](replytocom|share|like_comment|nb)=/i.test(norm)) return true;
  if (/\/(feed|comments)\/?$/i.test(new URL(norm).pathname)) return true;
  const host = rootHost(new URL(norm).hostname);
  const blockedHosts = [
    'facebook.com',
    'twitter.com',
    'x.com',
    'pinterest.com',
    't.me',
    'telegram.me',
    'instagram.com',
    'tiktok.com',
    'youtube.com',
    'gravatar.com',
  ];
  if (blockedHosts.some((b) => host === b || host.endsWith(`.${b}`))) return true;
  return false;
}

function normalizeChapterTitle(title, prevText, normUrl) {
  let t = String(title || '').replace(/\s+/g, ' ').trim();
  if (/^hương\b/i.test(t)) {
    const prev = String(prevText || '').trimEnd();
    if (/[cC]$/.test(prev) || (normUrl && /chuong[-_ ]?\d/i.test(normUrl))) {
      t = (prev.endsWith('c') ? 'c' : 'C') + t;
    }
  }
  return t;
}

function parseTocChapters($, tocUrl, tocHost, tocNormSet) {
  const root = getContentRoot($).clone();
  removeNoise($, root);
  stripPagination($, root);

  const candidates = [];
  root.find('a[href]').each((_, el) => {
    const a = $(el);
    const href = a.attr('href');
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href.trim())) return;
    const rawText = a.text().replace(/\s+/g, ' ').trim();
    if (!rawText) return;
    const norm = normalizeUrl(href, tocUrl);
    if (!norm || isNonChapterUrl(norm, tocNormSet)) return;
    const prev = el.prev && el.prev.type === 'text' ? el.prev.data : '';
    const text = normalizeChapterTitle(rawText, prev, norm);
    const sameHost = rootHost(new URL(norm).hostname) === tocHost;
    candidates.push({ url: norm, title: text, sameHost });
  });

  const hasSameHost = candidates.some((c) => c.sameHost);
  const filtered = hasSameHost ? candidates.filter((c) => c.sameHost) : candidates;

  const seen = new Set();
  const chapters = [];
  for (const c of filtered) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    chapters.push({ url: c.url, title: c.title });
  }
  return chapters;
}

function extractSynopsis($, chapterUrlSet, tocUrl) {
  const root = getContentRoot($).clone();
  removeNoise($, root);
  stripPagination($, root);

  root.find('ul, ol').each((_, list) => {
    const el = $(list);
    const links = el.find('a[href]');
    if (!links.length) return;
    let matchCount = 0;
    links.each((__, a) => {
      const href = $(a).attr('href');
      if (href && chapterUrlSet.has(normalizeUrl(href, tocUrl) || '')) {
        matchCount++;
      }
    });
    if (matchCount >= Math.max(1, Math.ceil(links.length * 0.5))) {
      el.remove();
    }
  });

  const blocks = root.find('p, h2, h3, h4, h5, div').toArray();
  let cutAfter = false;
  for (const node of blocks) {
    const el = $(node);
    if (!el.parent().length) continue;
    const tag = (node.tagName || '').toLowerCase();
    const rawText = el.text().replace(/\s+/g, ' ').trim();
    if (/^(mục\s*lục|danh\s*sách\s*chương|list\s*chương|chính\s*văn)\b[:：]?$/i.test(rawText)) {
      cutAfter = true;
      el.remove();
      continue;
    }
    if (cutAfter && el.find('a[href]').length > 0 && tag !== 'div') {
      el.remove();
      continue;
    }
    if (tag === 'div' && el.children('p, ul, ol, div').length > 0) continue;

    const links = el.find('a[href]');
    if (links.length > 0) {
      let matched = false;
      links.each((_, a) => {
        const href = $(a).attr('href') || '';
        const norm = normalizeUrl(href, tocUrl);
        if (norm && chapterUrlSet.has(norm)) {
          matched = true;
          return false;
        }
      });
      if (matched) {
        const linkTextLen = links
          .toArray()
          .reduce((sum, a) => sum + $(a).text().replace(/\s+/g, ' ').trim().length, 0);
        if (linkTextLen >= rawText.length * 0.5 || links.length >= 2) {
          el.remove();
        }
      }
    }
  }

  return root;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'hr',
  'div',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'em',
  'i',
  'strong',
  'b',
  'u',
  's',
  'del',
  'sub',
  'sup',
  'ul',
  'ol',
  'li',
  'span',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const SKIP_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'iframe',
  'svg',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'object',
  'embed',
  'meta',
  'link',
  'img',
]);

const BLOCK_TAGS = new Set([
  'p',
  'hr',
  'div',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'pre',
  'table',
]);

function extractSafeStyle(styleAttr) {
  if (!styleAttr) return '';
  const m = String(styleAttr).match(/text-align\s*:\s*(left|center|right|justify)/i);
  return m ? ` style="text-align:${m[1].toLowerCase()}"` : '';
}

function serializeNode(node, $) {
  if (!node) return '';
  if (node.type === 'text') {
    const t = String(node.data || '').replace(/\u00a0/g, ' ');
    return escapeXml(t);
  }
  if (node.type !== 'tag') return '';

  const tag = String(node.tagName || '').toLowerCase();
  if (SKIP_TAGS.has(tag)) return '';
  if (tag === 'br') return '<br/>';
  if (tag === 'hr') return '<hr/>';

  const children = (node.children || []).map((c) => serializeNode(c, $)).join('');
  if (!ALLOWED_TAGS.has(tag)) return children;

  const plainCheck = children.replace(/<[^>]+>/g, '').trim();
  const hasVoid = /<(br|hr)\/>/.test(children);
  if (!plainCheck && !hasVoid) return '';

  const style = extractSafeStyle($(node).attr('style'));
  return `<${tag}${style}>${children}</${tag}>`;
}

function toCleanXhtml(root, $) {
  const parts = [];
  let inlineBuf = '';
  const flushInline = () => {
    const trimmed = inlineBuf.trim();
    if (trimmed) parts.push(`<p>${trimmed}</p>`);
    inlineBuf = '';
  };

  for (const child of root.contents().toArray()) {
    if (child.type === 'tag' && BLOCK_TAGS.has(String(child.tagName || '').toLowerCase())) {
      flushInline();
      const s = serializeNode(child, $);
      if (s) parts.push(s);
    } else {
      inlineBuf += serializeNode(child, $);
    }
  }
  flushInline();
  return parts.join('\n');
}

function extractBlockText($, root) {
  const copy = root.clone();
  copy.find('br').replaceWith('\n');
  copy.find('p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote, hr').each((_, el) => {
    $(el).append('\n');
  });
  return copy
    .text()
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanAuthorName(raw) {
  let a = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const labelStop =
    /(?:^|\s*)(?:Thể\s*loại|Tình\s*trạng|Editor|Edit|Convert|Nguồn|Trans(?:lator)?|Beta|Số\s*chương|Độ\s*dài|Coupling|CP|Nhân\s*vật|Cảnh\s*báo|Warning|Tags?|Văn\s*án|Pass(?:word)?|Mật\s*khẩu|Link|Raw|QT|Ghi\s*chú|Ngày\s*đăng|Hoàn\s*thành|Lịch\s*đăng)\s*[:：]/i;
  const stopMatch = a.match(labelStop);
  if (stopMatch && typeof stopMatch.index === 'number') {
    a = a.slice(0, stopMatch.index).trim();
  }
  a = a.replace(/\s*\((?:tạm\s*dịch|dịch\s*tên|hay\s*còn\s*gọi|tức)\b[^)]*\)?/gi, '').trim();
  a = a.replace(/\s*[|•;,\-–—]+\s*$/, '').trim();
  return a.slice(0, 80);
}

function extractAuthor($, synopsisText) {
  const m = String(synopsisText || '').match(/Tác\s*giả\s*[:：\-–]\s*([^\n\r|•]+)/i);
  if (m && m[1].trim()) {
    const cleaned = cleanAuthorName(m[1]);
    if (cleaned) return cleaned;
  }
  const meta = $('meta[name="author"]').attr('content');
  if (meta && meta.trim()) return cleanAuthorName(meta) || meta.trim();
  const byline = $('.author a, .byline a, .entry-author a').first().text().trim();
  if (byline) return cleanAuthorName(byline) || byline;
  return 'Không rõ';
}

function isIgnoredImageUrl(urlStr) {
  return /blank\.jpg|s0\.wp\.com\/i\/|gravatar\.com|emoji|smilies|w\.org\/images|pixel\.wp\.com|\.svg(\?|$)/i.test(
    urlStr
  );
}

function resolveCandidateUrl(raw, pageUrl) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    const abs = new URL(trimmed, pageUrl).href;
    if (!/^https?:\/\//i.test(abs) || isIgnoredImageUrl(abs)) return null;
    return abs;
  } catch {
    return null;
  }
}

function detectCoverCandidates($, pageUrl) {
  const seen = new Set();
  const candidates = [];
  const add = (raw) => {
    const abs = resolveCandidateUrl(raw, pageUrl);
    if (abs && !seen.has(abs)) {
      seen.add(abs);
      candidates.push(abs);
    }
  };

  [
    'meta[property="og:image:secure_url"]',
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'meta[itemprop="image"]',
  ].forEach((sel) => {
    $(sel).each((_, el) => add($(el).attr('content')));
  });
  add($('link[rel="image_src"]').attr('href'));

  const addImgEl = (img) => {
    const el = $(img);
    const w = Number(el.attr('width') || 0);
    const h = Number(el.attr('height') || 0);
    if ((w > 0 && w < 100) || (h > 0 && h < 100)) return;
    add(el.attr('data-orig-file'));
    add(el.attr('data-large-file'));
    add(el.attr('data-lazy-src'));
    add(el.attr('data-src'));
    add(el.attr('src'));
  };

  $('.post-thumbnail img, .featured-image img, img.wp-post-image, figure.wp-block-post-featured-image img').each(
    (_, img) => addImgEl(img)
  );

  const contentRoot = getContentRoot($);
  contentRoot.find('img').each((_, img) => addImgEl(img));

  return candidates;
}

function detectImageType(buf, contentType, urlStr) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('jpeg') || ct.includes('jpg')) return { ext: 'jpg', mediaType: 'image/jpeg' };
  if (ct.includes('png')) return { ext: 'png', mediaType: 'image/png' };
  if (ct.includes('webp')) return { ext: 'webp', mediaType: 'image/webp' };
  if (ct.includes('gif')) return { ext: 'gif', mediaType: 'image/gif' };

  if (buf.length >= 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mediaType: 'image/jpeg' };
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { ext: 'png', mediaType: 'image/png' };
    }
    if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
      return { ext: 'webp', mediaType: 'image/webp' };
    }
    if (buf.slice(0, 3).toString('ascii') === 'GIF') return { ext: 'gif', mediaType: 'image/gif' };
  }

  const m = String(urlStr || '').match(/\.(jpe?g|png|webp|gif)(?:[?#]|$)/i);
  if (m) {
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    return { ext, mediaType: `image/${ext === 'jpg' ? 'jpeg' : ext}` };
  }
  return null;
}

async function fetchCoverImage(candidates, refererUrl, job) {
  const list = Array.isArray(candidates) ? candidates : [candidates].filter(Boolean);
  for (const coverUrl of list) {
    try {
      const { res, url } = await fetchPage(coverUrl, job, {
        accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        headers: refererUrl ? { Referer: refererUrl } : {},
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 2048 || buf.length > 8 * 1024 * 1024) continue;
      const type = detectImageType(buf, res.headers.get('content-type'), url);
      if (!type) continue;
      return { data: buf, ext: type.ext, mediaType: type.mediaType, sourceUrl: url };
    } catch {
      continue;
    }
  }
  return null;
}

// CRC32 + minimal ZIP writer
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  const dosTime = 0x0000;
  const dosDate = 0x5421;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = crc32(raw);

    let comp = raw;
    let method = 0;
    if (!entry.store) {
      const deflated = zlib.deflateRawSync(raw);
      if (deflated.length < raw.length) {
        comp = deflated;
        method = 8;
      }
    }

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);

    cdParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length;
  }

  const cdSize = cdParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...cdParts, eocd]);
}

function wrapXhtml(title, bodyHtml) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi" lang="vi">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

function wrapSvgLines(text, maxChars, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    } else {
      cur = next;
    }
  }
  const usedWords = lines.join(' ').split(' ').filter(Boolean).length;
  const rest = words.slice(usedWords).join(' ');
  if (rest) {
    lines.push(rest.length > maxChars + 4 ? `${rest.slice(0, maxChars + 2).trim()}…` : rest);
  }
  return lines.length ? lines : ['Không rõ tiêu đề'];
}

function buildSvgCover(title, author) {
  const safeTitle = String(title || 'Không rõ tiêu đề').normalize('NFC');
  const safeAuthor = author && author !== 'Không rõ' ? String(author).normalize('NFC') : '';
  const fontSize = safeTitle.length > 42 ? 36 : safeTitle.length > 26 ? 42 : 48;
  const maxChars = safeTitle.length > 42 ? 19 : safeTitle.length > 26 ? 16 : 13;
  const lines = wrapSvgLines(safeTitle, maxChars, 5);
  const lineHeight = Math.round(fontSize * 1.32);
  const startY = Math.round(410 - ((lines.length - 1) * lineHeight) / 2);
  const titleSvg = lines
    .map(
      (line, i) =>
        `<text x="300" y="${startY + i * lineHeight}" text-anchor="middle" fill="#fffdf8" font-family="Georgia, serif" font-size="${fontSize}" font-weight="700">${escapeXml(
          line
        )}</text>`
    )
    .join('\n  ');
  const authorSvg = safeAuthor
    ? `<text x="300" y="775" text-anchor="middle" fill="#d8e5de" font-family="system-ui, sans-serif" font-size="24" font-weight="500">${escapeXml(
        safeAuthor.slice(0, 40)
      )}</text>`
    : '';
  const svg = `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e4a3b"/>
      <stop offset="100%" stop-color="#102b22"/>
    </linearGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bg)"/>
  <rect x="34" y="34" width="532" height="832" rx="14" fill="none" stroke="#c9b37e" stroke-opacity="0.55" stroke-width="2"/>
  <rect x="46" y="46" width="508" height="808" rx="10" fill="none" stroke="#c9b37e" stroke-opacity="0.25" stroke-width="1"/>
  <line x1="230" y1="150" x2="370" y2="150" stroke="#c9b37e" stroke-opacity="0.7" stroke-width="2"/>
  ${titleSvg}
  <line x1="250" y1="715" x2="350" y2="715" stroke="#c9b37e" stroke-opacity="0.6" stroke-width="1.5"/>
  ${authorSvg}
</svg>`;
  return { data: Buffer.from(svg, 'utf8'), ext: 'svg', mediaType: 'image/svg+xml' };
}

function buildEpub({ title, author, synopsisHtml, chapters, cover }) {
  const effectiveCover = cover || buildSvgCover(title, author);
  const bookId = `urn:uuid:${crypto.randomUUID()}`;
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const css = `body { font-family: serif; line-height: 1.65; margin: 1.2em; color: #1a1a1a; }
h1, h2, h3 { text-align: center; line-height: 1.3; margin: 1em 0 0.8em; }
p { margin: 0.6em 0; text-indent: 1.5em; text-align: justify; }
blockquote { margin: 1em 1.5em; font-style: italic; }
hr { border: none; border-top: 1px solid #999; width: 40%; margin: 1.5em auto; }
.meta { text-align: center; text-indent: 0; color: #555; margin-bottom: 1.2em; }
.cover { text-align: center; margin: 0; padding: 0; }
.cover img { max-width: 100%; max-height: 98vh; }
`;

  const entries = [
    { name: 'mimetype', data: 'application/epub+zip', store: true },
    {
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    },
    { name: 'OEBPS/style.css', data: css },
  ];

  const manifestItems = [
    '<item id="style" href="style.css" media-type="text/css"/>',
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
  ];
  const spineItems = [];
  const navEntries = [];
  const ncxEntries = [];
  let playOrder = 1;

  if (effectiveCover) {
    const coverImgName = `cover.${effectiveCover.ext}`;
    entries.push({
      name: `OEBPS/${coverImgName}`,
      data: effectiveCover.data,
      store: effectiveCover.ext !== 'svg',
    });
    entries.push({
      name: 'OEBPS/cover.xhtml',
      data: wrapXhtml('Bìa', `<div class="cover"><img src="${coverImgName}" alt="${escapeXml(title)}"/></div>`),
    });
    manifestItems.push(
      `<item id="cover-img" href="${coverImgName}" media-type="${effectiveCover.mediaType}" properties="cover-image"/>`,
      '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>'
    );
    spineItems.push('<itemref idref="cover-page"/>');
  }

  const vanAnBody = `<h1>${escapeXml(title)}</h1>
<p class="meta">Tác giả: ${escapeXml(author)}</p>
<hr/>
<h2>Văn án</h2>
${synopsisHtml || '<p>Không có văn án.</p>'}`;
  entries.push({ name: 'OEBPS/van-an.xhtml', data: wrapXhtml('Văn án', vanAnBody) });
  manifestItems.push('<item id="van-an" href="van-an.xhtml" media-type="application/xhtml+xml"/>');
  spineItems.push('<itemref idref="van-an"/>');
  navEntries.push('<li><a href="van-an.xhtml">Văn án</a></li>');
  ncxEntries.push(
    `<navPoint id="np-${playOrder}" playOrder="${playOrder++}"><navLabel><text>Văn án</text></navLabel><content src="van-an.xhtml"/></navPoint>`
  );

  chapters.forEach((ch, idx) => {
    const num = String(idx + 1).padStart(4, '0');
    const id = `ch${num}`;
    const file = `${id}.xhtml`;
    const body = `<h2>${escapeXml(ch.title)}</h2>\n${ch.xhtml || '<p>(Trống)</p>'}`;
    entries.push({ name: `OEBPS/${file}`, data: wrapXhtml(ch.title, body) });
    manifestItems.push(`<item id="${id}" href="${file}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${id}"/>`);
    navEntries.push(`<li><a href="${file}">${escapeXml(ch.title)}</a></li>`);
    ncxEntries.push(
      `<navPoint id="np-${playOrder}" playOrder="${playOrder++}"><navLabel><text>${escapeXml(
        ch.title
      )}</text></navLabel><content src="${file}"/></navPoint>`
    );
  });

  const navXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi" lang="vi">
<head>
  <meta charset="utf-8"/>
  <title>Mục lục</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Mục lục</h1>
    <ol>
      ${navEntries.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`;
  entries.push({ name: 'OEBPS/nav.xhtml', data: navXhtml });

  const tocNcx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookId}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
    ${ncxEntries.join('\n    ')}
  </navMap>
</ncx>`;
  entries.push({ name: 'OEBPS/toc.ncx', data: tocNcx });

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="vi">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookId}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:language>vi</dc:language>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`;
  entries.push({ name: 'OEBPS/content.opf', data: opf });

  return createZip(entries);
}

function safeFileName(raw) {
  const cleaned = String(raw || 'truyen')
    .normalize('NFC')
    .replace(/\.epub$/i, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return `${cleaned || 'truyen'}.epub`;
}

function buildDefaultFileName(title, author) {
  const t = String(title || '').normalize('NFC').trim();
  const a = String(author || '').normalize('NFC').trim();
  const base = a && a !== 'Không rõ' ? `${t} - ${a}` : t || 'truyen';
  return safeFileName(base);
}

function extractCleanChapterHtml($) {
  const root = getContentRoot($).clone();
  removeNoise($, root);
  stripPagination($, root);
  return toCleanXhtml(root, $);
}

function resolveSelectedIndices(total, body = {}, allChapters = [], baseUrl = '') {
  if (!total || total <= 0) return null;

  if (Array.isArray(body.selectedChapterUrls)) {
    const selectedUrls = new Set(
      body.selectedChapterUrls
        .map((url) => normalizeUrl(url, baseUrl || url) || String(url || '').trim())
        .filter(Boolean)
    );
    if (selectedUrls.size > 0 && Array.isArray(allChapters) && allChapters.length > 0) {
      const matched = new Set();
      allChapters.forEach((chapter, index) => {
        const normCh = normalizeUrl(chapter.url, baseUrl || chapter.url) || chapter.url;
        if (selectedUrls.has(normCh) || selectedUrls.has(chapter.url)) {
          matched.add(index);
        }
      });
      return matched;
    }
  }

  if (Array.isArray(body.selectedChapterIndices)) {
    const valid = body.selectedChapterIndices
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n < total);
    return new Set(valid);
  }

  if (Array.isArray(body.selectedChapters)) {
    const valid = body.selectedChapters
      .map((n) => Number(n) - 1)
      .filter((n) => Number.isInteger(n) && n >= 0 && n < total);
    return new Set(valid);
  }

  if (body.chapterRange && typeof body.chapterRange === 'object') {
    const start = Math.max(1, Math.min(total, parseInt(body.chapterRange.start, 10) || 1));
    const end = Math.max(start, Math.min(total, parseInt(body.chapterRange.end, 10) || total));
    const set = new Set();
    for (let i = start - 1; i < end; i++) set.add(i);
    return set;
  }

  return null;
}

function parseGeneratedCoverDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length <= 512 || buf.length > 2 * 1024 * 1024) return null;
  return { data: buf, ext: 'png', mediaType: 'image/png' };
}

async function fetchTocBundle(job) {
  const tocPage = await fetchWithPassword(job.tocUrl, job, 'Trang mục lục');
  const tocNorm = normalizeUrl(tocPage.url, tocPage.url);
  const tocHost = rootHost(new URL(tocNorm).hostname);
  const tocPages = [{ $: tocPage.$, url: tocNorm }];
  const tocNormSet = new Set([tocNorm]);

  const tocQueue = extractPaginationUrls(tocPage.$, tocNorm, tocNorm).map((p) => p.url);
  while (tocQueue.length > 0) {
    const nextUrl = tocQueue.shift();
    if (tocNormSet.has(nextUrl)) continue;
    tocNormSet.add(nextUrl);
    addLog(job, `Đang tải thêm trang mục lục: ${nextUrl}`);
    const sub = await fetchWithPassword(nextUrl, job, 'Trang mục lục');
    tocPages.push({ $: sub.$, url: nextUrl });
    for (const more of extractPaginationUrls(sub.$, sub.url, tocNorm)) {
      if (!tocNormSet.has(more.url) && !tocQueue.includes(more.url)) tocQueue.push(more.url);
    }
    await sleep(200);
  }

  const bookTitle = extractPageTitle(tocPage.$, true);
  const coverCandidates = detectCoverCandidates(tocPage.$, tocNorm);

  const chapterSeen = new Set();
  const chapterList = [];
  for (const p of tocPages) {
    for (const ch of parseTocChapters(p.$, p.url, tocHost, tocNormSet)) {
      if (chapterSeen.has(ch.url)) continue;
      chapterSeen.add(ch.url);
      chapterList.push(ch);
    }
  }

  if (!chapterList.length) {
    throw new Error('Không tìm thấy liên kết chương nào trên trang mục lục này.');
  }

  const synRoot = extractSynopsis(tocPage.$, chapterSeen, tocNorm);
  const synopsisHtml = toCleanXhtml(synRoot, tocPage.$);
  const fullSynopsisText = extractBlockText(tocPage.$, synRoot);
  const synopsisText = fullSynopsisText.slice(0, 1500);
  const author = extractAuthor(tocPage.$, fullSynopsisText);

  return {
    tocNorm,
    bookTitle,
    author,
    synopsisHtml,
    synopsisText,
    coverCandidates,
    chapterList,
  };
}

async function runPreviewJob(job) {
  try {
    job.status = 'fetching_toc';
    job.message = 'Đang lấy thông tin & mục lục...';
    addLog(job, `Bắt đầu lấy mục lục (chế độ xem trước): ${job.tocUrl}`);

    const bundle = await fetchTocBundle(job);
    job.bookTitle = bundle.bookTitle;
    job.author = bundle.author;
    job.synopsisHtml = bundle.synopsisHtml;
    job.synopsisText = bundle.synopsisText;
    job.allChapters = bundle.chapterList;
    job.totalChapters = bundle.chapterList.length;
    job.fileName = buildDefaultFileName(job.bookTitle, job.author);
    if (bundle.coverCandidates.length) {
      job.coverUrl = bundle.coverCandidates[0];
    }

    const cover = await fetchCoverImage(bundle.coverCandidates, bundle.tocNorm, job);
    job.coverChecked = true;
    if (cover) {
      job.cover = cover;
      job.hasRealCover = true;
      job.coverUrl = `/api/jobs/${job.id}/cover`;
      addLog(job, 'Đã lấy được ảnh bìa truyện.');
    } else {
      job.hasRealCover = false;
      job.coverUrl = '';
      addLog(job, 'Truyện không có ảnh bìa hợp lệ — sẽ dùng bìa tự tạo.');
    }

    job.status = 'preview';
    job.message = 'Đã lấy thông tin truyện';
    addLog(job, `Mục lục sẵn sàng: "${job.bookTitle}" (${job.totalChapters} chương).`);
  } catch (err) {
    job.passwordPrompt = null;
    job._pwResolve = null;
    job._pwReject = null;
    if (err && err.isCanceled) {
      job.status = 'canceled';
      job.message = 'Đã hủy tác vụ.';
    } else {
      job.status = 'error';
      job.error = err ? err.message : 'Lỗi không xác định';
      job.message = `Lỗi: ${job.error}`;
      addLog(job, `LỖI: ${job.error}`);
    }
  }
}

async function runJob(job) {
  try {
    job.status = 'fetching_toc';
    job.message = 'Đang tải trang mục lục...';
    addLog(job, `Bắt đầu lấy mục lục: ${job.tocUrl}`);

    const bundle = await fetchTocBundle(job);
    const allChapters = bundle.chapterList;
    job.allChapters = allChapters;

    const selectedSet = resolveSelectedIndices(allChapters.length, job.chapterSelection || {}, allChapters, job.tocUrl);
    const chapterList = selectedSet
      ? allChapters.filter((_, idx) => selectedSet.has(idx))
      : allChapters;

    const baseTitle = (job.customMeta && job.customMeta.title) || bundle.bookTitle;
    const baseAuthor = (job.customMeta && job.customMeta.author) || bundle.author;

    job.bookTitle = baseTitle;
    job.author = baseAuthor;
    job.synopsisHtml = bundle.synopsisHtml;
    job.synopsisText = bundle.synopsisText;
    if (!chapterList.length) {
      throw new Error('Không có chương nào được chọn để tải (kiểm tra lại danh sách chương hoặc bộ lọc).');
    }
    job.totalChapters = chapterList.length;
    job.fileName = (job.customMeta && job.customMeta.filename)
      ? safeFileName(job.customMeta.filename)
      : buildDefaultFileName(baseTitle, baseAuthor);

    if (selectedSet) {
      addLog(job, `Truyện: "${job.bookTitle}" — tải ${chapterList.length}/${allChapters.length} chương đã chọn.`);
    } else {
      addLog(job, `Truyện: "${job.bookTitle}" (${job.totalChapters} chương).`);
    }

    const customCover = parseGeneratedCoverDataUrl(job.customMeta && job.customMeta.coverDataUrl);
    const coverPromise = customCover
      ? Promise.resolve((() => {
          job.coverChecked = true;
          job.cover = customCover;
          job.hasRealCover = false;
          job.coverUrl = '';
          return customCover;
        })())
      : fetchCoverImage(bundle.coverCandidates, bundle.tocNorm, job).then((cover) => {
          job.coverChecked = true;
          if (cover) {
            job.cover = cover;
            job.hasRealCover = true;
            job.coverUrl = `/api/jobs/${job.id}/cover`;
            addLog(job, 'Đã lấy được ảnh bìa truyện.');
          } else {
            job.hasRealCover = false;
            job.coverUrl = '';
            if (bundle.coverCandidates.length) {
              addLog(job, 'Không tải được ảnh bìa hợp lệ — tự tạo bìa từ tên truyện.');
            } else {
              addLog(job, 'Truyện không có ảnh bìa — tự tạo bìa từ tên truyện.');
            }
          }
          return cover;
        });

    const builtChapters = [];

    job.status = 'running';
    for (let i = 0; i < chapterList.length; i++) {
      if (job.canceled) throw new CanceledError();
      const ch = chapterList[i];
      job.currentChapter = { index: i + 1, title: ch.title, url: ch.url, page: 1 };
      job.message = `Đang tải chương ${i + 1}`;

      const first = await fetchWithPassword(ch.url, job, ch.title);
      const baseChapterUrl = normalizeUrl(first.url, first.url);
      const heading = extractPageTitle(first.$);
      const finalTitle = ch.title.length >= 3 ? ch.title : heading;

      const visitedPages = new Set([baseChapterUrl]);
      const pending = extractPaginationUrls(first.$, first.url, baseChapterUrl);
      const htmlParts = [extractCleanChapterHtml(first.$)];

      let pageIdx = 1;
      while (pending.length > 0) {
        if (job.canceled) throw new CanceledError();
        pending.sort((a, b) => a.pageNum - b.pageNum);
        const next = pending.shift();
        if (visitedPages.has(next.url)) continue;
        visitedPages.add(next.url);
        pageIdx++;

        job.currentChapter.page = pageIdx;
        job.message = `Đang tải chương ${i + 1} (trang ${pageIdx})`;

        await sleep(200);
        const sub = await fetchWithPassword(next.url, job, `${finalTitle} (trang ${pageIdx})`);
        for (const more of extractPaginationUrls(sub.$, sub.url, baseChapterUrl)) {
          if (!visitedPages.has(more.url) && !pending.some((p) => p.url === more.url)) {
            pending.push(more);
          }
        }
        const subHtml = extractCleanChapterHtml(sub.$);
        if (subHtml) htmlParts.push(subHtml);
      }

      builtChapters.push({
        title: finalTitle,
        url: ch.url,
        xhtml: htmlParts.filter(Boolean).join('\n'),
      });
      job.completedChapters = i + 1;
      addLog(
        job,
        pageIdx > 1
          ? `Xong ${i + 1}/${chapterList.length}: ${finalTitle} (gộp ${pageIdx} trang)`
          : `Xong ${i + 1}/${chapterList.length}: ${finalTitle}`
      );

      if (i < chapterList.length - 1) await sleep(250);
    }

    job.status = 'building';
    job.message = 'Đang đóng gói file EPUB 3...';
    const cover = await coverPromise;
    job.epubSource = {
      title: job.bookTitle,
      author: job.author,
      synopsisHtml: bundle.synopsisHtml,
      chapters: builtChapters,
    };
    job.epubBuffer = buildEpub({
      ...job.epubSource,
      cover,
    });
    job.status = 'done';
    job.message = `Hoàn tất xuất ${builtChapters.length} chương!`;
    job.currentChapter = null;
    addLog(job, `Hoàn tất đóng gói: ${job.fileName}`);
  } catch (err) {
    job.passwordPrompt = null;
    job._pwResolve = null;
    job._pwReject = null;
    if (err && err.isCanceled) {
      job.status = 'canceled';
      job.message = 'Đã hủy tác vụ.';
      addLog(job, 'Tác vụ đã bị hủy.');
    } else {
      job.status = 'error';
      job.error = err ? err.message : 'Lỗi không xác định';
      job.message = `Lỗi: ${job.error}`;
      addLog(job, `LỖI: ${job.error}`);
    }
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.floor(process.uptime()) });
});

app.post('/api/preview', async (req, res) => {
  const tocUrl = validateHttpUrl(req.body && req.body.url);
  if (!tocUrl) {
    return res.status(400).json({ error: 'Vui lòng nhập URL hợp lệ (http/https).' });
  }
  const id = crypto.randomUUID();
  const job = {
    id,
    tocUrl,
    status: 'fetching_toc',
    message: 'Đang lấy thông tin & mục lục...',
    bookTitle: '',
    author: '',
    coverUrl: '',
    cover: null,
    hasRealCover: false,
    coverChecked: false,
    synopsisText: '',
    synopsisHtml: '',
    allChapters: [],
    totalChapters: 0,
    completedChapters: 0,
    currentChapter: null,
    passwordPrompt: null,
    logs: [],
    error: null,
    fileName: '',
    epubSource: null,
    epubBuffer: null,
    canceled: false,
    cookies: new Map(),
    _pwResolve: null,
    _pwReject: null,
  };
  jobs.set(id, job);
  await runPreviewJob(job);

  if (job.status === 'error') {
    return res.status(500).json({ error: job.error || 'Không thể lấy thông tin truyện.' });
  }

  res.json({
    jobId: job.id,
    status: job.status,
    message: job.message,
    bookTitle: job.bookTitle,
    author: job.author,
    coverUrl: job.coverUrl,
    hasRealCover: job.hasRealCover,
    coverChecked: job.coverChecked,
    synopsisText: job.synopsisText,
    totalChapters: job.totalChapters,
    chapters: job.allChapters.map((ch, idx) => ({ index: idx, title: ch.title, url: ch.url })),
    fileName: job.fileName,
    logs: job.logs,
  });
});

app.post('/api/jobs', (req, res) => {
  const body = req.body || {};
  const tocUrl = validateHttpUrl(body.url);
  if (!tocUrl) {
    return res.status(400).json({ error: 'Vui lòng nhập URL hợp lệ (http/https).' });
  }
  const id = crypto.randomUUID();
  const job = {
    id,
    tocUrl,
    status: 'fetching_toc',
    message: 'Đang khởi tạo...',
    bookTitle: '',
    author: '',
    coverUrl: '',
    cover: null,
    hasRealCover: false,
    coverChecked: false,
    synopsisText: '',
    synopsisHtml: '',
    allChapters: [],
    chapterSelection: {
      selectedChapterIndices: body.selectedChapterIndices,
      selectedChapters: body.selectedChapters,
      selectedChapterUrls: body.selectedChapterUrls,
      chapterRange: body.chapterRange,
    },
    customMeta: {
      title: typeof body.title === 'string' ? body.title.trim() : '',
      author: typeof body.author === 'string' ? body.author.trim() : '',
      filename: typeof body.filename === 'string' ? body.filename.trim() : '',
      coverDataUrl: body.coverDataUrl,
    },
    totalChapters: 0,
    completedChapters: 0,
    currentChapter: null,
    passwordPrompt: null,
    logs: [],
    error: null,
    fileName: '',
    epubSource: null,
    epubBuffer: null,
    canceled: false,
    cookies: new Map(),
    _pwResolve: null,
    _pwReject: null,
  };
  jobs.set(id, job);

  if (body.previewOnly || body.mode === 'preview') {
    runPreviewJob(job).then(() => {
      res.json({
        jobId: job.id,
        status: job.status,
        message: job.message,
        bookTitle: job.bookTitle,
        author: job.author,
        coverUrl: job.coverUrl,
        hasRealCover: job.hasRealCover,
        coverChecked: job.coverChecked,
        synopsisText: job.synopsisText,
        totalChapters: job.totalChapters,
        chapters: job.allChapters.map((ch, idx) => ({ index: idx, title: ch.title, url: ch.url })),
        fileName: job.fileName,
        logs: job.logs,
      });
    });
    return;
  }

  runJob(job);
  res.json({ jobId: id });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Không tìm thấy tác vụ.' });
  res.json({
    id: job.id,
    status: job.status,
    message: job.message,
    bookTitle: job.bookTitle,
    author: job.author,
    coverUrl: job.coverUrl,
    hasRealCover: job.hasRealCover,
    coverChecked: job.coverChecked,
    synopsisText: job.synopsisText,
    totalChapters: job.totalChapters,
    completedChapters: job.completedChapters,
    currentChapter: job.currentChapter,
    chapters: (job.allChapters || []).map((ch, idx) => ({ index: idx, title: ch.title, url: ch.url })),
    passwordPrompt: job.passwordPrompt
      ? {
          chapterTitle: job.passwordPrompt.chapterTitle,
          url: job.passwordPrompt.url,
          wrongCount: job.passwordPrompt.wrongCount,
          error: job.passwordPrompt.error,
        }
      : null,
    logs: job.logs,
    fileName: job.fileName,
    epubReady: Boolean(job.epubBuffer),
    error: job.error,
  });
});

app.get('/api/jobs/:id/cover', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || !job.cover) {
    return res.status(404).send('Chưa có ảnh bìa.');
  }
  res.setHeader('Content-Type', job.cover.mediaType);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(job.cover.data);
});

app.post('/api/jobs/:id/password', async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Không tìm thấy tác vụ.' });
  if (job.status !== 'need_password' || !job.passwordPrompt) {
    return res.status(409).json({ error: 'Tác vụ hiện không chờ mật khẩu.' });
  }
  const password = String((req.body && req.body.password) ?? '');
  if (!password) {
    return res.status(400).json({ error: 'Vui lòng nhập mật khẩu.' });
  }

  const prompt = job.passwordPrompt;
  const formBody = new URLSearchParams({
    ...prompt.hiddenFields,
    [prompt.fieldName]: password,
  });
  if (!formBody.has('Submit')) formBody.set('Submit', 'Enter');

  try {
    await fetchPage(prompt.action, job, {
      method: 'POST',
      body: formBody.toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: prompt.url,
        Origin: new URL(prompt.url).origin,
      },
    });

    const check = await fetchHtml(prompt.url, job);
    const $check = cheerio.load(check.html);
    const stillLocked = detectPasswordForm($check, check.url);

    if (stillLocked) {
      prompt.wrongCount += 1;
      prompt.error = 'Mật khẩu sai, vui lòng nhập lại.';
      Object.assign(prompt, stillLocked);
      addLog(job, `Sai mật khẩu tại ${prompt.chapterTitle} (lần ${prompt.wrongCount}).`);
      return res.json({ ok: true, accepted: false, message: prompt.error });
    }

    const resolver = job._pwResolve;
    job.passwordPrompt = null;
    job._pwResolve = null;
    job._pwReject = null;
    job.status = 'running';
    job.message = `Đã mở khóa ${prompt.chapterTitle}, đang tải tiếp...`;
    addLog(job, `Mở khóa thành công ${prompt.chapterTitle}.`);
    if (resolver) resolver(check);
    return res.json({ ok: true, accepted: true, message: 'Mở khóa thành công.' });
  } catch (err) {
    return res.status(502).json({ error: `Không thể gửi mật khẩu: ${err.message}` });
  }
});

app.post('/api/jobs/:id/cancel', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Không tìm thấy tác vụ.' });
  job.canceled = true;
  if (job._pwReject) {
    const rejecter = job._pwReject;
    job._pwResolve = null;
    job._pwReject = null;
    rejecter(new CanceledError());
  }
  res.json({ ok: true });
});

function sendEpubResponse(res, downloadName, buffer) {
  const encoded = encodeURIComponent(downloadName);
  res.setHeader('Content-Type', 'application/epub+zip');
  res.setHeader('Content-Disposition', `attachment; filename="book.epub"; filename*=UTF-8''${encoded}`);
  res.send(buffer);
}

app.get('/api/jobs/:id/download', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || !job.epubBuffer) {
    return res.status(404).send('Chưa có file EPUB để tải.');
  }
  const requested = typeof req.query.filename === 'string' && req.query.filename.trim();
  const downloadName = requested ? safeFileName(requested) : job.fileName;
  sendEpubResponse(res, downloadName, job.epubBuffer);
});

app.post('/api/jobs/:id/download', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || !job.epubBuffer || !job.epubSource) {
    return res.status(404).json({ error: 'Chưa có file EPUB để tải.' });
  }
  const body = req.body || {};
  const downloadName = body.filename ? safeFileName(body.filename) : job.fileName;
  const newTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim().normalize('NFC') : job.epubSource.title;
  const newAuthor = typeof body.author === 'string' && body.author.trim() ? body.author.trim().normalize('NFC') : job.epubSource.author;

  const generatedCover = !job.hasRealCover ? parseGeneratedCoverDataUrl(body.coverDataUrl) : null;

  // Khi tạo job đã lọc chương theo chapterSelection thì job.epubSource.chapters
  // chỉ chứa đúng các chương đã tải, không lọc lại lần 2 để tránh rỗng chương.
  const alreadyFilteredAtJob = Boolean(
    job.chapterSelection && (
      (Array.isArray(job.chapterSelection.selectedChapterUrls) && job.chapterSelection.selectedChapterUrls.length > 0) ||
      (Array.isArray(job.chapterSelection.selectedChapterIndices) && job.chapterSelection.selectedChapterIndices.length > 0) ||
      (Array.isArray(job.chapterSelection.selectedChapters) && job.chapterSelection.selectedChapters.length > 0) ||
      (job.chapterSelection.chapterRange && typeof job.chapterSelection.chapterRange === 'object')
    )
  );
  const selectedSet = alreadyFilteredAtJob
    ? null
    : resolveSelectedIndices(job.epubSource.chapters.length, body, job.epubSource.chapters, job.tocUrl);
  const filteredChapters = selectedSet && selectedSet.size > 0
    ? job.epubSource.chapters.filter((_, idx) => selectedSet.has(idx))
    : job.epubSource.chapters;

  const needsRebuild =
    newTitle !== job.epubSource.title ||
    newAuthor !== job.epubSource.author ||
    Boolean(generatedCover) ||
    Boolean(selectedSet);

  const buffer = needsRebuild
    ? buildEpub({
        ...job.epubSource,
        title: newTitle,
        author: newAuthor,
        chapters: filteredChapters,
        cover: job.hasRealCover ? job.cover : generatedCover,
      })
    : job.epubBuffer;

  sendEpubResponse(res, downloadName, buffer);
});

app.listen(PORT, () => {
  console.log(`Server đang chạy tại http://localhost:${PORT}`);
});
