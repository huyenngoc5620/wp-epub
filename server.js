const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const crypto = require("crypto");
const zlib = require("zlib");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const COVERS_DIR = path.join(PUBLIC_DIR, "covers");

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
};

const jobs = new Map();
const previewCache = new Map();

function nowTime() {
  return new Date().toTimeString().slice(0, 8);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req, limitBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error("Payload quá lớn."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&nbsp;/gi, " ")
    .replace(/&hellip;/gi, "…")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&laquo;/gi, "«")
    .replace(/&raquo;/gi, "»")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)));
}

function stripTags(html = "") {
  return decodeHtmlEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|hr)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeFileName(name = "truyen.epub") {
  const cleaned = String(name).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const base = cleaned.replace(/\.epub$/i, "") || "truyen";
  return `${base}.epub`;
}

function normalizeUrl(raw) {
  const parsed = new URL(String(raw || "").trim());
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Chỉ hỗ trợ liên kết http hoặc https.");
  }
  return parsed.toString();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      headers: { ...DEFAULT_HEADERS, ...(options.headers || {}) },
      signal: controller.signal,
      redirect: "follow",
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractMeta(html, names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']*)["'][^>]*>|<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${name}["'][^>]*>`,
      "i"
    );
    const m = html.match(re);
    if (m) return decodeHtmlEntities((m[1] || m[2] || "").trim());
  }
  return "";
}

function extractAuthorFromHtml(html) {
  const metaAuthor = extractMeta(html, ["author", "book:author", "article:author"]);
  if (metaAuthor && !/^https?:\/\//i.test(metaAuthor)) {
    return metaAuthor.trim();
  }

  const textLines = stripTags(html)
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const line of textLines) {
    const m = line.match(/^(?:tác giả|author)\s*[:：\-–—]\s*(.+)$/i);
    if (m && m[1]) {
      const cleaned = m[1]
        .split(/\s+(?:nguồn|source|thể loại|tình trạng|độ dài|edit|editor|beta|trans|convert)\s*[:：]/i)[0]
        .trim();
      if (cleaned.length >= 2 && cleaned.length <= 80) {
        return cleaned;
      }
    }
  }
  return "Không rõ";
}

function resolveUrl(base, href) {
  try {
    return new URL(href, base).toString();
  } catch {
    return "";
  }
}

function extractCoverFromHtml(html, baseUrl) {
  const contentMatch =
    html.match(/<div[^>]+class=["'][^"']*(?:entry-content|post-content|article-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const scope = contentMatch ? contentMatch[1] : html;

  const imgRe = /<img[^>]+(?:data-orig-file|data-lazy-src|src)=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = imgRe.exec(scope)) !== null) {
    const src = resolveUrl(baseUrl, decodeHtmlEntities(m[1]));
    if (!src) continue;
    if (/(gravatar|emoji|icon|avatar|smiley|logo|wp-content\/plugins)/i.test(src)) continue;
    return src;
  }

  const metaCover = extractMeta(html, ["og:image", "twitter:image"]);
  if (metaCover) return resolveUrl(baseUrl, metaCover);
  return "";
}

