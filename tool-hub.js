/* ==========================================================================
   StudyDesk — Additional Local Tools Catalog (tool-hub.js)
   12 fast, privacy-first browser utilities with categories, search & favorites
   ========================================================================== */

import { db, escapeHtml, formatBytes, downloadBlob } from './engine.js';

export const HUB_CATEGORIES = ['All', 'Favorites', 'Text', 'Data', 'Image', 'Design', 'Converters'];

export const HUB_TOOLS = [
  { id: 'text-counter', name: 'Text Counter & Analyzer', cat: 'Text', desc: 'Words, characters, sentences, paragraphs, reading time & top keywords.' },
  { id: 'text-cleaner', name: 'Text Cleaner', cat: 'Text', desc: 'Trim lines, collapse spaces, strip HTML tags, fix quotes & remove blanks.' },
  { id: 'dedupe-lines', name: 'Duplicate Line Remover', cat: 'Text', desc: 'Deduplicate lists case-sensitively or insensitively with live stats.' },
  { id: 'sort-case', name: 'Line Sorter & Case Converter', cat: 'Text', desc: 'Sort A-Z, Z-A, by length, numeric, shuffle & convert text casing.' },
  { id: 'json-tool', name: 'JSON Formatter & Minifier', cat: 'Data', desc: 'Prettify, validate, sort keys, or minify JSON locally with error checks.' },
  { id: 'csv-tool', name: 'CSV Analyzer & Cleaner', cat: 'Data', desc: 'Detect delimiter, trim cells, drop empty/duplicate rows & convert to JSON.' },
  { id: 'img-convert', name: 'Image Converter & Resizer', cat: 'Image', desc: 'Convert PNG/JPEG/WebP, resize dimensions, adjust quality & inspect savings.' },
  { id: 'img-crop', name: 'Image Cropper & Rotator', cat: 'Image', desc: 'Rotate 90° steps, flip horizontally/vertically & crop to exact percentage.' },
  { id: 'color-palette', name: 'Color Palette Generator', cat: 'Design', desc: 'Build analogous, complementary, triadic & shade ramps with CSS export.' },
  { id: 'gradient-gen', name: 'CSS Gradient Generator', cat: 'Design', desc: 'Craft linear, radial, or conic gradients with angle and color stops.' },
  { id: 'contrast-check', name: 'WCAG Contrast Checker', cat: 'Design', desc: 'Check AA/AAA contrast ratios with live preview and accessible tuning.' },
  { id: 'unit-convert', name: 'Unit Converter', cat: 'Converters', desc: 'Length, mass, temperature, area, volume, data size, speed & time.' },
];

let hubState = {
  search: '',
  category: 'All',
  activeId: null,
  favorites: [],
};

export async function renderToolHubView(container, ctx) {
  hubState.favorites = (await db.getSetting('favoriteHubTools', [])) || [];
  const draw = () => {
    if (hubState.activeId) {
      const tool = HUB_TOOLS.find((t) => t.id === hubState.activeId);
      if (tool) return renderHubWorkspace(container, tool, ctx, () => { hubState.activeId = null; draw(); });
    }
    renderHubCatalog(container, draw);
  };
  draw();
}

