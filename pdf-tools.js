/* ==========================================================================
   StudyDesk — Searchable PDF Tools Catalog (pdf-tools.js)
   Inspired by Jellykit's browser-based PDF tools.
   Powered locally by PDF-lib, PDF.js, Canvas, and Tesseract.js.
   ========================================================================== */

import {
  db,
  escapeHtml,
  formatBytes,
  countWords,
  downloadBlob,
  loadPdfJs,
  loadPdfLib,
  renderMarkdown,
  computeLineDiff,
  hexToRgbNorm,
} from './engine.js';
import { runOcrOnSource } from './ocr.js';

export const PDF_TOOL_CATEGORIES = [
  'All',
  'Favorites',
  'Organize',
  'Convert',
  'Edit & Enhance',
  'Security & Watermark',
  'Analyze',
  'Create',
];

export const PDF_TOOLS = [
  { id: 'viewer-editor', name: 'PDF Viewer & Editor', cat: 'Edit & Enhance', icon: 'eye', desc: 'Browse pages, inspect text, rotate or delete pages, and save an edited copy.' },
  { id: 'merge', name: 'Merge PDFs', cat: 'Organize', icon: 'layers', desc: 'Combine multiple PDFs in custom order into a single downloadable file.' },
  { id: 'split', name: 'Split PDF', cat: 'Organize', icon: 'scissors', desc: 'Split by custom page ranges, every N pages, or export individual pages.' },
  { id: 'extract', name: 'Extract Pages', cat: 'Organize', icon: 'extract', desc: 'Pick specific pages visually or by range and save them as a new PDF.' },
  { id: 'delete', name: 'Delete Pages', cat: 'Organize', icon: 'trash', desc: 'Remove unwanted pages with one click and download the cleaned PDF.' },
  { id: 'reorder', name: 'Reorder Pages', cat: 'Organize', icon: 'swap', desc: 'Rearrange page order with quick move controls and export immediately.' },
  { id: 'duplicate', name: 'Duplicate Pages', cat: 'Organize', icon: 'copy', desc: 'Repeat selected pages multiple times into a fresh PDF copy.' },
  { id: 'rotate', name: 'Rotate Pages', cat: 'Organize', icon: 'rotate', desc: 'Rotate all, odd, even, or specific pages by 90°, 180°, or 270°.' },
  { id: 'reverse', name: 'Reverse Pages', cat: 'Organize', icon: 'reverse', desc: 'Flip the entire document order from last page to first.' },
  { id: 'odd-even', name: 'Extract Odd / Even', cat: 'Organize', icon: 'columns', desc: 'Separate odd and even pages for duplex scanning or printing.' },
  { id: 'compress', name: 'PDF Compression', cat: 'Edit & Enhance', icon: 'zap', desc: 'Recompress PDFs by JPEG raster optimization or structural cleanup.' },
  { id: 'pdf-to-text', name: 'PDF to Text', cat: 'Convert', icon: 'text', desc: 'Extract text page-by-page with optional local Tesseract OCR fallback.' },
  { id: 'pdf-to-images', name: 'PDF to Images', cat: 'Convert', icon: 'image', desc: 'Render every page to PNG, JPEG, or WebP via local Canvas.' },
  { id: 'images-to-pdf', name: 'Images to PDF', cat: 'Create', icon: 'image-plus', desc: 'Combine PNG, JPEG, or WebP images into a sized PDF document.' },
  { id: 'metadata', name: 'PDF Metadata Editor', cat: 'Analyze', icon: 'tag', desc: 'Inspect and edit Title, Author, Subject, Keywords, and dates.' },
  { id: 'page-numbers', name: 'Page Numbering', cat: 'Edit & Enhance', icon: 'hash', desc: 'Stamp customizable page numbers at any corner or center margin.' },
  { id: 'watermark-add', name: 'Add Watermark', cat: 'Security & Watermark', icon: 'droplet', desc: 'Overlay diagonal or tiled text watermarks with live preview.' },
  { id: 'watermark-cover', name: 'Watermark Cover / Remove', cat: 'Security & Watermark', icon: 'eraser', desc: 'Cover watermarks using user-drawn regions (visual cover; original kept).', badge: 'Cover Mode' },
  { id: 'page-info', name: 'Page Size & Orientation', cat: 'Analyze', icon: 'ruler', desc: 'Inspect exact pts, mm, inches, standard format (A4/Letter), and orientation.' },
  { id: 'word-counter', name: 'Word & Page Counter', cat: 'Analyze', icon: 'chart', desc: 'Count words, chars, lines, reading time, and per-page density.' },
  { id: 'crop-resize', name: 'Crop, Resize & Margins', cat: 'Edit & Enhance', icon: 'crop', desc: 'Add margins, trim edges, or standardize pages to A4/Letter/Legal.' },
  { id: 'compare', name: 'PDF Comparison', cat: 'Analyze', icon: 'compare', desc: 'Side-by-side visual canvas comparison plus line-level text diff.' },
  { id: 'n-up', name: 'N-up Layouts', cat: 'Edit & Enhance', icon: 'grid', desc: 'Arrange 2, 4, 6, or 9 PDF pages per sheet for compact handouts.' },
  { id: 'annotate-sign', name: 'Annotations & Signatures', cat: 'Edit & Enhance', icon: 'pen', desc: 'Draw, highlight, add text notes, and stamp drawn/typed signatures.' },
  { id: 'text-to-pdf', name: 'Text to PDF', cat: 'Create', icon: 'file-text', desc: 'Turn plain text into a clean paginated PDF with font and margin controls.' },
  { id: 'markdown-to-pdf', name: 'Markdown to PDF', cat: 'Create', icon: 'code', desc: 'Write Markdown with live preview and export a styled study PDF.' },
];

const ICONS = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/>',
  extract: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="12 11 12 17"/><polyline points="9 14 12 11 15 14"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/>',
  reverse: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  columns: '<rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="14" y="3" width="7" height="18" rx="1.5"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  'image-plus': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/><path d="M12 8v6M9 11h6"/>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1"/>',
  hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  droplet: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  eraser: '<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L13 21"/><path d="M22 21H7"/>',
  ruler: '<path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4z"/><path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  crop: '<path d="M6.13 1 6 16a2 2 0 0 0 2 2h15"/><path d="M1 6.13 16 6a2 2 0 0 1 2 2v15"/>',
  compare: '<rect x="2" y="4" width="8" height="16" rx="1.5"/><rect x="14" y="4" width="8" height="16" rx="1.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
};