function extractSynopsisFromHtml(html) {
  const contentMatch =
    html.match(/<div[^>]+class=["'][^"']*(?:entry-content|post-content|article-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const scope = contentMatch ? contentMatch[1] : html;

  let text = stripTags(scope);
  // Cắt tại mốc mục lục nếu trang liệt kê mục lục ngay bên dưới văn án
  const cutMatch = text.match(/\n(?:mục lục|danh sách chương|mục lục chương|table of contents)\b/i);
  if (cutMatch && typeof cutMatch.index === "number" && cutMatch.index > 150) {
    text = text.slice(0, cutMatch.index).trim();
  }
  if (text.length > 80) return text.slice(0, 12000);

  const metaDesc = extractMeta(html, ["description", "og:description"]);
  return metaDesc || "";
}

function extractChaptersFromHtml(html, baseUrl) {
  const seen = new Set();
  const chapters = [];
  const baseObj = new URL(baseUrl);
  const basePath = baseObj.pathname.replace(/\/+$/, "");

  // Lấy từ đầu nội dung bài đến trước phần bình luận (không dừng ở </div> đầu tiên)
  const start = html.search(/<div[^>]+class=["'][^"']*(?:entry-content|post-content|article-content)/i);
  let scope = start >= 0 ? html.slice(start) : html;
  const end = scope.search(/<[^>]+(?:id=["'](?:comments|respond|jp-post-flair)["']|class=["'][^"']*(?:sharedaddy|comments-area))|<\/article>/i);
  if (end > 0) scope = scope.slice(0, end);

  const anchorRe = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(scope)) !== null) {
    const abs = resolveUrl(baseUrl, m[1]);
    if (!abs || abs === baseUrl || abs.includes("#")) continue;
    let absObj;
    try {
      absObj = new URL(abs);
    } catch {
      continue;
    }
    if (absObj.hostname !== baseObj.hostname) continue;
    if (/\/(category|tag|author|page|feed|wp-login\.php|wp-admin|comments)(\/|$)/i.test(absObj.pathname)) continue;

    const text = stripTags(m[2]).replace(/\s+/g, " ").trim();
    if (!text || text.length > 160) continue;

    const isChildOfStory = basePath && basePath !== "/" && absObj.pathname.startsWith(basePath + "/");
    const looksLikeChapter =
      isChildOfStory ||
      /(chương|chuong|chapter|ch\.?\s*\d+|hồi|quyển|phần|ngoại truyện|phiên ngoại|phúc lợi|ep\.?\s*\d+|vol\.?\s*\d+)/i.test(text) ||
      /^c\s*\.?\s*\d+/i.test(text) ||
      /[\/-](chuong|chapter|chap|c)-?\d+(-|\/|$)/i.test(absObj.pathname);

    if (!looksLikeChapter || seen.has(abs)) continue;
    seen.add(abs);
    chapters.push({ title: text, url: abs });
  }
  return chapters.slice(0, 1200);
}

async function discoverPaginatedChapters(baseUrl, initialHtml, logs) {
  let chapters = extractChaptersFromHtml(initialHtml, baseUrl);
  const baseObj = new URL(baseUrl);
  const basePath = baseObj.pathname.replace(/\/+$/, "");

  // Tìm link phân trang WordPress (ví dụ /page/2/, ?page=2, "Mục lục đầy đủ", "Xem tất cả")
  const extraUrls = new Set();
  const linkRe = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(initialHtml)) !== null) {
    const abs = resolveUrl(baseUrl, m[1]);
    if (!abs || abs === baseUrl) continue;
    let u;
    try {
      u = new URL(abs);
    } catch {
      continue;
    }
    if (u.hostname !== baseObj.hostname) continue;
    const label = stripTags(m[2]).toLowerCase();
    const isPagination =
      /\/page\/\d+\/?$/i.test(u.pathname) ||
      /[?&](page|paged|cpage)=\d+/i.test(u.search) ||
      /(mục lục|danh sách|xem thêm|trang sau|next|older)/i.test(label);
    if (isPagination && (!basePath || u.pathname.startsWith(basePath) || label.includes("mục lục"))) {
      extraUrls.add(abs);
    }
  }

  const seenUrls = new Set(chapters.map((c) => c.url));
  let checked = 0;
  for (const pageUrl of extraUrls) {
    if (checked >= 12) break;
    checked++;
    try {
      const r = await fetchWithTimeout(pageUrl, {}, 12000);
      if (!r.ok) continue;
      const h = await r.text();
      const more = extractChaptersFromHtml(h, pageUrl);
      for (const ch of more) {
        if (!seenUrls.has(ch.url)) {
          seenUrls.add(ch.url);
          chapters.push(ch);
        }
      }
    } catch {
      // bỏ qua trang phụ lỗi
    }
  }

  if (checked > 0) {
    logs.push(`[${nowTime()}] Đã quét thêm ${checked} trang mục lục phụ.`);
  }
  return chapters;
}

function extractChapterBody(html) {
  const candidates = [
    /<div[^>]+id=["'][^"']*(?:chapter|content|noidung|truyen|text|read)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]+class=["'][^"']*(?:chapter-content|chapter_content|entry-content|truyen-content|read-content|box-chap|content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
    /<article[^>]*>([\s\S]*?)<\/article>/i,
  ];
  let raw = "";
  for (const re of candidates) {
    const m = html.match(re);
    if (m && stripTags(m[1]).length > 120) {
      raw = m[1];
      break;
    }
  }
  if (!raw) raw = html;
  return stripTags(raw)
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^(bình luận|đăng nhập|chia sẻ|theo dõi|quảng cáo)/i.test(p));
}

function detectPasswordForm(html, pageUrl) {
  const hasPasswordInput = /<input[^>]+type=["']password["'][^>]*>/i.test(html);
  const mentionsPassword = /(nhập mật khẩu|mật khẩu chương|password protected|protected post|khóa mật khẩu)/i.test(stripTags(html));
  if (!hasPasswordInput && !mentionsPassword) return null;

  const formMatch = html.match(/<form([^>]*)>([\s\S]*?)<\/form>/i);
  let action = pageUrl;
  let method = "POST";
  let passwordField = "password";
  const hiddenFields = {};

  if (formMatch) {
    const attrs = formMatch[1] || "";
    const inner = formMatch[2] || "";
    const actM = attrs.match(/action=["']([^"']*)["']/i);
    if (actM && actM[1]) action = resolveUrl(pageUrl, actM[1]) || pageUrl;
    const methM = attrs.match(/method=["']([^"']*)["']/i);
    if (methM && methM[1]) method = methM[1].toUpperCase();

    const inputRe = /<input[^>]*>/gi;
    let im;
    while ((im = inputRe.exec(inner)) !== null) {
      const tag = im[0];
      const typeM = tag.match(/type=["']([^"']*)["']/i);
      const nameM = tag.match(/name=["']([^"']*)["']/i);
      const valM = tag.match(/value=["']([^"']*)["']/i);
      const type = (typeM?.[1] || "text").toLowerCase();
      const name = nameM?.[1] || "";
      if (!name) continue;
      if (type === "password") passwordField = name;
      else if (type === "hidden") hiddenFields[name] = decodeHtmlEntities(valM?.[1] || "");
    }
  }
  return { action, method, passwordField, hiddenFields };
}

function parseDataUrlImage(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const m = dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return { mime, ext, buffer: Buffer.from(m[3], "base64") };
}

async function fetchCoverBuffer(coverUrl) {
  if (!coverUrl) return null;
  try {
    const res = await fetchWithTimeout(coverUrl, { headers: { Accept: "image/*,*/*;q=0.8" } }, 15000);
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024) return null;
    if (ct.includes("png")) return { mime: "image/png", ext: "png", buffer: buf };
    if (ct.includes("webp")) return { mime: "image/webp", ext: "webp", buffer: buf };
    return { mime: "image/jpeg", ext: "jpg", buffer: buf };
  } catch {
    return null;
  }
}

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  return (c ^ -1) >>> 0;
}
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, "utf8");
    const crc = crc32(dataBuf);
    const useDeflate = entry.compress !== false && dataBuf.length > 64;
    const payload = useDeflate ? zlib.deflateRawSync(dataBuf) : dataBuf;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralBuf.length, 12);
  endRecord.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, endRecord]);
}