function renderHubCatalog(container, redraw) {
  const q = hubState.search.trim().toLowerCase();
  const list = HUB_TOOLS.filter((t) => {
    const okCat = hubState.category === 'All' ? true : hubState.category === 'Favorites' ? hubState.favorites.includes(t.id) : t.cat === hubState.category;
    const okQ = !q || t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.cat.toLowerCase().includes(q);
    return okCat && okQ;
  });

  container.innerHTML = `
    <div class="hero">
      <div>
        <span class="badge badge-accent">Offline-Ready Browser Utilities</span>
        <h2>Tools Catalog</h2>
        <p>Fast everyday utilities for cleaning OCR text, formatting JSON/CSV, editing images, designing palettes, checking WCAG contrast, and converting units.</p>
      </div>
      <div class="hero-stats-pill">
        <div><div class="text-xs text-muted fw-600">Utilities</div><div class="kpi-value" style="font-size:26px">${HUB_TOOLS.length}</div></div>
        <div class="divider"></div>
        <div><div class="text-xs text-muted fw-600">Favorites</div><div class="kpi-value" style="font-size:22px">${hubState.favorites.length}</div></div>
      </div>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        ${HUB_CATEGORIES.map((c) => `<button class="pill ${hubState.category === c ? 'active' : ''}" data-hcat="${c}">${c}</button>`).join('')}
      </div>
      <input class="input" id="hubSearch" type="search" style="max-width:260px" placeholder="Search utilities..." value="${escapeHtml(hubState.search)}" />
    </div>

    <div class="grid grid-auto">
      ${
        list.length
          ? list
              .map(
                (t) => `
          <div class="card card-hover tool-card" data-hub="${t.id}" role="button" tabindex="0">
            <div class="tool-card-top">
              <div class="tool-icon" style="font-weight:800;font-size:13px">${escapeHtml(t.cat.slice(0, 2).toUpperCase())}</div>
              <button class="fav-btn ${hubState.favorites.includes(t.id) ? 'active' : ''}" data-hfav="${t.id}" aria-label="Favorite">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="${hubState.favorites.includes(t.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              </button>
            </div>
            <div><h3>${escapeHtml(t.name)}</h3><p>${escapeHtml(t.desc)}</p></div>
            <div class="row-between"><span class="badge">${escapeHtml(t.cat)}</span><span class="text-xs fw-600" style="color:var(--accent-text)">Open →</span></div>
          </div>`
              )
              .join('')
          : `<div class="empty-state" style="grid-column:1/-1"><h3>No utilities matched</h3><p>Try a different search or filter.</p></div>`
      }
    </div>
  `;

  container.querySelector('#hubSearch').addEventListener('input', (e) => {
    hubState.search = e.target.value;
    redraw();
    const inp = container.querySelector('#hubSearch');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  });
  container.querySelectorAll('[data-hcat]').forEach((b) => b.addEventListener('click', () => { hubState.category = b.dataset.hcat; redraw(); }));
  container.querySelectorAll('[data-hfav]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const id = b.dataset.hfav;
    hubState.favorites = hubState.favorites.includes(id) ? hubState.favorites.filter((x) => x !== id) : [...hubState.favorites, id];
    await db.setSetting('favoriteHubTools', hubState.favorites);
    redraw();
  }));
  container.querySelectorAll('[data-hub]').forEach((c) => {
    const go = () => { hubState.activeId = c.dataset.hub; redraw(); };
    c.addEventListener('click', go);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
}

function renderHubWorkspace(container, tool, ctx, onBack) {
  container.innerHTML = `
    <div class="tool-workspace">
      <div class="tool-workspace-head">
        <div class="row-wrap" style="gap:12px">
          <button class="btn btn-sm" id="hubBackBtn">← All Utilities</button>
          <div><h2 style="margin:0;font-size:19px;font-weight:780">${escapeHtml(tool.name)}</h2><p class="text-sm text-muted" style="margin:0">${escapeHtml(tool.desc)}</p></div>
        </div>
        <span class="badge badge-accent">${escapeHtml(tool.cat)}</span>
      </div>
      <div class="card" id="hubBody"></div>
    </div>`;
  container.querySelector('#hubBackBtn').addEventListener('click', onBack);
  mountHubTool(tool.id, container.querySelector('#hubBody'), ctx.toast);
}

/* Color math helpers */
function hexToHsl(hex) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      default: h = ((r - g) / d + 4) / 6;
    }
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const col = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * col).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function relLuminance(hex) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const vals = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
}

