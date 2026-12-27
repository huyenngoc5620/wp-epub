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
      if (/^(utm_|share$\vert{}nb$|fbclid$\vert{}gclid$)/i.test(key)) {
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