function iconSvg(name, size = 20) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS['file-text']}</svg>`;
}

function parsePageRange(spec, maxPages) {
  const s = String(spec || '').trim();
  if (!s) return Array.from({ length: maxPages }, (_, i) => i + 1);
  const out = [];
  for (const part of s.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const range = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const a = Math.max(1, Math.min(maxPages, Number(range[1])));
      const b = Math.max(1, Math.min(maxPages, Number(range[2])));
      const step = a <= b ? 1 : -1;
      for (let n = a; step > 0 ? n <= b : n >= b; n += step) out.push(n);
    } else if (/^\d+$/.test(p)) {
      const n = Number(p);
      if (n >= 1 && n <= maxPages) out.push(n);
    }
  }
  return out;
}

function detectPageStandard(wPt, hPt) {
  const a = Math.min(wPt, hPt);
  const b = Math.max(wPt, hPt);
  const standards = [
    ['A3', 842, 1191],
    ['A4', 595, 842],
    ['A5', 420, 595],
    ['Letter', 612, 792],
    ['Legal', 612, 1008],
    ['Tabloid', 792, 1224],
    ['Slide 16:9', 540, 960],
  ];
  for (const [name, sw, sh] of standards) {
    if (Math.abs(a - sw) < 8 && Math.abs(b - sh) < 8) return name;
  }
  return 'Custom';
}

const PAGE_SIZES = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
  A5: [419.53, 595.28],
  A3: [841.89, 1190.55],
};

function sanitizePdfText(str) {
  // Helvetica WinAnsi safe fallback for PDF-lib standard fonts
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, ' ');
}

let state = {
  search: '',
  category: 'All',
  activeToolId: null,
  favorites: [],
};

export async function renderPdfToolsView(container, ctx) {
  state.favorites = (await db.getSetting('favoritePdfTools', [])) || [];
  if (ctx.initialToolId) {
    state.activeToolId = ctx.initialToolId;
  }
  const draw = () => {
    if (state.activeToolId) {
      const tool = PDF_TOOLS.find((t) => t.id === state.activeToolId);
      if (tool) return renderToolWorkspace(container, tool, ctx, () => { state.activeToolId = null; draw(); });
    }
    renderCatalog(container, ctx, draw);
  };
  draw();
}

function renderCatalog(container, ctx, redraw) {
  const q = state.search.trim().toLowerCase();
  const filtered = PDF_TOOLS.filter((t) => {
    const matchCat =
      state.category === 'All'
        ? true
        : state.category === 'Favorites'
        ? state.favorites.includes(t.id)
        : t.cat === state.category;
    const matchQ = !q || t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.cat.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  container.innerHTML = `
    <div class="hero">
      <div>
        <span class="badge badge-accent">100% Browser-Local · PDF.js + PDF-lib + Tesseract</span>
        <h2>PDF Tools Suite</h2>
        <p>Every PDF stays right on your device. Organize, convert, annotate, sign, watermark, compare, and create study PDFs without uploading anything to a cloud server.</p>
      </div>
      <div class="hero-stats-pill">
        <div>
          <div class="text-xs text-muted fw-600">Available Tools</div>
          <div class="kpi-value" style="font-size:26px">${PDF_TOOLS.length}</div>
        </div>
        <div class="divider"></div>
        <div>
          <div class="text-xs text-muted fw-600">Saved Favorites</div>
          <div class="kpi-value" style="font-size:22px">${state.favorites.length}</div>
        </div>
      </div>
    </div>

    <div class="toolbar">
      <div class="filter-pills" id="pdfToolCats">
        ${PDF_TOOL_CATEGORIES.map(
          (c) => `<button class="pill ${state.category === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
        ).join('')}
      </div>
      <div style="min-width:230px;flex:0 1 280px">
        <input class="input" id="pdfToolSearch" type="search" placeholder="Search 26 PDF tools..." value="${escapeHtml(state.search)}" />
      </div>
    </div>

    <div class="grid grid-auto" id="pdfToolGrid">
      ${
        filtered.length
          ? filtered
              .map(
                (t) => `
          <div class="card card-hover tool-card" data-open-tool="${t.id}" role="button" tabindex="0">
            <div class="tool-card-top">
              <div class="tool-icon">${iconSvg(t.icon)}</div>
              <div class="row-wrap" style="gap:4px">
                ${t.badge ? `<span class="badge badge-warn">${escapeHtml(t.badge)}</span>` : ''}
                <button class="fav-btn ${state.favorites.includes(t.id) ? 'active' : ''}" data-fav="${t.id}" title="Toggle favorite" aria-label="Toggle favorite">
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="${state.favorites.includes(t.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                </button>
              </div>
            </div>
            <div>
              <h3>${escapeHtml(t.name)}</h3>
              <p>${escapeHtml(t.desc)}</p>
            </div>
            <div class="row-between">
              <span class="badge">${escapeHtml(t.cat)}</span>
              <span class="text-xs fw-600" style="color:var(--accent-text)">Open →</span>
            </div>
          </div>`
              )
              .join('')
          : `<div class="empty-state" style="grid-column:1/-1"><h3>No tools matched</h3><p>Try a different keyword or category filter.</p></div>`
      }
    </div>

    <div class="notice notice-info mt-3">
      <div><strong>About watermark removal:</strong> Vector content-stream unpainting varies heavily across PDF producers, so StudyDesk honestly ships <em>Watermark Cover / Remove</em> as a reliable visual region-covering workflow (with live preview and separate untouched original PDF preservation).</div>
    </div>
  `;

  container.querySelector('#pdfToolSearch').addEventListener('input', (e) => {
    state.search = e.target.value;
    redraw();
    const inp = container.querySelector('#pdfToolSearch');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  });

  container.querySelectorAll('[data-cat]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.category = btn.dataset.cat;
      redraw();
    })
  );

  container.querySelectorAll('[data-fav]').forEach((btn) =>
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.fav;
      if (state.favorites.includes(id)) state.favorites = state.favorites.filter((x) => x !== id);
      else state.favorites = [...state.favorites, id];
      await db.setSetting('favoritePdfTools', state.favorites);
      redraw();
    })
  );

  container.querySelectorAll('[data-open-tool]').forEach((card) => {
    const open = () => {
      state.activeToolId = card.dataset.openTool;
      redraw();
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
}

function renderToolWorkspace(container, tool, ctx, onBack) {
  container.innerHTML = `
    <div class="tool-workspace">
      <div class="tool-workspace-head">
        <div class="row-wrap" style="gap:12px">
          <button class="btn btn-sm" id="toolBackBtn">← All PDF Tools</button>
          <div class="tool-icon" style="width:38px;height:38px">${iconSvg(tool.icon, 18)}</div>
          <div>
            <h2 style="margin:0;font-size:19px;font-weight:780">${escapeHtml(tool.name)}</h2>
            <p class="text-sm text-muted" style="margin:0">${escapeHtml(tool.desc)}</p>
          </div>
        </div>
        <span class="badge badge-accent">${escapeHtml(tool.cat)}</span>
      </div>
      <div id="toolBody" class="card"></div>
    </div>
  `;
  container.querySelector('#toolBackBtn').addEventListener('click', onBack);
  const body = container.querySelector('#toolBody');
  mountToolLogic(tool.id, body, ctx).catch((err) => {
    body.innerHTML = `<div class="notice notice-warn">${escapeHtml(err.message || String(err))}</div>`;
  });
}

/* Helper: Render file drop picker + optional library document picker */
function createSinglePdfPickerHtml(docsWithBlob, idPrefix = 'tp', label = 'Drop a PDF file here or click to browse') {
  return `
    <div class="grid grid-2 mb-2" style="align-items:stretch">
      <div class="dropzone" id="${idPrefix}Drop" style="padding:20px">
        <div class="dropzone-icon" style="width:40px;height:40px">${iconSvg('extract', 18)}</div>
        <h3>${escapeHtml(label)}</h3>
        <p>Processed locally — never uploaded</p>
        <input type="file" id="${idPrefix}File" accept="application/pdf,.pdf" hidden />
      </div>
      <div class="card card-soft" style="display:flex;flex-direction:column;justify-content:center;gap:10px;padding:16px">
        <div class="field-label">Or pick from your PDF library</div>
        <select class="select" id="${idPrefix}LibSelect">
          <option value="">Choose an uploaded PDF...</option>
          ${docsWithBlob.map((d) => `<option value="${d.id}">${escapeHtml(d.fileName)} (${d.pageCount}p)</option>`).join('')}
        </select>
        <div class="text-xs text-muted" id="${idPrefix}FileStatus">${docsWithBlob.length ? `${docsWithBlob.length} real PDF(s) available locally.` : 'Upload a PDF via the dropzone to get started.'}</div>
      </div>
    </div>
  `;
}

function bindSinglePdfPicker(root, idPrefix, docsWithBlob, onFileLoaded) {
  const drop = root.querySelector(`#${idPrefix}Drop`);
  const input = root.querySelector(`#${idPrefix}File`);
  const sel = root.querySelector(`#${idPrefix}LibSelect`);
  const status = root.querySelector(`#${idPrefix}FileStatus`);

  const handle = async (file) => {
    if (!file) return;
    if (status) status.textContent = `Loaded: ${file.name} (${formatBytes(file.size)})`;
    const buf = await file.arrayBuffer();
    await onFileLoaded({ name: file.name, bytes: new Uint8Array(buf), size: file.size });
  };

  drop.addEventListener('click', () => input.click());
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('dragover');
    const f = [...e.dataTransfer.files].find((x) => x.type === 'application/pdf' || x.name.toLowerCase().endsWith('.pdf'));
    if (f) handle(f);
  });
  input.addEventListener('change', () => handle(input.files[0]));
  sel.addEventListener('change', async () => {
    const doc = docsWithBlob.find((d) => d.id === sel.value);
    if (!doc || !doc.originalBlob) return;
    const buf = await doc.originalBlob.arrayBuffer();
    if (status) status.textContent = `Loaded from library: ${doc.fileName} (${formatBytes(doc.originalBlob.size)})`;
    await onFileLoaded({ name: doc.fileName, bytes: new Uint8Array(buf), size: doc.originalBlob.size, docId: doc.id });
  });
}

async function renderThumbnailsInto(bytes, gridEl, maxScale = 0.3, onClick = null, cardClass = () => '') {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
  gridEl.innerHTML = '';
  const items = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: maxScale });
    const wrap = document.createElement('div');
    wrap.className = `page-chip ${cardClass(i)}`;
    wrap.dataset.page = String(i);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    const label = document.createElement('span');
    label.className = 'page-chip-label';
    label.textContent = `Page ${i}`;
    wrap.append(canvas, label);
    if (onClick) wrap.addEventListener('click', () => onClick(i, wrap));
    gridEl.appendChild(wrap);
    items.push(wrap);
  }
  return { numPages: pdf.numPages, pdf, items };
}

/* ==========================================================================
   Individual Tool Implementations (All 26 tools genuinely functional!)
   ========================================================================== */