function buildEpubBuffer({ title, author, synopsis, chapters, cover }) {
  const uid = `urn:uuid:${crypto.randomUUID()}`;
  const entries = [
    { name: "mimetype", data: "application/epub+zip", compress: false },
    {
      name: "META-INF/container.xml",
      data: `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    },
    {
      name: "OEBPS/style.css",
      data: `body { font-family: serif; line-height: 1.7; margin: 1.2em; color: #222; } h1, h2 { text-align: center; line-height: 1.35; margin-bottom: 1em; } p { text-indent: 1.5em; margin: 0 0 0.7em; } .cover-wrap { text-align: center; margin: 0; padding: 0; } .cover-wrap img { max-width: 100%; height: auto; }`,
    },
  ];

  const manifestItems = [
    `<item id="css" href="style.css" media-type="text/css"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
  ];
  const spineItems = [];
  const navPoints = [];

  if (cover && cover.buffer) {
    const coverPath = `images/cover.${cover.ext}`;
    entries.push({ name: `OEBPS/${coverPath}`, data: cover.buffer });
    manifestItems.push(`<item id="cover-img" href="${coverPath}" media-type="${cover.mime}" properties="cover-image"/>`);
    entries.push({
      name: "OEBPS/cover.xhtml",
      data: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Bìa sách</title><link rel="stylesheet" href="style.css"/></head><body><div class="cover-wrap"><img src="${coverPath}" alt="Cover"/></div></body></html>`,
    });
    manifestItems.push(`<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="cover-page"/>`);
  }

  entries.push({
    name: "OEBPS/intro.xhtml",
    data: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(title)}</title><link rel="stylesheet" href="style.css"/></head><body><h1>${escapeXml(title)}</h1><p style="text-indent:0;text-align:center"><strong>Tác giả:</strong> ${escapeXml(author)}</p><hr/>${String(synopsis || "").split(/\n+/).filter(Boolean).map((p) => `<p>${escapeXml(p.trim())}</p>`).join("\n")}</body></html>`,
  });
  manifestItems.push(`<item id="intro" href="intro.xhtml" media-type="application/xhtml+xml"/>`);
  spineItems.push(`<itemref idref="intro"/>`);

  chapters.forEach((ch, idx) => {
    const file = `chapter_${String(idx + 1).padStart(4, "0")}.xhtml`;
    const id = `ch_${idx + 1}`;
    const paras = (ch.paragraphs && ch.paragraphs.length ? ch.paragraphs : ["(Không có nội dung)"]).map((p) => `<p>${escapeXml(p)}</p>`);
    entries.push({
      name: `OEBPS/${file}`,
      data: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(ch.title)}</title><link rel="stylesheet" href="style.css"/></head><body><h2>${escapeXml(ch.title)}</h2>${paras.join("\n")}</body></html>`,
    });
    manifestItems.push(`<item id="${id}" href="${file}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${id}"/>`);
    navPoints.push(`<li><a href="${file}">${escapeXml(ch.title)}</a></li>`);
  });

  entries.push({
    name: "OEBPS/nav.xhtml",
    data: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Mục lục</title></head><body><nav epub:type="toc" id="toc"><h1>Mục lục</h1><ol><li><a href="intro.xhtml">Giới thiệu</a></li>${navPoints.join("\n")}</ol></nav></body></html>`,
  });

  entries.push({
    name: "OEBPS/toc.ncx",
    data: `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${uid}"/></head><docTitle><text>${escapeXml(title)}</text></docTitle><navMap><navPoint id="navPoint-1" playOrder="1"><navLabel><text>Giới thiệu</text></navLabel><content src="intro.xhtml"/></navPoint>${chapters.map((ch, i) => `<navPoint id="navPoint-${i + 2}" playOrder="${i + 2}"><navLabel><text>${escapeXml(ch.title)}</text></navLabel><content src="chapter_${String(i + 1).padStart(4, "0")}.xhtml"/></navPoint>`).join("\n")}</navMap></ncx>`,
  });

  entries.push({
    name: "OEBPS/content.opf",
    data: `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="BookId">${uid}</dc:identifier><dc:title>${escapeXml(title)}</dc:title><dc:creator>${escapeXml(author)}</dc:creator><dc:language>vi</dc:language></metadata><manifest>${manifestItems.join("\n")}</manifest><spine toc="ncx">${spineItems.join("\n")}</spine></package>`,
  });

  return buildZip(entries);
}

