import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const portArgIndex = args.indexOf('--port');
const PORT = Number(
  process.env.PORT ||
    (portArgIndex >= 0 && args[portArgIndex + 1] ? args[portArgIndex + 1] : 4173)
);
const HOST = process.env.HOST || '127.0.0.1';
const OLLAMA_BASE = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const SHOULD_OPEN = args.includes('--open');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.traineddata': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function checkVendorFiles() {
  const has = (rel) => fs.existsSync(path.join(__dirname, 'vendor', rel));
  return {
    pdfjs: has('pdfjs/pdf.mjs') || has('pdfjs/pdf.min.js'),
    pdflib: has('pdf-lib/pdf-lib.min.js'),
    tesseract: has('tesseract/tesseract.min.js'),
  };
}

function readRequestBody(req, limitBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleOllamaProxy(req, res, subPath, customHostHeader) {
  const allowedPaths = new Set(['/api/tags', '/api/chat', '/api/generate', '/api/version']);
  if (!allowedPaths.has(subPath)) {
    sendJson(res, 404, { ok: false, error: `Disallowed Ollama endpoint: ${subPath}` });
    return;
  }

  let base = OLLAMA_BASE;
  if (customHostHeader) {
    try {
      const parsed = new URL(customHostHeader);
      if (
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
        (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      ) {
        base = parsed.origin;
      }
    } catch {
      // ignore invalid header and fall back to default
    }
  }

  const targetUrl = `${base}${subPath}`;
  try {
    const init = {
      method: req.method,
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(180000),
    };
    if (req.method === 'POST') {
      const body = await readRequestBody(req);
      init.body = body;
    }

    const upstream = await fetch(targetUrl, init);
    const text = await upstream.text();
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(text);
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      error: `Could not reach local Ollama at ${base}. Make sure Ollama is running (ollama serve).`,
      details: err instanceof Error ? err.message : String(err),
    });
  }
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().trim();
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function decodeHtmlEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&rsquo;|&#8217;/gi, '’')
    .replace(/&lsquo;|&#8216;/gi, '‘')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code >= 32 && code < 65535 ? String.fromCharCode(code) : '';
    });
}

