const crypto = require('crypto');
const path = require('path');
const zlib = require('zlib');
const express = require('express');
const cheerio = require('cheerio');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

app.use(express.json({ limit: '1mb' }));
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

function waitForPasswordUnlock(job, chapterTitle, url, formInfo) {
  job.status = 'need_password';
  job.message = `Chương "${chapterTitle}" có mật khẩu. Vui lòng nhập mật khẩu để tải tiếp.`;
  job.passwordPrompt = {
    chapterTitle,
    url,
    wrongCount: 0,
    error: '',
    ...formInfo,
  };
  addLog(job, `Dừng tại "${chapterTitle}" — cần mật khẩu.`);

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

function extractPageTitle($) {
  const sels = ['h1.entry-title', 'h1.post-title', 'h1.page-title', 'article h1', 'h1'];
  for (const sel of sels) {
    const text = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  const og = $('meta[property="og:title"]').attr('content');
  if (og && og.trim()) return og.trim();
  const title = $('title').text().replace(/\s+/g, ' ').trim();
  return title ? title.split(/\s*[|–—-]\s*/)[0].trim() : 'Không rõ tiêu đề';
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
    } else if (u.pathname === baseObj.pathname && u.searchParams.has('page')) {
      const p = u.searchParams.get('page');
      if (/^\d{1,3}$/.test(p)) pageNum = Number(p);
    } else if (
      u.pathname === baseObj.pathname &&
      baseObj.searchParams.has('p') &&
      u.searchParams.get('p') === baseObj.searchParams.get('p') &&
      u.searchParams.has('page')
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

  // Fallback: detect /2/, /3/ or ?page=2 links inside article even with custom classes.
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

function isNonChapterUrl(norm, tocHost, tocNormSet) {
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

function parseTocChapters($, tocUrl, tocHost, tocNormSet) {
  const root = getContentRoot($).clone();
  removeNoise($, root);
  stripPagination($, root);

  const candidates = [];
  root.find('a[href]').each((_, el) => {
    const a = $(el);
    const href = a.attr('href');
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href.trim())) return;
    const text = a.text().replace(/\s+/g, ' ').trim();
    if (!text) return;
    const norm = normalizeUrl(href, tocUrl);
    if (!norm || isNonChapterUrl(norm, tocHost, tocNormSet)) return;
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

  // Remove lists or paragraphs that are mostly chapter links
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

  // Also check each p/div/h2-h4 for chapter links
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

function extractAuthor($, synopsisText) {
  const m = String(synopsisText || '').match(/Tác\s*giả\s*[:：\-–]\s*([^\n\r|•]+)/i);
  if (m && m[1].trim()) return m[1].trim().slice(0, 120);
  const meta = $('meta[name="author"]').attr('content');
  if (meta && meta.trim()) return meta.trim();
  const byline = $('.author a, .byline a, .entry-author a').first().text().trim();
  if (byline) return byline;
  return 'Không rõ';
}

function detectCoverUrl($, pageUrl) {
  const og = $('meta[property="og:image"]').attr('content');
  if (og && !/blank\.jpg|s0\.wp\.com|gravatar\.com/i.test(og)) {
    try {
      return new URL(og, pageUrl).href;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchCoverImage(coverUrl, job) {
  if (!coverUrl) return null;
  try {
    const { res } = await fetchPage(coverUrl, job, { accept: 'image/*,*/*;q=0.8' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let ext = null;
    let mediaType = null;
    if (ct.includes('jpeg') || ct.includes('jpg')) {
      ext = 'jpg';
      mediaType = 'image/jpeg';
    } else if (ct.includes('png')) {
      ext = 'png';
      mediaType = 'image/png';
    } else if (ct.includes('webp')) {
      ext = 'webp';
      mediaType = 'image/webp';
    } else if (ct.includes('gif')) {
      ext = 'gif';
      mediaType = 'image/gif';
    } else {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024 || buf.length > 8 * 1024 * 1024) return null;
    return { data: buf, ext, mediaType };
  } catch {
    return null;
  }
}

// CRC32 + minimal ZIP writer (zero extra dependencies, guarantees mimetype first & STORE)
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

function buildEpub({ title, author, synopsisHtml, chapters, cover }) {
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

  if (cover) {
    const coverImgName = `cover.${cover.ext}`;
    entries.push({ name: `OEBPS/${coverImgName}`, data: cover.data, store: true });
    entries.push({
      name: 'OEBPS/cover.xhtml',
      data: wrapXhtml('Bìa', `<div class="cover"><img src="${coverImgName}" alt="${escapeXml(title)}"/></div>`),
    });
    manifestItems.push(
      `<item id="cover-img" href="${coverImgName}" media-type="${cover.mediaType}" properties="cover-image"/>`,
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

function safeFileName(title) {
  const cleaned = String(title || 'truyen')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return `${cleaned || 'truyen'}.epub`;
}

async function runJob(job) {
  try {
    job.status = 'fetching_toc';
    job.message = 'Đang tải trang mục lục...';
    addLog(job, `Bắt đầu lấy mục lục: ${job.tocUrl}`);

    const tocPage = await fetchWithPassword(job.tocUrl, job, 'Trang mục lục');
    const tocNorm = normalizeUrl(tocPage.url, tocPage.url);
    const tocHost = rootHost(new URL(tocNorm).hostname);
    const tocPages = [{ $: tocPage.$, url: tocNorm }];
    const tocNormSet = new Set([tocNorm]);

    // Check if TOC itself spans multiple pages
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

    job.bookTitle = extractPageTitle(tocPage.$);
    const coverUrl = detectCoverUrl(tocPage.$, tocNorm);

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
    job.synopsisText = synRoot.text().replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500);
    job.author = extractAuthor(tocPage.$, job.synopsisText);
    job.totalChapters = chapterList.length;

    addLog(job, `Truyện: "${job.bookTitle}" (${job.totalChapters} chương).`);

    const coverPromise = fetchCoverImage(coverUrl, job);
    const builtChapters = [];

    job.status = 'running';
    for (let i = 0; i < chapterList.length; i++) {
      if (job.canceled) throw new CanceledError();
      const ch = chapterList[i];
      job.currentChapter = { index: i + 1, title: ch.title, url: ch.url, page: 1 };
      job.message = `Đang tải chương ${i + 1}/${chapterList.length}: ${ch.title}`;

      const first = await fetchWithPassword(ch.url, job, ch.title);
      const baseChapterUrl = normalizeUrl(first.url, first.url);
      const heading = extractPageTitle(first.$);
      const finalTitle = ch.title.length >= 3 ? ch.title : heading;

      const visitedPages = new Set([baseChapterUrl]);
      const pending = extractPaginationUrls(first.$, first.url, baseChapterUrl);

      const firstRoot = getContentRoot(first.$).clone();
      removeNoise(first.$, firstRoot);
      stripPagination(first.$, firstRoot);
      const htmlParts = [toCleanXhtml(firstRoot, first.$)];

      let pageIdx = 1;
      while (pending.length > 0) {
        if (job.canceled) throw new CanceledError();
        pending.sort((a, b) => a.pageNum - b.pageNum);
        const next = pending.shift();
        if (visitedPages.has(next.url)) continue;
        visitedPages.add(next.url);
        pageIdx++;

        job.currentChapter.page = pageIdx;
        job.message = `Đang tải chương ${i + 1}/${chapterList.length} (trang ${pageIdx}): ${finalTitle}`;

        await sleep(200);
        const sub = await fetchWithPassword(next.url, job, `${finalTitle} (trang ${pageIdx})`);
        for (const more of extractPaginationUrls(sub.$, sub.url, baseChapterUrl)) {
          if (!visitedPages.has(more.url) && !pending.some((p) => p.url === more.url)) {
            pending.push(more);
          }
        }
        const subRoot = getContentRoot(sub.$).clone();
        removeNoise(sub.$, subRoot);
        stripPagination(sub.$, subRoot);
        const subHtml = toCleanXhtml(subRoot, sub.$);
        if (subHtml) htmlParts.push(subHtml);
      }

      builtChapters.push({
        title: finalTitle,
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
    job.epubBuffer = buildEpub({
      title: job.bookTitle,
      author: job.author,
      synopsisHtml,
      chapters: builtChapters,
      cover,
    });
    job.fileName = safeFileName(job.bookTitle);
    job.status = 'done';
    job.message = `Hoàn tất! Đã xuất ${builtChapters.length} chương thành file EPUB 3.`;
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

app.post('/api/jobs', (req, res) => {
  const tocUrl = validateHttpUrl(req.body && req.body.url);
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
    synopsisText: '',
    totalChapters: 0,
    completedChapters: 0,
    currentChapter: null,
    passwordPrompt: null,
    logs: [],
    error: null,
    fileName: '',
    epubBuffer: null,
    canceled: false,
    cookies: new Map(),
    _pwResolve: null,
    _pwReject: null,
  };
  jobs.set(id, job);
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
    synopsisText: job.synopsisText,
    totalChapters: job.totalChapters,
    completedChapters: job.completedChapters,
    currentChapter: job.currentChapter,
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
      addLog(job, `Sai mật khẩu tại "${prompt.chapterTitle}" (lần ${prompt.wrongCount}).`);
      return res.json({ ok: true, accepted: false, message: prompt.error });
    }

    const resolver = job._pwResolve;
    job.passwordPrompt = null;
    job._pwResolve = null;
    job._pwReject = null;
    job.status = 'running';
    job.message = `Đã mở khóa "${prompt.chapterTitle}", đang tải tiếp...`;
    addLog(job, `Mở khóa thành công "${prompt.chapterTitle}".`);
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

app.get('/api/jobs/:id/download', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || !job.epubBuffer) {
    return res.status(404).send('Chưa có file EPUB để tải.');
  }
  const encoded = encodeURIComponent(job.fileName);
  res.setHeader('Content-Type', 'application/epub+zip');
  res.setHeader('Content-Disposition', `attachment; filename="book.epub"; filename*=UTF-8''${encoded}`);
  res.send(job.epubBuffer);
});

app.listen(PORT, () => {
  console.log(`Server đang chạy tại http://localhost:${PORT}`);
});