async function fetchStoryPreview(rawUrl) {
  const url = normalizeUrl(rawUrl);
  const cached = previewCache.get(url);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) return cached.data;

  const logs = [`[${nowTime()}] Đang kết nối tới ${url}`];
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    const err = new Error(`Máy chủ trả về mã ${res.status}.`);
    err.statusCode = res.status;
    throw err;
  }

  const html = await res.text();
  logs.push(`[${nowTime()}] Đã tải HTML (${Math.round(html.length / 1024)} KB).`);

  const rawTitle =
    extractMeta(html, ["og:title", "twitter:title"]) ||
    (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ? stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)[1]) : "") ||
    (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ? stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)[1]) : "Truyện chưa rõ tên");

  const bookTitle = rawTitle.replace(/\s*[-|–—]\s*(mục lục|chương|truyện).*$/i, "").trim() || rawTitle;
  const author = extractAuthorFromHtml(html);
  const synopsisText = extractSynopsisFromHtml(html);
  const coverUrl = extractCoverFromHtml(html, url);
  const coverObj = await fetchCoverBuffer(coverUrl);

  let chapters = await discoverPaginatedChapters(url, html, logs);
  if (!chapters.length) chapters.push({ title: bookTitle, url });

  logs.push(`[${nowTime()}] Tìm thấy ${chapters.length} mục chương.`);
  const data = { url, bookTitle, author, synopsisText, coverUrl, hasRealCover: Boolean(coverObj), cover: coverObj, totalChapters: chapters.length, chapters, logs };
  previewCache.set(url, { ts: Date.now(), data });
  return data;
}