function cleanInlineHtml(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\[edit\]/gi, '')
    .replace(/\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ADMIN_SKIP_RE = /^(?:references|external links|see also|further reading|notes|bibliography|citations|gallery|history|overview|criticism|controversies|format|eligibility|selection|registration|application|admit card|cut[\s\-]?off|results?|scoring|score|rank|exam centres?|test centers?|navigation|menu|privacy|cookie|footer|sign in|log in|contents|table of contents|about|contact|faq|frequently asked questions|testimonials|related articles|categories)$/i;

/* Preserves exact verbatim HTML nesting: h1/h2 -> Chapters, h3/h4/li -> exact Topics */
function parseHtmlToExactHierarchy(html, fallbackTitle = 'Syllabus') {
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ');

  const tokenRe = /<(h[1-4]|li|dt|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const chapters = [];
  let current = null;
  let lastSub = null;
  let m;

  while ((m = tokenRe.exec(cleaned)) !== null) {
    const tag = m[1].toLowerCase();
    const text = cleanInlineHtml(m[2]);
    if (!text || text.length < 2 || text.length > 220) continue;
    if (ADMIN_SKIP_RE.test(text)) {
      if (tag === 'h1' || tag === 'h2') { current = null; lastSub = null; }
      continue;
    }

    if (tag === 'h1' || tag === 'h2') {
      current = { title: text, source: 'web-exact', topics: [] };
      chapters.push(current);
      lastSub = null;
    } else if (tag === 'h3' || tag === 'h4' || tag === 'dt') {
      if (!current) {
        current = { title: fallbackTitle, source: 'web-exact', topics: [] };
        chapters.push(current);
      }
      if (!current.topics.some((t) => t.title.toLowerCase() === text.toLowerCase())) {
        current.topics.push({ title: text, source: 'web-exact' });
      }
      lastSub = text;
    } else if (tag === 'li') {
      if (text.length > 180) continue;
      if (!current) {
        current = { title: fallbackTitle, source: 'web-exact', topics: [] };
        chapters.push(current);
      }
      // Keep exact verbatim list item (don't rewrite or truncate)
      if (!current.topics.some((t) => t.title.toLowerCase() === text.toLowerCase())) {
        current.topics.push({ title: text, source: 'web-exact' });
      }
      void lastSub;
    }
  }

  // Filter out empty trailing boilerplate chapters if other populated chapters exist
  const populated = chapters.filter((c) => c.topics.length > 0);
  return populated.length ? populated : chapters;
}

function stripHtmlToLines(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<\/?(?:h[1-6]|li|p|div|tr|br|section|article|dt|dd)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 2 && l.length <= 240);
}

function formatExactOutline(chapters = []) {
  return (chapters || [])
    .map((c) => `${c.title}\n${(c.topics || []).map((t) => `  - ${t.title}`).join('\n')}`)
    .join('\n\n');
}

const WIKI_HEADERS = { 'User-Agent': 'StudyDesk/1.0 (local study tool; https://github.com)' };

async function fetchWikipediaExactPage(pageid, title) {
  // Fetch TOC sections first (tiny & fast!)
  const parseUrl = `https://en.wikipedia.org/w/api.php?action=parse&pageid=${pageid}&prop=sections|displaytitle&format=json`;
  const pResp = await fetch(parseUrl, {
    headers: WIKI_HEADERS,
    signal: AbortSignal.timeout(10000),
  });
  if (!pResp.ok) throw new Error(`Section fetch HTTP ${pResp.status}`);
  const pJson = await pResp.json();
  const sections = Array.isArray(pJson?.parse?.sections) ? pJson.parse.sections : [];

  // Prefer dedicated Syllabus / Curriculum / Subjects / Topics section HTML when present!
  const syllabusSec = sections.find((s) =>
    /\b(?:syllabus|curriculum|exam\s+pattern|subjects?\s*(?:and|&)?\s*topics?|course\s+outline|paper\s+structure|modules?|chapters?)\b/i.test(String(s.line || ''))
  );

  let chapters = [];
  if (syllabusSec) {
    const secIdx = Number(syllabusSec.index);
    const secResp = await fetch(
      `https://en.wikipedia.org/w/api.php?action=parse&pageid=${pageid}&section=${secIdx}&prop=text&format=json`,
      { headers: WIKI_HEADERS, signal: AbortSignal.timeout(10000) }
    );
    if (secResp.ok) {
      const secJson = await secResp.json();
      const secHtml = secJson?.parse?.text?.['*'] || '';
      if (secHtml) chapters = parseHtmlToExactHierarchy(secHtml, title);
    }
  }

  // Exact verbatim TOC hierarchy (filtered strictly of admin headings) — fast & works on any "Outline of ..." page!
  if (!chapters.length || (chapters.length === 1 && !chapters[0].topics.length)) {
    const tocChapters = [];
    let cur = null;
    for (const s of sections) {
      const line = cleanInlineHtml(s.line || '');
      const lvl = Number(s.toclevel || 1);
      if (!line || ADMIN_SKIP_RE.test(line)) continue;
      if (lvl === 1) {
        cur = { title: line, source: 'web-exact', topics: [] };
        tocChapters.push(cur);
      } else {
        if (!cur) { cur = { title, source: 'web-exact', topics: [] }; tocChapters.push(cur); }
        cur.topics.push({ title: line, source: 'web-exact' });
      }
    }
    if (tocChapters.length) chapters = tocChapters;
  }

  return {
    title,
    url: `https://en.wikipedia.org/?curid=${pageid}`,
    matchedSyllabusSection: syllabusSec ? cleanInlineHtml(syllabusSec.line) : '',
    chapters,
    outlineText: formatExactOutline(chapters),
  };
}

async function handleSyllabusSearch(res, query, requestedPageId = '') {
  const q = String(query || '').trim();
  if (!requestedPageId && q.length < 2) {
    sendJson(res, 400, { ok: false, error: 'Provide a subject or exam name (min 2 characters).' });
    return;
  }

  try {
    if (requestedPageId) {
      const exact = await fetchWikipediaExactPage(requestedPageId, q || 'Syllabus');
      sendJson(res, 200, { ok: true, source: 'wikipedia', ...exact, alternatives: [] });
      return;
    }

    // Targeted searches without burst throttling: "Outline of <q>" first, then "<q> syllabus" if needed
    const queries = [`Outline of ${q}`, `${q} syllabus`, q];
    const seenIds = new Set();
    const hits = [];
    for (const sq of queries) {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(sq)}&srlimit=3&format=json`;
      const srResp = await fetch(searchUrl, {
        headers: WIKI_HEADERS,
        signal: AbortSignal.timeout(8000),
      });
      if (!srResp.ok) throw new Error(`Search HTTP ${srResp.status}`);
      const srJson = await srResp.json();
      for (const h of srJson?.query?.search || []) {
        if (seenIds.has(h.pageid)) continue;
        seenIds.add(h.pageid);
        hits.push(h);
      }
      // Stop early once we have an exact "Outline of ..." or "syllabus" hit!
      if (hits.some((h) => /^outline of /i.test(h.title) || /syllabus/i.test(h.title))) break;
    }

    if (!hits.length) {
      sendJson(res, 404, { ok: false, error: `No web syllabus found for "${q}". Paste an exact official syllabus URL or text.` });
      return;
    }

    // Prefer "Outline of ..." or titles matching the subject closely
    const qLow = q.toLowerCase();
    hits.sort((a, b) => {
      const score = (h) => {
        const t = String(h.title || '').toLowerCase();
        let s = 0;
        if (t.startsWith('outline of ') && t.includes(qLow.split(' ')[0])) s += 10;
        if (t.includes('syllabus') || t.includes('curriculum')) s += 8;
        if (t === qLow) s += 6;
        if (qLow.split(/\s+/).every((w) => w.length < 3 || t.includes(w))) s += 4;
        return s;
      };
      return score(b) - score(a);
    });

    const best = hits[0];
    const exact = await fetchWikipediaExactPage(best.pageid, best.title);

    sendJson(res, 200, {
      ok: true,
      source: 'wikipedia',
      ...exact,
      alternatives: hits.slice(1, 5).map((h) => ({ title: h.title, pageid: h.pageid })),
    });
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      error: 'Could not reach internet syllabus search. You can still load a direct URL, paste exact syllabus text, or use built-in Official Syllabi.',
      details: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleSyllabusUrl(res, rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid URL. Enter a full https:// syllabus URL.' });
    return;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    sendJson(res, 400, { ok: false, error: 'Only http:// and https:// syllabus URLs are allowed.' });
    return;
  }
  if (isPrivateHost(parsed.hostname)) {
    sendJson(res, 403, { ok: false, error: 'Private/local addresses are blocked.' });
    return;
  }
  try {
    const resp = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'StudyDesk-Local/1.0', Accept: 'text/html,text/plain;q=0.9' },
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const rawText = (await resp.text()).slice(0, 900000);
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch ? cleanInlineHtml(titleMatch[1]) : (parsed.hostname + parsed.pathname.slice(0, 48));
    const chapters = ct.includes('html')
      ? parseHtmlToExactHierarchy(rawText, pageTitle)
      : [];
    const lines = ct.includes('html')
      ? stripHtmlToLines(rawText)
      : rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    sendJson(res, 200, {
      ok: true,
      source: 'url',
      title: pageTitle,
      url: parsed.toString(),
      chapters,
      outlineText: chapters.length ? formatExactOutline(chapters) : lines.join('\n'),
    });
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      error: `Could not fetch syllabus URL (${err instanceof Error ? err.message : String(err)}). Try pasting the exact syllabus text directly.`,
    });
  }
}

function safeResolve(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  const normalized = path.posix.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '');
  let rel = normalized.replace(/^\/+/, '');
  if (!rel || rel === '.') rel = 'index.html';

  const resolved = path.resolve(__dirname, rel);
  const rootWithSep = __dirname.endsWith(path.sep) ? __dirname : __dirname + path.sep;
  if (resolved !== __dirname && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const pathname = reqUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Ollama-Host',
    });
    res.end();
    return;
  }

  if (pathname === '/api/health') {
    let ollamaReachable = false;
    try {
      const probe = await fetch(`${OLLAMA_BASE}/api/version`, { signal: AbortSignal.timeout(1200) });
      ollamaReachable = probe.ok;
    } catch {
      ollamaReachable = false;
    }
    sendJson(res, 200, {
      ok: true,
      localServer: true,
      app: 'StudyDesk',
      version: '1.0.0',
      ollamaHost: OLLAMA_BASE,
      ollamaReachable,
      vendor: checkVendorFiles(),
    });
    return;
  }

  if (pathname.startsWith('/api/ollama/')) {
    const suffix = pathname.slice('/api/ollama'.length);
    await handleOllamaProxy(req, res, `/api${suffix}`, req.headers['x-ollama-host']);
    return;
  }

  if (pathname === '/api/syllabus' && req.method === 'GET') {
    await handleSyllabusSearch(res, reqUrl.searchParams.get('q') || '', reqUrl.searchParams.get('pageid') || '');
    return;
  }

  if (pathname === '/api/syllabus-url' && req.method === 'GET') {
    await handleSyllabusUrl(res, reqUrl.searchParams.get('url') || '');
    return;
  }

  let filePath = safeResolve(pathname);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (!err && stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        if (!path.extname(pathname)) {
          // SPA fallback
          const indexPath = path.join(__dirname, 'index.html');
          fs.readFile(indexPath, (idxErr, idxData) => {
            if (idxErr) {
              res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
              res.end('Not Found');
              return;
            }
            res.writeHead(200, {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-cache',
            });
            res.end(idxData);
          });
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const isCode = ext === '.html' || ext === '.css' || ext === '.js' || ext === '.mjs';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': isCode ? 'no-store' : ext === '.wasm' || ext === '.traineddata' ? 'public, max-age=86400' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  });
});

function openBrowser(url) {
  const platform = process.platform;
  const cmd =
    platform === 'win32'
      ? `start "" "${url}"`
      : platform === 'darwin'
      ? `open "${url}"`
      : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\n[StudyDesk] Port ${PORT} is already in use.`);
    console.error(`Try: node server.mjs --port ${PORT + 1}\n`);
    process.exit(1);
  }
  console.error('[StudyDesk] Server error:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log('');
  console.log('  ================================================');
  console.log('   StudyDesk Local Server');
  console.log('  ================================================');
  console.log(`   App URL      : ${url}`);
  console.log(`   Ollama Proxy : ${url}/api/ollama -> ${OLLAMA_BASE}`);
  console.log('   Privacy      : Local-only (files stay on disk/IndexedDB)');
  console.log('   Press Ctrl+C to stop.');
  console.log('  ================================================');
  console.log('');
  if (SHOULD_OPEN) {
    openBrowser(url);
  }
});