function mountHubTool(id, root, toast) {
  if (id === 'text-counter') {
    root.innerHTML = `
      <textarea class="textarea" id="tcIn" style="min-height:190px" placeholder="Paste text to analyze..."></textarea>
      <div class="grid grid-4 mt-2" id="tcStats"></div>
      <div class="mt-2"><div class="field-label mb-1">Top Keywords</div><div class="row-wrap" id="tcKw"></div></div>`;
    const update = () => {
      const t = root.querySelector('#tcIn').value;
      const words = t.trim() ? t.trim().split(/\s+/) : [];
      const chars = t.length;
      const noSp = t.replace(/\s/g, '').length;
      const sents = t.trim() ? t.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
      const paras = t.trim() ? t.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
      const lines = t ? t.split(/\r?\n/).length : 0;
      const readMin = words.length ? `${Math.max(1, Math.ceil(words.length / 220))} min` : '0 min';
      root.querySelector('#tcStats').innerHTML = [
        ['Words', words.length], ['Characters', chars], ['No Spaces', noSp], ['Sentences', sents],
        ['Paragraphs', paras], ['Lines', lines], ['Reading Time', readMin], ['Speaking Time', words.length ? `${Math.max(1, Math.ceil(words.length / 135))} min` : '0 min'],
      ].map(([k, v]) => `<div class="card" style="padding:13px 15px"><div class="text-xs text-muted fw-600">${k}</div><div class="kpi-value" style="font-size:22px">${v}</div></div>`).join('');
      const freq = {};
      words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter((w) => w.length > 3).forEach((w) => { freq[w] = (freq[w] || 0) + 1; });
      const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 10);
      root.querySelector('#tcKw').innerHTML = top.length ? top.map(([w, c]) => `<span class="badge badge-accent">${escapeHtml(w)} · ${c}</span>`).join('') : '<span class="text-xs text-muted">Start typing to see keywords.</span>';
    };
    root.querySelector('#tcIn').addEventListener('input', update);
    update();
    return;
  }

  if (id === 'text-cleaner') {
    root.innerHTML = `
      <div class="grid grid-2">
        <textarea class="textarea" id="clIn" style="min-height:220px" placeholder="Paste messy OCR or copied PDF text here..."></textarea>
        <textarea class="textarea" id="clOut" style="min-height:220px" readonly placeholder="Cleaned output..."></textarea>
      </div>
      <div class="row-wrap mt-2">
        <label class="checkbox-row"><input type="checkbox" id="clTrim" checked /> Trim lines</label>
        <label class="checkbox-row"><input type="checkbox" id="clSpaces" checked /> Collapse spaces</label>
        <label class="checkbox-row"><input type="checkbox" id="clBlank" checked /> Remove blank lines</label>
        <label class="checkbox-row"><input type="checkbox" id="clHtml" /> Strip HTML</label>
        <label class="checkbox-row"><input type="checkbox" id="clQuotes" checked /> Normalize quotes</label>
        <label class="checkbox-row"><input type="checkbox" id="clNums" /> Remove digits</label>
      </div>
      <div class="row-between mt-2"><span class="text-xs text-muted" id="clMeta"></span><div class="row-wrap"><button class="btn btn-sm" id="clCopy">Copy Output</button><button class="btn btn-primary btn-sm" id="clRun">Clean Text</button></div></div>`;
    const run = () => {
      let s = root.querySelector('#clIn').value;
      const before = s.length;
      if (root.querySelector('#clHtml').checked) s = s.replace(/<[^>]+>/g, '');
      if (root.querySelector('#clQuotes').checked) s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
      if (root.querySelector('#clNums').checked) s = s.replace(/\d+/g, '');
      let lines = s.replace(/\r\n/g, '\n').split('\n');
      if (root.querySelector('#clTrim').checked) lines = lines.map((l) => l.trim());
      if (root.querySelector('#clSpaces').checked) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
      if (root.querySelector('#clBlank').checked) lines = lines.filter((l) => l.length > 0);
      const out = lines.join('\n');
      root.querySelector('#clOut').value = out;
      root.querySelector('#clMeta').textContent = `${before} → ${out.length} characters`;
    };
    root.querySelector('#clRun').addEventListener('click', run);
    root.querySelector('#clIn').addEventListener('input', run);
    root.querySelector('#clCopy').addEventListener('click', () => { navigator.clipboard.writeText(root.querySelector('#clOut').value); toast('Copied cleaned text.', 'ok'); });
    return;
  }

  if (id === 'dedupe-lines') {
    root.innerHTML = `
      <div class="grid grid-2">
        <textarea class="textarea mono" id="ddIn" style="min-height:220px" placeholder="Paste one item per line..."></textarea>
        <textarea class="textarea mono" id="ddOut" style="min-height:220px" readonly placeholder="Unique lines..."></textarea>
      </div>
      <div class="row-between mt-2">
        <div class="row-wrap">
          <label class="checkbox-row"><input type="checkbox" id="ddCase" /> Case-sensitive</label>
          <label class="checkbox-row"><input type="checkbox" id="ddTrim" checked /> Trim whitespace</label>
          <label class="checkbox-row"><input type="checkbox" id="ddSort" /> Sort A–Z</label>
        </div>
        <div class="row-wrap"><span class="badge badge-accent" id="ddMeta">0 removed</span><button class="btn btn-sm btn-soft" id="ddCopy">Copy</button></div>
      </div>`;
    const run = () => {
      const cs = root.querySelector('#ddCase').checked;
      const tr = root.querySelector('#ddTrim').checked;
      const sr = root.querySelector('#ddSort').checked;
      const lines = root.querySelector('#ddIn').value.replace(/\r\n/g, '\n').split('\n');
      const seen = new Set();
      const out = [];
      let removed = 0;
      for (let l of lines) {
        if (tr) l = l.trim();
        if (!l) continue;
        const key = cs ? l : l.toLowerCase();
        if (seen.has(key)) removed++;
        else { seen.add(key); out.push(l); }
      }
      if (sr) out.sort((a, b) => a.localeCompare(b));
      root.querySelector('#ddOut').value = out.join('\n');
      root.querySelector('#ddMeta').textContent = `${removed} duplicate(s) removed · ${out.length} unique`;
    };
    ['#ddIn', '#ddCase', '#ddTrim', '#ddSort'].forEach((s) => root.querySelector(s).addEventListener('input', run));
    root.querySelector('#ddCopy').addEventListener('click', () => { navigator.clipboard.writeText(root.querySelector('#ddOut').value); toast('Copied unique lines.', 'ok'); });
    return;
  }

  if (id === 'sort-case') {
    root.innerHTML = `
      <textarea class="textarea mono" id="scIn" style="min-height:200px" placeholder="Enter lines or text to sort or convert..."></textarea>
      <div class="row-wrap mt-2">
        <button class="btn btn-sm" data-sc="az">Sort A–Z</button>
        <button class="btn btn-sm" data-sc="za">Sort Z–A</button>
        <button class="btn btn-sm" data-sc="len">Sort by Length</button>
        <button class="btn btn-sm" data-sc="num">Sort Numeric</button>
        <button class="btn btn-sm" data-sc="rev">Reverse Lines</button>
        <button class="btn btn-sm" data-sc="shuf">Shuffle</button>
      </div>
      <div class="row-wrap mt-1">
        <button class="btn btn-sm btn-soft" data-sc="upper">UPPERCASE</button>
        <button class="btn btn-sm btn-soft" data-sc="lower">lowercase</button>
        <button class="btn btn-sm btn-soft" data-sc="title">Title Case</button>
        <button class="btn btn-sm btn-soft" data-sc="sent">Sentence case</button>
        <button class="btn btn-sm btn-soft" data-sc="camel">camelCase</button>
        <button class="btn btn-sm btn-soft" data-sc="snake">snake_case</button>
        <button class="btn btn-sm btn-soft" data-sc="kebab">kebab-case</button>
        <button class="btn btn-sm" id="scCopy">Copy</button>
      </div>`;
    const area = root.querySelector('#scIn');
    root.querySelectorAll('[data-sc]').forEach((b) => b.addEventListener('click', () => {
      const act = b.dataset.sc;
      const lines = area.value.replace(/\r\n/g, '\n').split('\n');
      const wordsOf = (s) => s.toLowerCase().match(/[a-z0-9]+/g) || [];
      if (act === 'az') area.value = lines.sort((a, b) => a.localeCompare(b)).join('\n');
      if (act === 'za') area.value = lines.sort((a, b) => b.localeCompare(a)).join('\n');
      if (act === 'len') area.value = lines.sort((a, b) => a.length - b.length).join('\n');
      if (act === 'num') area.value = lines.sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)).join('\n');
      if (act === 'rev') area.value = lines.reverse().join('\n');
      if (act === 'shuf') {
        for (let i = lines.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lines[i], lines[j]] = [lines[j], lines[i]]; }
        area.value = lines.join('\n');
      }
      if (act === 'upper') area.value = area.value.toUpperCase();
      if (act === 'lower') area.value = area.value.toLowerCase();
      if (act === 'title') area.value = area.value.replace(/\b\w/g, (c) => c.toUpperCase());
      if (act === 'sent') area.value = area.value.toLowerCase().replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase());
      if (act === 'camel') area.value = lines.map((l) => { const w = wordsOf(l); return w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join(''); }).join('\n');
      if (act === 'snake') area.value = lines.map((l) => wordsOf(l).join('_')).join('\n');
      if (act === 'kebab') area.value = lines.map((l) => wordsOf(l).join('-')).join('\n');
    }));
    root.querySelector('#scCopy').addEventListener('click', () => { navigator.clipboard.writeText(area.value); toast('Copied!', 'ok'); });
    return;
  }

  if (id === 'json-tool') {
    root.innerHTML = `
      <div class="row-between mb-2">
        <div class="row-wrap">
          <button class="btn btn-primary btn-sm" id="jsFmt">Format (2 spaces)</button>
          <button class="btn btn-sm" id="jsFmt4">Format (4)</button>
          <button class="btn btn-sm" id="jsMin">Minify</button>
          <button class="btn btn-sm" id="jsSort">Sort Keys</button>
        </div>
        <div class="row-wrap"><span class="badge" id="jsStatus">Ready</span><button class="btn btn-sm" id="jsCopy">Copy</button></div>
      </div>
      <textarea class="textarea mono" id="jsIn" style="min-height:280px" placeholder='{"exam":"GATE","topics":["DP","Graphs"]}'></textarea>`;
    const inp = root.querySelector('#jsIn');
    const st = root.querySelector('#jsStatus');
    const sortObj = (v) => Array.isArray(v) ? v.map(sortObj) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((a, k) => { a[k] = sortObj(v[k]); return a; }, {}) : v;
    const run = (fn) => {
      try {
        const parsed = JSON.parse(inp.value);
        inp.value = fn(parsed);
        st.className = 'badge badge-ok';
        st.textContent = `Valid JSON · ${formatBytes(inp.value.length)}`;
      } catch (err) {
        st.className = 'badge badge-bad';
        st.textContent = err.message;
      }
    };
    root.querySelector('#jsFmt').addEventListener('click', () => run((o) => JSON.stringify(o, null, 2)));
    root.querySelector('#jsFmt4').addEventListener('click', () => run((o) => JSON.stringify(o, null, 4)));
    root.querySelector('#jsMin').addEventListener('click', () => run((o) => JSON.stringify(o)));
    root.querySelector('#jsSort').addEventListener('click', () => run((o) => JSON.stringify(sortObj(o), null, 2)));
    root.querySelector('#jsCopy').addEventListener('click', () => { navigator.clipboard.writeText(inp.value); toast('JSON copied!', 'ok'); });
    return;
  }

  if (id === 'csv-tool') {
    let cleanRows = [];
    root.innerHTML = `
      <textarea class="textarea mono" id="csvIn" style="min-height:140px" placeholder="Topic,Score,Status\nDP,85,Good\nDeadlocks,55,Weak\nDP,85,Good"></textarea>
      <div class="row-between mt-2 mb-2">
        <div class="row-wrap">
          <label class="checkbox-row"><input type="checkbox" id="csvDedupe" checked /> Remove duplicate rows</label>
          <label class="checkbox-row"><input type="checkbox" id="csvTrim" checked /> Trim cells</label>
        </div>
        <div class="row-wrap">
          <button class="btn btn-primary btn-sm" id="csvRun">Analyze CSV</button>
          <button class="btn btn-sm" id="csvDlCsv" disabled>Download CSV</button>
          <button class="btn btn-sm btn-soft" id="csvDlJson" disabled>Download JSON</button>
        </div>
      </div>
      <div id="csvMeta" class="row-wrap mb-1"></div>
      <div class="table-wrap" id="csvTbl"></div>`;
    const parseLine = (line, d) => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === d && !q) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    };
    root.querySelector('#csvRun').addEventListener('click', () => {
      const raw = root.querySelector('#csvIn').value.trim();
      if (!raw) return;
      const lines = raw.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
      const first = lines[0];
      const delim = (first.split(';').length > first.split(',').length) ? ';' : (first.split('\t').length > first.split(',').length ? '\t' : ',');
      const trim = root.querySelector('#csvTrim').checked;
      const dedupe = root.querySelector('#csvDedupe').checked;
      const seen = new Set();
      let dupes = 0;
      cleanRows = [];
      lines.forEach((l, idx) => {
        let cells = parseLine(l, delim);
        if (trim) cells = cells.map((c) => c.trim());
        const key = cells.join('\u0000');
        if (idx > 0 && dedupe && seen.has(key)) { dupes++; return; }
        seen.add(key);
        cleanRows.push(cells);
      });
      const headers = cleanRows[0] || [];
      const bodyRows = cleanRows.slice(1);
      root.querySelector('#csvMeta').innerHTML = `<span class="badge badge-accent">Delimiter: ${delim === '\t' ? 'TAB' : delim}</span><span class="badge">${headers.length} columns</span><span class="badge">${bodyRows.length} data rows</span><span class="badge badge-ok">${dupes} duplicate(s) dropped</span>`;
      root.querySelector('#csvTbl').innerHTML = `<table class="table"><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows.slice(0, 50).map((r) => `<tr>${headers.map((_, i) => `<td>${escapeHtml(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      root.querySelector('#csvDlCsv').disabled = false;
      root.querySelector('#csvDlJson').disabled = false;
    });
    root.querySelector('#csvDlCsv').addEventListener('click', () => {
      const txt = cleanRows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      downloadBlob(new Blob([txt], { type: 'text/csv' }), 'cleaned.csv');
    });
    root.querySelector('#csvDlJson').addEventListener('click', () => {
      const [h, ...rows] = cleanRows;
      const json = rows.map((r) => h.reduce((a, k, i) => { a[k] = r[i] ?? ''; return a; }, {}));
      downloadBlob(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }), 'cleaned.json');
    });
    return;
  }

  if (id === 'img-convert') {
    let img = null, origSize = 0, origName = 'image';
    root.innerHTML = `
      <input type="file" id="icFile" accept="image/*" class="input mb-2" />
      <div class="grid grid-4 mb-2">
        <div class="field"><label>Format</label><select class="select" id="icFmt"><option value="image/webp">WebP</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option></select></div>
        <div class="field"><label>Width (px)</label><input class="input" id="icW" type="number" min="16" /></div>
        <div class="field"><label>Height (px)</label><input class="input" id="icH" type="number" min="16" /></div>
        <div class="field"><label>Quality: <strong id="icQv">85%</strong></label><input type="range" class="range" id="icQ" min="20" max="100" value="85" /></div>
      </div>
      <div class="row-between mb-2">
        <label class="checkbox-row"><input type="checkbox" id="icLock" checked /> Lock aspect ratio</label>
        <div class="row-wrap"><span class="text-xs text-muted" id="icMeta"></span><button class="btn btn-primary btn-sm" id="icDl" disabled>Convert & Download</button></div>
      </div>
      <div class="canvas-stage"><canvas id="icCan"></canvas></div>`;
    const can = root.querySelector('#icCan');
    const draw = () => {
      if (!img) return;
      const w = Math.max(16, parseInt(root.querySelector('#icW').value, 10) || img.width);
      const h = Math.max(16, parseInt(root.querySelector('#icH').value, 10) || img.height);
      can.width = w; can.height = h;
      can.getContext('2d').drawImage(img, 0, 0, w, h);
    };
    root.querySelector('#icFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      origSize = f.size; origName = f.name.replace(/\.[^.]+$/, '');
      img = await createImageBitmap(f);
      root.querySelector('#icW').value = img.width;
      root.querySelector('#icH').value = img.height;
      root.querySelector('#icMeta').textContent = `Original: ${img.width}×${img.height} · ${formatBytes(origSize)}`;
      root.querySelector('#icDl').disabled = false;
      draw();
    });
    root.querySelector('#icW').addEventListener('input', () => {
      if (img && root.querySelector('#icLock').checked) root.querySelector('#icH').value = Math.round((Number(root.querySelector('#icW').value) || img.width) * (img.height / img.width));
      draw();
    });
    root.querySelector('#icH').addEventListener('input', () => {
      if (img && root.querySelector('#icLock').checked) root.querySelector('#icW').value = Math.round((Number(root.querySelector('#icH').value) || img.height) * (img.width / img.height));
      draw();
    });
    root.querySelector('#icQ').addEventListener('input', (e) => { root.querySelector('#icQv').textContent = `${e.target.value}%`; });
    root.querySelector('#icDl').addEventListener('click', () => {
      const fmt = root.querySelector('#icFmt').value;
      const ext = fmt.split('/')[1];
      const q = Number(root.querySelector('#icQ').value) / 100;
      can.toBlob((blob) => {
        root.querySelector('#icMeta').textContent = `${formatBytes(origSize)} → ${formatBytes(blob.size)}`;
        downloadBlob(blob, `${origName}.${ext}`);
      }, fmt, q);
    });
    return;
  }

  if (id === 'img-crop') {
    let img = null, rot = 0, flipH = 1, flipV = 1, name = 'cropped';
    root.innerHTML = `
      <input type="file" id="irFile" accept="image/*" class="input mb-2" />
      <div class="grid grid-4 mb-2">
        <div class="field"><label>Left Crop %</label><input type="range" class="range" id="irL" min="0" max="40" value="0" /></div>
        <div class="field"><label>Right Crop %</label><input type="range" class="range" id="irR" min="0" max="40" value="0" /></div>
        <div class="field"><label>Top Crop %</label><input type="range" class="range" id="irT" min="0" max="40" value="0" /></div>
        <div class="field"><label>Bottom Crop %</label><input type="range" class="range" id="irB" min="0" max="40" value="0" /></div>
      </div>
      <div class="row-between mb-2">
        <div class="row-wrap">
          <button class="btn btn-sm" id="irRotL">↺ -90°</button>
          <button class="btn btn-sm" id="irRotR">↻ +90°</button>
          <button class="btn btn-sm" id="irFlipH">Flip H</button>
          <button class="btn btn-sm" id="irFlipV">Flip V</button>
        </div>
        <button class="btn btn-primary btn-sm" id="irDl" disabled>Download PNG</button>
      </div>
      <div class="canvas-stage"><canvas id="irCan"></canvas></div>`;
    const can = root.querySelector('#irCan');
    const draw = () => {
      if (!img) return;
      const l = Number(root.querySelector('#irL').value) / 100;
      const r = Number(root.querySelector('#irR').value) / 100;
      const t = Number(root.querySelector('#irT').value) / 100;
      const b = Number(root.querySelector('#irB').value) / 100;
      const sx = img.width * l, sy = img.height * t;
      const sw = Math.max(10, img.width * (1 - l - r));
      const sh = Math.max(10, img.height * (1 - t - b));
      const sideways = Math.abs(rot) % 180 === 90;
      can.width = Math.round(sideways ? sh : sw);
      can.height = Math.round(sideways ? sw : sh);
      const ctx = can.getContext('2d');
      ctx.save();
      ctx.translate(can.width / 2, can.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(flipH, flipV);
      ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
    };
    root.querySelector('#irFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      name = f.name.replace(/\.[^.]+$/, '');
      img = await createImageBitmap(f);
      rot = 0; flipH = 1; flipV = 1;
      root.querySelector('#irDl').disabled = false;
      draw();
    });
    ['#irL', '#irR', '#irT', '#irB'].forEach((s) => root.querySelector(s).addEventListener('input', draw));
    root.querySelector('#irRotL').addEventListener('click', () => { rot -= 90; draw(); });
    root.querySelector('#irRotR').addEventListener('click', () => { rot += 90; draw(); });
    root.querySelector('#irFlipH').addEventListener('click', () => { flipH *= -1; draw(); });
    root.querySelector('#irFlipV').addEventListener('click', () => { flipV *= -1; draw(); });
    root.querySelector('#irDl').addEventListener('click', () => can.toBlob((blob) => downloadBlob(blob, `${name}_edited.png`), 'image/png'));
    return;
  }

  if (id === 'color-palette') {
    root.innerHTML = `
      <div class="row-between mb-2">
        <div class="row-wrap">
          <label class="row-wrap text-sm fw-600">Base Color <input type="color" id="cpBase" value="#0891b2" style="width:44px;height:36px;border:0;background:none;cursor:pointer" /></label>
          <select class="select" id="cpMode" style="width:170px"><option value="analogous">Analogous</option><option value="complementary">Complementary</option><option value="triadic">Triadic</option><option value="monochromatic">Monochromatic</option><option value="shades">Tints & Shades</option></select>
        </div>
        <button class="btn btn-primary btn-sm" id="cpCss">Copy CSS Variables</button>
      </div>
      <div class="swatch-grid" id="cpGrid"></div>`;
    let current = [];
    const build = () => {
      const { h, s, l } = hexToHsl(root.querySelector('#cpBase').value);
      const mode = root.querySelector('#cpMode').value;
      if (mode === 'analogous') current = [-40, -20, 0, 20, 40].map((d) => hslToHex(h + d, s, l));
      else if (mode === 'complementary') current = [hslToHex(h, s, Math.max(15, l - 15)), hslToHex(h, s, l), hslToHex(h, Math.max(20, s - 15), Math.min(90, l + 22)), hslToHex(h + 180, s, l), hslToHex(h + 180, s, Math.max(18, l - 18))];
      else if (mode === 'triadic') current = [hslToHex(h, s, l), hslToHex(h + 120, s, l), hslToHex(h + 240, s, l), hslToHex(h + 120, s, Math.min(88, l + 20)), hslToHex(h + 240, s, Math.min(88, l + 20))];
      else if (mode === 'monochromatic') current = [20, 35, 50, 68, 84].map((lv) => hslToHex(h, s, lv));
      else current = [15, 28, 42, 56, 70, 84, 93].map((lv) => hslToHex(h, Math.max(18, s - 8), lv));

      root.querySelector('#cpGrid').innerHTML = current.map((hex) => `<div class="swatch" data-hex="${hex}"><div class="swatch-color" style="background:${hex}"></div><div class="swatch-meta"><strong>${hex.toUpperCase()}</strong></div></div>`).join('');
      root.querySelectorAll('[data-hex]').forEach((sw) => sw.addEventListener('click', () => { navigator.clipboard.writeText(sw.dataset.hex); toast(`Copied ${sw.dataset.hex}`, 'ok'); }));
    };
    root.querySelector('#cpBase').addEventListener('input', build);
    root.querySelector('#cpMode').addEventListener('change', build);
    root.querySelector('#cpCss').addEventListener('click', () => {
      const css = `:root {\n${current.map((c, i) => `  --color-${i + 1}: ${c};`).join('\n')}\n}`;
      navigator.clipboard.writeText(css);
      toast('Copied CSS custom properties!', 'ok');
    });
    build();
    return;
  }

  if (id === 'gradient-gen') {
    root.innerHTML = `
      <div id="ggPreview" style="height:170px;border-radius:18px;border:1px solid var(--border);margin-bottom:14px"></div>
      <div class="grid grid-4 mb-2">
        <div class="field"><label>Type</label><select class="select" id="ggType"><option value="linear">Linear</option><option value="radial">Radial</option><option value="conic">Conic</option></select></div>
        <div class="field"><label>Angle: <strong id="ggAngV">135°</strong></label><input type="range" class="range" id="ggAng" min="0" max="360" value="135" /></div>
        <div class="field"><label>Color 1</label><input type="color" class="input" id="ggC1" value="#06b6d4" style="height:40px;padding:3px" /></div>
        <div class="field"><label>Color 2</label><input type="color" class="input" id="ggC2" value="#6366f1" style="height:40px;padding:3px" /></div>
      </div>
      <div class="row-between">
        <code id="ggCode" class="input" style="font-family:var(--mono);font-size:12px;flex:1;margin-right:10px"></code>
        <button class="btn btn-primary btn-sm" id="ggCopy">Copy CSS</button>
      </div>`;
    const update = () => {
      const t = root.querySelector('#ggType').value;
      const a = root.querySelector('#ggAng').value;
      const c1 = root.querySelector('#ggC1').value;
      const c2 = root.querySelector('#ggC2').value;
      root.querySelector('#ggAngV').textContent = `${a}°`;
      const grad = t === 'linear' ? `linear-gradient(${a}deg, ${c1}, ${c2})` : t === 'radial' ? `radial-gradient(circle at center, ${c1}, ${c2})` : `conic-gradient(from ${a}deg, ${c1}, ${c2}, ${c1})`;
      root.querySelector('#ggPreview').style.background = grad;
      root.querySelector('#ggCode').textContent = `background: ${grad};`;
    };
    ['#ggType', '#ggAng', '#ggC1', '#ggC2'].forEach((s) => root.querySelector(s).addEventListener('input', update));
    root.querySelector('#ggCopy').addEventListener('click', () => { navigator.clipboard.writeText(root.querySelector('#ggCode').textContent); toast('Gradient CSS copied!', 'ok'); });
    update();
    return;
  }

  if (id === 'contrast-check') {
    root.innerHTML = `
      <div class="grid grid-2 mb-2">
        <div class="field"><label>Foreground Text</label><div class="row-wrap"><input type="color" id="ccFg" value="#0f172a" style="width:44px;height:38px;border:0;background:none;cursor:pointer" /><input class="input mono" id="ccFgTxt" value="#0f172a" style="flex:1" /></div></div>
        <div class="field"><label>Background Surface</label><div class="row-wrap"><input type="color" id="ccBg" value="#f0f9ff" style="width:44px;height:38px;border:0;background:none;cursor:pointer" /><input class="input mono" id="ccBgTxt" value="#f0f9ff" style="flex:1" /></div></div>
      </div>
      <div id="ccSample" style="padding:24px;border-radius:18px;border:1px solid var(--border);margin-bottom:14px">
        <div style="font-size:22px;font-weight:800">StudyDesk Readable Typography</div>
        <p style="margin:6px 0 0;font-size:14.5px">High contrast makes long exam-prep reading sessions comfortable on the eyes.</p>
      </div>
      <div class="row-between">
        <div class="kpi-value" id="ccRatio">—</div>
        <div class="row-wrap" id="ccBadges"></div>
      </div>`;
    const update = () => {
      const fg = root.querySelector('#ccFg').value;
      const bg = root.querySelector('#ccBg').value;
      const l1 = relLuminance(fg), l2 = relLuminance(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      root.querySelector('#ccSample').style.color = fg;
      root.querySelector('#ccSample').style.background = bg;
      root.querySelector('#ccRatio').textContent = `${ratio.toFixed(2)}:1`;
      const badge = (lbl, ok) => `<span class="badge ${ok ? 'badge-ok' : 'badge-bad'}">${ok ? '✓' : '✕'} ${lbl}</span>`;
      root.querySelector('#ccBadges').innerHTML = [
        badge('AA Normal (4.5)', ratio >= 4.5),
        badge('AAA Normal (7.0)', ratio >= 7.0),
        badge('AA Large (3.0)', ratio >= 3.0),
        badge('AAA Large (4.5)', ratio >= 4.5),
      ].join('');
    };
    root.querySelector('#ccFg').addEventListener('input', (e) => { root.querySelector('#ccFgTxt').value = e.target.value; update(); });
    root.querySelector('#ccBg').addEventListener('input', (e) => { root.querySelector('#ccBgTxt').value = e.target.value; update(); });
    root.querySelector('#ccFgTxt').addEventListener('change', (e) => { root.querySelector('#ccFg').value = e.target.value; update(); });
    root.querySelector('#ccBgTxt').addEventListener('change', (e) => { root.querySelector('#ccBg').value = e.target.value; update(); });
    update();
    return;
  }

  if (id === 'unit-convert') {
    const units = {
      Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
      Mass: { kg: 1, g: 0.001, mg: 0.000001, lb: 0.45359237, oz: 0.02834952, t: 1000 },
      Data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776, bit: 0.125 },
      Time: { s: 1, ms: 0.001, min: 60, h: 3600, day: 86400, week: 604800 },
      Speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 0.514444 },
      Area: { 'm²': 1, 'km²': 1e6, 'cm²': 1e-4, ha: 10000, acre: 4046.856, 'ft²': 0.092903 },
      Volume: { L: 1, mL: 0.001, 'm³': 1000, gal: 3.78541, qt: 0.946353, cup: 0.236588 },
      Temperature: { C: 'C', F: 'F', K: 'K' },
    };
    root.innerHTML = `
      <div class="grid grid-3 mb-2">
        <div class="field"><label>Category</label><select class="select" id="ucCat">${Object.keys(units).map((k) => `<option>${k}</option>`).join('')}</select></div>
        <div class="field"><label>From</label><select class="select" id="ucFrom"></select></div>
        <div class="field"><label>To</label><select class="select" id="ucTo"></select></div>
      </div>
      <div class="grid grid-2">
        <div class="field"><label>Value</label><input class="input mono" id="ucVal" type="number" value="1" /></div>
        <div class="field"><label>Result</label><input class="input mono" id="ucRes" readonly style="font-weight:700;font-size:17px" /></div>
      </div>`;
    const catSel = root.querySelector('#ucCat');
    const fromSel = root.querySelector('#ucFrom');
    const toSel = root.querySelector('#ucTo');
    const calc = () => {
      const cat = catSel.value;
      const v = parseFloat(root.querySelector('#ucVal').value);
      if (!Number.isFinite(v)) { root.querySelector('#ucRes').value = ''; return; }
      const f = fromSel.value, t = toSel.value;
      let res = v;
      if (cat === 'Temperature') {
        const c = f === 'C' ? v : f === 'F' ? (v - 32) * (5 / 9) : v - 273.15;
        res = t === 'C' ? c : t === 'F' ? c * (9 / 5) + 32 : c + 273.15;
      } else {
        const map = units[cat];
        res = (v * map[f]) / map[t];
      }
      root.querySelector('#ucRes').value = Number(res.toPrecision(8)).toString();
    };
    const fill = () => {
      const keys = Object.keys(units[catSel.value]);
      fromSel.innerHTML = keys.map((k) => `<option>${k}</option>`).join('');
      toSel.innerHTML = keys.map((k, i) => `<option ${i === 1 ? 'selected' : ''}>${k}</option>`).join('');
      calc();
    };
    catSel.addEventListener('change', fill);
    fromSel.addEventListener('change', calc);
    toSel.addEventListener('change', calc);
    root.querySelector('#ucVal').addEventListener('input', calc);
    fill();
  }
}