async function runJob(job, passwordOverride = null) {
  job.status = "running";
  job.message = "Đang tải nội dung từng chương...";
  const indices = job.selectedChapterIndices;
  const total = indices.length;

  for (let i = job.completedChapters; i < total; i++) {
    if (job.cancelRequested) {
      job.status = "canceled";
      job.message = "Đã hủy tải.";
      job.logs.push(`[${nowTime()}] Người dùng đã hủy tiến trình.`);
      return;
    }

    const chIdx = indices[i];
    const chMeta = job.allChapters[chIdx];
    job.message = `Đang lấy: ${chMeta.title}`;

    try {
      let res;
      if (passwordOverride && job.passwordPrompt && job.passwordPrompt.chapterIndex === chIdx) {
        const pf = job.passwordPrompt.form;
        const params = new URLSearchParams(pf.hiddenFields || {});
        params.set(pf.passwordField || "password", passwordOverride);
        res = await fetchWithTimeout(pf.action || chMeta.url, {
          method: pf.method === "GET" ? "GET" : "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: pf.method === "GET" ? undefined : params.toString(),
        });
        passwordOverride = null;
      } else {
        res = await fetchWithTimeout(chMeta.url);
      }

      const html = await res.text();
      const pwForm = detectPasswordForm(html, chMeta.url);
      if (pwForm && extractChapterBody(html).join(" ").length < 250) {
        job.status = "need_password";
        job.passwordPrompt = {
          chapterIndex: chIdx,
          chapterTitle: chMeta.title,
          error: passwordOverride ? "Mật khẩu chưa đúng, thử lại." : "Chương này yêu cầu mật khẩu.",
          form: pwForm,
        };
        job.message = `Tạm dừng chờ mật khẩu ở chương ${i + 1}/${total}.`;
        job.logs.push(`[${nowTime()}] Gặp khóa mật khẩu tại: ${chMeta.title}`);
        return;
      }

      const paragraphs = extractChapterBody(html);
      job.fetchedChapters[i] = { title: chMeta.title, paragraphs };
      job.completedChapters = i + 1;
      job.passwordPrompt = null;
      job.logs.push(`[${nowTime()}] Xong ${i + 1}/${total}: ${chMeta.title}`);
    } catch (err) {
      job.status = "error";
      job.message = `Lỗi ở chương ${i + 1}: ${err.message}`;
      job.logs.push(`[${nowTime()}] Lỗi chương ${chMeta.title}: ${err.message}`);
      return;
    }
  }

  job.status = "done";
  job.epubReady = true;
  job.message = "Đã đóng xong EPUB, sẵn sàng tải về.";
  job.logs.push(`[${nowTime()}] Hoàn tất ${total}/${total} chương.`);
}