async function mountToolLogic(toolId, root, ctx) {
  const allDocs = await db.getAll('documents');
  const docsWithBlob = allDocs.filter((d) => !!d.originalBlob);
  const toast = ctx.toast;

  // 1. MERGE PDFs
  if (toolId === 'merge') {
    let files = [];
    root.innerHTML = `
      <div class="dropzone" id="mDrop">
        <div class="dropzone-icon">${iconSvg('layers', 22)}</div>
        <h3>Drop 2 or more PDFs to merge</h3>
        <p>Drag to select multiple PDFs, reorder them below, and merge cleanly.</p>
        <input type="file" id="mInput" accept="application/pdf,.pdf" multiple hidden />
      </div>
      <div class="stack-sm mt-2" id="mList"></div>
      <div class="row-between mt-2">
        <span class="text-sm text-muted" id="mSummary">No files added yet.</span>
        <button class="btn btn-primary" id="mRunBtn" disabled>Merge & Download PDF</button>
      </div>
    `;
    const list = root.querySelector('#mList');
    const summary = root.querySelector('#mSummary');
    const runBtn = root.querySelector('#mRunBtn');

    const drawList = () => {
      list.innerHTML = files
        .map(
          (f, i) => `
          <div class="row-between" style="padding:10px 12px;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border)">
            <div class="row-wrap"><span class="badge badge-accent">${i + 1}</span><strong>${escapeHtml(f.name)}</strong><span class="text-xs text-muted">${formatBytes(f.size)}</span></div>
            <div class="row-wrap">
              <button class="btn btn-xs" data-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn btn-xs" data-dn="${i}" ${i === files.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="btn btn-xs btn-danger" data-rm="${i}">Remove</button>
            </div>
          </div>`
        )
        .join('');
      summary.textContent = `${files.length} file(s) · ${formatBytes(files.reduce((a, f) => a + f.size, 0))}`;
      runBtn.disabled = files.length < 2;
      list.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.up; [files[i - 1], files[i]] = [files[i], files[i - 1]]; drawList(); }));
      list.querySelectorAll('[data-dn]').forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.dn; [files[i + 1], files[i]] = [files[i], files[i + 1]]; drawList(); }));
      list.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { files.splice(+b.dataset.rm, 1); drawList(); }));
    };

    const addFiles = (fl) => {
      for (const f of fl) {
        if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) files.push(f);
      }
      drawList();
    };
    const drop = root.querySelector('#mDrop');
    const inp = root.querySelector('#mInput');
    drop.addEventListener('click', () => inp.click());
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); addFiles(e.dataTransfer.files); });
    inp.addEventListener('change', () => addFiles(inp.files));

    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true;
      try {
        const PDFLib = await loadPdfLib();
        const merged = await PDFLib.PDFDocument.create();
        for (const f of files) {
          const src = await PDFLib.PDFDocument.load(await f.arrayBuffer());
          const copied = await merged.copyPages(src, src.getPageIndices());
          copied.forEach((p) => merged.addPage(p));
        }
        const bytes = await merged.save();
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `StudyDesk_Merged_${files.length}files.pdf`);
        toast(`Merged ${files.length} PDFs (${merged.getPageCount()} pages)!`, 'ok');
      } catch (err) {
        toast(err.message, 'bad');
      } finally {
        runBtn.disabled = files.length < 2;
      }
    });
    return;
  }

  // 2. SPLIT PDF
  if (toolId === 'split') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'sp')}
      <div id="spWork" class="hidden stack">
        <div class="grid grid-2">
          <div class="field"><label>Split mode</label>
            <select class="select" id="spMode">
              <option value="ranges">Custom ranges (e.g. 1-2, 3-5)</option>
              <option value="every">Every N pages</option>
              <option value="single">Burst every page separately</option>
            </select>
          </div>
          <div class="field" id="spValWrap"><label id="spValLabel">Ranges</label>
            <input class="input" id="spVal" value="1-2" placeholder="1-2, 3-4" />
          </div>
        </div>
        <div class="row-between">
          <span class="text-sm text-muted" id="spInfo"></span>
          <button class="btn btn-primary" id="spRun">Split & Download Parts</button>
        </div>
        <div id="spOut" class="stack-sm"></div>
      </div>`;
    bindSinglePdfPicker(root, 'sp', docsWithBlob, async (file) => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(file.bytes);
      loaded = { ...file, count: doc.getPageCount() };
      root.querySelector('#spWork').classList.remove('hidden');
      root.querySelector('#spInfo').textContent = `${file.name} · ${loaded.count} pages`;
      root.querySelector('#spVal').value = loaded.count > 1 ? `1-${Math.ceil(loaded.count / 2)}, ${Math.ceil(loaded.count / 2) + 1}-${loaded.count}` : '1';
    });
    root.querySelector('#spMode').addEventListener('change', (e) => {
      const m = e.target.value;
      root.querySelector('#spValWrap').classList.toggle('hidden', m === 'single');
      root.querySelector('#spValLabel').textContent = m === 'every' ? 'Pages per chunk' : 'Ranges';
      if (m === 'every') root.querySelector('#spVal').value = '2';
    });
    root.querySelector('#spRun').addEventListener('click', async () => {
      if (!loaded) return;
      const PDFLib = await loadPdfLib();
      const src = await PDFLib.PDFDocument.load(loaded.bytes);
      const mode = root.querySelector('#spMode').value;
      const val = root.querySelector('#spVal').value;
      let groups = [];
      if (mode === 'single') groups = Array.from({ length: loaded.count }, (_, i) => [i + 1]);
      else if (mode === 'every') {
        const step = Math.max(1, parseInt(val, 10) || 1);
        for (let i = 1; i <= loaded.count; i += step) {
          const g = [];
          for (let j = i; j < Math.min(loaded.count + 1, i + step); j++) g.push(j);
          groups.push(g);
        }
      } else {
        groups = val.split(',').map((s) => parsePageRange(s, loaded.count)).filter((g) => g.length);
      }
      const out = root.querySelector('#spOut');
      out.innerHTML = '';
      for (let idx = 0; idx < groups.length; idx++) {
        const g = groups[idx];
        const part = await PDFLib.PDFDocument.create();
        const copied = await part.copyPages(src, g.map((n) => n - 1));
        copied.forEach((p) => part.addPage(p));
        const blob = new Blob([await part.save()], { type: 'application/pdf' });
        const fname = `${loaded.name.replace(/\.pdf$/i, '')}_part${idx + 1}_p${g[0]}-${g[g.length - 1]}.pdf`;
        const row = document.createElement('div');
        row.className = 'row-between';
        row.style.cssText = 'padding:9px 12px;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border)';
        row.innerHTML = `<span><strong>${escapeHtml(fname)}</strong> <span class="text-xs text-muted">(${g.length}p · ${formatBytes(blob.size)})</span></span>`;
        const btn = document.createElement('button');
        btn.className = 'btn btn-sm btn-soft';
        btn.textContent = 'Download';
        btn.addEventListener('click', () => downloadBlob(blob, fname));
        row.appendChild(btn);
        out.appendChild(row);
      }
      toast(`Created ${groups.length} split PDF part(s).`, 'ok');
    });
    return;
  }

  // 3. EXTRACT, DELETE, VIEWER-EDITOR, REORDER, DUPLICATE, ROTATE, REVERSE, ODD/EVEN
  if (['viewer-editor', 'extract', 'delete', 'reorder', 'duplicate', 'rotate', 'reverse', 'odd-even'].includes(toolId)) {
    let loaded = null;
    let pageOrder = [];
    let selected = new Set();
    let rotations = {};
    let dupCounts = {};

    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'pgt')}
      <div id="pgtWork" class="hidden stack">
        <div class="row-between">
          <div class="row-wrap">
            <span class="badge badge-accent" id="pgtMeta"></span>
            ${toolId === 'extract' || toolId === 'delete' ? `<input class="input" id="pgtRange" style="width:200px" placeholder="e.g. 1-3, 5" />` : ''}
            ${toolId === 'rotate' ? `<select class="select" id="pgtRotScope" style="width:150px"><option value="all">All pages</option><option value="selected">Selected</option><option value="odd">Odd pages</option><option value="even">Even pages</option></select>
              <button class="btn btn-sm" id="pgtRot90">Rotate +90°</button><button class="btn btn-sm" id="pgtRot180">Rotate 180°</button><button class="btn btn-sm" id="pgtRot270">Rotate -90°</button>` : ''}
            ${toolId === 'odd-even' ? `<button class="btn btn-sm btn-soft" id="pgtOddBtn">Download Odd Pages</button><button class="btn btn-sm btn-soft" id="pgtEvenBtn">Download Even Pages</button>` : ''}
            ${toolId === 'duplicate' ? `<input class="input" id="pgtDupN" type="number" min="2" max="10" value="2" style="width:90px" title="Copies per selected page" />` : ''}
            ${toolId === 'reverse' ? `<button class="btn btn-sm" id="pgtRevPreview">Flip Preview Order</button>` : ''}
            ${toolId === 'viewer-editor' ? `<button class="btn btn-sm" id="pgtRotSel">Rotate Selected +90°</button><button class="btn btn-sm btn-danger" id="pgtDelSel">Remove Selected</button><button class="btn btn-sm" id="pgtResetAll">Reset</button>` : ''}
          </div>
          ${toolId !== 'odd-even' ? `<button class="btn btn-primary" id="pgtExport">Export PDF</button>` : ''}
        </div>
        <div class="text-xs text-muted" id="pgtHint"></div>
        <div class="page-grid" id="pgtGrid"></div>
      </div>`;

    const grid = root.querySelector('#pgtGrid');
    const hint = root.querySelector('#pgtHint');

    const hints = {
      'viewer-editor': 'Click pages to select. Rotate or delete selected pages, then export a modified copy.',
      extract: 'Click pages to include (or enter a range like 1-3, 5).',
      delete: 'Click pages to mark them for deletion (highlighted in red).',
      reorder: 'Use the ← / → buttons on each page card to reorder.',
      duplicate: 'Click pages to duplicate, set copies count, and export.',
      rotate: 'Click pages (or pick All/Odd/Even) and apply rotation.',
      reverse: 'Review the reversed order and click Export PDF.',
      'odd-even': 'Download only odd pages or only even pages in one click.',
    };
    hint.textContent = hints[toolId] || '';

    const rebuildGrid = async () => {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
      grid.innerHTML = '';
      for (let idx = 0; idx < pageOrder.length; idx++) {
        const pNum = pageOrder[idx];
        const page = await pdf.getPage(pNum);
        const vp = page.getViewport({ scale: 0.28, rotation: ((page.rotate || 0) + (rotations[pNum] || 0)) % 360 });
        const chip = document.createElement('div');
        const isSel = selected.has(idx);
        chip.className = `page-chip ${isSel ? (toolId === 'delete' ? 'deleted' : 'selected') : ''}`;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const lbl = document.createElement('div');
        lbl.className = 'page-chip-label';
        lbl.textContent = `Page ${pNum}${rotations[pNum] ? ` · ${rotations[pNum]}°` : ''}`;
        chip.append(canvas, lbl);

        if (toolId === 'reorder') {
          const ctrls = document.createElement('div');
          ctrls.className = 'row-wrap';
          ctrls.style.justifyContent = 'center';
          ctrls.innerHTML = `<button class="btn btn-xs" ${idx === 0 ? 'disabled' : ''}>←</button><button class="btn btn-xs" ${idx === pageOrder.length - 1 ? 'disabled' : ''}>→</button>`;
          ctrls.children[0].addEventListener('click', (e) => { e.stopPropagation(); [pageOrder[idx - 1], pageOrder[idx]] = [pageOrder[idx], pageOrder[idx - 1]]; rebuildGrid(); });
          ctrls.children[1].addEventListener('click', (e) => { e.stopPropagation(); [pageOrder[idx + 1], pageOrder[idx]] = [pageOrder[idx], pageOrder[idx + 1]]; rebuildGrid(); });
          chip.appendChild(ctrls);
        } else {
          chip.addEventListener('click', () => {
            if (selected.has(idx)) selected.delete(idx);
            else selected.add(idx);
            chip.classList.toggle('selected', selected.has(idx) && toolId !== 'delete');
            chip.classList.toggle('deleted', selected.has(idx) && toolId === 'delete');
          });
        }
        grid.appendChild(chip);
      }
      root.querySelector('#pgtMeta').textContent = `${loaded.name} · ${pageOrder.length} page(s)`;
    };

    bindSinglePdfPicker(root, 'pgt', docsWithBlob, async (file) => {
      loaded = file;
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(file.bytes);
      pageOrder = Array.from({ length: doc.getPageCount() }, (_, i) => i + 1);
      if (toolId === 'reverse') pageOrder.reverse();
      selected = new Set();
      rotations = {};
      dupCounts = {};
      root.querySelector('#pgtWork').classList.remove('hidden');
      await rebuildGrid();
    });

    const applyRot = (deg) => {
      const scope = root.querySelector('#pgtRotScope')?.value || 'all';
      pageOrder.forEach((pNum, idx) => {
        const hit =
          scope === 'all' ||
          (scope === 'selected' && selected.has(idx)) ||
          (scope === 'odd' && pNum % 2 === 1) ||
          (scope === 'even' && pNum % 2 === 0);
        if (hit) rotations[pNum] = ((rotations[pNum] || 0) + deg + 360) % 360;
      });
      rebuildGrid();
    };

    root.querySelector('#pgtRot90')?.addEventListener('click', () => applyRot(90));
    root.querySelector('#pgtRot180')?.addEventListener('click', () => applyRot(180));
    root.querySelector('#pgtRot270')?.addEventListener('click', () => applyRot(270));
    root.querySelector('#pgtRevPreview')?.addEventListener('click', () => { pageOrder.reverse(); rebuildGrid(); });
    root.querySelector('#pgtRotSel')?.addEventListener('click', () => {
      selected.forEach((idx) => { const p = pageOrder[idx]; rotations[p] = ((rotations[p] || 0) + 90) % 360; });
      rebuildGrid();
    });
    root.querySelector('#pgtDelSel')?.addEventListener('click', () => {
      if (!selected.size) return toast('Select at least one page first.', 'warn');
      pageOrder = pageOrder.filter((_, i) => !selected.has(i));
      selected.clear();
      rebuildGrid();
    });
    root.querySelector('#pgtResetAll')?.addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const d = await PDFLib.PDFDocument.load(loaded.bytes);
      pageOrder = Array.from({ length: d.getPageCount() }, (_, i) => i + 1);
      selected.clear();
      rotations = {};
      rebuildGrid();
    });

    const downloadSubset = async (pages1Based, suffix) => {
      if (!pages1Based.length) return toast('No pages selected.', 'warn');
      const PDFLib = await loadPdfLib();
      const src = await PDFLib.PDFDocument.load(loaded.bytes);
      const out = await PDFLib.PDFDocument.create();
      const copied = await out.copyPages(src, pages1Based.map((n) => n - 1));
      copied.forEach((p, idx) => {
        const origNum = pages1Based[idx];
        const addRot = rotations[origNum] || 0;
        if (addRot) p.setRotation(PDFLib.degrees((p.getRotation().angle + addRot) % 360));
        out.addPage(p);
      });
      const bytes = await out.save();
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_${suffix}.pdf`);
      toast(`Downloaded ${pages1Based.length} page(s)!`, 'ok');
    };

    root.querySelector('#pgtOddBtn')?.addEventListener('click', () => downloadSubset(pageOrder.filter((p) => p % 2 === 1), 'odd'));
    root.querySelector('#pgtEvenBtn')?.addEventListener('click', () => downloadSubset(pageOrder.filter((p) => p % 2 === 0), 'even'));

    root.querySelector('#pgtExport')?.addEventListener('click', async () => {
      if (!loaded) return;
      if (toolId === 'extract') {
        const rangeStr = root.querySelector('#pgtRange')?.value.trim();
        const pages = rangeStr ? parsePageRange(rangeStr, pageOrder.length) : [...selected].sort((a, b) => a - b).map((i) => pageOrder[i]);
        return downloadSubset(pages, 'extracted');
      }
      if (toolId === 'delete') {
        const rangeStr = root.querySelector('#pgtRange')?.value.trim();
        const toDel = new Set(rangeStr ? parsePageRange(rangeStr, pageOrder.length) : [...selected].map((i) => pageOrder[i]));
        return downloadSubset(pageOrder.filter((p) => !toDel.has(p)), 'deleted');
      }
      if (toolId === 'duplicate') {
        const copies = Math.max(2, Math.min(10, parseInt(root.querySelector('#pgtDupN')?.value, 10) || 2));
        const final = [];
        pageOrder.forEach((p, idx) => {
          const n = selected.has(idx) ? copies : 1;
          for (let c = 0; c < n; c++) final.push(p);
        });
        return downloadSubset(final, 'duplicated');
      }
      return downloadSubset(pageOrder, toolId);
    });
    return;
  }

  // 4. PDF COMPRESSION
  if (toolId === 'compress') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'cmp')}
      <div id="cmpWork" class="hidden stack">
        <div class="grid grid-3">
          <div class="field"><label>Method</label>
            <select class="select" id="cmpMode">
              <option value="raster">Raster JPEG Recompress (smaller scans)</option>
              <option value="stream">Lossless Object Stream Save (keeps text)</option>
            </select>
          </div>
          <div class="field"><label>JPEG Quality: <strong id="cmpQVal">68%</strong></label>
            <input type="range" class="range" id="cmpQ" min="25" max="92" value="68" />
          </div>
          <div class="field"><label>Render Scale: <strong id="cmpSVal">1.25×</strong></label>
            <input type="range" class="range" id="cmpS" min="0.8" max="2.0" step="0.1" value="1.25" />
          </div>
        </div>
        <div class="notice notice-warn">Raster mode dramatically shrinks heavy scanned PDFs but turns pages into images (non-selectable text). Lossless mode keeps crisp vector text.</div>
        <div class="row-between">
          <span id="cmpResult" class="text-sm text-muted"></span>
          <button class="btn btn-primary" id="cmpRun">Compress & Download</button>
        </div>
      </div>`;
    root.querySelector('#cmpQ').addEventListener('input', (e) => { root.querySelector('#cmpQVal').textContent = `${e.target.value}%`; });
    root.querySelector('#cmpS').addEventListener('input', (e) => { root.querySelector('#cmpSVal').textContent = `${Number(e.target.value).toFixed(2)}×`; });
    bindSinglePdfPicker(root, 'cmp', docsWithBlob, (file) => {
      loaded = file;
      root.querySelector('#cmpWork').classList.remove('hidden');
      root.querySelector('#cmpResult').textContent = `Original size: ${formatBytes(file.size)}`;
    });
    root.querySelector('#cmpRun').addEventListener('click', async () => {
      if (!loaded) return;
      const mode = root.querySelector('#cmpMode').value;
      const q = Number(root.querySelector('#cmpQ').value) / 100;
      const scale = Number(root.querySelector('#cmpS').value);
      const resEl = root.querySelector('#cmpResult');
      resEl.textContent = 'Compressing locally...';
      try {
        const PDFLib = await loadPdfLib();
        let outBytes;
        if (mode === 'stream') {
          const doc = await PDFLib.PDFDocument.load(loaded.bytes);
          outBytes = await doc.save({ useObjectStreams: true });
        } else {
          const pdfjs = await loadPdfJs();
          const src = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
          const out = await PDFLib.PDFDocument.create();
          for (let i = 1; i <= src.numPages; i++) {
            const page = await src.getPage(i);
            const baseVp = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(vp.width);
            canvas.height = Math.round(vp.height);
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', q);
            const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
            const img = await out.embedJpg(jpgBytes);
            const np = out.addPage([baseVp.width, baseVp.height]);
            np.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
          }
          outBytes = await out.save({ useObjectStreams: true });
        }
        const saved = Math.round((1 - outBytes.byteLength / loaded.size) * 100);
        resEl.textContent = `${formatBytes(loaded.size)} → ${formatBytes(outBytes.byteLength)} (${saved >= 0 ? `${saved}% smaller` : `${Math.abs(saved)}% larger`})`;
        downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_compressed.pdf`);
        toast('Compressed PDF downloaded!', 'ok');
      } catch (err) {
        toast(err.message, 'bad');
      }
    });
    return;
  }

  // 5. PDF TO TEXT (+ optional OCR)
  if (toolId === 'pdf-to-text') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'p2t')}
      <div id="p2tWork" class="hidden stack">
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="p2tOcr" checked /> Automatically OCR scanned/empty pages with Tesseract</label>
          <div class="row-wrap">
            <button class="btn btn-primary" id="p2tExtract">Extract Text</button>
            <button class="btn btn-sm" id="p2tCopy" disabled>Copy</button>
            <button class="btn btn-sm btn-soft" id="p2tTxt" disabled>Download .txt</button>
          </div>
        </div>
        <textarea class="textarea mono" id="p2tOut" style="min-height:280px" placeholder="Extracted text will appear here..."></textarea>
      </div>`;
    bindSinglePdfPicker(root, 'p2t', docsWithBlob, (f) => {
      loaded = f;
      root.querySelector('#p2tWork').classList.remove('hidden');
    });
    root.querySelector('#p2tExtract').addEventListener('click', async () => {
      if (!loaded) return;
      const useOcr = root.querySelector('#p2tOcr').checked;
      const out = root.querySelector('#p2tOut');
      out.value = 'Extracting page by page...';
      try {
        const pdfjs = await loadPdfJs();
        const pdf = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
        const chunks = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const tc = await page.getTextContent();
          let txt = tc.items.map((x) => x.str + (x.hasEOL ? '\n' : ' ')).join('').trim();
          if (txt.length < 30 && useOcr) {
            out.value = `Running local OCR on page ${i}/${pdf.numPages}...`;
            const vp = page.getViewport({ scale: 1.7 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(vp.width);
            canvas.height = Math.round(vp.height);
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            const ocr = await runOcrOnSource(canvas, { lang: 'eng' });
            txt = ocr.text || txt;
          }
          chunks.push(`===== ${loaded.name} — Page ${i} =====\n${txt}`);
        }
        out.value = chunks.join('\n\n');
        root.querySelector('#p2tCopy').disabled = false;
        root.querySelector('#p2tTxt').disabled = false;
        toast(`Extracted text from ${pdf.numPages} pages.`, 'ok');
      } catch (err) {
        toast(err.message, 'bad');
      }
    });
    root.querySelector('#p2tCopy').addEventListener('click', () => {
      navigator.clipboard.writeText(root.querySelector('#p2tOut').value);
      toast('Copied text to clipboard.', 'ok');
    });
    root.querySelector('#p2tTxt').addEventListener('click', () => {
      downloadBlob(new Blob([root.querySelector('#p2tOut').value], { type: 'text/plain' }), `${loaded.name.replace(/\.pdf$/i, '')}.txt`);
    });
    return;
  }

  // 6. PDF TO IMAGES
  if (toolId === 'pdf-to-images') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'p2i')}
      <div id="p2iWork" class="hidden stack">
        <div class="row-between">
          <div class="row-wrap">
            <select class="select" id="p2iFmt" style="width:120px"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select>
            <select class="select" id="p2iScale" style="width:130px"><option value="1">1× (Draft)</option><option value="1.5" selected>1.5× (Crisp)</option><option value="2">2× (HD)</option></select>
          </div>
          <button class="btn btn-primary" id="p2iRun">Render Pages</button>
        </div>
        <div class="page-grid" id="p2iGrid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))"></div>
      </div>`;
    bindSinglePdfPicker(root, 'p2i', docsWithBlob, (f) => { loaded = f; root.querySelector('#p2iWork').classList.remove('hidden'); });
    root.querySelector('#p2iRun').addEventListener('click', async () => {
      if (!loaded) return;
      const fmt = root.querySelector('#p2iFmt').value;
      const ext = fmt.split('/')[1];
      const scale = Number(root.querySelector('#p2iScale').value);
      const grid = root.querySelector('#p2iGrid');
      grid.innerHTML = '<div class="text-muted text-sm">Rendering pages...</div>';
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
      grid.innerHTML = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const card = document.createElement('div');
        card.className = 'page-chip';
        const btn = document.createElement('button');
        btn.className = 'btn btn-xs btn-soft';
        btn.textContent = `Download p${i}.${ext}`;
        btn.addEventListener('click', () => {
          canvas.toBlob((b) => downloadBlob(b, `${loaded.name.replace(/\.pdf$/i, '')}_p${i}.${ext}`), fmt, 0.9);
        });
        card.append(canvas, btn);
        grid.appendChild(card);
      }
      toast(`Rendered ${pdf.numPages} page images.`, 'ok');
    });
    return;
  }

  // 7. IMAGES TO PDF
  if (toolId === 'images-to-pdf') {
    let imgs = [];
    root.innerHTML = `
      <div class="dropzone" id="i2pDrop">
        <div class="dropzone-icon">${iconSvg('image-plus', 22)}</div>
        <h3>Drop PNG, JPEG, or WebP images</h3>
        <p>Reorder them and compile into a single PDF document.</p>
        <input type="file" id="i2pIn" accept="image/*" multiple hidden />
      </div>
      <div class="grid grid-3 mt-2">
        <div class="field"><label>Page Size</label><select class="select" id="i2pSize"><option value="A4">A4</option><option value="Letter">Letter</option><option value="FIT">Fit each image</option></select></div>
        <div class="field"><label>Orientation</label><select class="select" id="i2pOrient"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
        <div class="field"><label>Margin (pt)</label><input class="input" id="i2pMargin" type="number" min="0" max="72" value="24" /></div>
      </div>
      <div id="i2pList" class="stack-sm mt-2"></div>
      <div class="row-between mt-2">
        <span class="text-sm text-muted" id="i2pSum">0 image(s)</span>
        <button class="btn btn-primary" id="i2pRun" disabled>Build PDF</button>
      </div>`;
    const list = root.querySelector('#i2pList');
    const draw = () => {
      list.innerHTML = imgs.map((f, i) => `<div class="row-between" style="padding:8px 12px;border-radius:11px;background:var(--surface-muted);border:1px solid var(--border)">
        <span><strong>${i + 1}.</strong> ${escapeHtml(f.name)} <span class="text-xs text-muted">${formatBytes(f.size)}</span></span>
        <div class="row-wrap"><button class="btn btn-xs" data-u="${i}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn btn-xs btn-danger" data-x="${i}">✕</button></div>
      </div>`).join('');
      root.querySelector('#i2pSum').textContent = `${imgs.length} image(s)`;
      root.querySelector('#i2pRun').disabled = imgs.length === 0;
      list.querySelectorAll('[data-u]').forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.u; [imgs[i - 1], imgs[i]] = [imgs[i], imgs[i - 1]]; draw(); }));
      list.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => { imgs.splice(+b.dataset.x, 1); draw(); }));
    };
    const drop = root.querySelector('#i2pDrop');
    const inp = root.querySelector('#i2pIn');
    drop.addEventListener('click', () => inp.click());
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); imgs.push(...[...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))); draw(); });
    inp.addEventListener('change', () => { imgs.push(...[...inp.files]); draw(); });

    root.querySelector('#i2pRun').addEventListener('click', async () => {
      try {
        const PDFLib = await loadPdfLib();
        const pdf = await PDFLib.PDFDocument.create();
        const szKey = root.querySelector('#i2pSize').value;
        const orient = root.querySelector('#i2pOrient').value;
        const margin = Number(root.querySelector('#i2pMargin').value) || 0;

        for (const f of imgs) {
          let embedded;
          const ab = await f.arrayBuffer();
          if (f.type === 'image/jpeg') embedded = await pdf.embedJpg(ab);
          else if (f.type === 'image/png') embedded = await pdf.embedPng(ab);
          else {
            // Convert WebP/other via Canvas to PNG
            const bmp = await createImageBitmap(f);
            const c = document.createElement('canvas');
            c.width = bmp.width; c.height = bmp.height;
            c.getContext('2d').drawImage(bmp, 0, 0);
            const pngUrl = c.toDataURL('image/png');
            embedded = await pdf.embedPng(Uint8Array.from(atob(pngUrl.split(',')[1]), (ch) => ch.charCodeAt(0)));
          }
          if (szKey === 'FIT') {
            const p = pdf.addPage([embedded.width + margin * 2, embedded.height + margin * 2]);
            p.drawImage(embedded, { x: margin, y: margin, width: embedded.width, height: embedded.height });
          } else {
            let [pw, ph] = PAGE_SIZES[szKey];
            if (orient === 'landscape') [pw, ph] = [ph, pw];
            const p = pdf.addPage([pw, ph]);
            const scale = Math.min((pw - margin * 2) / embedded.width, (ph - margin * 2) / embedded.height);
            const dw = embedded.width * scale;
            const dh = embedded.height * scale;
            p.drawImage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
          }
        }
        downloadBlob(new Blob([await pdf.save()], { type: 'application/pdf' }), `StudyDesk_Images_${imgs.length}.pdf`);
        toast('Images compiled into PDF!', 'ok');
      } catch (err) {
        toast(err.message, 'bad');
      }
    });
    return;
  }

  // 8. METADATA EDITOR
  if (toolId === 'metadata') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'md')}
      <div id="mdWork" class="hidden stack">
        <div class="grid grid-2">
          <div class="field"><label>Title</label><input class="input" id="mdTitle" /></div>
          <div class="field"><label>Author</label><input class="input" id="mdAuthor" /></div>
          <div class="field"><label>Subject</label><input class="input" id="mdSubject" /></div>
          <div class="field"><label>Keywords (comma-separated)</label><input class="input" id="mdKeywords" /></div>
          <div class="field"><label>Creator</label><input class="input" id="mdCreator" /></div>
          <div class="field"><label>Producer</label><input class="input" id="mdProducer" /></div>
        </div>
        <div class="row-between">
          <span class="text-xs text-muted" id="mdDates"></span>
          <button class="btn btn-primary" id="mdSave">Save Metadata & Download</button>
        </div>
      </div>`;
    bindSinglePdfPicker(root, 'md', docsWithBlob, async (f) => {
      loaded = f;
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(f.bytes);
      root.querySelector('#mdTitle').value = doc.getTitle() || '';
      root.querySelector('#mdAuthor').value = doc.getAuthor() || '';
      root.querySelector('#mdSubject').value = doc.getSubject() || '';
      root.querySelector('#mdKeywords').value = doc.getKeywords() || '';
      root.querySelector('#mdCreator').value = doc.getCreator() || '';
      root.querySelector('#mdProducer').value = doc.getProducer() || '';
      root.querySelector('#mdDates').textContent = `Pages: ${doc.getPageCount()} · Created: ${doc.getCreationDate()?.toLocaleDateString() || '—'}`;
      root.querySelector('#mdWork').classList.remove('hidden');
    });
    root.querySelector('#mdSave').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(loaded.bytes);
      doc.setTitle(root.querySelector('#mdTitle').value);
      doc.setAuthor(root.querySelector('#mdAuthor').value);
      doc.setSubject(root.querySelector('#mdSubject').value);
      const kw = root.querySelector('#mdKeywords').value.split(',').map((s) => s.trim()).filter(Boolean);
      doc.setKeywords(kw);
      doc.setCreator(root.querySelector('#mdCreator').value || 'StudyDesk');
      doc.setProducer(root.querySelector('#mdProducer').value || 'StudyDesk');
      doc.setModificationDate(new Date());
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_meta.pdf`);
      toast('Metadata updated and downloaded!', 'ok');
    });
    return;
  }

  // 9. PAGE NUMBERING
  if (toolId === 'page-numbers') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'pn')}
      <div id="pnWork" class="hidden stack">
        <div class="grid grid-4">
          <div class="field"><label>Format</label><input class="input" id="pnFmt" value="Page {n} of {total}" /></div>
          <div class="field"><label>Position</label><select class="select" id="pnPos"><option value="bc">Bottom Center</option><option value="br">Bottom Right</option><option value="bl">Bottom Left</option><option value="tc">Top Center</option><option value="tr">Top Right</option><option value="tl">Top Left</option></select></div>
          <div class="field"><label>Start At</label><input class="input" id="pnStart" type="number" value="1" min="1" /></div>
          <div class="field"><label>Font Size</label><input class="input" id="pnSize" type="number" value="10" min="6" max="28" /></div>
        </div>
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="pnSkip1" /> Skip page 1 (cover page)</label>
          <button class="btn btn-primary" id="pnRun">Stamp Page Numbers</button>
        </div>
      </div>`;
    bindSinglePdfPicker(root, 'pn', docsWithBlob, (f) => { loaded = f; root.querySelector('#pnWork').classList.remove('hidden'); });
    root.querySelector('#pnRun').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(loaded.bytes);
      const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      const fmt = root.querySelector('#pnFmt').value || '{n}';
      const pos = root.querySelector('#pnPos').value;
      const start = parseInt(root.querySelector('#pnStart').value, 10) || 1;
      const fSize = Number(root.querySelector('#pnSize').value) || 10;
      const skip1 = root.querySelector('#pnSkip1').checked;
      const total = doc.getPageCount();
      doc.getPages().forEach((page, i) => {
        if (skip1 && i === 0) return;
        const label = sanitizePdfText(fmt.replace('{n}', String(start + i)).replace('{total}', String(start + total - 1)));
        const { width, height } = page.getSize();
        const tw = font.widthOfTextAtSize(label, fSize);
        const margin = 24;
        const x = pos.endsWith('l') ? margin : pos.endsWith('r') ? width - tw - margin : (width - tw) / 2;
        const y = pos.startsWith('t') ? height - margin - fSize : margin;
        page.drawText(label, { x, y, size: fSize, font, color: PDFLib.rgb(0.25, 0.25, 0.3) });
      });
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_numbered.pdf`);
      toast('Page numbers added!', 'ok');
    });
    return;
  }

  // 10. ADD WATERMARK
  if (toolId === 'watermark-add') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'wm')}
      <div id="wmWork" class="hidden stack">
        <div class="grid grid-4">
          <div class="field"><label>Text</label><input class="input" id="wmText" value="CONFIDENTIAL" /></div>
          <div class="field"><label>Color</label><input class="input" id="wmColor" type="color" value="#e11d48" style="height:40px;padding:3px" /></div>
          <div class="field"><label>Opacity: <strong id="wmOpV">25%</strong></label><input type="range" class="range" id="wmOp" min="5" max="80" value="25" /></div>
          <div class="field"><label>Size (pt)</label><input class="input" id="wmSize" type="number" value="44" min="14" max="120" /></div>
        </div>
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="wmTile" /> Tile across whole page</label>
          <button class="btn btn-primary" id="wmRun">Apply Watermark & Download</button>
        </div>
        <div class="canvas-stage"><canvas id="wmPreview"></canvas></div>
      </div>`;
    const drawPrev = async () => {
      if (!loaded) return;
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
      const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 0.9 });
      const canvas = root.querySelector('#wmPreview');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const text = root.querySelector('#wmText').value || '';
      const op = Number(root.querySelector('#wmOp').value) / 100;
      const color = root.querySelector('#wmColor').value;
      const size = Number(root.querySelector('#wmSize').value) * 0.9;
      const tile = root.querySelector('#wmTile').checked;
      ctx.save();
      ctx.globalAlpha = op;
      ctx.fillStyle = color;
      ctx.font = `700 ${size}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      if (tile) {
        for (let y = 80; y < canvas.height + 80; y += 150) {
          for (let x = 80; x < canvas.width + 80; x += 240) {
            ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 6); ctx.fillText(text, 0, 0); ctx.restore();
          }
        }
      } else {
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(-Math.PI / 5);
        ctx.fillText(text, 0, 0);
      }
      ctx.restore();
    };
    ['#wmText', '#wmColor', '#wmOp', '#wmSize', '#wmTile'].forEach((s) => root.querySelector(s).addEventListener('input', () => {
      root.querySelector('#wmOpV').textContent = `${root.querySelector('#wmOp').value}%`;
      drawPrev();
    }));
    bindSinglePdfPicker(root, 'wm', docsWithBlob, (f) => { loaded = f; root.querySelector('#wmWork').classList.remove('hidden'); drawPrev(); });
    root.querySelector('#wmRun').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(loaded.bytes);
      const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const text = sanitizePdfText(root.querySelector('#wmText').value);
      const c = hexToRgbNorm(root.querySelector('#wmColor').value);
      const op = Number(root.querySelector('#wmOp').value) / 100;
      const size = Number(root.querySelector('#wmSize').value) || 44;
      const tile = root.querySelector('#wmTile').checked;
      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        if (tile) {
          for (let y = 60; y < height; y += 180) {
            for (let x = 30; x < width; x += 260) {
              page.drawText(text, { x, y, size: size * 0.65, font, color: PDFLib.rgb(c.r, c.g, c.b), opacity: op, rotate: PDFLib.degrees(30) });
            }
          }
        } else {
          const tw = font.widthOfTextAtSize(text, size);
          page.drawText(text, { x: (width - tw * 0.8) / 2, y: height / 2 - 40, size, font, color: PDFLib.rgb(c.r, c.g, c.b), opacity: op, rotate: PDFLib.degrees(35) });
        }
      }
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_watermarked.pdf`);
      toast('Watermarked PDF downloaded!', 'ok');
    });
    return;
  }

  // 11. WATERMARK COVER / REMOVAL WORKFLOW
  if (toolId === 'watermark-cover') {
    let loaded = null;
    let region = null;
    let applyAll = true;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'wc')}
      <div id="wcWork" class="hidden stack">
        <div class="notice notice-info">Drag a rectangle directly on the page preview below to select the watermark region. Choose a cover color and export a <strong>new copy</strong> (your original PDF stays untouched).</div>
        <div class="row-between">
          <div class="row-wrap">
            <label class="row-wrap text-sm">Cover Color <input type="color" id="wcColor" value="#ffffff" style="width:36px;height:30px;border:0;background:none;cursor:pointer" /></label>
            <label class="checkbox-row"><input type="checkbox" id="wcAll" checked /> Apply to all pages</label>
            <button class="btn btn-sm" id="wcClear">Clear Region</button>
          </div>
          <button class="btn btn-primary" id="wcRun" disabled>Export Covered Copy</button>
        </div>
        <div class="canvas-stage">
          <div class="watermark-stage" id="wcStage">
            <canvas id="wcCanvas"></canvas>
            <div class="watermark-box hidden" id="wcBox"></div>
          </div>
        </div>
      </div>`;
    const canvas = root.querySelector('#wcCanvas');
    const box = root.querySelector('#wcBox');
    let startPt = null;

    bindSinglePdfPicker(root, 'wc', docsWithBlob, async (f) => {
      loaded = f;
      root.querySelector('#wcWork').classList.remove('hidden');
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: f.bytes.slice(0) }).promise;
      const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 1.05 });
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    });

    const getRel = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    };
    canvas.addEventListener('pointerdown', (e) => { startPt = getRel(e); box.classList.remove('hidden'); });
    window.addEventListener('pointermove', (e) => {
      if (!startPt) return;
      const cur = getRel(e);
      const x = Math.min(startPt.x, cur.x), y = Math.min(startPt.y, cur.y);
      const w = Math.abs(cur.x - startPt.x), h = Math.abs(cur.y - startPt.y);
      region = { x, y, w, h };
      box.style.left = `${x * 100}%`; box.style.top = `${y * 100}%`;
      box.style.width = `${w * 100}%`; box.style.height = `${h * 100}%`;
    });
    window.addEventListener('pointerup', () => {
      if (startPt && region && region.w > 0.01 && region.h > 0.01) {
        root.querySelector('#wcRun').disabled = false;
      }
      startPt = null;
    });
    root.querySelector('#wcClear').addEventListener('click', () => { region = null; box.classList.add('hidden'); root.querySelector('#wcRun').disabled = true; });
    root.querySelector('#wcAll').addEventListener('change', (e) => { applyAll = e.target.checked; });
    root.querySelector('#wcRun').addEventListener('click', async () => {
      if (!loaded || !region) return;
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(loaded.bytes);
      const c = hexToRgbNorm(root.querySelector('#wcColor').value);
      doc.getPages().forEach((page, i) => {
        if (!applyAll && i > 0) return;
        const { width, height } = page.getSize();
        page.drawRectangle({
          x: region.x * width,
          y: height - (region.y + region.h) * height,
          width: region.w * width,
          height: region.h * height,
          color: PDFLib.rgb(c.r, c.g, c.b),
        });
      });
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_covered.pdf`);
      toast('Exported covered copy (original unchanged)!', 'ok');
    });
    return;
  }

  // 12. PAGE SIZE & ORIENTATION INFO
  if (toolId === 'page-info') {
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'pi')}<div id="piOut"></div>`;
    bindSinglePdfPicker(root, 'pi', docsWithBlob, async (f) => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(f.bytes);
      const rows = doc.getPages().map((p, i) => {
        const { width, height } = p.getSize();
        const rot = p.getRotation().angle;
        const effW = rot % 180 === 90 ? height : width;
        const effH = rot % 180 === 90 ? width : height;
        const mmW = (effW * 25.4 / 72).toFixed(1), mmH = (effH * 25.4 / 72).toFixed(1);
        const inW = (effW / 72).toFixed(2), inH = (effH / 72).toFixed(2);
        return `<tr><td><strong>${i + 1}</strong></td><td class="mono-num">${effW.toFixed(0)} × ${effH.toFixed(0)} pt</td><td class="mono-num">${mmW} × ${mmH} mm</td><td class="mono-num">${inW} × ${inH} in</td><td><span class="badge badge-accent">${detectPageStandard(effW, effH)}</span></td><td>${effW > effH ? 'Landscape' : 'Portrait'}</td><td>${rot}°</td></tr>`;
      }).join('');
      root.querySelector('#piOut').innerHTML = `<div class="row-between mb-1"><strong>${escapeHtml(f.name)} (${doc.getPageCount()} pages · ${formatBytes(f.size)})</strong></div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Page</th><th>Points</th><th>Millimeters</th><th>Inches</th><th>Format</th><th>Orientation</th><th>Rotation</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    });
    return;
  }

  // 13. WORD & PAGE COUNTER
  if (toolId === 'word-counter') {
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'cnt')}<div id="cntOut"></div>`;
    bindSinglePdfPicker(root, 'cnt', docsWithBlob, async (f) => {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: f.bytes.slice(0) }).promise;
      let totalWords = 0, totalChars = 0;
      const rows = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        const txt = tc.items.map((x) => x.str).join(' ').trim();
        const w = countWords(txt);
        totalWords += w;
        totalChars += txt.length;
        rows.push({ i, w, c: txt.length, scan: txt.length < 40 });
      }
      const maxW = Math.max(1, ...rows.map((r) => r.w));
      root.querySelector('#cntOut').innerHTML = `
        <div class="grid grid-4 mb-2">
          <div class="card kpi"><span class="kpi-top">Pages</span><span class="kpi-value">${pdf.numPages}</span></div>
          <div class="card kpi"><span class="kpi-top">Words</span><span class="kpi-value">${totalWords.toLocaleString()}</span></div>
          <div class="card kpi"><span class="kpi-top">Characters</span><span class="kpi-value">${totalChars.toLocaleString()}</span></div>
          <div class="card kpi"><span class="kpi-top">Est. Reading Time</span><span class="kpi-value">${Math.max(1, Math.ceil(totalWords / 220))}m</span></div>
        </div>
        <div class="card stack-sm">${rows.map((r) => `<div class="bar-row"><span class="bar-label">Page ${r.i}${r.scan ? ' (scan?)' : ''}</span><div class="progress-track"><div class="progress-fill" style="width:${(r.w / maxW) * 100}%"></div></div><span class="bar-pct">${r.w}w</span></div>`).join('')}</div>`;
    });
    return;
  }

  // 14. CROP, RESIZE & ADD MARGINS
  if (toolId === 'crop-resize') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'cr')}
      <div id="crWork" class="hidden stack">
        <div class="grid grid-3">
          <div class="field"><label>Target Size</label><select class="select" id="crSize"><option value="KEEP">Keep Original + Margin</option><option value="A4">Resize to A4</option><option value="Letter">Resize to Letter</option><option value="Legal">Resize to Legal</option><option value="A5">Resize to A5</option></select></div>
          <div class="field"><label>Add Margin (pt)</label><input class="input" id="crMargin" type="number" value="28" min="-100" max="150" /></div>
          <div class="field"><label>Crop Trim Inset (pt)</label><input class="input" id="crCrop" type="number" value="0" min="0" max="120" /></div>
        </div>
        <div class="text-xs text-muted">Tip: positive Margin adds white breathing room for handwritten notes; Crop TrimInset shaves edges off scanned borders.</div>
        <div class="row-between"><span></span><button class="btn btn-primary" id="crRun">Apply & Download PDF</button></div>
      </div>`;
    bindSinglePdfPicker(root, 'cr', docsWithBlob, (f) => { loaded = f; root.querySelector('#crWork').classList.remove('hidden'); });
    root.querySelector('#crRun').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const src = await PDFLib.PDFDocument.load(loaded.bytes);
      const out = await PDFLib.PDFDocument.create();
      const target = root.querySelector('#crSize').value;
      const margin = Number(root.querySelector('#crMargin').value) || 0;
      const crop = Number(root.querySelector('#crCrop').value) || 0;
      const embeddedPages = await out.embedPdf(src, src.getPageIndices());
      embeddedPages.forEach((ep, i) => {
        const origSize = src.getPage(i).getSize();
        const cw = Math.max(50, origSize.width - crop * 2);
        const ch = Math.max(50, origSize.height - crop * 2);
        const [tw, th] = target === 'KEEP' ? [cw + margin * 2, ch + margin * 2] : PAGE_SIZES[target];
        const page = out.addPage([tw, th]);
        if (crop > 0 && target === 'KEEP') {
          page.setCropBox(crop, crop, cw, ch);
        }
        const scale = Math.min((tw - Math.max(0, margin) * 2) / origSize.width, (th - Math.max(0, margin) * 2) / origSize.height);
        const dw = origSize.width * scale;
        const dh = origSize.height * scale;
        page.drawPage(ep, { x: (tw - dw) / 2, y: (th - dh) / 2, width: dw, height: dh });
      });
      downloadBlob(new Blob([await out.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_resized.pdf`);
      toast('Resized/margined PDF downloaded!', 'ok');
    });
    return;
  }

  // 15. PDF COMPARISON (Side-by-side canvas + line diff)
  if (toolId === 'compare') {
    let fileA = null, fileB = null;
    root.innerHTML = `
      <div class="grid grid-2 mb-2">
        <div class="card card-soft" style="padding:14px"><label class="field-label">PDF A (Original)</label><input type="file" id="cmpA" accept="application/pdf" class="input mt-1" /></div>
        <div class="card card-soft" style="padding:14px"><label class="field-label">PDF B (Updated)</label><input type="file" id="cmpB" accept="application/pdf" class="input mt-1" /></div>
      </div>
      <div class="row-between mb-2">
        <div class="row-wrap"><label class="text-sm">Page:</label><input type="number" id="cmpPg" class="input" value="1" min="1" style="width:76px" /></div>
        <button class="btn btn-primary" id="cmpGo" disabled>Compare PDFs</button>
      </div>
      <div class="grid grid-2 mb-2">
        <div class="canvas-stage" style="min-height:200px"><canvas id="cmpCanA"></canvas></div>
        <div class="canvas-stage" style="min-height:200px"><canvas id="cmpCanB"></canvas></div>
      </div>
      <div id="cmpStats" class="row-wrap mb-1"></div>
      <div class="diff-box" id="cmpDiff"><div class="diff-line text-muted">Upload two PDFs and click Compare PDFs to see line-by-line differences.</div></div>`;
    const checkReady = () => { root.querySelector('#cmpGo').disabled = !(fileA && fileB); };
    root.querySelector('#cmpA').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) fileA = new Uint8Array(await f.arrayBuffer()); checkReady(); });
    root.querySelector('#cmpB').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) fileB = new Uint8Array(await f.arrayBuffer()); checkReady(); });
    root.querySelector('#cmpGo').addEventListener('click', async () => {
      const pdfjs = await loadPdfJs();
      const [docA, docB] = await Promise.all([
        pdfjs.getDocument({ data: fileA.slice(0) }).promise,
        pdfjs.getDocument({ data: fileB.slice(0) }).promise,
      ]);
      const pgNum = Math.max(1, parseInt(root.querySelector('#cmpPg').value, 10) || 1);
      const renderOne = async (doc, canId) => {
        const p = Math.min(pgNum, doc.numPages);
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 0.72 });
        const can = root.querySelector(canId);
        can.width = Math.round(vp.width); can.height = Math.round(vp.height);
        await page.render({ canvasContext: can.getContext('2d'), viewport: vp }).promise;
        const tc = await page.getTextContent();
        return tc.items.map((x) => x.str + (x.hasEOL ? '\n' : ' ')).join('').trim();
      };
      const [txtA, txtB] = await Promise.all([renderOne(docA, '#cmpCanA'), renderOne(docB, '#cmpCanB')]);
      const diff = computeLineDiff(txtA, txtB);
      root.querySelector('#cmpStats').innerHTML = `<span class="badge badge-ok">+${diff.added} added</span><span class="badge badge-bad">-${diff.removed} removed</span><span class="badge">A: ${docA.numPages}p · B: ${docB.numPages}p</span>`;
      root.querySelector('#cmpDiff').innerHTML = diff.lines.map((l) => `<div class="diff-line ${l.type === 'add' ? 'diff-add' : l.type === 'del' ? 'diff-del' : ''}">${l.type === 'add' ? '+ ' : l.type === 'del' ? '- ' : '  '}${escapeHtml(l.line)}</div>`).join('');
    });
    return;
  }

  // 16. N-UP LAYOUTS
  if (toolId === 'n-up') {
    let loaded = null;
    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'nup')}
      <div id="nupWork" class="hidden stack">
        <div class="grid grid-3">
          <div class="field"><label>Pages per Sheet</label><select class="select" id="nupN"><option value="2">2-up (2×1)</option><option value="4" selected>4-up (2×2)</option><option value="6">6-up (3×2)</option><option value="9">9-up (3×3)</option></select></div>
          <div class="field"><label>Sheet Orientation</label><select class="select" id="nupOrient"><option value="landscape" selected>Landscape A4</option><option value="portrait">Portrait A4</option></select></div>
          <div class="field"><label>Gap (pt)</label><input class="input" id="nupGap" type="number" value="14" min="0" max="40" /></div>
        </div>
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="nupBorder" checked /> Draw light border around cells</label>
          <button class="btn btn-primary" id="nupRun">Create N-up PDF</button>
        </div>
      </div>`;
    bindSinglePdfPicker(root, 'nup', docsWithBlob, (f) => { loaded = f; root.querySelector('#nupWork').classList.remove('hidden'); });
    root.querySelector('#nupRun').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const src = await PDFLib.PDFDocument.load(loaded.bytes);
      const out = await PDFLib.PDFDocument.create();
      const n = Number(root.querySelector('#nupN').value);
      const layout = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3] }[n];
      const [cols, rows] = layout;
      const orient = root.querySelector('#nupOrient').value;
      const gap = Number(root.querySelector('#nupGap').value) || 0;
      const border = root.querySelector('#nupBorder').checked;
      let [sw, sh] = PAGE_SIZES.A4;
      if (orient === 'landscape') [sw, sh] = [sh, sw];
      const cellW = (sw - gap * (cols + 1)) / cols;
      const cellH = (sh - gap * (rows + 1)) / rows;
      const embedded = await out.embedPdf(src, src.getPageIndices());
      for (let i = 0; i < embedded.length; i += n) {
        const sheet = out.addPage([sw, sh]);
        for (let k = 0; k < n && i + k < embedded.length; k++) {
          const ep = embedded[i + k];
          const col = k % cols;
          const row = Math.floor(k / cols);
          const cx = gap + col * (cellW + gap);
          const cy = sh - gap - (row + 1) * cellH - row * gap;
          const scale = Math.min(cellW / ep.width, cellH / ep.height);
          const dw = ep.width * scale, dh = ep.height * scale;
          sheet.drawPage(ep, { x: cx + (cellW - dw) / 2, y: cy + (cellH - dh) / 2, width: dw, height: dh });
          if (border) sheet.drawRectangle({ x: cx, y: cy, width: cellW, height: cellH, borderColor: PDFLib.rgb(0.8, 0.82, 0.86), borderWidth: 0.6 });
        }
      }
      downloadBlob(new Blob([await out.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_${n}up.pdf`);
      toast(`Created ${n}-up handout PDF!`, 'ok');
    });
    return;
  }

  // 17. PDF ANNOTATIONS & SIGNATURES
  if (toolId === 'annotate-sign') {
    let loaded = null;
    let mode = 'pen';
    let color = '#e11d48';
    let curPage = 1;
    let totalPages = 1;
    let baseImg = null;
    let overlayCanvas = null;

    root.innerHTML = `${createSinglePdfPickerHtml(docsWithBlob, 'an')}
      <div id="anWork" class="hidden stack">
        <div class="row-between">
          <div class="row-wrap">
            <button class="btn btn-xs btn-soft" data-anm="pen">Pen</button>
            <button class="btn btn-xs" data-anm="highlight">Highlight</button>
            <button class="btn btn-xs" data-anm="text">Add Text</button>
            <button class="btn btn-xs" data-anm="sign">Stamp Typed Sign</button>
            <input type="color" id="anCol" value="#e11d48" style="width:32px;height:26px;border:0;background:none;cursor:pointer" />
            <input class="input" id="anTxt" placeholder="Note or signature text" value="Reviewed" style="width:170px;padding:4px 8px" />
          </div>
          <div class="row-wrap">
            <button class="btn btn-xs" id="anPrev">←</button>
            <span class="text-xs mono-num" id="anPgLbl">1 / 1</span>
            <button class="btn btn-xs" id="anNext">→</button>
            <button class="btn btn-xs" id="anClear">Clear Marks</button>
            <button class="btn btn-primary btn-sm" id="anExport">Export Annotated PDF</button>
          </div>
        </div>
        <div class="canvas-stage">
          <div class="watermark-stage">
            <canvas id="anBase"></canvas>
            <canvas id="anDraw" style="position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;background:transparent;box-shadow:none"></canvas>
          </div>
        </div>
      </div>`;

    const baseCan = root.querySelector('#anBase');
    overlayCanvas = root.querySelector('#anDraw');
    const octx = overlayCanvas.getContext('2d');
    const pageOverlays = {};

    const renderPage = async () => {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: loaded.bytes.slice(0) }).promise;
      totalPages = pdf.numPages;
      curPage = Math.max(1, Math.min(totalPages, curPage));
      const page = await pdf.getPage(curPage);
      const vp = page.getViewport({ scale: 1.15 });
      baseCan.width = Math.round(vp.width);
      baseCan.height = Math.round(vp.height);
      overlayCanvas.width = baseCan.width;
      overlayCanvas.height = baseCan.height;
      await page.render({ canvasContext: baseCan.getContext('2d'), viewport: vp }).promise;
      octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      if (pageOverlays[curPage]) {
        const img = new Image();
        img.onload = () => octx.drawImage(img, 0, 0);
        img.src = pageOverlays[curPage];
      }
      root.querySelector('#anPgLbl').textContent = `${curPage} / ${totalPages}`;
    };

    const saveOverlay = () => { pageOverlays[curPage] = overlayCanvas.toDataURL('image/png'); };

    root.querySelectorAll('[data-anm]').forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.anm;
      root.querySelectorAll('[data-anm]').forEach((x) => x.classList.toggle('btn-soft', x === b));
    }));
    root.querySelector('#anCol').addEventListener('input', (e) => { color = e.target.value; });
    root.querySelector('#anClear').addEventListener('click', () => { octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); delete pageOverlays[curPage]; });
    root.querySelector('#anPrev').addEventListener('click', () => { saveOverlay(); curPage--; renderPage(); });
    root.querySelector('#anNext').addEventListener('click', () => { saveOverlay(); curPage++; renderPage(); });

    let drawing = false;
    const pt = (e) => {
      const r = overlayCanvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * overlayCanvas.width, y: ((e.clientY - r.top) / r.height) * overlayCanvas.height };
    };
    overlayCanvas.addEventListener('pointerdown', (e) => {
      const p = pt(e);
      if (mode === 'text' || mode === 'sign') {
        const txt = root.querySelector('#anTxt').value || 'Note';
        octx.save();
        octx.fillStyle = color;
        octx.font = mode === 'sign' ? 'italic 700 32px Georgia, serif' : '600 18px Inter, sans-serif';
        octx.fillText(txt, p.x, p.y);
        octx.restore();
        saveOverlay();
        return;
      }
      drawing = true;
      octx.beginPath();
      octx.moveTo(p.x, p.y);
    });
    overlayCanvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = pt(e);
      octx.save();
      octx.strokeStyle = mode === 'highlight' ? `${color}55` : color;
      octx.lineWidth = mode === 'highlight' ? 18 : 3;
      octx.lineCap = 'round';
      octx.lineJoin = 'round';
      octx.lineTo(p.x, p.y);
      octx.stroke();
      octx.restore();
    });
    window.addEventListener('pointerup', () => { if (drawing) { drawing = false; saveOverlay(); } });

    bindSinglePdfPicker(root, 'an', docsWithBlob, async (f) => {
      loaded = f; curPage = 1;
      root.querySelector('#anWork').classList.remove('hidden');
      await renderPage();
    });

    root.querySelector('#anExport').addEventListener('click', async () => {
      saveOverlay();
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.load(loaded.bytes);
      for (const [pStr, dataUrl] of Object.entries(pageOverlays)) {
        const idx = Number(pStr) - 1;
        if (idx < 0 || idx >= doc.getPageCount()) continue;
        const page = doc.getPage(idx);
        const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
        const png = await doc.embedPng(pngBytes);
        const { width, height } = page.getSize();
        page.drawImage(png, { x: 0, y: 0, width, height });
      }
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${loaded.name.replace(/\.pdf$/i, '')}_annotated.pdf`);
      toast('Annotated PDF exported!', 'ok');
    });
    return;
  }

  // 18. TEXT TO PDF
  if (toolId === 'text-to-pdf') {
    root.innerHTML = `
      <div class="grid grid-3 mb-2">
        <div class="field"><label>Title / Filename</label><input class="input" id="t2pTitle" value="Study_Summary" /></div>
        <div class="field"><label>Page Size</label><select class="select" id="t2pSize"><option value="A4">A4</option><option value="Letter">Letter</option></select></div>
        <div class="field"><label>Font Size (pt)</label><input class="input" id="t2pFs" type="number" value="11" min="8" max="20" /></div>
      </div>
      <textarea class="textarea" id="t2pText" style="min-height:240px" placeholder="Paste or type your study notes here..."></textarea>
      <div class="row-between mt-2">
        <span class="text-xs text-muted" id="t2pCount">0 words</span>
        <button class="btn btn-primary" id="t2pRun">Generate & Download PDF</button>
      </div>`;
    root.querySelector('#t2pText').addEventListener('input', (e) => {
      root.querySelector('#t2pCount').textContent = `${countWords(e.target.value)} words`;
    });
    root.querySelector('#t2pRun').addEventListener('click', async () => {
      const text = sanitizePdfText(root.querySelector('#t2pText').value || '');
      if (!text.trim()) return toast('Enter some text first.', 'warn');
      const title = sanitizePdfText(root.querySelector('#t2pTitle').value || 'StudyDesk_Text');
      const [pw, ph] = PAGE_SIZES[root.querySelector('#t2pSize').value];
      const fs = Number(root.querySelector('#t2pFs').value) || 11;
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.create();
      const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      const bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const margin = 48, maxW = pw - margin * 2, lh = fs * 1.48;
      let page = doc.addPage([pw, ph]);
      page.drawText(title, { x: margin, y: ph - margin, size: fs + 6, font: bold, color: PDFLib.rgb(0.12, 0.14, 0.22) });
      let y = ph - margin - 32;
      for (const para of text.split('\n')) {
        const words = para.split(/\s+/).filter(Boolean);
        if (!words.length) { y -= lh * 0.7; continue; }
        let line = '';
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (font.widthOfTextAtSize(test, fs) > maxW) {
            if (y < margin + lh) { page = doc.addPage([pw, ph]); y = ph - margin; }
            page.drawText(line, { x: margin, y, size: fs, font, color: PDFLib.rgb(0.14, 0.16, 0.22) });
            y -= lh;
            line = w;
          } else line = test;
        }
        if (line) {
          if (y < margin + lh) { page = doc.addPage([pw, ph]); y = ph - margin; }
          page.drawText(line, { x: margin, y, size: fs, font, color: PDFLib.rgb(0.14, 0.16, 0.22) });
          y -= lh;
        }
      }
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${title.replace(/\s+/g, '_')}.pdf`);
      toast(`Created ${doc.getPageCount()}-page PDF!`, 'ok');
    });
    return;
  }

  // 19. MARKDOWN TO PDF
  if (toolId === 'markdown-to-pdf') {
    const sampleMd = `# Revision Sheet — Dynamic Programming\n\n## Core Properties\n\n- **Optimal substructure**: optimum built from sub-solutions\n- **Overlapping subproblems**: repeated states cached\n\n> Tip: Always define state, base case, and transition before coding.\n\n\`\`\`\ndp[i][c] = max(dp[i-1][c], val[i] + dp[i-1][c - wt[i]])\n\`\`\`\n\nGenerated locally by StudyDesk.`;
    root.innerHTML = `
      <div class="row-between mb-2">
        <input class="input" id="mdPdfTitle" value="Markdown_Notes" style="max-width:260px" />
        <button class="btn btn-primary" id="mdPdfBtn">Export PDF</button>
      </div>
      <div class="grid grid-2">
        <textarea class="textarea mono" id="mdPdfIn" style="min-height:320px">${escapeHtml(sampleMd)}</textarea>
        <div class="card md-preview" id="mdPdfPrev" style="max-height:360px;overflow:auto;background:var(--surface-solid)"></div>
      </div>`;
    const inp = root.querySelector('#mdPdfIn');
    const prev = root.querySelector('#mdPdfPrev');
    const updatePrev = () => { prev.innerHTML = renderMarkdown(inp.value); };
    inp.addEventListener('input', updatePrev);
    updatePrev();

    root.querySelector('#mdPdfBtn').addEventListener('click', async () => {
      const PDFLib = await loadPdfLib();
      const doc = await PDFLib.PDFDocument.create();
      const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      const bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const mono = await doc.embedFont(PDFLib.StandardFonts.Courier);
      const [pw, ph] = PAGE_SIZES.A4;
      const margin = 48, maxW = pw - margin * 2;
      let page = doc.addPage([pw, ph]);
      let y = ph - margin;
      const ensure = (need) => { if (y < margin + need) { page = doc.addPage([pw, ph]); y = ph - margin; } };

      const wrapDraw = (text, fObj, size, color, xOffset = 0) => {
        const clean = sanitizePdfText(text);
        const words = clean.split(/\s+/).filter(Boolean);
        let line = '';
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (fObj.widthOfTextAtSize(test, size) > maxW - xOffset) {
            ensure(size * 1.5);
            page.drawText(line, { x: margin + xOffset, y, size, font: fObj, color });
            y -= size * 1.48;
            line = w;
          } else line = test;
        }
        if (line) {
          ensure(size * 1.5);
          page.drawText(line, { x: margin + xOffset, y, size, font: fObj, color });
          y -= size * 1.48;
        }
      };

      let inCode = false;
      for (const rawLine of inp.value.replace(/\r\n/g, '\n').split('\n')) {
        if (rawLine.trim().startsWith('```')) { inCode = !inCode; y -= 4; continue; }
        if (inCode) {
          ensure(16);
          page.drawRectangle({ x: margin - 4, y: y - 4, width: maxW + 8, height: 15, color: PDFLib.rgb(0.94, 0.95, 0.97) });
          page.drawText(sanitizePdfText(rawLine), { x: margin + 4, y, size: 9.5, font: mono, color: PDFLib.rgb(0.15, 0.17, 0.25) });
          y -= 14;
          continue;
        }
        const t = rawLine.trim();
        if (!t) { y -= 7; continue; }
        if (t.startsWith('# ')) { y -= 6; wrapDraw(t.slice(2), bold, 19, PDFLib.rgb(0.1, 0.12, 0.22)); y -= 4; }
        else if (t.startsWith('## ')) { y -= 6; wrapDraw(t.slice(3), bold, 14.5, PDFLib.rgb(0.2, 0.22, 0.36)); }
        else if (t.startsWith('### ')) { y -= 4; wrapDraw(t.slice(4), bold, 12, PDFLib.rgb(0.25, 0.27, 0.4)); }
        else if (t.startsWith('> ')) { wrapDraw(t.slice(2).replace(/\*\*/g, ''), font, 10.5, PDFLib.rgb(0.35, 0.38, 0.48), 14); }
        else if (/^[-*]\s+/.test(t)) { wrapDraw(`* ${t.slice(2).replace(/\*\*/g, '')}`, font, 10.8, PDFLib.rgb(0.16, 0.18, 0.24), 10); }
        else wrapDraw(t.replace(/\*\*/g, '').replace(/`/g, ''), font, 10.8, PDFLib.rgb(0.16, 0.18, 0.24));
      }
      const title = (root.querySelector('#mdPdfTitle').value || 'Markdown_Notes').replace(/\s+/g, '_');
      downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `${title}.pdf`);
      toast('Markdown exported as PDF!', 'ok');
    });
  }
}