function serveStaticFile(req, res, pathname) {
  const safePath = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  let filePath = path.join(PUBLIC_DIR, safePath === "/" ? "index.html" : safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const coverCandidate = path.join(COVERS_DIR, path.basename(safePath));
    if (pathname.startsWith("/covers/") && fs.existsSync(coverCandidate)) filePath = coverCandidate;
    else { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); return; }
  }

  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
  };
  res.writeHead(200, { "Content-Type": mimeMap[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    if (req.method === "GET" && pathname === "/api/cover-proxy") {
      const target = parsedUrl.searchParams.get("url");
      if (!target) { res.writeHead(400); return res.end("Missing url"); }
      const coverObj = await fetchCoverBuffer(normalizeUrl(target));
      if (!coverObj) { res.writeHead(404); return res.end("Cover not found"); }
      res.writeHead(200, {
        "Content-Type": coverObj.mime,
        "Content-Length": coverObj.buffer.length,
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      });
      return res.end(coverObj.buffer);
    }

    if (req.method === "POST" && pathname === "/api/preview") {
      const body = JSON.parse((await readBody(req)) || "{}");
      const preview = await fetchStoryPreview(body.url);
      return sendJson(res, 200, {
        url: preview.url, bookTitle: preview.bookTitle, author: preview.author,
        synopsisText: preview.synopsisText, coverUrl: preview.coverUrl,
        hasRealCover: preview.hasRealCover, totalChapters: preview.totalChapters,
        chapters: preview.chapters, logs: preview.logs,
      });
    }

    if (req.method === "POST" && pathname === "/api/jobs") {
      const body = JSON.parse((await readBody(req)) || "{}");
      const preview = await fetchStoryPreview(body.url);
      const selectedChapterIndices = Array.isArray(body.selectedChapterIndices) && body.selectedChapterIndices.length
        ? body.selectedChapterIndices.filter((n) => Number.isInteger(n) && n >= 0 && n < preview.chapters.length)
        : preview.chapters.map((_, i) => i);

      const jobId = crypto.randomUUID();
      const uploadedCover = parseDataUrlImage(body.coverDataUrl);

      const job = {
        id: jobId, url: preview.url,
        bookTitle: (body.title || preview.bookTitle).trim(),
        author: (body.author || preview.author).trim(),
        synopsisText: preview.synopsisText, hasRealCover: preview.hasRealCover,
        cover: uploadedCover || preview.cover || null,
        allChapters: preview.chapters, selectedChapterIndices,
        totalChapters: selectedChapterIndices.length, completedChapters: 0,
        fetchedChapters: new Array(selectedChapterIndices.length),
        status: "queued", message: "Đang xếp hàng...", epubReady: false,
        cancelRequested: false, passwordPrompt: null,
        logs: [...preview.logs, `[${nowTime()}] Khởi tạo job tải ${selectedChapterIndices.length} chương.`],
      };

      jobs.set(jobId, job);
      runJob(job).catch((err) => { job.status = "error"; job.message = err.message; });
      return sendJson(res, 200, { jobId });
    }

    const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)(?:\/(cancel|password|download))?$/);
    if (jobMatch) {
      const jobId = decodeURIComponent(jobMatch[1]);
      const action = jobMatch[2] || "";
      const job = jobs.get(jobId);
      if (!job) return sendJson(res, 404, { error: "Không tìm thấy job." });

      if (req.method === "GET" && !action) {
        return sendJson(res, 200, {
          jobId: job.id, bookTitle: job.bookTitle, author: job.author, hasRealCover: job.hasRealCover,
          status: job.status, message: job.message, totalChapters: job.totalChapters,
          completedChapters: job.completedChapters, epubReady: job.epubReady,
          passwordPrompt: job.passwordPrompt ? {
            chapterIndex: job.passwordPrompt.chapterIndex,
            chapterTitle: job.passwordPrompt.chapterTitle,
            error: job.passwordPrompt.error,
          } : null,
          logs: job.logs,
        });
      }

      if (req.method === "POST" && action === "cancel") { job.cancelRequested = true; return sendJson(res, 200, { ok: true }); }

      if (req.method === "POST" && action === "password") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const pw = String(body.password || "");
        if (!pw) return sendJson(res, 400, { accepted: false, message: "Vui lòng nhập mật khẩu." });
        job.status = "running"; job.cancelRequested = false;
        runJob(job, pw).catch((err) => { job.status = "error"; job.message = err.message; });
        return sendJson(res, 200, { accepted: true });
      }

      if (req.method === "POST" && action === "download") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const filename = sanitizeFileName(body.filename || `${job.bookTitle} - ${job.author}.epub`);
        const title = (body.title || job.bookTitle).trim();
        const author = (body.author || job.author).trim();
        const overrideCover = parseDataUrlImage(body.coverDataUrl);
        const coverToUse = overrideCover || job.cover || null;

        const epubBuffer = buildEpubBuffer({ title, author, synopsis: job.synopsisText, chapters: job.fetchedChapters.filter(Boolean), cover: coverToUse });
        res.writeHead(200, {
          "Content-Type": "application/epub+zip",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
          "Content-Length": epubBuffer.length,
          "Cache-Control": "no-store",
        });
        return res.end(epubBuffer);
      }
    }

    if (req.method === "GET") return serveStaticFile(req, res, pathname);
    res.writeHead(405); res.end("Method not allowed");
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || "Lỗi máy chủ." });
  }
});

server.listen(PORT, () => {
  console.log(`Tiệm Đóng Sách đang chạy tại http://localhost:${PORT}`);
});
