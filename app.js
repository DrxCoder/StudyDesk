/* ==========================================================================
   StudyDesk — Main Application Controller (app.js)
   Orchestrates all 10 sections, dynamic palettes, IndexedDB state,
   modals, Question Info drawer, test runner, 3D flashcards & SVG charts.
   ========================================================================== */

import {
  db,
  uid,
  escapeHtml,
  formatBytes,
  formatDate,
  countWords,
  downloadBlob,
  renderMarkdown,
  DIFFICULTY_META,
  QUESTION_TYPE_META,
  pickBestOllamaModel,
  seedIfEmpty,
  loadSampleData,
  ingestPdfFile,
  renderDocPageToCanvas,
  exportCoveredPdfCopy,
  decompressGzipToText,
  buildCombinedDocumentText,
  extractQuestionsFromDoc,
  organizeFolderByBookmarksAndAI,
  OFFICIAL_SYLLABI,
  fetchOfficialSyllabusFromWeb,
  parseSyllabusOutlineText,
  organizeFolderBySyllabusAndContents,
  pullOtherPdfsIntoFolderTree,
  rebalanceQuestionBankKeys,
  summarizeSetStructures,
  findCommonTopicsAcrossPdfs,
  buildCommonSectionAcrossPdfs,
  analyzeQuestionsWithAI,
  getOllamaConfig,
  checkOllamaStatus,
  generateStudyNotesAI,
  generateQuestionsAI,
  generateFlashcardsAI,
  solveQuestionAI,
  suggestDifficultyAI,
  checkLocalServer,
  getVendorStatus,
  exportWorkspaceBackup,
  importWorkspaceBackup,
} from './engine.js';
import { runOcrOnSource, cleanOcrClutter, OCR_LANGUAGES } from './ocr.js';
import { renderPdfToolsView, PDF_TOOLS } from './pdf-tools.js';
import { renderToolHubView, HUB_TOOLS } from './tool-hub.js';

const SECTION_META = {
  overview: { title: 'Overview', sub: 'Your local-first study command center' },
  library: { title: 'PDF library', sub: 'Upload, inspect, edit extracted text & preserve originals' },
  folders: { title: 'Exam folders', sub: 'Organize exams by subject, chapter, and custom topics' },
  scanned: { title: 'Scanned PDFs', sub: 'Local Tesseract.js OCR & watermark region covering' },
  'pdf-tools': { title: 'PDF tools', sub: '26 local PDF utilities inspired by Jellykit' },
  tools: { title: 'Tools catalog', sub: 'Everyday text, data, image, color & unit utilities' },
  notes: { title: 'Study notes', sub: 'Grounded concise notes, detailed guides & key concepts' },
  practice: { title: 'Practice tests', sub: 'Question bank, difficulty tiers, practice & mock exams' },
  flashcards: { title: 'Flashcards', sub: 'Active recall decks with spaced review tracking' },
  performance: { title: 'Performance', sub: 'Accuracy trends, weak topics & review analytics' },
};

const app = {
  section: 'overview',
  serverInfo: null,
  ollama: { online: false, models: [] },
  practiceTab: 'journey', // 'journey' | 'runner' | 'bank'
  activeTest: null,
  pdfToolInitialId: null,
  notesFilter: { folderId: '', type: 'all' },
  bankFilter: { folderId: '', subject: '', topic: '', difficulty: '', origin: '', qType: '', search: '' },
  cardFilter: { subject: '', topic: '', folderId: '' },
  cardState: { index: 0, flipped: false },
  libFilter: { search: '', folderId: '', docType: '' },
  selectedFolderId: null,
  folderView: localStorage.getItem('studydesk_folder_view') || 'detailed', // 'detailed' | 'list' | 'icons'
  folderDocTab: 'all', // 'all' | 'notes' | 'questions' | 'reference'
  folderDetailTab: 'topics', // 'topics' | 'files' | 'summary'
};

const FOLDER_ICONS = {
  folder:    { label: 'Folder',     svg: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>' },
  cpu:       { label: 'CS / Tech',  svg: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>' },
  book:      { label: 'Book',       svg: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>' },
  atom:      { label: 'Science',    svg: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-45 12 12)"/>' },
  flask:     { label: 'Chemistry',  svg: '<path d="M10 2v7.31L4.6 19.2A1.5 1.5 0 0 0 5.9 21h12.2a1.5 1.5 0 0 0 1.3-1.8L14 9.31V2"/><path d="M8.5 2h7M7 16h10"/>' },
  brain:     { label: 'Logic / AI', svg: '<path d="M9.5 2a3.5 3.5 0 0 0-3.2 2.1A3 3 0 0 0 4 9.8a3.5 3.5 0 0 0 .8 6.8A3 3 0 0 0 9.5 20H12V2H9.5z"/><path d="M14.5 2A3.5 3.5 0 0 1 17.7 4.1a3 3 0 0 1 2.3 5.7 3.5 3.5 0 0 1-.8 6.8A3 3 0 0 1 14.5 20H12V2h2.5z"/>' },
  layers:    { label: 'Systems',    svg: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>' },
  calculator:{ label: 'Math',       svg: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v3M8 19h4"/>' },
  scale:     { label: 'Law',        svg: '<path d="M12 3v18M5 21h14M3 7h18"/><path d="M6 7l-3 7h6l-3-7zM18 7l-3 7h6l-3-7z"/>' },
  globe:     { label: 'Geography',  svg: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>' },
  compass:   { label: 'Strategy',   svg: '<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>' },
  briefcase: { label: 'Business',   svg: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>' },
  award:     { label: 'Exam Prep',  svg: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>' },
  target:    { label: 'Goals',      svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>' },
  chart:     { label: 'Economics',  svg: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>' },
  sparkles:  { label: 'Revision',   svg: '<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/>' },
};

const DOC_TYPE_META = {
  notes:     { key: 'notes',     label: 'Notes',     full: 'Notes PDF',            cls: 'pdf-cat-notes' },
  questions: { key: 'questions', label: 'Questions', full: 'Questions PDF',        cls: 'pdf-cat-questions' },
  reference: { key: 'reference', label: 'Reference', full: 'Reference / Syllabus', cls: 'pdf-cat-reference' },
};

function folderIconSvg(iconKey = 'folder', size = 20) {
  const def = FOLDER_ICONS[iconKey] || FOLDER_ICONS.folder;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${def.svg}</svg>`;
}

function getFolderBreadcrumbs(folders, folderId) {
  const map = Object.fromEntries(folders.map((f) => [f.id, f]));
  const chain = [];
  let cur = map[folderId];
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId ? map[cur.parentId] : null;
  }
  return chain;
}

function getDescendantFolderIds(folders, rootId) {
  const ids = new Set([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        added = true;
      }
    }
  }
  return ids;
}

function buildFolderOptionsHtml(folders, selectedId = '', parentId = '', depth = 0) {
  const children = folders
    .filter((f) => (f.parentId || '') === (parentId || ''))
    .sort((a, b) => a.name.localeCompare(b.name));
  return children
    .map((f) => {
      const indent = depth > 0 ? `${' '.repeat(depth)}↳ ` : '';
      return `<option value="${f.id}" ${f.id === selectedId ? 'selected' : ''}>${indent}${escapeHtml(f.name)}</option>${buildFolderOptionsHtml(folders, selectedId, f.id, depth + 1)}`;
    })
    .join('');
}

/* ==========================================================================
   DOM Helpers: Toast, Progress Banner, Modal, Drawer
   ========================================================================== */
function toast(message, kind = 'info', duration = 3400) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const dot = kind === 'ok' ? '●' : kind === 'bad' ? '✕' : kind === 'warn' ? '!' : 'i';
  el.innerHTML = `<span style="font-weight:800;color:var(--${kind === 'info' ? 'accent' : kind})">${dot}</span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, duration);
}

function showTask(title, pct = 0, detail = '') {
  const el = document.getElementById('taskToast');
  el.hidden = false;
  document.getElementById('taskToastTitle').textContent = title;
  document.getElementById('taskToastPct').textContent = `${Math.round(pct)}%`;
  document.getElementById('taskToastDetail').textContent = detail;
  document.getElementById('taskToastBar').style.width = `${Math.min(100, Math.max(0, pct))}%`;
}

function hideTask() {
  document.getElementById('taskToast').hidden = true;
}

function openModal({ title, subtitle = '', bodyHtml = '', footerHtml = '', wide = false, onMount = null }) {
  const backdrop = document.getElementById('modalBackdrop');
  const panel = document.getElementById('modalPanel');
  panel.classList.toggle('wide', !!wide);
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalSubtitle').textContent = subtitle;
  const body = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');
  body.innerHTML = bodyHtml;
  footer.innerHTML = footerHtml;
  backdrop.hidden = false;
  if (onMount) onMount(body, footer, closeModal);
}

function closeModal() {
  document.getElementById('modalBackdrop').hidden = true;
}

function openDrawer({ title, badgesHtml = '', bodyHtml = '', onMount = null }) {
  document.getElementById('drawerTitle').textContent = title;
  document.getElementById('drawerBadges').innerHTML = badgesHtml;
  const body = document.getElementById('drawerBody');
  body.innerHTML = bodyHtml;
  document.getElementById('drawerBackdrop').hidden = false;
  if (onMount) onMount(body, closeDrawer);
}

function closeDrawer() {
  document.getElementById('drawerBackdrop').hidden = true;
}

/* ==========================================================================
   Navigation, Theme, Counters & Ollama Status
   ========================================================================== */
async function updateSidebarCounts() {
  const [docs, folders, notes, qs, cards] = await Promise.all([
    db.getAll('documents'),
    db.getAll('folders'),
    db.getAll('notes'),
    db.getAll('questions'),
    db.getAll('flashcards'),
  ]);
  const scannedDocs = docs.filter((d) => d.isScanned || (d.pages || []).some((p) => p.isScanned));
  document.getElementById('navCountDocs').textContent = docs.length;
  document.getElementById('navCountFolders').textContent = folders.length;
  document.getElementById('navCountScanned').textContent = scannedDocs.length;
  document.getElementById('navCountNotes').textContent = notes.length;
  document.getElementById('navCountQuestions').textContent = qs.length;
  document.getElementById('navCountCards').textContent = cards.length;
}

async function refreshOllamaIndicator() {
  const cfg = await getOllamaConfig();
  const status = await checkOllamaStatus(cfg.host);
  app.ollama = status;
  const dot = document.getElementById('ollamaStatusDot');
  const title = document.getElementById('ollamaStatusTitle');
  const sub = document.getElementById('ollamaStatusSub');
  dot.classList.remove('online', 'offline');
  if (status.online) {
    dot.classList.add('online');
    if (status.models.length) {
      title.textContent = 'Local AI: Ollama';
      const preferred = pickBestOllamaModel(status.models);
      const m = cfg.model && status.models.includes(cfg.model) && !(/1b/i.test(cfg.model) && !/1b/i.test(preferred))
        ? cfg.model
        : preferred;
      if (m && m !== cfg.model) await db.setSetting('ollamaModel', m);
      sub.textContent = m;
    } else {
      title.textContent = 'Local AI: Fast Mode';
      sub.textContent = 'Pull model for full LLM';
    }
  } else {
    dot.classList.add('offline');
    title.textContent = 'Local AI: Fast Mode';
    sub.textContent = 'Extractive fallback ready';
  }
}

function setTheme(mode) {
  document.documentElement.setAttribute('data-theme', mode);
  localStorage.setItem('studydesk_theme', mode);
  db.setSetting('theme', mode).catch(() => {});
}

async function navigate(section, extra = {}) {
  if (!SECTION_META[section]) section = 'overview';
  app.section = section;
  if (extra.practiceTab) app.practiceTab = extra.practiceTab;
  if (extra.toolId) app.pdfToolInitialId = extra.toolId;
  else app.pdfToolInitialId = null;
  if (extra.folderId) app.selectedFolderId = extra.folderId;
  if (extra.bankFilter) app.bankFilter = { ...app.bankFilter, ...extra.bankFilter };

  document.documentElement.setAttribute('data-section', section);
  document.body.setAttribute('data-section', section);
  localStorage.setItem('studydesk_section', section);
  db.setSetting('lastSection', section).catch(() => {});

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.section === section);
  });
  document.getElementById('pageTitle').textContent = SECTION_META[section].title;
  document.getElementById('pageSubtitle').textContent = SECTION_META[section].sub;

  // Close mobile sidebar
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarBackdrop').classList.remove('open');

  await updateSidebarCounts();
  const main = document.getElementById('mainContent');
  main.scrollTop = 0;

  const ctx = { toast, navigate, refresh: () => navigate(app.section), openQuestionInfo, openPageInspector, openWatermarkModal, triggerUploadModal, initialToolId: app.pdfToolInitialId };

  switch (section) {
    case 'overview': return renderOverview(main, ctx);
    case 'library': return renderLibrary(main, ctx);
    case 'folders': return renderFolders(main, ctx);
    case 'scanned': return renderScanned(main, ctx);
    case 'pdf-tools': return renderPdfToolsView(main, ctx);
    case 'tools': return renderToolHubView(main, ctx);
    case 'notes': return renderNotes(main, ctx);
    case 'practice': return renderPractice(main, ctx);
    case 'flashcards': return renderFlashcards(main, ctx);
    case 'performance': return renderPerformance(main, ctx);
  }
}

/* ==========================================================================
   Upload & Ingestion Modal (multiple PDFs, auto-OCR, folder/topic)
   ========================================================================== */
async function triggerUploadModal(preselectedFiles = null, defaultFolderId = '', defaultDocType = 'auto') {
  const folders = await db.getAll('folders');
  const folderOptions = buildFolderOptionsHtml(folders, defaultFolderId);
  openModal({
    title: 'Upload PDFs to StudyDesk',
    subtitle: 'Auto-detects Notes vs Questions, compresses text (.txt.gz), matches answers/solutions & creates topic sections.',
    bodyHtml: `
      <div class="stack">
        <div class="dropzone" id="upDrop">
          <div class="dropzone-icon">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15V3m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
          </div>
          <h3 id="upDropTitle">Drop one or more PDFs here</h3>
          <p id="upDropSub">Or click to select files from your computer</p>
          <input type="file" id="upFiles" accept="application/pdf,.pdf" multiple hidden />
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Assign to Folder / Subfolder</label>
            <select class="select" id="upFolder">
              <option value="">Unassigned</option>
              ${folderOptions}
            </select>
          </div>
          <div class="field"><label>PDF Category</label>
            <select class="select" id="upDocType">
              <option value="auto" ${defaultDocType === 'auto' ? 'selected' : ''}>Auto-Detect (AI / Smart)</option>
              <option value="notes" ${defaultDocType === 'notes' ? 'selected' : ''}>Notes PDF (auto-short notes)</option>
              <option value="questions" ${defaultDocType === 'questions' ? 'selected' : ''}>Questions PDF (match answers)</option>
              <option value="reference" ${defaultDocType === 'reference' ? 'selected' : ''}>Reference / Syllabus</option>
            </select>
          </div>
          <div class="field"><label>Subject</label><input class="input" id="upSubject" placeholder="e.g. Operating Systems" /></div>
          <div class="field"><label>Chapter / Custom Topic</label><input class="input" id="upTopic" placeholder="e.g. Paging & TLB" /></div>
        </div>
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="upAutoOcr" /> Auto-OCR scanned pages now (unchecked = instant upload; run OCR later in Scanned PDFs)</label>
          <select class="select" id="upOcrLang" style="width:170px">
            ${OCR_LANGUAGES.map((l) => `<option value="${l.code}">${escapeHtml(l.label)}</option>`).join('')}
          </select>
        </div>
      </div>`,
    footerHtml: `<button class="btn" id="upCancel">Cancel</button><button class="btn btn-primary" id="upStart" disabled>Process & Save PDFs</button>`,
    onMount(body, footer, close) {
      let chosen = preselectedFiles ? [...preselectedFiles] : [];
      const updateLabel = () => {
        const title = body.querySelector('#upDropTitle');
        const sub = body.querySelector('#upDropSub');
        const btn = footer.querySelector('#upStart');
        if (chosen.length) {
          title.textContent = `${chosen.length} PDF(s) ready`;
          sub.textContent = chosen.map((f) => `${f.name} (${formatBytes(f.size)})`).join(' · ');
          btn.disabled = false;
        } else {
          title.textContent = 'Drop one or more PDFs here';
          sub.textContent = 'Or click to select files from your computer';
          btn.disabled = true;
        }
      };
      const drop = body.querySelector('#upDrop');
      const inp = body.querySelector('#upFiles');
      drop.addEventListener('click', () => inp.click());
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); drop.classList.remove('dragover');
        chosen = [...e.dataTransfer.files].filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
        updateLabel();
      });
      inp.addEventListener('change', () => {
        chosen = [...inp.files].filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
        updateLabel();
      });
      updateLabel();

      footer.querySelector('#upCancel').addEventListener('click', close);
      footer.querySelector('#upStart').addEventListener('click', async () => {
        const opts = {
          folderId: body.querySelector('#upFolder').value,
          docType: body.querySelector('#upDocType').value || 'notes',
          subject: body.querySelector('#upSubject').value.trim() || 'General',
          chapter: '',
          topic: body.querySelector('#upTopic').value.trim(),
          autoOcr: body.querySelector('#upAutoOcr').checked,
          ocrLang: body.querySelector('#upOcrLang').value,
        };
        close();
        try {
          let totalCopied = 0;
          let totalNotes = 0;
          for (let i = 0; i < chosen.length; i++) {
            const f = chosen[i];
            showTask(`Scanning ${f.name} (${i + 1}/${chosen.length})`, 5, 'Starting local PDF pipeline...');
            const rec = await ingestPdfFile(f, opts, ({ stage, pct, detail }) => {
              showTask(`${stage} (${i + 1}/${chosen.length})`, pct, detail);
            });
            totalCopied += rec?.extractedQuestionCount || 0;
            totalNotes += rec?.autoNotesCount || 0;
          }
          toast(`Uploaded ${chosen.length} PDF(s) · ${totalCopied} Qs matched · ${totalNotes} short note(s) built · text compressed (.txt.gz)!`, 'ok', 5200);
          await updateSidebarCounts();
          if (app.section === 'overview' || app.section === 'library' || app.section === 'folders' || app.section === 'scanned') {
            navigate(app.section);
          }
        } catch (err) {
          toast(`PDF error: ${err.message}`, 'bad', 5000);
        } finally {
          hideTask();
        }
      });
    },
  });
}

/* ==========================================================================
   Page-by-Page Text Inspector & Correction Modal
   ========================================================================== */
async function openPageInspector(docId, startPage = 1) {
  const doc = await db.get('documents', docId);
  if (!doc) return;
  let curPage = Math.max(1, Math.min(doc.pageCount || 1, startPage));

  openModal({
    title: doc.fileName,
    subtitle: `${doc.pageCount} pages · Original PDF preserved separately · Edit OCR/extracted text freely`,
    wide: true,
    bodyHtml: `
      <div class="row-between mb-2">
        <div class="row-wrap">
          <button class="btn btn-sm" id="piPrev">← Prev</button>
          <span class="badge badge-accent mono-num" id="piPageNum">Page 1</span>
          <button class="btn btn-sm" id="piNext">Next →</button>
          <span id="piStatusBadge"></span>
        </div>
        <div class="row-wrap">
          <button class="btn btn-sm" id="piRunOcr">Run Local OCR</button>
          <button class="btn btn-sm" id="piCleanClutter" title="Remove emails, URLs, Telegram/ad lines">Clean Ads/Links</button>
          <button class="btn btn-sm" id="piExtractQs">Extract PDF Qs</button>
          <button class="btn btn-sm" id="piDlGz">Compressed .txt.gz</button>
          <button class="btn btn-sm" id="piWatermark">Cover Watermark</button>
          ${doc.originalBlob ? `<button class="btn btn-sm btn-soft" id="piDlOrig">Original PDF</button>` : ''}
        </div>
      </div>
      <div class="grid grid-2" style="align-items:start">
        <div class="canvas-stage" style="max-height:520px;min-height:360px"><canvas id="piCanvas"></canvas></div>
        <div class="stack-sm">
          <div class="row-between">
            <label class="field-label">Extracted / Corrected Text</label>
            <span class="text-xs text-muted" id="piWordCount">0 words</span>
          </div>
          <textarea class="textarea" id="piText" style="min-height:380px"></textarea>
          <div class="row-between">
            <button class="btn btn-xs" id="piReset">Restore Original Extracted Text</button>
            <button class="btn btn-primary btn-sm" id="piSave">Save Correction</button>
          </div>
        </div>
      </div>`,
    footerHtml: `<button class="btn" id="piClose">Close</button>`,
    onMount(body, footer, close) {
      const renderCur = async () => {
        const pg = doc.pages.find((p) => p.pageNum === curPage) || doc.pages[0];
        body.querySelector('#piPageNum').textContent = `Page ${curPage} / ${doc.pageCount}`;
        body.querySelector('#piPrev').disabled = curPage <= 1;
        body.querySelector('#piNext').disabled = curPage >= doc.pageCount;
        body.querySelector('#piText').value = pg?.text || '';
        body.querySelector('#piWordCount').textContent = `${countWords(pg?.text || '')} words`;
        const badges = [];
        if (pg?.isScanned) badges.push('<span class="badge badge-warn">Scanned</span>');
        if (pg?.ocrDone) badges.push(`<span class="badge badge-info">OCR ${pg.ocrConfidence ?? ''}%</span>`);
        if (pg?.corrected) badges.push('<span class="badge badge-ok">Corrected</span>');
        body.querySelector('#piStatusBadge').innerHTML = badges.join(' ');
        await renderDocPageToCanvas(doc, curPage, body.querySelector('#piCanvas'), 1.15);
      };

      body.querySelector('#piPrev').addEventListener('click', () => { curPage--; renderCur(); });
      body.querySelector('#piNext').addEventListener('click', () => { curPage++; renderCur(); });
      body.querySelector('#piText').addEventListener('input', (e) => {
        body.querySelector('#piWordCount').textContent = `${countWords(e.target.value)} words`;
      });
      body.querySelector('#piReset').addEventListener('click', () => {
        const pg = doc.pages.find((p) => p.pageNum === curPage);
        if (pg) body.querySelector('#piText').value = pg.originalText || '';
      });
      body.querySelector('#piSave').addEventListener('click', async () => {
        const pg = doc.pages.find((p) => p.pageNum === curPage);
        if (!pg) return;
        pg.text = body.querySelector('#piText').value;
        pg.wordCount = countWords(pg.text);
        pg.corrected = pg.text !== pg.originalText;
        await db.put('documents', doc);
        toast(`Saved text for page ${curPage}.`, 'ok');
        renderCur();
      });
      body.querySelector('#piCleanClutter')?.addEventListener('click', () => {
        const res = cleanOcrClutter(body.querySelector('#piText').value);
        body.querySelector('#piText').value = res.text;
        body.querySelector('#piWordCount').textContent = `${countWords(res.text)} words`;
        toast(res.removedCount ? `Removed ${res.removedCount} clutter item(s) (ads/emails/links). Click Save Correction to persist!` : 'Text is already clean — no ads/links detected.', res.removedCount ? 'ok' : 'info');
      });
      body.querySelector('#piRunOcr').addEventListener('click', async () => {
        try {
          showTask('Running local Tesseract OCR', 10, `${doc.fileName} · page ${curPage}`);
          const canvas = document.createElement('canvas');
          await renderDocPageToCanvas(doc, curPage, canvas, 1.8);
          const pg = doc.pages.find((p) => p.pageNum === curPage);
          const res = await runOcrOnSource(canvas, {
            lang: 'eng',
            maskRegions: pg?.watermarkRegions || [],
            onProgress: (m) => showTask('Running local Tesseract OCR', m.progress, m.stage),
          });
          if (pg) {
            pg.originalText = res.rawText || res.text;
            pg.text = res.text;
            pg.clutterRemoved = (pg.clutterRemoved || 0) + (res.clutterRemoved || 0);
            pg.wordCount = countWords(res.text);
            pg.ocrDone = true;
            pg.ocrConfidence = res.confidence;
            await db.put('documents', doc);
          }
          toast(`OCR finished (${res.confidence}% confidence${res.clutterRemoved ? ` · ${res.clutterRemoved} ad/link line(s) stripped` : ''}).`, 'ok');
          renderCur();
        } catch (err) {
          toast(err.message, 'bad', 4500);
        } finally {
          hideTask();
        }
      });
      body.querySelector('#piWatermark').addEventListener('click', () => {
        close();
        openWatermarkModal(doc.id, curPage);
      });
      body.querySelector('#piExtractQs')?.addEventListener('click', async () => {
        const found = extractQuestionsFromDoc(doc);
        if (!found.length) return toast('No numbered MCQ patterns detected in this PDF yet. Try OCR on scanned pages or generate questions from Study Journey!', 'warn', 4500);
        for (const q of found) await db.put('questions', q);
        doc.extractedQuestionCount = (doc.extractedQuestionCount || 0) + found.length;
        await db.put('documents', doc);
        toast(`Copied ${found.length} question(s) into Question Bank!`, 'ok');
        updateSidebarCounts();
      });
      body.querySelector('#piDlGz')?.addEventListener('click', async () => {
        if (doc.compressedTextBlob) {
          const ext = doc.textCodec === 'gzip' ? 'txt.gz' : 'txt';
          downloadBlob(doc.compressedTextBlob, `${doc.fileName.replace(/\.pdf$/i, '')}.${ext}`);
          const savedPct = doc.rawTextBytes ? Math.round((1 - doc.compressedTextBytes / doc.rawTextBytes) * 100) : 0;
          toast(`Downloaded compressed text (${formatBytes(doc.compressedTextBytes)} · ${savedPct}% smaller)!`, 'ok');
        } else {
          downloadBlob(new Blob([buildCombinedDocumentText(doc)], { type: 'text/plain' }), `${doc.fileName.replace(/\.pdf$/i, '')}.txt`);
          toast('Downloaded extracted .txt file.', 'ok');
        }
      });
      body.querySelector('#piDlOrig')?.addEventListener('click', () => downloadBlob(doc.originalBlob, doc.fileName));
      footer.querySelector('#piClose').addEventListener('click', close);
      renderCur();
    },
  });
}

/* ==========================================================================
   Watermark Region Cover Preview Modal (preserves original PDF untouched!)
   ========================================================================== */
async function openWatermarkModal(docId, pageNum = 1) {
  const doc = await db.get('documents', docId);
  if (!doc) return;
  const pg = doc.pages.find((p) => p.pageNum === pageNum) || doc.pages[0];
  let regions = [...(pg.watermarkRegions || [])];

  openModal({
    title: 'Watermark Cover Preview',
    subtitle: `${doc.fileName} · Page ${pg.pageNum} — Drag a rectangle over any watermark to cover it (original PDF is never modified).`,
    wide: true,
    bodyHtml: `
      <div class="row-between mb-2">
        <div class="row-wrap">
          <label class="row-wrap text-sm">Cover Color <input type="color" id="wmModColor" value="#ffffff" style="width:36px;height:30px;border:0;background:none;cursor:pointer" /></label>
          <select class="select" id="wmModMode" style="width:140px"><option value="solid">Solid Fill</option><option value="blur">Soft Frosted</option></select>
          <button class="btn btn-sm" id="wmModUndo">Undo Last</button>
          <button class="btn btn-sm" id="wmModClear">Clear All</button>
        </div>
        <span class="badge badge-accent" id="wmModCount">${regions.length} region(s)</span>
      </div>
      <div class="canvas-stage" style="max-height:520px">
        <div class="watermark-stage">
          <canvas id="wmModCanvas"></canvas>
          <div class="watermark-box hidden" id="wmModDrag"></div>
        </div>
      </div>`,
    footerHtml: `
      ${doc.originalBlob ? `<button class="btn btn-soft" id="wmModExport">Export Covered PDF Copy</button>` : ''}
      <button class="btn" id="wmModCancel">Cancel</button>
      <button class="btn btn-primary" id="wmModSave">Save Cover Region(s)</button>`,
    onMount(body, footer, close) {
      const canvas = body.querySelector('#wmModCanvas');
      const dragEl = body.querySelector('#wmModDrag');
      let start = null, current = null;

      const redraw = async () => {
        const tempDoc = {
          ...doc,
          pages: doc.pages.map((p) => (p.pageNum === pg.pageNum ? { ...p, watermarkRegions: regions } : p)),
        };
        await renderDocPageToCanvas(tempDoc, pg.pageNum, canvas, 1.25);
        body.querySelector('#wmModCount').textContent = `${regions.length} region(s)`;
      };
      redraw();

      const rel = (e) => {
        const r = canvas.getBoundingClientRect();
        return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
      };
      canvas.addEventListener('pointerdown', (e) => {
        start = rel(e);
        dragEl.classList.remove('hidden');
      });
      const onMove = (e) => {
        if (!start) return;
        const c = rel(e);
        const x = Math.min(start.x, c.x), y = Math.min(start.y, c.y);
        const w = Math.abs(c.x - start.x), h = Math.abs(c.y - start.y);
        current = { x, y, w, h, color: body.querySelector('#wmModColor').value, mode: body.querySelector('#wmModMode').value };
        dragEl.style.left = `${x * 100}%`; dragEl.style.top = `${y * 100}%`;
        dragEl.style.width = `${w * 100}%`; dragEl.style.height = `${h * 100}%`;
      };
      const onUp = () => {
        if (start && current && current.w > 0.01 && current.h > 0.01) {
          regions.push(current);
          redraw();
        }
        start = null; current = null;
        dragEl.classList.add('hidden');
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);

      body.querySelector('#wmModUndo').addEventListener('click', () => { regions.pop(); redraw(); });
      body.querySelector('#wmModClear').addEventListener('click', () => { regions = []; redraw(); });
      footer.querySelector('#wmModCancel').addEventListener('click', () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); close(); });
      footer.querySelector('#wmModSave').addEventListener('click', async () => {
        pg.watermarkRegions = regions;
        await db.put('documents', doc);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        toast('Watermark cover region(s) saved!', 'ok');
        close();
        if (app.section === 'scanned') navigate('scanned');
      });
      footer.querySelector('#wmModExport')?.addEventListener('click', async () => {
        try {
          const blob = await exportCoveredPdfCopy(doc, { [pg.pageNum]: regions });
          downloadBlob(blob, `${doc.fileName.replace(/\.pdf$/i, '')}_covered.pdf`);
          toast('Exported covered PDF copy (original unchanged).', 'ok');
        } catch (err) {
          toast(err.message, 'bad');
        }
      });
    },
  });
}

/* ==========================================================================
   Question Info Side Drawer (source page, excerpt, edit, AI solve & diff)
   ========================================================================== */
async function openQuestionInfo(questionId, onUpdated = null) {
  const q = await db.get('questions', questionId);
  if (!q) return;
  const docs = await db.getAll('documents');
  const folders = await db.getAll('folders');
  const srcDoc = docs.find((d) => d.id === q.sourceDocId) || docs.find((d) => d.fileName === q.sourceDocName);
  const srcPg = srcDoc?.pages?.find((p) => p.pageNum === Number(q.sourcePage || 1));
  const diff = DIFFICULTY_META[q.difficulty] || DIFFICULTY_META.intermediate;

  const qtMeta = QUESTION_TYPE_META[q.questionType || 'mcq'] || QUESTION_TYPE_META.mcq;
  const badgesHtml = `
    <span class="badge ${diff.cls}">${diff.label}${q.bloomLevel ? ` · ${escapeHtml(q.bloomLevel)}` : ''}</span>
    <span class="badge badge-info">${escapeHtml(qtMeta.label)}${q.isGrouped && q.subQuestionCount ? ` · ${q.subQuestionCount} Sub-Qs` : ''}</span>
    ${q.chapter ? `<span class="badge badge-accent">${escapeHtml(q.chapter)}</span>` : ''}
    ${q.examSection ? `<span class="badge">${escapeHtml(q.examSection)}</span>` : ''}
    <span class="badge ${q.origin === 'pdf' ? 'badge-info' : 'badge-accent'}">${q.origin === 'pdf' ? 'From PDF' : 'AI Generated'}</span>
    <span class="badge ${q.verified ? 'badge-ok' : 'badge-warn'}">${q.verified ? '✓ Verified' : 'Unverified'}</span>
    ${q.aiGeneratedAnswer ? '<span class="badge badge-warn">AI Answer</span>' : ''}
  `;

  const highlightExcerpt = (fullText, excerpt) => {
    const safeFull = escapeHtml(fullText || 'No extracted text available for this page.');
    const ex = String(excerpt || '').trim();
    if (!ex) return safeFull;
    const safeEx = escapeHtml(ex);
    const idx = safeFull.toLowerCase().indexOf(safeEx.toLowerCase());
    if (idx === -1) return safeFull;
    return `${safeFull.slice(0, idx)}<mark class="excerpt-highlight">${safeFull.slice(idx, idx + safeEx.length)}</mark>${safeFull.slice(idx + safeEx.length)}`;
  };

  openDrawer({
    title: 'Question Info & Source',
    badgesHtml,
    bodyHtml: `
      <div class="tabs" id="qiTabs">
        <button class="tab active" data-qtab="overview">Answer & Source</button>
        <button class="tab" data-qtab="page">Original PDF Page</button>
        <button class="tab" data-qtab="edit">Edit Question</button>
      </div>

      <div id="qiTabOverview" class="stack">
        <div class="card" style="padding:15px">
          <div class="text-xs text-muted fw-600 mb-1">${escapeHtml(q.subject)}${q.chapter ? ` › ${escapeHtml(q.chapter)}` : ''} · ${escapeHtml(q.topic)}</div>
          <p class="q-text">${escapeHtml(q.text)}</p>
          ${q.isGrouped && q.subQuestions?.length ? `<div class="excerpt-box mt-1"><strong>Linked Sub-Questions (${q.subQuestions.length}):</strong><ul style="margin:6px 0 0;padding-left:18px">${q.subQuestions.map((sq) => `<li><strong>${escapeHtml(sq.label)}</strong> ${escapeHtml(sq.text)}</li>`).join('')}</ul></div>` : ''}
          <div class="stack-sm mt-2">
            ${(q.choices || [])
              .map(
                (c, i) => `<div class="choice-btn ${i === q.correctIndex ? 'correct' : ''}" style="cursor:default;padding:8px 12px"><span class="choice-key">${String.fromCharCode(65 + i)}</span><span>${escapeHtml(c)}</span></div>`
              )
              .join('')}
          </div>
        </div>

        <div class="card" style="padding:15px">
          <div class="row-between mb-1">
            <strong class="text-sm">Solution & Explanation</strong>
            <span class="badge ${q.verified ? 'badge-ok' : 'badge-warn'}">${q.verified ? 'Verified' : q.aiGeneratedAnswer ? 'AI · Unverified' : 'Needs Review'}</span>
          </div>
          ${
            q.solution
              ? `<div class="text-sm" style="line-height:1.6">${escapeHtml(q.solution)}</div>`
              : `<div class="notice notice-warn">No solution is stored for this question yet. Request a grounded local AI solution below (it will stay marked <strong>Unverified</strong> until you approve it).</div>`
          }
          <div class="row-wrap mt-2">
            <button class="btn btn-primary btn-sm" id="qiAiSolveBtn">${q.solution ? 'Regenerate AI Solution' : 'Request Local AI Solution'}</button>
            <button class="btn btn-sm" id="qiAiDiffBtn">Suggest Difficulty (AI)</button>
            <button class="btn btn-sm btn-soft" id="qiToggleVerify">${q.verified ? 'Mark Unverified' : 'Mark Verified'}</button>
          </div>
          <div id="qiAiNote" class="text-xs text-muted mt-1"></div>
        </div>

        <div class="card" style="padding:15px">
          <div class="row-between mb-1">
            <strong class="text-sm">Extracted Source Text</strong>
            <span class="badge">${escapeHtml(q.sourceDocName || 'Unknown PDF')} · p. ${q.sourcePage || 1}</span>
          </div>
          <div class="excerpt-box">${highlightExcerpt(srcPg?.text || q.sourceExcerpt, q.sourceExcerpt)}</div>
          <div class="text-xs text-muted mt-1">Difficulty rationale: ${escapeHtml(q.difficultyReason || diff.desc)}</div>
        </div>
      </div>

      <div id="qiTabPage" class="hidden stack">
        <div class="row-between">
          <span class="badge badge-accent">${escapeHtml(q.sourceDocName || 'Sample')} · Page ${q.sourcePage || 1}</span>
          ${srcDoc ? `<button class="btn btn-xs" id="qiOpenFullDoc">Open Full Inspector</button>` : ''}
        </div>
        <div class="canvas-stage" style="min-height:380px"><canvas id="qiPageCanvas"></canvas></div>
      </div>

      <div id="qiTabEdit" class="hidden stack">
        <div class="field"><label>Question Text</label><textarea class="textarea" id="qeText" style="min-height:86px">${escapeHtml(q.text)}</textarea></div>
        ${[0, 1, 2, 3].map((i) => `<div class="field"><label>Choice ${String.fromCharCode(65 + i)}</label><input class="input" id="qeC${i}" value="${escapeHtml(q.choices?.[i] || '')}" /></div>`).join('')}
        <div class="grid grid-2">
          <div class="field"><label>Correct Choice</label><select class="select" id="qeCorrect">${[0, 1, 2, 3].map((i) => `<option value="${i}" ${i === q.correctIndex ? 'selected' : ''}>${String.fromCharCode(65 + i)}</option>`).join('')}</select></div>
          <div class="field"><label>Difficulty</label><select class="select" id="qeDiff">
            <option value="foundation" ${q.difficulty === 'foundation' ? 'selected' : ''}>Foundation (Recall)</option>
            <option value="intermediate" ${q.difficulty === 'intermediate' ? 'selected' : ''}>Intermediate (Application)</option>
            <option value="advanced" ${q.difficulty === 'advanced' ? 'selected' : ''}>Advanced (Analysis)</option>
          </select></div>
          <div class="field"><label>Subject</label><input class="input" id="qeSubject" value="${escapeHtml(q.subject || '')}" /></div>
          <div class="field"><label>Chapter</label><input class="input" id="qeChapter" value="${escapeHtml(q.chapter || '')}" placeholder="e.g. Chapter 1: Arithmetic" /></div>
          <div class="field"><label>Topic</label><input class="input" id="qeTopic" value="${escapeHtml(q.topic || '')}" /></div>
          <div class="field"><label>Exam Folder</label><select class="select" id="qeFolder"><option value="">None</option>${folders.map((f) => `<option value="${f.id}" ${f.id === q.folderId ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Source Page</label><input class="input" id="qePage" type="number" min="1" value="${q.sourcePage || 1}" /></div>
        </div>
        <div class="field"><label>Solution & Explanation</label><textarea class="textarea" id="qeSol" style="min-height:90px">${escapeHtml(q.solution || '')}</textarea></div>
        <div class="field"><label>Difficulty Reason</label><input class="input" id="qeReason" value="${escapeHtml(q.difficultyReason || '')}" /></div>
        <div class="row-between">
          <label class="checkbox-row"><input type="checkbox" id="qeVer" ${q.verified ? 'checked' : ''} /> Mark as verified</label>
          <button class="btn btn-primary" id="qeSaveBtn">Save Changes</button>
        </div>
      </div>`,
    onMount(body, close) {
      const switchTab = async (name) => {
        body.querySelectorAll('[data-qtab]').forEach((b) => b.classList.toggle('active', b.dataset.qtab === name));
        body.querySelector('#qiTabOverview').classList.toggle('hidden', name !== 'overview');
        body.querySelector('#qiTabPage').classList.toggle('hidden', name !== 'page');
        body.querySelector('#qiTabEdit').classList.toggle('hidden', name !== 'edit');
        if (name === 'page') {
          const canvas = body.querySelector('#qiPageCanvas');
          if (srcDoc) await renderDocPageToCanvas(srcDoc, q.sourcePage || 1, canvas, 1.2);
          else {
            await renderDocPageToCanvas({
              fileName: q.sourceDocName || 'Source PDF',
              pageCount: q.sourcePage || 1,
              subject: q.subject,
              topic: q.topic,
              pages: [{ pageNum: q.sourcePage || 1, text: q.sourceExcerpt || 'Original PDF is not attached.', isScanned: false }],
            }, q.sourcePage || 1, canvas, 1.15);
          }
        }
      };
      body.querySelectorAll('[data-qtab]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.qtab)));
      body.querySelector('#qiOpenFullDoc')?.addEventListener('click', () => { close(); openPageInspector(srcDoc.id, q.sourcePage || 1); });

      body.querySelector('#qiToggleVerify').addEventListener('click', async () => {
        q.verified = !q.verified;
        q.updatedAt = Date.now();
        await db.put('questions', q);
        toast(q.verified ? 'Marked question as verified.' : 'Marked as unverified.', 'ok');
        openQuestionInfo(q.id, onUpdated);
        if (onUpdated) onUpdated();
      });

      body.querySelector('#qiAiSolveBtn').addEventListener('click', async () => {
        const note = body.querySelector('#qiAiNote');
        note.textContent = 'Contacting local Ollama...';
        try {
          const res = await solveQuestionAI(q, srcPg?.text || q.sourceExcerpt || '');
          q.solution = res.solution;
          q.correctIndex = res.correctIndex;
          q.aiGeneratedAnswer = true;
          q.verified = false; // Never silently mark AI answers verified!
          if (res.difficultyReason) q.difficultyReason = res.difficultyReason;
          q.updatedAt = Date.now();
          await db.put('questions', q);
          toast(`AI solution generated via ${res.model} (marked Unverified).`, 'warn');
          openQuestionInfo(q.id, onUpdated);
          if (onUpdated) onUpdated();
        } catch (err) {
          note.textContent = err.message;
          toast(err.message, 'bad', 4500);
        }
      });

      body.querySelector('#qiAiDiffBtn').addEventListener('click', async () => {
        const note = body.querySelector('#qiAiNote');
        note.textContent = 'Asking local Ollama for difficulty level...';
        try {
          const res = await suggestDifficultyAI(q);
          q.difficulty = res.difficulty;
          q.questionType = res.questionType || q.questionType || 'mcq';
          q.isGrouped = !!res.isGrouped;
          q.subQuestionCount = Number(res.subQuestionCount) || q.subQuestionCount || 0;
          q.difficultyReason = `${res.reason} (Suggested by ${res.model})`;
          q.updatedAt = Date.now();
          await db.put('questions', q);
          toast(`Analyzed via ${res.model}: ${DIFFICULTY_META[res.difficulty].label} · ${QUESTION_TYPE_META[q.questionType]?.label || q.questionType}`, 'ok');
          openQuestionInfo(q.id, onUpdated);
          if (onUpdated) onUpdated();
        } catch (err) {
          note.textContent = err.message;
          toast(err.message, 'bad', 4500);
        }
      });

      body.querySelector('#qeSaveBtn').addEventListener('click', async () => {
        q.text = body.querySelector('#qeText').value.trim();
        q.choices = [0, 1, 2, 3].map((i) => body.querySelector(`#qeC${i}`).value.trim());
        q.correctIndex = Number(body.querySelector('#qeCorrect').value);
        q.difficulty = body.querySelector('#qeDiff').value;
        q.subject = body.querySelector('#qeSubject').value.trim() || 'General';
        q.chapter = body.querySelector('#qeChapter').value.trim();
        q.topic = body.querySelector('#qeTopic').value.trim() || 'General';
        q.folderId = body.querySelector('#qeFolder').value;
        q.sourcePage = Number(body.querySelector('#qePage').value) || 1;
        q.solution = body.querySelector('#qeSol').value.trim();
        q.difficultyReason = body.querySelector('#qeReason').value.trim();
        q.verified = body.querySelector('#qeVer').checked;
        q.updatedAt = Date.now();
        await db.put('questions', q);
        toast('Question updated!', 'ok');
        openQuestionInfo(q.id, onUpdated);
        if (onUpdated) onUpdated();
      });
    },
  });
}

/* ==========================================================================
   Settings & Local Ollama Modal
   ========================================================================== */
async function openSettingsModal() {
  const cfg = await getOllamaConfig();
  const vendor = await getVendorStatus();
  const status = await checkOllamaStatus(cfg.host);
  app.ollama = status;

  openModal({
    title: 'Settings & Local AI (Ollama)',
    subtitle: 'Everything runs locally on your machine — no mandatory cloud services.',
    bodyHtml: `
      <div class="stack">
        <div class="card card-soft" style="padding:16px">
          <div class="row-between mb-1">
            <strong>Ollama Local AI</strong>
            <span class="badge ${status.online ? 'badge-ok' : 'badge-warn'}">${status.online ? 'Online' : 'Offline'}</span>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Ollama Host URL</label><input class="input mono" id="setHost" value="${escapeHtml(cfg.host)}" /></div>
            <div class="field"><label>Model</label>
              <select class="select" id="setModel">
                ${
                  status.models.length
                    ? status.models.map((m) => `<option value="${escapeHtml(m)}" ${m === cfg.model ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')
                    : `<option value="${escapeHtml(cfg.model)}">${cfg.model ? escapeHtml(cfg.model) : 'No local models detected'}</option>`
                }
              </select>
            </div>
          </div>
          <div class="row-between mt-2">
            <span class="text-xs text-muted">${status.online ? `${status.models.length} local model(s) ready.` : 'Run `ollama serve` & `ollama pull llama3.2` locally.'}</span>
            <button class="btn btn-sm" id="setTestAi">Test Connection</button>
          </div>
        </div>

        <div class="card" style="padding:16px">
          <strong class="text-sm">Local Engine Status</strong>
          <div class="row-wrap mt-1">
            <span class="badge ${app.serverInfo?.localServer ? 'badge-ok' : 'badge-warn'}">Node Server: ${app.serverInfo?.localServer ? 'Active' : 'Preview Mode'}</span>
            <span class="badge ${vendor.pdfjs.local ? 'badge-ok' : 'badge-info'}">PDF.js: ${vendor.pdfjs.local ? 'Local Vendor' : 'CDN On-Demand'}</span>
            <span class="badge ${vendor.pdflib.local ? 'badge-ok' : 'badge-info'}">PDF-lib: ${vendor.pdflib.local ? 'Local Vendor' : 'CDN On-Demand'}</span>
            <span class="badge ${vendor.tesseract.local ? 'badge-ok' : 'badge-info'}">Tesseract.js: ${vendor.tesseract.local ? 'Local Vendor' : 'CDN On-Demand'}</span>
          </div>
        </div>

        <div class="card" style="padding:16px">
          <strong class="text-sm">Backup & Workspace Data</strong>
          <p class="text-xs text-muted" style="margin:4px 0 10px">Export notes, folders, extracted text, questions, flashcards, and progress history as JSON (original binary PDFs stay in IndexedDB).</p>
          <div class="row-wrap">
            <button class="btn btn-sm btn-soft" id="setExport">Export Backup JSON</button>
            <label class="btn btn-sm" style="cursor:pointer">Import Backup JSON<input type="file" id="setImport" accept="application/json" hidden /></label>
            <button class="btn btn-sm" id="setLoadSample">Load Sample Data</button>
            <button class="btn btn-sm btn-danger" id="setClearAll">Clear All Data</button>
          </div>
        </div>
      </div>`,
    footerHtml: `<button class="btn" id="setClose">Close</button><button class="btn btn-primary" id="setSave">Save Settings</button>`,
    onMount(body, footer, close) {
      body.querySelector('#setTestAi').addEventListener('click', async () => {
        const host = body.querySelector('#setHost').value.trim();
        const st = await checkOllamaStatus(host);
        if (st.online) {
          toast(`Connected! Found ${st.models.length} model(s).`, 'ok');
          body.querySelector('#setModel').innerHTML = st.models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('') || '<option>No models pulled</option>';
        } else {
          toast('Could not reach Ollama. Start it with `ollama serve`.', 'warn', 4500);
        }
      });
      body.querySelector('#setExport').addEventListener('click', async () => {
        downloadBlob(await exportWorkspaceBackup(), `StudyDesk_Backup_${new Date().toISOString().slice(0, 10)}.json`);
        toast('Backup JSON downloaded!', 'ok');
      });
      body.querySelector('#setImport').addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { await importWorkspaceBackup(f); toast('Backup imported!', 'ok'); close(); navigate(app.section); }
        catch (err) { toast(err.message, 'bad'); }
      });
      body.querySelector('#setLoadSample').addEventListener('click', async () => {
        await loadSampleData();
        toast('Sample dataset restored.', 'ok');
        close();
        navigate(app.section);
      });
      body.querySelector('#setClearAll').addEventListener('click', async () => {
        if (!confirm('Clear all local StudyDesk documents, notes, questions, and history?')) return;
        await db.clearAll();
        await db.setSetting('seeded_v1', true);
        toast('Workspace cleared.', 'warn');
        close();
        navigate('overview');
      });
      footer.querySelector('#setClose').addEventListener('click', close);
      footer.querySelector('#setSave').addEventListener('click', async () => {
        await db.setSetting('ollamaHost', body.querySelector('#setHost').value.trim() || 'http://127.0.0.1:11434');
        await db.setSetting('ollamaModel', body.querySelector('#setModel').value || '');
        await refreshOllamaIndicator();
        toast('Settings saved.', 'ok');
        close();
      });
    },
  });
}

/* ==========================================================================
   Compute Performance Metrics (shared by Overview & Performance views)
   ========================================================================== */
function computeAnalytics(attempts, questions, reviews, folders = []) {
  const totalTests = attempts.length;
  const totalCorrect = attempts.reduce((a, x) => a + (x.correctCount || 0), 0);
  const totalQuestions = attempts.reduce((a, x) => a + (x.totalCount || 0), 0);
  const totalWrong = totalQuestions - totalCorrect;
  const overallAcc = totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const totalDurationSec = attempts.reduce((a, x) => a + (x.durationSec || 0), 0);
  const avgTimeSec = totalQuestions ? Math.round(totalDurationSec / totalQuestions) : 0;

  const qMap = Object.fromEntries(questions.map((q) => [q.id, q]));
  const fMap = Object.fromEntries(folders.map((f) => [f.id, f.name]));
  const doneSet = new Set();
  const qStats = {}; // per-question stats: right, total, timeSec

  for (const att of attempts) {
    const perQFallback = att.totalCount ? (att.durationSec || 0) / att.totalCount : 0;
    for (const [qid, chosen] of Object.entries(att.answers || {})) {
      doneSet.add(qid);
      const q = qMap[qid];
      if (!qStats[qid]) qStats[qid] = { right: 0, total: 0, timeSec: 0 };
      qStats[qid].total++;
      qStats[qid].timeSec += Number(att.questionTimings?.[qid] ?? perQFallback) || 0;
      if (q && chosen === q.correctIndex) qStats[qid].right++;
    }
  }

  const bankTotal = questions.length;
  const uniqueDone = questions.filter((q) => doneSet.has(q.id)).length;
  const remaining = Math.max(0, bankTotal - uniqueDone);
  const completionPct = bankTotal ? Math.round((uniqueDone / bankTotal) * 100) : 0;

  const buildBreakdown = (keyFn, labelKey) => {
    const buckets = {};
    for (const q of questions) {
      const k = keyFn(q) || 'General';
      if (!buckets[k]) buckets[k] = { [labelKey]: k, totalInBank: 0, done: 0, right: 0, attempts: 0, timeSec: 0 };
      buckets[k].totalInBank++;
      if (qStats[q.id]) {
        buckets[k].done++;
        buckets[k].right += qStats[q.id].right;
        buckets[k].attempts += qStats[q.id].total;
        buckets[k].timeSec += qStats[q.id].timeSec;
      }
    }
    return Object.values(buckets).map((b) => ({
      ...b,
      toGo: Math.max(0, b.totalInBank - b.done),
      acc: b.attempts ? Math.round((b.right / b.attempts) * 100) : null,
      avgTime: b.attempts ? Math.round(b.timeSec / b.attempts) : null,
    }));
  };

  const topics = buildBreakdown((q) => q.topic || 'General', 'topic').sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));
  const subjects = buildBreakdown((q) => q.subject || 'General', 'subject').sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));
  const sections = buildBreakdown((q) => fMap[q.folderId] || 'Unassigned', 'section').sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));
  const difficulties = ['foundation', 'intermediate', 'advanced'].map((key) => {
    const list = questions.filter((q) => (q.difficulty || 'intermediate') === key);
    let done = 0, right = 0, attemptsN = 0, timeSec = 0;
    for (const q of list) {
      if (qStats[q.id]) { done++; right += qStats[q.id].right; attemptsN += qStats[q.id].total; timeSec += qStats[q.id].timeSec; }
    }
    return {
      key,
      label: DIFFICULTY_META[key].label,
      totalInBank: list.length,
      done,
      toGo: Math.max(0, list.length - done),
      acc: attemptsN ? Math.round((right / attemptsN) * 100) : null,
      avgTime: attemptsN ? Math.round(timeSec / attemptsN) : null,
    };
  });

  const weakTopics = topics.filter((t) => t.acc !== null && t.acc < 75);
  const slowestTopics = [...topics].filter((t) => t.avgTime !== null).sort((a, b) => b.avgTime - a.avgTime);
  const gotIt = reviews.filter((r) => r.result === 'got_it').length;
  const again = reviews.filter((r) => r.result === 'again').length;
  const trend = [...attempts].sort((a, b) => a.completedAt - b.completedAt);

  // Actionable "How to Improve" Coach recommendations
  const recommendations = [];
  if (weakTopics.length) {
    recommendations.push({
      level: 'bad',
      text: `Priority weak topic: ${weakTopics[0].topic} (${weakTopics[0].acc}% accuracy). Review short notes first, then drill Easy → Moderate questions.`,
      topic: weakTopics[0].topic,
    });
  }
  const hardestDiff = [...difficulties].filter((d) => d.acc !== null).sort((a, b) => a.acc - b.acc)[0];
  if (hardestDiff && hardestDiff.acc < 80) {
    recommendations.push({
      level: 'warn',
      text: `Most challenging tier: ${hardestDiff.label} (${hardestDiff.acc}% accuracy). Practice ${hardestDiff.toGo > 0 ? `${hardestDiff.toGo} remaining` : 'fresh generated'} ${hardestDiff.label} questions to build confidence.`,
    });
  }
  if (slowestTopics.length && slowestTopics[0].avgTime > 30) {
    recommendations.push({
      level: 'warn',
      text: `Slowest topic: ${slowestTopics[0].topic} (${slowestTopics[0].avgTime}s avg/question). Try timed Mock sessions to improve pacing.`,
    });
  }
  if (remaining > 0) {
    recommendations.push({
      level: 'info',
      text: `Completion gap: ${uniqueDone} of ${bankTotal} questions completed (${remaining} left to go). Keep moving topic-by-topic inside Study Journey!`,
    });
  }
  if (again > gotIt && reviews.length >= 2) {
    recommendations.push({
      level: 'warn',
      text: `Flashcard recall needs attention (${again} "Again" vs ${gotIt} "Got it"). Do a 3-minute deck review before your next mock.`,
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      level: 'ok',
      text: `Strong momentum! ${uniqueDone}/${bankTotal} questions done at ${overallAcc}% accuracy. Generate "Different Pattern" questions to stretch mastery.`,
    });
  }

  return {
    totalTests, totalCorrect, totalWrong, totalQuestions, overallAcc,
    totalDurationSec, avgTimeSec, bankTotal, uniqueDone, remaining, completionPct,
    qStats, topics, subjects, sections, difficulties, weakTopics, slowestTopics,
    gotIt, again, trend, recommendations,
  };
}

/* ==========================================================================
   VIEW 1: Overview (Muted Violet)
   ========================================================================== */
async function renderOverview(root, ctx) {
  const [docs, folders, notes, questions, cards, attempts, reviews] = await Promise.all([
    db.getAll('documents'), db.getAll('folders'), db.getAll('notes'),
    db.getAll('questions'), db.getAll('flashcards'), db.getAll('attempts'), db.getAll('reviews'),
  ]);
  const stats = computeAnalytics(attempts, questions, reviews);
  const scannedCount = docs.filter((d) => d.isScanned).length;
  const isSampleOnly = docs.length > 0 && docs.every((d) => d.isSample);

  root.innerHTML = `
    ${!app.serverInfo?.localServer ? `<div class="notice notice-info mb-2"><strong>Preview mode active:</strong> Sample data is loaded in IndexedDB. Run <code>start.cmd</code> or <code>node server.mjs</code> for local Ollama proxying and zero-CORS workflow.</div>` : ''}

    <div class="hero">
      <div>
        <span class="badge badge-accent">Local-First · Private · Zero Cloud Lock-In</span>
        <h2>Welcome back to StudyDesk</h2>
        <p>Upload lecture PDFs, OCR scanned handouts locally with Tesseract, organize exams, run 26 Jellykit-inspired PDF tools, and drill source-backed practice tests &amp; flashcards.</p>
        <div class="hero-actions">
          <button class="btn btn-primary" id="ovUploadBtn">Upload PDFs</button>
          <button class="btn" id="ovPracticeBtn">Start Practice Test</button>
          <button class="btn" id="ovPdfToolsBtn">Open PDF Tools</button>
        </div>
      </div>
      <div class="hero-stats-pill">
        <div>
          <div class="text-xs text-muted fw-600">Overall Accuracy</div>
          <div class="kpi-value" style="color:var(--accent-text)">${stats.overallAcc}%</div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${stats.overallAcc}%"></div></div>
        <div class="text-xs text-muted mono-num">${stats.totalCorrect}/${stats.totalQuestions} · ${stats.totalTests} tests</div>
      </div>
    </div>

    <div class="section-rule"><h3>Workspace snapshot</h3></div>
    <div class="grid grid-4 mb-3">
      <div class="card kpi card-hover" style="cursor:pointer" data-go="library">
        <div class="kpi-top"><span>PDF Library</span><span class="kpi-icon">PDF</span></div>
        <div class="kpi-value">${docs.length}</div>
        <div class="kpi-meta">${docs.reduce((a, d) => a + (d.pageCount || 0), 0)} total pages · ${scannedCount} scanned</div>
      </div>
      <div class="card kpi card-hover" style="cursor:pointer" data-go="folders">
        <div class="kpi-top"><span>Exam Folders</span><span class="kpi-icon">EX</span></div>
        <div class="kpi-value">${folders.length}</div>
        <div class="kpi-meta">${notes.length} study note(s) generated</div>
      </div>
      <div class="card kpi card-hover" style="cursor:pointer" data-go="practice">
        <div class="kpi-top"><span>Question Bank</span><span class="kpi-icon">Q&amp;A</span></div>
        <div class="kpi-value">${questions.length}</div>
        <div class="kpi-meta">${questions.filter((q) => q.verified).length} verified · ${questions.filter((q) => !q.verified).length} unverified</div>
      </div>
      <div class="card kpi card-hover" style="cursor:pointer" data-go="flashcards">
        <div class="kpi-top"><span>Flashcards</span><span class="kpi-icon">FC</span></div>
        <div class="kpi-value">${cards.length}</div>
        <div class="kpi-meta">${reviews.length} total reviews logged</div>
      </div>
    </div>

    <div class="section-rule"><h3>Upload &amp; focus areas</h3></div>
    <div class="grid grid-2 mb-3">
      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">Quick Upload &amp; OCR</h3><p class="card-sub">Drop multiple PDFs — scanned pages are detected automatically</p></div>
        </div>
        <div class="dropzone" id="ovDrop">
          <div class="dropzone-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15V3m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></div>
          <h3>Drag &amp; drop PDFs here</h3>
          <p>Original binaries stored separately · Page numbers preserved</p>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">Weak Topics to Review</h3><p class="card-sub">Topics below 75% accuracy in your test history</p></div>
          <button class="btn btn-xs btn-soft" data-go="performance">Analytics →</button>
        </div>
        <div class="stack-sm">
          ${
            stats.weakTopics.length
              ? stats.weakTopics
                  .map(
                    (t) => `
              <div class="row-between" style="padding:10px 12px;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border)">
                <div style="min-width:0;flex:1">
                  <div class="fw-600 text-sm truncate">${escapeHtml(t.topic)}</div>
                  <div class="text-xs text-muted">${t.right}/${t.total} correct</div>
                </div>
                <div class="row-wrap">
                  <span class="badge ${t.acc < 55 ? 'badge-bad' : 'badge-warn'}">${t.acc}%</span>
                  <button class="btn btn-xs btn-soft" data-drill="${escapeHtml(t.topic)}">Practice</button>
                </div>
              </div>`
                  )
                  .join('')
              : `<div class="notice notice-ok">Great work! No weak topics below 75% right now.</div>`
          }
        </div>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">Recent Documents</h3><p class="card-sub">${isSampleOnly ? 'Includes built-in sample PDFs' : 'Stored locally in IndexedDB'}</p></div>
          <button class="btn btn-xs" data-go="library">View All</button>
        </div>
        <div class="stack-sm">
          ${docs.slice(0, 4).map((d) => `
            <div class="row-between" style="padding:9px 12px;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border)">
              <div style="min-width:0;flex:1">
                <div class="fw-600 text-sm truncate">${escapeHtml(d.fileName)}</div>
                <div class="text-xs text-muted">${escapeHtml(d.subject)} · ${d.pageCount}p ${d.isScanned ? '· Scanned' : ''}</div>
              </div>
              <button class="btn btn-xs" data-open-doc="${d.id}">Inspect</button>
            </div>`).join('') || '<p class="text-sm text-muted">No PDFs uploaded yet.</p>'}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">Popular PDF &amp; Study Tools</h3><p class="card-sub">Switch section to see each palette transform the window</p></div>
          <button class="btn btn-xs" data-go="pdf-tools">All 26</button>
        </div>
        <div class="grid grid-2" style="gap:10px">
          ${[
            ['merge', 'Merge PDFs', 'Combine notes'],
            ['pdf-to-text', 'PDF to Text', 'Extract + OCR'],
            ['watermark-cover', 'Watermark Cover', 'Region preview'],
            ['markdown-to-pdf', 'Markdown to PDF', 'Study handouts'],
          ].map(([id, name, sub]) => `<button class="btn" style="height:auto;padding:12px;justify-content:flex-start;flex-direction:column;align-items:flex-start;gap:2px" data-quick-pdf="${id}"><strong>${name}</strong><span class="text-xs text-muted">${sub}</span></button>`).join('')}
        </div>
      </div>
    </div>
  `;

  root.querySelector('#ovUploadBtn').addEventListener('click', () => triggerUploadModal());
  root.querySelector('#ovPracticeBtn').addEventListener('click', () => navigate('practice', { practiceTab: 'runner' }));
  root.querySelector('#ovPdfToolsBtn').addEventListener('click', () => navigate('pdf-tools'));
  root.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => navigate(el.dataset.go)));
  root.querySelectorAll('[data-open-doc]').forEach((b) => b.addEventListener('click', () => openPageInspector(b.dataset.openDoc, 1)));
  root.querySelectorAll('[data-quick-pdf]').forEach((b) => b.addEventListener('click', () => navigate('pdf-tools', { toolId: b.dataset.quickPdf })));
  root.querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', () => navigate('practice', { practiceTab: 'runner', bankFilter: { topic: b.dataset.drill } })));

  const drop = root.querySelector('#ovDrop');
  drop.addEventListener('click', () => triggerUploadModal());
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault(); drop.classList.remove('dragover');
    triggerUploadModal(e.dataTransfer.files);
  });
}

/* ==========================================================================
   VIEW 2: PDF Library (Blue)
   ========================================================================== */
async function renderLibrary(root, ctx) {
  const [docs, folders] = await Promise.all([db.getAll('documents'), db.getAll('folders')]);
  const fMap = Object.fromEntries(folders.map((f) => [f.id, f.name]));
  const q = app.libFilter.search.toLowerCase();
  const filtered = docs
    .filter((d) => (!app.libFilter.folderId || d.folderId === app.libFilter.folderId))
    .filter((d) => (!app.libFilter.docType || (d.docType || 'notes') === app.libFilter.docType))
    .filter((d) => !q || d.fileName.toLowerCase().includes(q) || (d.subject || '').toLowerCase().includes(q) || (d.topic || '').toLowerCase().includes(q))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  root.innerHTML = `
    <div class="dropzone mb-3" id="libDrop">
      <div class="dropzone-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15V3m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></div>
      <h3>Drop multiple PDFs to extract page-by-page</h3>
      <p>Handles both text-based and scanned PDFs (automatic Tesseract OCR) · Originals kept untouched separately</p>
    </div>

    <div class="toolbar">
      <div class="row-wrap">
        <input class="input" id="libSearch" type="search" placeholder="Search by filename, subject, or topic..." value="${escapeHtml(app.libFilter.search)}" style="width:240px" />
        <select class="select" id="libFolder" style="width:210px">
          <option value="">All folders &amp; subfolders</option>
          ${buildFolderOptionsHtml(folders, app.libFilter.folderId)}
        </select>
        <select class="select" id="libDocType" style="width:150px">
          <option value="">All categories</option>
          <option value="notes" ${app.libFilter.docType === 'notes' ? 'selected' : ''}>Notes PDFs</option>
          <option value="questions" ${app.libFilter.docType === 'questions' ? 'selected' : ''}>Questions PDFs</option>
          <option value="reference" ${app.libFilter.docType === 'reference' ? 'selected' : ''}>Reference</option>
        </select>
      </div>
      <div class="row-wrap">
        <span class="badge badge-accent">${filtered.length} document(s)</span>
        <button class="btn btn-sm btn-soft" id="libCommonBtn">Combine into Common Section</button>
      </div>
    </div>

    <div class="grid grid-auto-lg">
      ${
        filtered.length
          ? filtered
              .map((d) => {
                const totalW = (d.pages || []).reduce((a, p) => a + (p.wordCount || 0), 0);
                const correctedCount = (d.pages || []).filter((p) => p.corrected).length;
                const cat = DOC_TYPE_META[d.docType || 'notes'] || DOC_TYPE_META.notes;
                return `
            <div class="card card-hover doc-card">
              <div style="display:flex;gap:13px;align-items:flex-start">
                <div class="doc-thumb"><span>PDF</span><span class="text-xs" style="color:var(--text-muted);font-weight:600">${d.pageCount}p</span></div>
                <div style="min-width:0;flex:1">
                  <div class="fw-700 truncate" title="${escapeHtml(d.fileName)}">${escapeHtml(d.fileName)}</div>
                  <div class="text-xs text-muted">${formatBytes(d.fileSize)} · ${totalW.toLocaleString()} words · ${formatDate(d.createdAt)}</div>
                  <div class="doc-meta-row mt-1">
                    <span class="badge ${cat.cls}">${cat.label}</span>
                    ${d.isSample ? '<span class="badge">Sample</span>' : '<span class="badge badge-ok">Original Saved</span>'}
                    ${d.isScanned ? '<span class="badge badge-warn">Scanned</span>' : '<span class="badge badge-info">Text PDF</span>'}
                    ${correctedCount ? `<span class="badge badge-ok">${correctedCount} corrected</span>` : ''}
                    ${fMap[d.folderId] ? `<span class="badge badge-accent">${escapeHtml(fMap[d.folderId])}</span>` : ''}
                  </div>
                </div>
              </div>
              <div class="text-xs text-secondary">
                <strong>${escapeHtml(d.subject || 'General')}</strong>
                ${d.chapter ? ` · ${escapeHtml(d.chapter)}` : ''}
                ${d.topic ? ` · ${escapeHtml(d.topic)}` : ''}
              </div>
              <div class="doc-actions">
                <button class="btn btn-xs btn-primary" data-insp="${d.id}">Inspect &amp; Edit Text</button>
                <button class="btn btn-xs" data-wm="${d.id}">Watermark Cover</button>
                ${d.originalBlob ? `<button class="btn btn-xs btn-soft" data-dl="${d.id}">Original PDF</button>` : ''}
                <button class="btn btn-xs btn-danger" data-del="${d.id}">Delete</button>
              </div>
            </div>`;
              })
              .join('')
          : `<div class="empty-state" style="grid-column:1/-1"><h3>No PDFs found</h3><p>Upload PDFs via drag and drop or clear your filters.</p></div>`
      }
    </div>
  `;

  const drop = root.querySelector('#libDrop');
  drop.addEventListener('click', () => triggerUploadModal());
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); triggerUploadModal(e.dataTransfer.files); });

  root.querySelector('#libSearch').addEventListener('input', (e) => {
    app.libFilter.search = e.target.value;
    renderLibrary(root, ctx);
    const el = root.querySelector('#libSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
  });
  root.querySelector('#libFolder').addEventListener('change', (e) => { app.libFilter.folderId = e.target.value; renderLibrary(root, ctx); });
  root.querySelector('#libDocType').addEventListener('change', (e) => { app.libFilter.docType = e.target.value; renderLibrary(root, ctx); });
  root.querySelector('#libCommonBtn')?.addEventListener('click', () => openCommonSectionModal());
  root.querySelectorAll('[data-insp]').forEach((b) => b.addEventListener('click', () => openPageInspector(b.dataset.insp, 1)));
  root.querySelectorAll('[data-wm]').forEach((b) => b.addEventListener('click', () => openWatermarkModal(b.dataset.wm, 1)));
  root.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
    const doc = await db.get('documents', b.dataset.dl);
    if (doc?.originalBlob) downloadBlob(doc.originalBlob, doc.fileName);
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this document from StudyDesk?')) return;
    await db.delete('documents', b.dataset.del);
    toast('Document deleted.', 'warn');
    renderLibrary(root, ctx);
    updateSidebarCounts();
  }));
}

/* ==========================================================================
   VIEW 3: Exam Folders (Amber)
   ========================================================================== */
async function renderFolders(root, ctx) {
  const [folders, docs, qs] = await Promise.all([db.getAll('folders'), db.getAll('documents'), db.getAll('questions')]);
  if (app.selectedFolderId && !folders.some((f) => f.id === app.selectedFolderId)) app.selectedFolderId = null;

  const setFolderView = (mode) => {
    app.folderView = mode;
    localStorage.setItem('studydesk_folder_view', mode);
    renderFolders(root, ctx);
  };

  const viewSwitchHtml = () => `
    <div class="view-switch" role="group" aria-label="Folder view mode">
      <button class="view-switch-btn ${app.folderView === 'detailed' ? 'active' : ''}" data-fview="detailed" title="Detailed cards">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
        <span>Detailed</span>
      </button>
      <button class="view-switch-btn ${app.folderView === 'list' ? 'active' : ''}" data-fview="list" title="List view">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>
        <span>List</span>
      </button>
      <button class="view-switch-btn ${app.folderView === 'icons' ? 'active' : ''}" data-fview="icons" title="Icons only">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="5" height="5" rx="1"/><rect x="9.5" y="4" width="5" height="5" rx="1"/><rect x="16" y="4" width="5" height="5" rx="1"/><rect x="3" y="12" width="5" height="5" rx="1"/><rect x="9.5" y="12" width="5" height="5" rx="1"/><rect x="16" y="12" width="5" height="5" rx="1"/></svg>
        <span>Icons</span>
      </button>
    </div>`;

  const renderFolderItemsHtml = (items) => {
    if (!items.length) return '';
    const metricsOf = (f) => {
      const descIds = getDescendantFolderIds(folders, f.id);
      const subCount = folders.filter((x) => x.parentId === f.id).length;
      const fDocs = docs.filter((d) => descIds.has(d.folderId));
      const notesCount = fDocs.filter((d) => (d.docType || 'notes') === 'notes').length;
      const qPdfCount = fDocs.filter((d) => d.docType === 'questions').length;
      const qCount = qs.filter((q) => descIds.has(q.folderId)).length;
      return { subCount, totalDocs: fDocs.length, notesCount, qPdfCount, qCount };
    };

    if (app.folderView === 'icons') {
      return `<div class="folder-icons-grid">
        ${items.map((f) => {
          const m = metricsOf(f);
          return `
            <div class="folder-icon-tile" data-open-folder="${f.id}" title="${escapeHtml(f.name)} — ${m.notesCount} Notes · ${m.qPdfCount} Questions PDFs">
              <div class="folder-icon-badge lg">${folderIconSvg(f.icon || 'folder', 26)}</div>
              <div class="folder-icon-tile-name">${escapeHtml(f.name)}</div>
              <div class="folder-icon-tile-meta">${m.totalDocs} PDF${m.subCount ? ` · ${m.subCount} sub` : ''}</div>
            </div>`;
        }).join('')}
      </div>`;
    }

    if (app.folderView === 'list') {
      return `<div class="folder-list">
        ${items.map((f) => {
          const m = metricsOf(f);
          return `
            <div class="folder-list-row" data-open-folder="${f.id}">
              <div class="folder-icon-badge sm">${folderIconSvg(f.icon || 'folder', 17)}</div>
              <div style="min-width:0">
                <div class="row-wrap" style="gap:7px">
                  <strong class="truncate">${escapeHtml(f.name)}</strong>
                  <span class="badge badge-accent">${escapeHtml(f.code)}</span>
                </div>
                <div class="text-xs text-muted truncate">${escapeHtml(f.description || (m.subCount ? `${m.subCount} subfolder(s)` : 'Exam folder'))}</div>
              </div>
              <div class="row-wrap hide-sm" style="gap:6px">
                <span class="badge pdf-cat-notes">${m.notesCount} Notes</span>
                <span class="badge pdf-cat-questions">${m.qPdfCount} Qs PDF</span>
              </div>
              <span class="text-xs text-muted mono-num hide-sm">${m.subCount ? `${m.subCount} sub · ` : ''}${f.targetDate || '—'}</span>
              <span class="text-xs fw-700" style="color:var(--accent-text)">Open →</span>
            </div>`;
        }).join('')}
      </div>`;
    }

    // Default: Detailed glass cards
    return `<div class="grid grid-auto-lg">
      ${items.map((f) => {
        const m = metricsOf(f);
        return `
          <div class="card card-hover folder-card" data-open-folder="${f.id}" style="cursor:pointer">
            <div class="row-between">
              <div class="row-wrap" style="gap:11px;flex:1;min-width:0">
                <div class="folder-icon-badge">${folderIconSvg(f.icon || 'folder', 21)}</div>
                <div style="min-width:0">
                  <span class="badge badge-accent">${escapeHtml(f.code)}</span>
                  ${f.targetDate ? `<div class="text-xs text-muted" style="margin-top:3px">Target: ${escapeHtml(f.targetDate)}</div>` : ''}
                </div>
              </div>
              ${m.subCount ? `<span class="badge">${m.subCount} subfolder${m.subCount > 1 ? 's' : ''}</span>` : ''}
            </div>
            <div>
              <h3 style="margin:2px 0 4px;font-size:16.5px;font-weight:760;letter-spacing:-0.02em">${escapeHtml(f.name)}</h3>
              <p class="text-sm text-muted" style="margin:0">${escapeHtml(f.description || 'Organize notes, questions PDFs, and subfolders here.')}</p>
            </div>
            <div class="row-wrap" style="gap:6px">
              <span class="badge pdf-cat-notes">${m.notesCount} Notes PDF${m.notesCount === 1 ? '' : 's'}</span>
              <span class="badge pdf-cat-questions">${m.qPdfCount} Questions PDF${m.qPdfCount === 1 ? '' : 's'}</span>
              ${(f.topics || []).slice(0, 2).map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="doc-actions row-between">
              <span class="text-xs text-muted">${m.totalDocs} PDF(s) · ${m.qCount} QBank</span>
              <span class="text-xs fw-700" style="color:var(--accent-text)">Open →</span>
            </div>
          </div>`;
      }).join('')}
    </div>`;
  };

  const openFolderEditor = (existing = null, parentId = '') => {
    const isSub = !!(existing ? existing.parentId : parentId);
    let chosenIcon = existing?.icon || (isSub ? 'book' : 'folder');
    openModal({
      title: existing ? `Edit ${isSub ? 'Subfolder' : 'Exam Folder'}` : isSub ? 'New Subfolder' : 'New Exam Folder',
      subtitle: 'Pick an icon and organize PDFs by exam, subject, or chapter.',
      bodyHtml: `<div class="stack">
        <div class="field">
          <label>Folder Icon</label>
          <div class="icon-picker-grid" id="feIconGrid">
            ${Object.entries(FOLDER_ICONS)
              .map(
                ([key, def]) => `<button type="button" class="icon-choice ${chosenIcon === key ? 'active' : ''}" data-pick-icon="${key}" title="${escapeHtml(def.label)}" aria-label="${escapeHtml(def.label)}">${folderIconSvg(key, 19)}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>${isSub ? 'Subfolder Name' : 'Folder / Exam Name'}</label><input class="input" id="feName" value="${escapeHtml(existing?.name || '')}" placeholder="${isSub ? 'e.g. Linear Algebra' : 'e.g. UPSC Prelims 2027'}" /></div>
          <div class="field"><label>Short Code</label><input class="input" id="feCode" value="${escapeHtml(existing?.code || '')}" placeholder="${isSub ? 'e.g. LA-01' : 'e.g. UPSC-27'}" /></div>
        </div>
        <div class="field"><label>Description</label><textarea class="textarea" id="feDesc" style="min-height:68px">${escapeHtml(existing?.description || '')}</textarea></div>
        <div class="grid grid-2">
          <div class="field"><label>Subjects (comma-separated)</label><input class="input" id="feSubj" value="${escapeHtml((existing?.subjects || []).join(', '))}" placeholder="Polity, History, Economy" /></div>
          <div class="field"><label>Custom Topics (comma-separated)</label><input class="input" id="feTopics" value="${escapeHtml((existing?.topics || []).join(', '))}" placeholder="Constitution, Monetary Policy" /></div>
        </div>
        <div class="field"><label>Target Exam Date (optional)</label><input class="input" type="date" id="feDate" value="${escapeHtml(existing?.targetDate || '')}" /></div>
      </div>`,
      footerHtml: `<button class="btn" id="feCancel">Cancel</button><button class="btn btn-primary" id="feSave">Save ${isSub ? 'Subfolder' : 'Folder'}</button>`,
      onMount(body, footer, close) {
        body.querySelectorAll('[data-pick-icon]').forEach((btn) =>
          btn.addEventListener('click', () => {
            chosenIcon = btn.dataset.pickIcon;
            body.querySelectorAll('[data-pick-icon]').forEach((x) => x.classList.toggle('active', x === btn));
          })
        );
        footer.querySelector('#feCancel').addEventListener('click', close);
        footer.querySelector('#feSave').addEventListener('click', async () => {
          const name = body.querySelector('#feName').value.trim();
          if (!name) return toast('Enter a folder name.', 'warn');
          const rec = {
            ...(existing || { id: uid('fld'), createdAt: Date.now(), summary: '' }),
            parentId: existing ? existing.parentId || '' : parentId || '',
            icon: chosenIcon,
            name,
            code: body.querySelector('#feCode').value.trim() || name.slice(0, 6).toUpperCase(),
            description: body.querySelector('#feDesc').value.trim(),
            subjects: body.querySelector('#feSubj').value.split(',').map((s) => s.trim()).filter(Boolean),
            topics: body.querySelector('#feTopics').value.split(',').map((s) => s.trim()).filter(Boolean),
            targetDate: body.querySelector('#feDate').value,
          };
          await db.put('folders', rec);
          toast(`${isSub ? 'Subfolder' : 'Exam folder'} saved!`, 'ok');
          close();
          if (!existing && parentId) app.selectedFolderId = parentId;
          else app.selectedFolderId = rec.id;
          renderFolders(root, ctx);
          updateSidebarCounts();
        });
      },
    });
  };

  if (app.selectedFolderId) {
    const f = folders.find((x) => x.id === app.selectedFolderId);
    const notesAll = await db.getAll('notes');
    const crumbs = getFolderBreadcrumbs(folders, f.id);
    const subfolders = folders.filter((x) => x.parentId === f.id);
    const descIds = getDescendantFolderIds(folders, f.id);
    const allFolderDocs = docs.filter((d) => descIds.has(d.folderId));
    const folderMap = Object.fromEntries(folders.map((x) => [x.id, x.name]));
    const fQs = qs.filter((q) => descIds.has(q.folderId));

    const notesPdfs = allFolderDocs.filter((d) => (d.docType || 'notes') === 'notes');
    const questionPdfs = allFolderDocs.filter((d) => d.docType === 'questions');
    const refPdfs = allFolderDocs.filter((d) => d.docType === 'reference');

    const shownDocs = (app.folderDocTab === 'all'
      ? allFolderDocs
      : allFolderDocs.filter((d) => (d.docType || 'notes') === app.folderDocTab)
    ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    // Topic Sections automatically derived from PDF bookmarks, folder topics, extracted Qs & PDFs
    const topicMeta = f.topicMeta || {};
    const topicSet = new Set([
      ...(f.topics || []),
      ...fQs.map((q) => q.topic),
      ...allFolderDocs.flatMap((d) => [
        ...(d.bookmarks || []).map((b) => b.title),
        ...(d.detectedTopics || []),
        ...(d.topic ? [d.topic] : []),
      ]),
    ].filter(Boolean));
    const setSummaries = summarizeSetStructures(fQs, [...topicSet]);
    const topicSections = [...topicSet].map((topic) => {
      const tQs = fQs.filter((q) => (q.topic || '').toLowerCase() === topic.toLowerCase());
      const easy = tQs.filter((q) => (q.difficulty || 'intermediate') === 'foundation').length;
      const mod = tQs.filter((q) => (q.difficulty || 'intermediate') === 'intermediate').length;
      const hard = tQs.filter((q) => (q.difficulty || 'intermediate') === 'advanced').length;
      const tNote = notesAll.find(
        (n) => (descIds.has(n.folderId) || !n.folderId) && (n.topic || '').toLowerCase() === topic.toLowerCase()
      );
      const bmMeta = topicMeta[topic];
      const pageRange = bmMeta?.startPage
        ? bmMeta.endPage && bmMeta.endPage > bmMeta.startPage
          ? `pp. ${bmMeta.startPage}–${bmMeta.endPage}`
          : `p. ${bmMeta.startPage}`
        : '';
      const struct = setSummaries[topic] || { total: tQs.length, single: tQs.length, pair: 0, group: 0, types: {} };
      return { topic, total: tQs.length, easy, mod, hard, tNote, tQs, pageRange, source: bmMeta?.source || '', struct };
    });

    const curTab = app.folderDetailTab || 'topics';

    root.innerHTML = `
      <nav class="breadcrumb" aria-label="Folder breadcrumbs">
        <button class="crumb-btn" data-crumb="">Exam Folders</button>
        ${crumbs
          .map(
            (c, idx) => `<span class="crumb-sep">/</span><button class="crumb-btn ${idx === crumbs.length - 1 ? 'current' : ''}" data-crumb="${c.id}">${escapeHtml(c.name)}</button>`
          )
          .join('')}
      </nav>

      <div class="row-between mb-2">
        <div class="row-wrap" style="gap:12px">
          <div class="folder-icon-badge">${folderIconSvg(f.icon || 'folder', 21)}</div>
          <div>
            <div class="row-wrap" style="gap:7px">
              <h2 style="margin:0;font-size:19px;font-weight:800;letter-spacing:-0.02em">${escapeHtml(f.name)}</h2>
              <span class="badge badge-accent">${escapeHtml(f.code)}</span>
            </div>
            <div class="text-xs text-muted">${topicSections.length} topics · ${fQs.length} Qs · ${allFolderDocs.length} PDF(s)</div>
          </div>
        </div>
        <div class="row-wrap">
          <button class="btn btn-sm btn-primary" id="fldUploadAuto">+ Upload PDF</button>
          <button class="btn btn-sm" id="fldNewSub">+ Subfolder</button>
          <button class="btn btn-xs" id="fldEdit">Edit</button>
          <button class="btn btn-xs btn-danger" id="fldDelete">Delete</button>
        </div>
      </div>

      ${
        subfolders.length
          ? `<div class="row-between mb-1"><span class="text-xs fw-600 text-muted">SUBFOLDERS</span>${viewSwitchHtml()}</div>
             <div class="mb-2">${renderFolderItemsHtml(subfolders)}</div>`
          : ''
      }

      <div class="row-between mb-2">
        <div class="tabs">
          <button class="tab ${curTab === 'topics' ? 'active' : ''}" data-ftab="topics">Chapters &amp; Topics (${(f.syllabusTree?.length || 0) ? `${f.syllabusTree.length} ch · ` : ''}${topicSections.length})</button>
          <button class="tab ${curTab === 'files' ? 'active' : ''}" data-ftab="files">Files (${allFolderDocs.length})</button>
          <button class="tab ${curTab === 'summary' ? 'active' : ''}" data-ftab="summary">Summary</button>
        </div>
        <div class="row-wrap">
          <button class="btn btn-xs btn-primary" id="fldBuildTree" title="Step 1: Chapters & Topics from Contents/Bookmarks · Step 2: Organize PDF Qs · Step 3: Merge matching Qs from other PDFs">Build Chapters &amp; Topics</button>
          <button class="btn btn-xs" id="fldOfficialSyl" title="Load built-in Official Syllabus, search the internet, or paste any subject syllabus">Official Syllabus</button>
          <button class="btn btn-xs" id="fldPullPdfs" title="Route matching questions from other uploaded PDFs into these exact Chapter & Topic sections">Pull Other PDFs</button>
          <button class="btn btn-xs" id="fldAiRefine" title="Run studydesk-qwen on front pages & unmatched questions">AI Refine</button>
          <button class="btn btn-xs btn-soft" id="fgMaxQs">+ Max Qs</button>
        </div>
      </div>

      ${
        curTab === 'topics'
          ? (() => {
            const renderTopicRow = (ts) => {
              const pdfList = [...new Set([
                ...(ts.tQs || []).map((q) => q.sourceDocName).filter(Boolean),
                ...(topicMeta[ts.topic]?.pdfSources || []),
              ])];
              return `
                <div class="chapter-topic-row">
                  <div style="min-width:0;flex:1">
                    <div class="row-wrap" style="gap:6px">
                      <strong style="font-size:13.5px">${escapeHtml(ts.topic)}</strong>
                      ${ts.pageRange ? `<span class="badge badge-info">${escapeHtml(ts.pageRange)}</span>` : ''}
                      ${pdfList.length ? `<span class="badge" title="${escapeHtml(pdfList.join(', '))}">${pdfList.length} PDF${pdfList.length > 1 ? 's' : ''}</span>` : ''}
                      <span class="badge">${ts.total} Qs</span>
                      ${ts.tNote ? `<button class="btn btn-xs btn-soft" data-tnote="${escapeHtml(ts.topic)}">Short Notes</button>` : `<button class="btn btn-xs" data-tnote="${escapeHtml(ts.topic)}">+ Notes</button>`}
                    </div>
                    ${ts.total ? `<div class="row-wrap" style="gap:5px;margin-top:5px">
                      <span class="text-xs text-muted mono-num">${ts.struct.single} single</span>
                      ${ts.struct.pair ? `<span class="badge badge-info">${ts.struct.pair} pair${ts.struct.pair > 1 ? 's' : ''} (2 Qs)</span>` : ''}
                      ${ts.struct.group ? `<span class="badge badge-warn">${ts.struct.group} long (3+ sub-Qs)</span>` : ''}
                      ${Object.entries(ts.struct.types || {}).map(([tk, tv]) => `<span class="badge">${escapeHtml(QUESTION_TYPE_META[tk]?.label || tk)} · ${tv}</span>`).join('')}
                    </div>` : ''}
                  </div>
                  <div class="row-wrap" style="gap:5px">
                    <button class="btn btn-xs diff-foundation" data-tprac="${escapeHtml(ts.topic)}|foundation" ${ts.easy ? '' : 'disabled'}>Easy ${ts.easy}</button>
                    <button class="btn btn-xs diff-intermediate" data-tprac="${escapeHtml(ts.topic)}|intermediate" ${ts.mod ? '' : 'disabled'}>Mod ${ts.mod}</button>
                    <button class="btn btn-xs diff-advanced" data-tprac="${escapeHtml(ts.topic)}|advanced" ${ts.hard ? '' : 'disabled'}>Hard ${ts.hard}</button>
                    <button class="btn btn-xs btn-primary" data-tprac="${escapeHtml(ts.topic)}|all" ${ts.total ? '' : 'disabled'}>Practice</button>
                    <button class="btn btn-xs" data-tgen="${escapeHtml(ts.topic)}" title="Generate max questions for this topic">+ Qs</button>
                  </div>
                </div>`;
            };

            const tree = Array.isArray(f.syllabusTree) && f.syllabusTree.length ? f.syllabusTree : null;
            if (tree) {
              const sMeta = f.syllabusMeta || {};
              const sourceLabel = sMeta.source === 'bookmark' ? 'PDF Bookmarks'
                : sMeta.source === 'contents-page' ? `Contents Page${sMeta.tocPage ? ` (p. ${sMeta.tocPage})` : ''}`
                : sMeta.source === 'ai-toc' ? `AI TOC${sMeta.tocPage ? ` (p. ${sMeta.tocPage})` : ''}`
                : sMeta.source === 'official-syllabus' ? 'Official Syllabus'
                : sMeta.source === 'web-syllabus' ? 'Web Syllabus'
                : sMeta.source || 'Syllabus Tree';
              const byTopicLower = new Map(topicSections.map((ts) => [ts.topic.toLowerCase(), ts]));

              return `
                <div class="row-between mb-1" style="padding:0 2px">
                  <div class="row-wrap" style="gap:6px">
                    <span class="badge badge-accent">${escapeHtml(sourceLabel)}</span>
                    ${sMeta.primaryDocName ? `<span class="text-xs text-muted">Primary: <strong>${escapeHtml(sMeta.primaryDocName)}</strong></span>` : ''}
                  </div>
                  <span class="text-xs text-muted">${tree.length} chapter(s) · ${fQs.length} question(s) organized</span>
                </div>
                <div class="stack-sm">
                  ${tree.map((ch, idx) => {
                    const chTopics = (ch.topics || []).length
                      ? ch.topics.map((t) => byTopicLower.get(t.title.toLowerCase()) || { topic: t.title, total: 0, easy: 0, mod: 0, hard: 0, tNote: null, tQs: [], pageRange: t.startPage ? (t.endPage && t.endPage > t.startPage ? `pp. ${t.startPage}–${t.endPage}` : `p. ${t.startPage}`) : '', struct: { single: 0, pair: 0, group: 0, types: {} } })
                      : [byTopicLower.get(ch.title.toLowerCase()) || { topic: ch.title, total: 0, easy: 0, mod: 0, hard: 0, tNote: null, tQs: [], pageRange: '', struct: { single: 0, pair: 0, group: 0, types: {} } }];
                    const chQs = chTopics.reduce((acc, t) => acc + (t.total || 0), 0);
                    const chEasy = chTopics.reduce((acc, t) => acc + (t.easy || 0), 0);
                    const chMod = chTopics.reduce((acc, t) => acc + (t.mod || 0), 0);
                    const chHard = chTopics.reduce((acc, t) => acc + (t.hard || 0), 0);
                    const chPdfs = new Set(chTopics.flatMap((t) => (t.tQs || []).map((q) => q.sourceDocName).filter(Boolean)));
                    const chPage = ch.startPage ? (ch.endPage && ch.endPage > ch.startPage ? `pp. ${ch.startPage}–${ch.endPage}` : `p. ${ch.startPage}`) : '';
                    const hasOwnNum = /^(?:chapter|ch|unit|module|part|section|paper|\d+[.)]|[IVXLCM]+[.)])\b/i.test(ch.title || '');
                    return `
                      <details class="chapter-accordion" ${idx < 3 || chQs > 0 ? 'open' : ''}>
                        <summary class="chapter-head">
                          <div class="row-wrap" style="gap:9px;min-width:0;flex:1">
                            <span class="chapter-chevron" aria-hidden="true">▸</span>
                            ${hasOwnNum ? '' : `<span class="badge badge-accent">${idx + 1}</span>`}
                            <strong style="font-size:14.5px;letter-spacing:-0.01em">${escapeHtml(ch.title)}</strong>
                            ${chPage ? `<span class="badge badge-info">${escapeHtml(chPage)}</span>` : ''}
                            <span class="text-xs text-muted">${chTopics.length} topic${chTopics.length === 1 ? '' : 's'}${chPdfs.size ? ` · ${chPdfs.size} PDF${chPdfs.size > 1 ? 's' : ''}` : ''}</span>
                          </div>
                          <div class="row-wrap" style="gap:5px">
                            ${chEasy ? `<span class="badge diff-foundation">E ${chEasy}</span>` : ''}
                            ${chMod ? `<span class="badge diff-intermediate">M ${chMod}</span>` : ''}
                            ${chHard ? `<span class="badge diff-advanced">H ${chHard}</span>` : ''}
                            <span class="badge">${chQs} Qs</span>
                          </div>
                        </summary>
                        <div class="chapter-body">
                          ${chTopics.map((ts) => renderTopicRow(ts)).join('')}
                        </div>
                      </details>`;
                  }).join('')}
                </div>`;
            }

            return `
              <div class="stack-sm">
                ${
                  topicSections.length
                    ? `<div class="notice" style="margin-bottom:4px">Flat view — click <strong>Build Chapters &amp; Topics</strong> (from PDF Contents/Bookmarks) or <strong>Official Syllabus</strong> to group these into a 2-level Chapter → Topic tree and merge other PDFs into the same sections.</div>
                       ${topicSections.map((ts) => `<div class="card" style="padding:11px 14px">${renderTopicRow(ts)}</div>`).join('')}`
                    : `<div class="empty-state" style="padding:28px"><h3>No chapters or topics yet</h3><p>Upload a PDF and click <strong>Build Chapters &amp; Topics</strong>, or click <strong>Official Syllabus</strong> to pull an exam syllabus from the built-in catalog or the internet.</p></div>`
                }
              </div>`;
          })()
          : curTab === 'files'
          ? `
        <div class="card">
          <div class="row-between mb-2">
            <div class="filter-pills">
              <button class="pill ${app.folderDocTab === 'all' ? 'active' : ''}" data-fdtab="all">All (${allFolderDocs.length})</button>
              <button class="pill ${app.folderDocTab === 'notes' ? 'active' : ''}" data-fdtab="notes">Notes (${notesPdfs.length})</button>
              <button class="pill ${app.folderDocTab === 'questions' ? 'active' : ''}" data-fdtab="questions">Questions (${questionPdfs.length})</button>
              <button class="pill ${app.folderDocTab === 'reference' ? 'active' : ''}" data-fdtab="reference">Ref (${refPdfs.length})</button>
            </div>
            <div class="row-wrap">
              <button class="btn btn-xs" id="fldUploadNotes">+ Notes PDF</button>
              <button class="btn btn-xs btn-soft" id="fldUploadQs">+ Questions PDF</button>
            </div>
          </div>
          <div class="stack-sm">
            ${
              shownDocs.length
                ? shownDocs.map((d) => {
                    const cat = DOC_TYPE_META[d.docType || 'notes'] || DOC_TYPE_META.notes;
                    const inSub = d.folderId !== f.id ? folderMap[d.folderId] : '';
                    return `
                  <div class="row-between" style="padding:10px 12px;border-radius:11px;background:var(--surface-inset);border:1px solid var(--border)">
                    <div style="min-width:0;flex:1">
                      <div class="row-wrap" style="gap:6px">
                        <span class="badge ${cat.cls}">${cat.label}</span>
                        <strong class="truncate text-sm">${escapeHtml(d.fileName)}</strong>
                        ${inSub ? `<span class="badge">${escapeHtml(inSub)}</span>` : ''}
                      </div>
                      <div class="text-xs text-muted">${d.pageCount}p ${d.extractedQuestionCount ? `· ${d.extractedQuestionCount} Qs` : ''} ${d.compressedTextBytes ? `· ${formatBytes(d.compressedTextBytes)} .gz` : ''}</div>
                    </div>
                    <div class="row-wrap">
                      <select class="select doc-type-select" data-retype="${d.id}" title="Category">
                        <option value="notes" ${(d.docType || 'notes') === 'notes' ? 'selected' : ''}>Notes</option>
                        <option value="questions" ${d.docType === 'questions' ? 'selected' : ''}>Questions</option>
                        <option value="reference" ${d.docType === 'reference' ? 'selected' : ''}>Ref</option>
                      </select>
                      <button class="btn btn-xs" data-fdoc="${d.id}">Inspect</button>
                      <button class="btn btn-xs" data-fassign="${d.id}">Move</button>
                    </div>
                  </div>`;
                  }).join('')
                : `<div class="empty-state" style="padding:24px"><h3>No PDFs here</h3><p>Upload Notes or Questions PDFs into this folder.</p></div>`
            }
          </div>
        </div>`
          : `
        <div class="grid grid-2">
          <div class="card">
            <div class="card-head">
              <div><h3 class="card-title">Exam Summary</h3><p class="card-sub">Grounded strictly in this folder's PDFs</p></div>
              <button class="btn btn-xs btn-primary" id="fldGenSummary">Generate</button>
            </div>
            <div class="md-preview">${f.summary ? renderMarkdown(f.summary) : '<p class="text-sm text-muted">No summary yet.</p>'}</div>
          </div>
          <div class="card card-soft">
            <h3 class="card-title">Quick Generators</h3>
            <p class="card-sub mb-2">${allFolderDocs.length} PDF(s) · ${fQs.length} Qs · Marked <strong>Unverified</strong>.</p>
            <div class="grid grid-2" style="gap:9px">
              <button class="btn btn-sm" id="fgNotes">Concise Notes</button>
              <button class="btn btn-sm" id="fgDetail">Detailed Notes</button>
              <button class="btn btn-sm" id="fgCards">Flashcards</button>
              <button class="btn btn-sm btn-primary" id="fgQuiz">Max MCQs</button>
            </div>
          </div>
        </div>`
      }
    `;

    root.querySelectorAll('[data-fview]').forEach((b) => b.addEventListener('click', () => setFolderView(b.dataset.fview)));
    root.querySelectorAll('[data-ftab]').forEach((b) => b.addEventListener('click', () => {
      app.folderDetailTab = b.dataset.ftab;
      renderFolders(root, ctx);
    }));
    root.querySelectorAll('[data-crumb]').forEach((b) => b.addEventListener('click', () => {
      app.selectedFolderId = b.dataset.crumb || null;
      app.folderDocTab = 'all';
      app.folderDetailTab = 'topics';
      renderFolders(root, ctx);
    }));
    root.querySelectorAll('[data-open-folder]').forEach((c) => c.addEventListener('click', () => {
      app.selectedFolderId = c.dataset.openFolder;
      app.folderDocTab = 'all';
      app.folderDetailTab = 'topics';
      renderFolders(root, ctx);
    }));
    root.querySelectorAll('[data-fdtab]').forEach((b) => b.addEventListener('click', () => {
      app.folderDocTab = b.dataset.fdtab;
      renderFolders(root, ctx);
    }));
    root.querySelectorAll('[data-retype]').forEach((sel) => sel.addEventListener('change', async () => {
      const doc = await db.get('documents', sel.dataset.retype);
      if (!doc) return;
      doc.docType = sel.value;
      await db.put('documents', doc);
      toast(`Moved "${doc.fileName}" to ${DOC_TYPE_META[sel.value].full}.`, 'ok');
      renderFolders(root, ctx);
    }));

    // Topic short notes modal / generator
    root.querySelectorAll('[data-tnote]').forEach((btn) => btn.addEventListener('click', async () => {
      const topic = btn.dataset.tnote;
      const ts = topicSections.find((x) => x.topic === topic);
      if (ts?.tNote) {
        return openModal({
          title: ts.tNote.title,
          subtitle: `${f.name} · ${topic} · ${ts.tNote.unverified ? 'Unverified' : 'Verified'}`,
          bodyHtml: `<div class="md-preview">${renderMarkdown(ts.tNote.content)}</div>`,
          footerHtml: `<button class="btn btn-primary" id="tnDone">Close</button>`,
          onMount(b, ft, close) { ft.querySelector('#tnDone').addEventListener('click', close); },
        });
      }
      const src = notesPdfs.length ? notesPdfs : allFolderDocs;
      if (!src.length) return toast('Upload a Notes PDF first.', 'warn');
      try {
        showTask(`Building short notes for ${topic}`, 45, 'Matching topic excerpts...');
        const res = await generateStudyNotesAI(src, 'concise', topic);
        await db.put('notes', {
          id: uid('note'), folderId: f.id, docIds: src.map((d) => d.id), type: 'concise',
          title: `Short Notes — ${topic}`, subject: f.subjects?.[0] || 'General', topic,
          unverified: true, model: res.model, sourceRefs: src.map((d) => ({ docName: d.fileName, page: 1 })),
          content: res.content, createdAt: Date.now(),
        });
        toast(`Short notes ready for ${topic}!`, 'ok');
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    }));

    // Launch practice directly by Topic + Difficulty right from the subfolder!
    root.querySelectorAll('[data-tprac]').forEach((btn) => btn.addEventListener('click', () => {
      const [topic, diff] = btn.dataset.tprac.split('|');
      const pool = fQs.filter((q) => (q.topic || '').toLowerCase() === topic.toLowerCase() && (diff === 'all' || (q.difficulty || 'intermediate') === diff));
      if (!pool.length) return toast('No questions at this tier yet — click + Qs to generate!', 'warn');
      app.activeTest = {
        mode: 'practice',
        title: `${topic}${diff !== 'all' ? ` · ${DIFFICULTY_META[diff].label}` : ''}`,
        folderId: f.id,
        topic,
        questionIds: [...pool].sort(() => Math.random() - 0.5).map((q) => q.id),
        answers: {},
        questionTimings: {},
        qStartedAt: Date.now(),
        index: 0,
        startedAt: Date.now(),
        submitted: false,
      };
      navigate('practice');
    }));

    // Generate MAX questions for one topic right from the subfolder!
    root.querySelectorAll('[data-tgen]').forEach((btn) => btn.addEventListener('click', async () => {
      const topic = btn.dataset.tgen;
      if (!allFolderDocs.length) return toast('Upload a PDF first.', 'warn');
      try {
        showTask(`Generating max Qs for ${topic}`, 45, 'Extracting unique questions...');
        const existing = fQs.filter((q) => (q.topic || '').toLowerCase() === topic.toLowerCase());
        const newQs = await generateQuestionsAI(allFolderDocs, { count: 'max', difficulty: 'mixed', topic, folderId: f.id, exampleQuestions: existing });
        for (const q of newQs) await db.put('questions', q);
        toast(`Added ${newQs.length} new questions for ${topic} (Unverified)!`, 'ok');
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    }));

    root.querySelector('#fldUploadAuto')?.addEventListener('click', () => triggerUploadModal(null, f.id, 'auto'));
    root.querySelector('#fldNewSub')?.addEventListener('click', () => openFolderEditor(null, f.id));
    root.querySelector('#fldEdit')?.addEventListener('click', () => openFolderEditor(f));
    root.querySelector('#fldUploadNotes')?.addEventListener('click', () => triggerUploadModal(null, f.id, 'notes'));
    root.querySelector('#fldUploadQs')?.addEventListener('click', () => triggerUploadModal(null, f.id, 'questions'));
    root.querySelector('#fldDelete')?.addEventListener('click', async () => {
      const subMsg = subfolders.length ? ` and its ${subfolders.length} subfolder(s)` : '';
      if (!confirm(`Delete "${f.name}"${subMsg}? PDFs will stay safe in your PDF Library.`)) return;
      for (const id of descIds) await db.delete('folders', id);
      for (const d of allFolderDocs) {
        d.folderId = '';
        await db.put('documents', d);
      }
      app.selectedFolderId = f.parentId || null;
      toast('Folder removed (PDFs preserved in library).', 'warn');
      renderFolders(root, ctx);
      updateSidebarCounts();
    });
    root.querySelectorAll('[data-fdoc]').forEach((b) => b.addEventListener('click', () => openPageInspector(b.dataset.fdoc, 1)));
    root.querySelectorAll('[data-fassign]').forEach((b) => b.addEventListener('click', async () => {
      const doc = await db.get('documents', b.dataset.fassign);
      openModal({
        title: `Organize: ${doc.fileName}`,
        bodyHtml: `<div class="stack">
          <div class="grid grid-2">
            <div class="field"><label>Folder / Subfolder</label><select class="select" id="odF"><option value="">Unassigned</option>${buildFolderOptionsHtml(folders, doc.folderId)}</select></div>
            <div class="field"><label>PDF Category</label><select class="select" id="odType">
              <option value="notes" ${(doc.docType || 'notes') === 'notes' ? 'selected' : ''}>Notes PDF</option>
              <option value="questions" ${doc.docType === 'questions' ? 'selected' : ''}>Questions PDF</option>
              <option value="reference" ${doc.docType === 'reference' ? 'selected' : ''}>Reference / Syllabus</option>
            </select></div>
          </div>
          <div class="field"><label>Subject</label><input class="input" id="odS" value="${escapeHtml(doc.subject || '')}" /></div>
          <div class="field"><label>Chapter</label><input class="input" id="odC" value="${escapeHtml(doc.chapter || '')}" /></div>
          <div class="field"><label>Custom Topic Name</label><input class="input" id="odT" value="${escapeHtml(doc.topic || '')}" /></div>
        </div>`,
        footerHtml: `<button class="btn" id="odX">Cancel</button><button class="btn btn-primary" id="odSave">Save</button>`,
        onMount(body, footer, close) {
          footer.querySelector('#odX').addEventListener('click', close);
          footer.querySelector('#odSave').addEventListener('click', async () => {
            doc.folderId = body.querySelector('#odF').value;
            doc.docType = body.querySelector('#odType').value;
            doc.subject = body.querySelector('#odS').value.trim();
            doc.chapter = body.querySelector('#odC').value.trim();
            doc.topic = body.querySelector('#odT').value.trim();
            await db.put('documents', doc);
            if (doc.topic && !(f.topics || []).includes(doc.topic)) {
              f.topics = [...(f.topics || []), doc.topic];
              await db.put('folders', f);
            }
            toast('Document updated!', 'ok');
            close();
            renderFolders(root, ctx);
          });
        },
      });
    }));

    const guardDocs = () => {
      if (!allFolderDocs.length) { toast('Upload at least one PDF into this folder or a subfolder first.', 'warn'); return false; }
      return true;
    };
    const runMaxQs = async () => {
      if (!guardDocs()) return;
      try {
        showTask('Generating as many questions as possible', 40, 'Scanning all PDF pages...');
        const newQs = await generateQuestionsAI(allFolderDocs, { count: 'max', folderId: f.id, exampleQuestions: fQs });
        for (const q of newQs) await db.put('questions', q);
        const updatedTopics = [...new Set([...(f.topics || []), ...newQs.map((q) => q.topic)])].filter(Boolean);
        f.topics = updatedTopics;
        await db.put('folders', f);
        toast(`Generated ${newQs.length} unique questions across your topics (Unverified)!`, 'ok', 4500);
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    };
    root.querySelector('#fgMaxQs')?.addEventListener('click', runMaxQs);
    root.querySelector('#fldBuildTree')?.addEventListener('click', async () => {
      if (!guardDocs() && !(f.syllabusTree?.length)) return;
      try {
        showTask('Building Chapters & Topics', 15, 'Step 1: Reading Contents / Bookmarks / Sets...');
        const existingSyllabus = f.syllabusTree?.length && (f.syllabusMeta?.source === 'official-syllabus' || f.syllabusMeta?.source === 'web-syllabus')
          ? { subject: f.syllabusMeta?.subject || f.name, source: f.syllabusMeta?.source, chapters: f.syllabusTree }
          : null;
        const res = await organizeFolderBySyllabusAndContents(f.id, ({ stage, pct, detail }) => showTask(stage, pct, detail), {
          useAI: false,
          officialSyllabus: existingSyllabus,
          mergeOtherPdfs: true,
        });
        toast(`Built ${res.chaptersCount} chapter(s) · ${res.topicsCount} topic(s) · Primary: ${res.primaryOrganized} Qs · Merged from other PDFs: ${res.mergedFromOthers} Qs${res.unmatchedCount ? ` (${res.unmatchedCount} unmatched)` : ''}!`, 'ok', 6000);
        app.folderDetailTab = 'topics';
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) {
        toast(err.message, 'bad', 4500);
      } finally {
        hideTask();
      }
    });
    root.querySelector('#fldOfficialSyl')?.addEventListener('click', () => {
      openOfficialSyllabusModal(f, () => {
        app.folderDetailTab = 'topics';
        renderFolders(root, ctx);
        updateSidebarCounts();
      });
    });
    root.querySelector('#fldPullPdfs')?.addEventListener('click', () => {
      openPullOtherPdfsModal(f, () => {
        app.folderDetailTab = 'topics';
        renderFolders(root, ctx);
        updateSidebarCounts();
      });
    });
    root.querySelector('#fldAiRefine')?.addEventListener('click', async () => {
      if (!guardDocs()) return;
      try {
        showTask('AI refining Chapters & unmatched Qs', 25, 'Running studydesk-qwen on front pages & unmatched items...');
        const res = await organizeFolderBySyllabusAndContents(f.id, ({ stage, pct, detail }) => showTask(stage, pct, detail), {
          useAI: true,
          mergeOtherPdfs: true,
        });
        toast(`AI refined via ${res.model}: ${res.chaptersCount} chapters · ${res.topicsCount} topics · ${res.primaryOrganized + res.mergedFromOthers} organized!`, 'ok', 5500);
        app.folderDetailTab = 'topics';
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) {
        toast(err.message, 'bad', 4500);
      } finally {
        hideTask();
      }
    });
    root.querySelector('#fgQuiz')?.addEventListener('click', runMaxQs);
    root.querySelector('#fldGenSummary')?.addEventListener('click', async () => {
      if (!guardDocs()) return;
      try {
        showTask('Generating Exam Summary', 35, 'Calling local AI...');
        const res = await generateStudyNotesAI(allFolderDocs, 'exam-summary');
        f.summary = res.content;
        await db.put('folders', f);
        toast(`Exam summary generated (${res.model}, Unverified).`, 'warn');
        renderFolders(root, ctx);
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    });
    const genNote = async (type) => {
      if (!guardDocs()) return;
      try {
        showTask(`Generating ${type} notes`, 40, 'Using assigned PDF content...');
        const srcSet = notesPdfs.length ? notesPdfs : allFolderDocs;
        const res = await generateStudyNotesAI(srcSet, type);
        await db.put('notes', {
          id: uid('note'), folderId: f.id, docIds: srcSet.map((d) => d.id), type,
          title: `${type === 'concise' ? 'Concise Notes' : 'Detailed Notes'} — ${f.name}`,
          subject: f.subjects?.[0] || 'General', topic: f.topics?.[0] || f.name,
          unverified: true, model: res.model,
          sourceRefs: srcSet.map((d) => ({ docName: d.fileName, page: 1 })),
          content: res.content, createdAt: Date.now(),
        });
        toast('Notes saved (marked Unverified)!', 'ok');
        renderFolders(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    };
    root.querySelector('#fgNotes')?.addEventListener('click', () => genNote('concise'));
    root.querySelector('#fgDetail')?.addEventListener('click', () => genNote('detailed'));
    root.querySelector('#fgCards')?.addEventListener('click', async () => {
      if (!guardDocs()) return;
      try {
        showTask('Generating Flashcards', 45, 'Creating cards...');
        const cards = await generateFlashcardsAI(allFolderDocs, { count: 10, folderId: f.id });
        for (const c of cards) await db.put('flashcards', c);
        toast(`Created ${cards.length} flashcards (Unverified)!`, 'ok');
        navigate('flashcards');
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    });
    return;
  }

  const rootFolders = folders.filter((f) => !f.parentId);
  root.innerHTML = `
    <div class="toolbar">
      <p class="text-sm text-muted" style="margin:0">Organize exams with custom icons, nested subfolders, and separate Notes vs Questions PDFs.</p>
      <div class="row-wrap">
        ${viewSwitchHtml()}
        <button class="btn btn-sm btn-soft" id="commonSecBtn">+ Common Section</button>
        <button class="btn btn-primary btn-sm" id="newFolderBtn">+ New Exam Folder</button>
      </div>
    </div>
    ${
      rootFolders.length
        ? renderFolderItemsHtml(rootFolders)
        : `<div class="empty-state"><h3>No exam folders yet</h3><p>Create a folder for an exam or university course, add subfolders for subjects, and upload Notes or Questions PDFs directly.</p></div>`
    }
  `;
  root.querySelector('#newFolderBtn').addEventListener('click', () => openFolderEditor(null, ''));
  root.querySelector('#commonSecBtn')?.addEventListener('click', () => openCommonSectionModal());
  root.querySelectorAll('[data-fview]').forEach((b) => b.addEventListener('click', () => setFolderView(b.dataset.fview)));
  root.querySelectorAll('[data-open-folder]').forEach((c) => c.addEventListener('click', () => {
    app.selectedFolderId = c.dataset.openFolder;
    app.folderDocTab = 'all';
    renderFolders(root, ctx);
  }));
}

/* ==========================================================================
   Multi-PDF Common Section Modal (analyze multiple PDFs into one unified section)
   ========================================================================== */
async function openCommonSectionModal(defaultTargetFolderId = '') {
  const [docs, folders] = await Promise.all([db.getAll('documents'), db.getAll('folders')]);
  if (!docs.length) return toast('Upload at least one PDF first.', 'warn');
  const suggestions = findCommonTopicsAcrossPdfs(docs);

  openModal({
    title: 'Build Common Section Across PDFs',
    subtitle: 'Analyze multiple PDFs together, deduplicate questions, and group them into one unified section with Easy / Moderate / Hard levels.',
    bodyHtml: `
      <div class="stack">
        <div class="field">
          <div class="row-between">
            <label>Select PDFs to analyze together</label>
            <button type="button" class="btn btn-xs" id="csToggleAll">Toggle All</button>
          </div>
          <div class="stack-sm" style="max-height:190px;overflow:auto;padding:8px;border-radius:12px;background:var(--surface-inset);border:1px solid var(--border)">
            ${docs.map((d) => `
              <label class="checkbox-row" style="padding:4px 6px">
                <input type="checkbox" class="cs-doc-cb" value="${d.id}" checked />
                <span class="truncate" style="flex:1"><strong>${escapeHtml(d.fileName)}</strong> <span class="text-xs text-muted">(${d.pageCount}p · ${escapeHtml(d.docType || 'notes')})</span></span>
              </label>`).join('')}
          </div>
        </div>
        <div class="grid grid-2">
          <div class="field">
            <label>Common Section Name</label>
            <input class="input" id="csName" value="${escapeHtml(suggestions[0] || '')}" placeholder="e.g. Combined Algebra & Percentages" />
          </div>
          <div class="field">
            <label>Save Into</label>
            <select class="select" id="csTarget">
              <option value="__NEW__">Create New Common Folder</option>
              ${buildFolderOptionsHtml(folders, defaultTargetFolderId)}
            </select>
          </div>
        </div>
        ${suggestions.length ? `<div><div class="text-xs text-muted mb-1">Suggested common topics detected:</div><div class="row-wrap">${suggestions.map((s) => `<button type="button" class="pill" data-cspick="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}</div></div>` : ''}
      </div>`,
    footerHtml: `<button class="btn" id="csCancel">Cancel</button><button class="btn btn-primary" id="csBuild">Analyze &amp; Build Section</button>`,
    onMount(body, footer, close) {
      const cbs = [...body.querySelectorAll('.cs-doc-cb')];
      body.querySelector('#csToggleAll').addEventListener('click', () => {
        const allChecked = cbs.every((c) => c.checked);
        cbs.forEach((c) => { c.checked = !allChecked; });
      });
      body.querySelectorAll('[data-cspick]').forEach((b) => b.addEventListener('click', () => {
        body.querySelector('#csName').value = b.dataset.cspick;
      }));
      footer.querySelector('#csCancel').addEventListener('click', close);
      footer.querySelector('#csBuild').addEventListener('click', async () => {
        const docIds = cbs.filter((c) => c.checked).map((c) => c.value);
        if (!docIds.length) return toast('Select at least one PDF.', 'warn');
        const sectionName = body.querySelector('#csName').value.trim();
        const targetVal = body.querySelector('#csTarget').value;
        close();
        try {
          showTask('Building common section', 12, 'Analyzing selected PDFs...');
          const res = await buildCommonSectionAcrossPdfs({
            docIds,
            sectionName,
            targetFolderId: targetVal === '__NEW__' ? '' : targetVal,
            createNewFolder: targetVal === '__NEW__',
            onProgress: ({ stage, pct, detail }) => showTask(stage, pct, detail),
          });
          toast(`Built "${res.sectionName}" from ${res.sourceDocsCount} PDF(s): ${res.totalQuestions} Qs (Easy ${res.easy} · Mod ${res.mod} · Hard ${res.hard})!`, 'ok', 6000);
          app.selectedFolderId = res.folderId;
          app.folderDetailTab = 'topics';
          navigate('folders');
        } catch (err) {
          toast(err.message, 'bad', 4800);
        } finally {
          hideTask();
        }
      });
    },
  });
}

/* ==========================================================================
   Exact PDF Contents & Official Syllabus Modal
   Shows verbatim PDF Contents page text, live Internet Syllabus (w/ alternatives),
   Built-in Official Syllabi, and Paste/Edit — keeping exact printed titles!
   ========================================================================== */
async function openOfficialSyllabusModal(folder, onApplied = null) {
  const allDocs = await db.getAll('documents');
  const folderDocs = allDocs.filter((d) => d.folderId === folder.id);
  const rawFromMeta = folder.syllabusMeta?.rawContentsText || folderDocs.find((d) => d.rawContentsText)?.rawContentsText || '';
  const hasPdfContents = !!(rawFromMeta || (folder.syllabusTree?.length && ['contents-page', 'bookmark', 'ai-toc'].includes(folder.syllabusMeta?.source)));
  const tocPageNums = folder.syllabusMeta?.contentsPageNums?.length
    ? folder.syllabusMeta.contentsPageNums
    : folder.syllabusMeta?.tocPage ? [folder.syllabusMeta.tocPage] : [];

  let selectedTree = hasPdfContents && folder.syllabusTree?.length
    ? {
        subject: folder.syllabusMeta?.subject || folder.name,
        source: folder.syllabusMeta?.source || 'contents-page',
        chapters: folder.syllabusTree,
      }
    : OFFICIAL_SYLLABI[0]
    ? {
        subject: `${OFFICIAL_SYLLABI[0].exam} — ${OFFICIAL_SYLLABI[0].subject}`,
        source: 'official-syllabus',
        chapters: OFFICIAL_SYLLABI[0].chapters.map((c) => ({ title: c.title, topics: c.topics.map((t) => ({ title: t })) })),
      }
    : { subject: folder.name, source: 'official-syllabus', chapters: [] };

  const renderPreview = (el) => {
    if (!selectedTree?.chapters?.length) {
      el.innerHTML = '<div class="text-xs text-muted">No chapters parsed yet. Check Exact PDF Contents, search the internet, pick a built-in syllabus, or paste headings verbatim.</div>';
      return;
    }
    el.innerHTML = selectedTree.chapters.map((ch) => `
      <div class="syllabus-preview-ch">
        <strong>${escapeHtml(ch.title)}${ch.startPage ? ` <span class="text-xs text-muted">(p. ${ch.startPage}${ch.endPage && ch.endPage > ch.startPage ? `–${ch.endPage}` : ''})</span>` : ''}</strong>
        <div class="syllabus-preview-topics">
          ${(ch.topics || []).map((t) => `<span class="badge">${escapeHtml(typeof t === 'string' ? t : t.title)}${typeof t === 'object' && t.startPage ? ` <span class="text-xs text-muted">p.${t.startPage}</span>` : ''}</span>`).join('')}
        </div>
      </div>`).join('');
  };

  const defaultTab = hasPdfContents ? 'pdf' : 'web';

  openModal({
    title: `Exact Contents & Syllabus → ${folder.name}`,
    subtitle: 'Chapters and Topics stay EXACTLY as written in your PDF Contents page or fetched from the internet — zero renaming or paraphrasing.',
    bodyHtml: `
      <div class="stack">
        <div class="tabs" id="osTabs">
          <button type="button" class="tab ${defaultTab === 'pdf' ? 'active' : ''}" data-ostab="pdf">Exact PDF Contents</button>
          <button type="button" class="tab ${defaultTab === 'web' ? 'active' : ''}" data-ostab="web">Search Internet</button>
          <button type="button" class="tab" data-ostab="builtin">Built-in Official</button>
          <button type="button" class="tab" data-ostab="paste">Paste / Edit</button>
        </div>

        <div id="osPanePdf" class="${defaultTab === 'pdf' ? '' : 'hidden'} stack-sm">
          <div class="row-between">
            <span class="text-xs text-muted">${tocPageNums.length ? `Extracted verbatim from PDF page${tocPageNums.length > 1 ? 's' : ''} <strong>${tocPageNums.join(', ')}</strong>` : 'Verbatim text from the PDF Contents / Bookmarks'}</span>
            <button type="button" class="btn btn-xs btn-soft" id="osPdfReparseBtn">Re-parse Exact Tree</button>
          </div>
          <textarea class="textarea" id="osPdfRawText" style="min-height:145px;font-family:var(--mono);font-size:12px" placeholder="Click 'Build Chapters & Topics' first, or paste the exact Contents page lines here to preserve every title verbatim.">${escapeHtml(rawFromMeta)}</textarea>
        </div>

        <div id="osPaneBuiltin" class="hidden stack-sm">
          <div class="field">
            <label>Choose Official Exam / Subject Syllabus</label>
            <select class="select" id="osBuiltinSel">
              ${OFFICIAL_SYLLABI.map((s) => `<option value="${s.id}">${escapeHtml(s.exam)} — ${escapeHtml(s.subject)}</option>`).join('')}
            </select>
          </div>
          <div class="text-xs text-muted" id="osBuiltinSource">${escapeHtml(OFFICIAL_SYLLABI[0]?.source || '')}</div>
        </div>

        <div id="osPaneWeb" class="${defaultTab === 'web' ? '' : 'hidden'} stack-sm">
          <div class="field">
            <label>Search Internet Syllabus / Outline (Exact HTML Headings &amp; List Items)</label>
            <div class="row-wrap" style="flex-wrap:nowrap">
              <input class="input" id="osWebQuery" placeholder="e.g. Computer Science, Organic Chemistry, GATE, UPSC Prelims" value="${escapeHtml(folder.subjects?.[0] || folder.name)}" />
              <button type="button" class="btn btn-primary btn-sm" id="osWebSearchBtn">Fetch Exact</button>
            </div>
          </div>
          <div class="field">
            <label>Or Fetch Official Syllabus Page URL directly (university / exam site)</label>
            <div class="row-wrap" style="flex-wrap:nowrap">
              <input class="input" id="osWebUrl" placeholder="https://example.edu/syllabus.html" />
              <button type="button" class="btn btn-sm" id="osUrlBtn">Load URL</button>
            </div>
          </div>
          <div id="osWebStatus" class="text-xs text-muted">Preserves exact heading &amp; list-item wording from the fetched page.</div>
          <div id="osWebAlts" class="row-wrap" style="gap:5px"></div>
        </div>

        <div id="osPanePaste" class="hidden stack-sm">
          <div class="field">
            <label>Paste Exact Syllabus Outline (verbatim titles preserved)</label>
            <textarea class="textarea" id="osPasteText" style="min-height:140px;font-family:var(--mono);font-size:12px" placeholder="Chapter 1: Algebra&#10;  - 1.1 Quadratic Equations&#10;  - 1.2 Inequalities &amp; Logarithms&#10;Chapter 2: Calculus&#10;  - 2.1 Limits &amp; Continuity&#10;  - 2.2 Differentiation"></textarea>
          </div>
          <div class="row-between">
            <span class="text-xs text-muted">Also accepts: <code>Chapter 1: Name — Topic A, Topic B</code></span>
            <button type="button" class="btn btn-xs btn-soft" id="osParseBtn">Parse Exact Outline</button>
          </div>
        </div>

        <div class="stack-sm">
          <div class="row-between">
            <label class="text-xs fw-700 text-muted">EXACT PREVIEW: CHAPTERS &amp; TOPICS</label>
            <span class="badge badge-accent" id="osPreviewCount">0 ch</span>
          </div>
          <div class="syllabus-preview-box" id="osPreviewBox"></div>
        </div>

        <label class="checkbox-row">
          <input type="checkbox" id="osMergeOther" checked />
          <span class="text-sm">Also organize &amp; merge matching questions from other PDFs in this folder into these exact sections</span>
        </label>
      </div>`,
    footerHtml: `<button class="btn" id="osCancel">Cancel</button><button class="btn btn-primary" id="osApply">Apply Exact Contents &amp; Organize PDFs</button>`,
    onMount(body, footer, close) {
      const previewBox = body.querySelector('#osPreviewBox');
      const countBadge = body.querySelector('#osPreviewCount');
      const syncPreview = () => {
        renderPreview(previewBox);
        const chN = selectedTree?.chapters?.length || 0;
        const tpN = (selectedTree?.chapters || []).reduce((a, c) => a + (c.topics?.length || 0), 0);
        countBadge.textContent = `${chN} ch · ${tpN} topics`;
      };
      syncPreview();

      body.querySelectorAll('[data-ostab]').forEach((btn) => btn.addEventListener('click', () => {
        const t = btn.dataset.ostab;
        body.querySelectorAll('[data-ostab]').forEach((x) => x.classList.toggle('active', x === btn));
        body.querySelector('#osPanePdf').classList.toggle('hidden', t !== 'pdf');
        body.querySelector('#osPaneBuiltin').classList.toggle('hidden', t !== 'builtin');
        body.querySelector('#osPaneWeb').classList.toggle('hidden', t !== 'web');
        body.querySelector('#osPanePaste').classList.toggle('hidden', t !== 'paste');
      }));

      body.querySelector('#osPdfReparseBtn').addEventListener('click', () => {
        const raw = body.querySelector('#osPdfRawText').value;
        const chapters = parseSyllabusOutlineText(raw, folder.name);
        if (!chapters.length) return toast('No chapters/topics detected in that text.', 'warn');
        selectedTree = { subject: folder.subjects?.[0] || folder.name, source: 'contents-page', chapters };
        syncPreview();
        toast(`Parsed ${chapters.length} exact chapter(s)!`, 'ok');
      });

      body.querySelector('#osBuiltinSel').addEventListener('change', (e) => {
        const found = OFFICIAL_SYLLABI.find((s) => s.id === e.target.value);
        if (!found) return;
        selectedTree = {
          subject: `${found.exam} — ${found.subject}`,
          source: 'official-syllabus',
          chapters: found.chapters.map((c) => ({ title: c.title, topics: c.topics.map((t) => ({ title: t })) })),
        };
        body.querySelector('#osBuiltinSource').textContent = found.source;
        syncPreview();
      });

      const webStatus = body.querySelector('#osWebStatus');
      const webAlts = body.querySelector('#osWebAlts');
      const runWebFetch = async (q, pageid = '') => {
        webStatus.textContent = `Fetching exact syllabus outline for "${q}"...`;
        webAlts.innerHTML = '';
        const res = await fetchOfficialSyllabusFromWeb(q, '', pageid);
        if (!res.ok) {
          webStatus.textContent = res.error;
          toast(res.error, 'warn', 4500);
          return;
        }
        selectedTree = { subject: res.title, source: 'web-syllabus', chapters: res.chapters };
        const secNote = res.matchedSyllabusSection ? ` · Section: <em>${escapeHtml(res.matchedSyllabusSection)}</em>` : '';
        webStatus.innerHTML = `Fetched exact outline from <strong>${escapeHtml(res.title)}</strong> (${res.chapters.length} chapters${secNote}). <a href="${escapeHtml(res.url)}" target="_blank" rel="noopener">Source ↗</a>`;
        body.querySelector('#osPasteText').value = res.outlineText || '';
        if (res.alternatives?.length) {
          webAlts.innerHTML = `<span class="text-xs text-muted">Other pages:</span>` + res.alternatives.map((a) =>
            `<button type="button" class="pill" data-alt-pid="${escapeHtml(String(a.pageid))}" data-alt-title="${escapeHtml(a.title)}">${escapeHtml(a.title)}</button>`
          ).join('');
          webAlts.querySelectorAll('[data-alt-pid]').forEach((b) => b.addEventListener('click', () => {
            runWebFetch(b.dataset.altTitle, b.dataset.altPid);
          }));
        }
        syncPreview();
      };

      body.querySelector('#osWebSearchBtn').addEventListener('click', () => {
        const q = body.querySelector('#osWebQuery').value.trim();
        if (!q) return toast('Enter an exam or subject name.', 'warn');
        runWebFetch(q);
      });

      body.querySelector('#osUrlBtn').addEventListener('click', async () => {
        const u = body.querySelector('#osWebUrl').value.trim();
        if (!u) return toast('Paste an https:// syllabus URL.', 'warn');
        webStatus.textContent = 'Fetching exact syllabus page...';
        webAlts.innerHTML = '';
        const res = await fetchOfficialSyllabusFromWeb('', u);
        if (!res.ok) {
          webStatus.textContent = res.error;
          toast(res.error, 'warn', 4500);
          return;
        }
        const chapters = res.chapters?.length ? res.chapters : parseSyllabusOutlineText(res.outlineText || '', res.title);
        selectedTree = { subject: res.title, source: 'web-syllabus', chapters };
        webStatus.innerHTML = `Loaded exact headings/items from <strong>${escapeHtml(res.title)}</strong> (${chapters.length} chapters). <a href="${escapeHtml(res.url)}" target="_blank" rel="noopener">Source ↗</a>`;
        body.querySelector('#osPasteText').value = res.outlineText || '';
        syncPreview();
      });

      body.querySelector('#osParseBtn').addEventListener('click', () => {
        const raw = body.querySelector('#osPasteText').value;
        const chapters = parseSyllabusOutlineText(raw, folder.name);
        if (!chapters.length) return toast('No chapters/topics detected — check indentation or numbering.', 'warn');
        selectedTree = { subject: folder.subjects?.[0] || folder.name, source: 'official-syllabus', chapters };
        syncPreview();
        toast(`Parsed ${chapters.length} exact chapter(s)!`, 'ok');
      });

      footer.querySelector('#osCancel').addEventListener('click', close);
      footer.querySelector('#osApply').addEventListener('click', async () => {
        if (!selectedTree?.chapters?.length) return toast('Load or parse a syllabus first.', 'warn');
        const mergeOtherPdfs = body.querySelector('#osMergeOther').checked;
        close();
        try {
          showTask('Applying Official Syllabus', 15, 'Building Chapters → Topics & mapping PDF questions...');
          const res = await organizeFolderBySyllabusAndContents(folder.id, ({ stage, pct, detail }) => showTask(stage, pct, detail), {
            useAI: false,
            officialSyllabus: selectedTree,
            mergeOtherPdfs,
          });
          toast(`Applied "${selectedTree.subject}": ${res.chaptersCount} chapters · ${res.topicsCount} topics · ${res.primaryOrganized + res.mergedFromOthers} Qs organized!`, 'ok', 6000);
          if (onApplied) onApplied();
        } catch (err) {
          toast(err.message, 'bad', 4500);
        } finally {
          hideTask();
        }
      });
    },
  });
}

/* ==========================================================================
   Pull Questions from Other Uploaded PDFs into this Folder's Chapter -> Topic Tree
   ========================================================================== */
async function openPullOtherPdfsModal(folder, onPulled = null) {
  const allDocs = await db.getAll('documents');
  const otherDocs = allDocs.filter((d) => d.folderId !== folder.id);
  if (!otherDocs.length) {
    return toast('All uploaded PDFs are already inside this folder. Click "Build Chapters & Topics" to merge them!', 'info', 4500);
  }
  openModal({
    title: `Pull Other PDFs → ${folder.name}`,
    subtitle: 'Route questions from other uploaded PDFs into this folder’s exact Chapter → Topic sections whenever they belong to the same topic (deduplicated, originals preserved).',
    bodyHtml: `
      <div class="stack-sm">
        <div class="row-between">
          <span class="text-xs text-muted">${otherDocs.length} PDF(s) outside this folder</span>
          <button type="button" class="btn btn-xs" id="ppToggle">Toggle All</button>
        </div>
        <div class="stack-sm" style="max-height:240px;overflow:auto;padding:8px;border-radius:12px;background:var(--surface-inset);border:1px solid var(--border)">
          ${otherDocs.map((d) => `
            <label class="checkbox-row" style="padding:5px 6px">
              <input type="checkbox" class="pp-cb" value="${d.id}" checked />
              <span class="truncate" style="flex:1"><strong>${escapeHtml(d.fileName)}</strong> <span class="text-xs text-muted">(${d.pageCount}p · ${escapeHtml(d.docType || 'notes')})</span></span>
            </label>`).join('')}
        </div>
      </div>`,
    footerHtml: `<button class="btn" id="ppCancel">Cancel</button><button class="btn btn-primary" id="ppRun">Merge Matching Questions</button>`,
    onMount(body, footer, close) {
      const cbs = [...body.querySelectorAll('.pp-cb')];
      body.querySelector('#ppToggle').addEventListener('click', () => {
        const allOn = cbs.every((c) => c.checked);
        cbs.forEach((c) => { c.checked = !allOn; });
      });
      footer.querySelector('#ppCancel').addEventListener('click', close);
      footer.querySelector('#ppRun').addEventListener('click', async () => {
        const docIds = cbs.filter((c) => c.checked).map((c) => c.value);
        if (!docIds.length) return toast('Select at least one PDF.', 'warn');
        close();
        try {
          showTask('Merging other PDFs into tree', 20, `Scanning ${docIds.length} PDF(s)...`);
          const res = await pullOtherPdfsIntoFolderTree(folder.id, docIds, ({ stage, pct, detail }) => showTask(stage, pct, detail));
          toast(`Merged ${res.mergedFromOthers} matching Qs into existing Chapter → Topic sections${res.unmatchedCount ? ` (${res.unmatchedCount} placed in Unmatched)` : ''}!`, 'ok', 6000);
          if (onPulled) onPulled();
        } catch (err) {
          toast(err.message, 'bad', 4500);
        } finally {
          hideTask();
        }
      });
    },
  });
}

/* ==========================================================================
   VIEW 4: Scanned PDFs (Teal)
   ========================================================================== */
async function renderScanned(root, ctx) {
  const docs = await db.getAll('documents');
  const scannedDocs = docs.filter((d) => d.isScanned || (d.pages || []).some((p) => p.isScanned));

  root.innerHTML = `
    <div class="hero">
      <div>
        <span class="badge badge-accent">Local Tesseract.js Worker · Zero Uploads</span>
        <h2>Scanned PDFs &amp; OCR Studio</h2>
        <p>Automatically detected low-text/scanned pages appear here. Run local OCR, mask watermarks before recognition, and correct extracted text side-by-side against the page image.</p>
        <div class="hero-actions">
          <button class="btn btn-primary" id="scUploadBtn">Upload Scanned PDF</button>
          <select class="select" id="scLangSel" style="width:180px">
            ${OCR_LANGUAGES.map((l) => `<option value="${l.code}">${escapeHtml(l.label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="hero-stats-pill">
        <div><div class="text-xs text-muted fw-600">Scanned PDFs</div><div class="kpi-value" style="font-size:26px">${scannedDocs.length}</div></div>
        <div class="divider"></div>
        <div><div class="text-xs text-muted fw-600">OCR Ready</div><div class="kpi-value" style="font-size:22px">${scannedDocs.reduce((a, d) => a + (d.pages || []).filter((p) => p.ocrDone).length, 0)} pages</div></div>
      </div>
    </div>

    <div class="stack">
      ${
        scannedDocs.length
          ? scannedDocs.map((d) => `
          <div class="card">
            <div class="row-between mb-2">
              <div>
                <h3 style="margin:0;font-size:16.5px;font-weight:750">${escapeHtml(d.fileName)}</h3>
                <p class="text-xs text-muted" style="margin:2px 0 0">${d.pageCount} pages · ${escapeHtml(d.subject || 'General')} · ${d.isSample ? 'Sample Scan' : 'Original PDF preserved'}</p>
              </div>
              <div class="row-wrap">
                <button class="btn btn-sm btn-primary" data-batch-ocr="${d.id}">Run OCR on All Scanned Pages</button>
                <button class="btn btn-sm" data-sc-wm="${d.id}">Cover Watermark</button>
              </div>
            </div>
            <div class="grid grid-auto">
              ${(d.pages || []).map((p) => `
                <div class="card card-soft" style="padding:14px">
                  <div class="row-between mb-1">
                    <strong>Page ${p.pageNum}</strong>
                    <div class="row-wrap">
                      ${p.ocrDone ? `<span class="badge badge-ok">OCR ${p.ocrConfidence ?? ''}%</span>` : '<span class="badge badge-warn">Needs OCR</span>'}
                      ${p.corrected ? '<span class="badge badge-info">Corrected</span>' : ''}
                    </div>
                  </div>
                  <p class="text-xs text-secondary" style="margin:0 0 10px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${escapeHtml(p.text || '(No text extracted yet)')}</p>
                  <div class="row-wrap">
                    <button class="btn btn-xs btn-soft" data-edit-pg="${d.id}:${p.pageNum}">Inspect / Correct</button>
                    <button class="btn btn-xs" data-ocr-pg="${d.id}:${p.pageNum}">Re-run OCR</button>
                    <button class="btn btn-xs" data-wm-pg="${d.id}:${p.pageNum}">Mask Region</button>
                  </div>
                </div>`).join('')}
            </div>
          </div>`).join('')
          : `<div class="empty-state"><h3>No scanned PDFs detected</h3><p>Upload a scanned lecture handout or textbook scan to process it locally with Tesseract.js.</p></div>`
      }
    </div>
  `;

  root.querySelector('#scUploadBtn').addEventListener('click', () => triggerUploadModal());
  root.querySelectorAll('[data-edit-pg]').forEach((b) => b.addEventListener('click', () => {
    const [id, p] = b.dataset.editPg.split(':'); openPageInspector(id, Number(p));
  }));
  root.querySelectorAll('[data-wm-pg]').forEach((b) => b.addEventListener('click', () => {
    const [id, p] = b.dataset.wmPg.split(':'); openWatermarkModal(id, Number(p));
  }));
  root.querySelectorAll('[data-sc-wm]').forEach((b) => b.addEventListener('click', () => openWatermarkModal(b.dataset.scWm, 1)));

  const runPageOcr = async (docId, pNum) => {
    const lang = root.querySelector('#scLangSel').value;
    const doc = await db.get('documents', docId);
    const pg = doc.pages.find((p) => p.pageNum === pNum);
    showTask(`OCR: ${doc.fileName} (p.${pNum})`, 8, 'Rendering page for Tesseract...');
    try {
      const can = document.createElement('canvas');
      await renderDocPageToCanvas(doc, pNum, can, 1.8);
      const res = await runOcrOnSource(can, {
        lang,
        maskRegions: pg.watermarkRegions || [],
        onProgress: (m) => showTask(`OCR: ${doc.fileName} (p.${pNum})`, m.progress, m.stage),
      });
      pg.text = res.text;
      pg.wordCount = countWords(res.text);
      pg.ocrDone = true;
      pg.ocrConfidence = res.confidence;
      await db.put('documents', doc);
      toast(`Page ${pNum} OCR complete (${res.confidence}%).`, 'ok');
    } catch (err) {
      toast(err.message, 'bad', 4500);
    } finally {
      hideTask();
      renderScanned(root, ctx);
    }
  };
  root.querySelectorAll('[data-ocr-pg]').forEach((b) => b.addEventListener('click', () => {
    const [id, p] = b.dataset.ocrPg.split(':'); runPageOcr(id, Number(p));
  }));
  root.querySelectorAll('[data-batch-ocr]').forEach((b) => b.addEventListener('click', async () => {
    const doc = await db.get('documents', b.dataset.batchOcr);
    for (const p of doc.pages || []) await runPageOcr(doc.id, p.pageNum);
  }));
}

/* ==========================================================================
   VIEW 7: Study Notes (Indigo)
   ========================================================================== */
async function renderNotes(root, ctx) {
  const [notes, folders, docs] = await Promise.all([db.getAll('notes'), db.getAll('folders'), db.getAll('documents')]);
  const filtered = notes
    .filter((n) => !app.notesFilter.folderId || n.folderId === app.notesFilter.folderId)
    .filter((n) => app.notesFilter.type === 'all' || n.type === app.notesFilter.type)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  root.innerHTML = `
    <div class="card card-soft mb-3">
      <div class="row-between mb-2">
        <div>
          <h3 class="card-title">Generate Source-Grounded Study Material (Local Ollama)</h3>
          <p class="card-sub">Strictly uses supplied PDF text only. All AI-generated outputs are clearly flagged as <strong>Unverified</strong>.</p>
        </div>
        <span class="badge ${app.ollama.online ? 'badge-ok' : 'badge-warn'}">${app.ollama.online ? 'Ollama Online' : 'Ollama Offline'}</span>
      </div>
      <div class="grid grid-4">
        <div class="field"><label>Source Scope</label>
          <select class="select" id="gnDoc">
            <option value="ALL">All library PDFs</option>
            ${folders.map((f) => `<option value="FLD:${f.id}">Folder: ${escapeHtml(f.name)}</option>`).join('')}
            ${docs.map((d) => `<option value="DOC:${d.id}">PDF: ${escapeHtml(d.fileName)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Output Type</label>
          <select class="select" id="gnType">
            <option value="concise">Concise Notes</option>
            <option value="detailed">Detailed Notes</option>
            <option value="concepts">Important Concepts</option>
            <option value="flashcards">Flashcards (6)</option>
            <option value="mcqs">MCQs / Quiz (5)</option>
          </select>
        </div>
        <div class="field"><label>Focus Topic (optional)</label><input class="input" id="gnTopic" placeholder="e.g. Deadlocks" /></div>
        <div class="field" style="justify-content:flex-end"><button class="btn btn-primary" id="gnRun">Generate with Local AI</button></div>
      </div>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        ${[['all', 'All Notes'], ['concise', 'Concise'], ['detailed', 'Detailed'], ['concepts', 'Concepts']].map(([k, l]) => `<button class="pill ${app.notesFilter.type === k ? 'active' : ''}" data-ntype="${k}">${l}</button>`).join('')}
      </div>
      <div class="row-wrap">
        <select class="select" id="nfFolder" style="width:200px">
          <option value="">All folders</option>
          ${folders.map((f) => `<option value="${f.id}" ${app.notesFilter.folderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
        </select>
        <button class="btn btn-sm" id="newNoteBtn">+ Manual Note</button>
      </div>
    </div>

    <div class="grid grid-2">
      ${
        filtered.length
          ? filtered.map((n) => `
          <div class="card stack-sm">
            <div class="row-between">
              <div class="row-wrap">
                <span class="badge badge-accent">${escapeHtml(n.type)}</span>
                <span class="badge ${n.unverified ? 'badge-warn' : 'badge-ok'}">${n.unverified ? 'AI · Unverified' : 'Verified'}</span>
              </div>
              <span class="text-xs text-muted">${formatDate(n.createdAt)}</span>
            </div>
            <h3 style="margin:2px 0;font-size:16.5px;font-weight:750">${escapeHtml(n.title)}</h3>
            <div class="text-xs text-muted">${escapeHtml(n.subject || 'General')} · ${escapeHtml(n.topic || 'General')} ${n.model ? `· ${escapeHtml(n.model)}` : ''}</div>
            <div class="md-preview" style="max-height:260px;overflow:auto;padding:12px;border-radius:12px;background:var(--surface-inset);border:1px solid var(--border)">${renderMarkdown(n.content)}</div>
            <div class="row-between">
              <div class="row-wrap">${(n.sourceRefs || []).slice(0, 2).map((r) => `<span class="badge">${escapeHtml(r.docName)} p.${r.page}</span>`).join('')}</div>
              <div class="row-wrap">
                <button class="btn btn-xs" data-nver="${n.id}">${n.unverified ? 'Mark Verified' : 'Unverify'}</button>
                <button class="btn btn-xs btn-soft" data-ndl="${n.id}">Export .md</button>
                <button class="btn btn-xs btn-danger" data-ndel="${n.id}">Delete</button>
              </div>
            </div>
          </div>`).join('')
          : `<div class="empty-state" style="grid-column:1/-1"><h3>No study notes yet</h3><p>Generate concise notes from your PDFs using Ollama or add a manual note.</p></div>`
      }
    </div>
  `;

  root.querySelectorAll('[data-ntype]').forEach((b) => b.addEventListener('click', () => { app.notesFilter.type = b.dataset.ntype; renderNotes(root, ctx); }));
  root.querySelector('#nfFolder').addEventListener('change', (e) => { app.notesFilter.folderId = e.target.value; renderNotes(root, ctx); });

  root.querySelector('#gnRun').addEventListener('click', async () => {
    const scope = root.querySelector('#gnDoc').value;
    const type = root.querySelector('#gnType').value;
    const topic = root.querySelector('#gnTopic').value.trim();
    const targetDocs = scope === 'ALL' ? docs : scope.startsWith('FLD:') ? docs.filter((d) => d.folderId === scope.slice(4)) : docs.filter((d) => d.id === scope.slice(4));
    if (!targetDocs.length) return toast('No PDFs found in that scope.', 'warn');

    try {
      showTask(`Generating ${type}`, 35, 'Strictly grounded in selected PDFs...');
      if (type === 'flashcards') {
        const cs = await generateFlashcardsAI(targetDocs, { count: 6, topic });
        for (const c of cs) await db.put('flashcards', c);
        toast(`Generated ${cs.length} flashcards (Unverified).`, 'ok');
        navigate('flashcards');
      } else if (type === 'mcqs') {
        const qs = await generateQuestionsAI(targetDocs, { count: 5, topic });
        for (const q of qs) await db.put('questions', q);
        toast(`Generated ${qs.length} MCQs (Unverified).`, 'ok');
        navigate('practice', { practiceTab: 'bank' });
      } else {
        const res = await generateStudyNotesAI(targetDocs, type, topic);
        await db.put('notes', {
          id: uid('note'), folderId: targetDocs[0].folderId || '', docIds: targetDocs.map((d) => d.id),
          type, title: `${type[0].toUpperCase() + type.slice(1)} Notes${topic ? ` — ${topic}` : ''}`,
          subject: targetDocs[0].subject || 'General', topic: topic || targetDocs[0].topic || 'General',
          unverified: true, model: res.model,
          sourceRefs: targetDocs.map((d) => ({ docName: d.fileName, page: 1 })),
          content: res.content, createdAt: Date.now(),
        });
        toast(`Notes generated via ${res.model} (Unverified).`, 'ok');
        renderNotes(root, ctx);
        updateSidebarCounts();
      }
    } catch (err) {
      toast(err.message, 'bad', 5000);
    } finally {
      hideTask();
    }
  });

  root.querySelector('#newNoteBtn').addEventListener('click', () => {
    openModal({
      title: 'Create Manual Study Note',
      bodyHtml: `<div class="stack">
        <div class="field"><label>Title</label><input class="input" id="mnT" placeholder="e.g. Memory Hierarchy Cheat Sheet" /></div>
        <div class="grid grid-3">
          <div class="field"><label>Type</label><select class="select" id="mnType"><option value="concise">Concise</option><option value="detailed">Detailed</option><option value="concepts">Concepts</option></select></div>
          <div class="field"><label>Subject</label><input class="input" id="mnS" /></div>
          <div class="field"><label>Topic</label><input class="input" id="mnTp" /></div>
        </div>
        <div class="field"><label>Markdown Content</label><textarea class="textarea mono" id="mnC" style="min-height:200px"></textarea></div>
      </div>`,
      footerHtml: `<button class="btn" id="mnX">Cancel</button><button class="btn btn-primary" id="mnSave">Save Note</button>`,
      onMount(body, footer, close) {
        footer.querySelector('#mnX').addEventListener('click', close);
        footer.querySelector('#mnSave').addEventListener('click', async () => {
          const title = body.querySelector('#mnT').value.trim();
          const content = body.querySelector('#mnC').value.trim();
          if (!title || !content) return toast('Provide title and content.', 'warn');
          await db.put('notes', {
            id: uid('note'), title, content, type: body.querySelector('#mnType').value,
            subject: body.querySelector('#mnS').value.trim() || 'General',
            topic: body.querySelector('#mnTp').value.trim() || 'General',
            unverified: false, model: 'Manual', sourceRefs: [], createdAt: Date.now(),
          });
          toast('Note saved!', 'ok'); close(); renderNotes(root, ctx); updateSidebarCounts();
        });
      },
    });
  });

  root.querySelectorAll('[data-nver]').forEach((b) => b.addEventListener('click', async () => {
    const n = await db.get('notes', b.dataset.nver);
    n.unverified = !n.unverified;
    await db.put('notes', n);
    renderNotes(root, ctx);
  }));
  root.querySelectorAll('[data-ndl]').forEach((b) => b.addEventListener('click', async () => {
    const n = await db.get('notes', b.dataset.ndl);
    downloadBlob(new Blob([`# ${n.title}\n\n${n.content}`], { type: 'text/markdown' }), `${n.title.replace(/\W+/g, '_')}.md`);
  }));
  root.querySelectorAll('[data-ndel]').forEach((b) => b.addEventListener('click', async () => {
    await db.delete('notes', b.dataset.ndel);
    renderNotes(root, ctx);
    updateSidebarCounts();
  }));
}

/* ==========================================================================
   VIEW 8: Practice Tests & Question Bank (Coral)
   ========================================================================== */
async function renderPractice(root, ctx) {
  const [questions, folders, docs, notes, attempts] = await Promise.all([
    db.getAll('questions'), db.getAll('folders'), db.getAll('documents'), db.getAll('notes'), db.getAll('attempts'),
  ]);
  const subjects = [...new Set(questions.map((q) => q.subject).filter(Boolean))];
  const topics = [...new Set([...questions.map((q) => q.topic), ...docs.map((d) => d.topic)].filter(Boolean))];

  const headerHtml = `
    <div class="toolbar">
      <div class="tabs">
        <button class="tab ${app.practiceTab === 'journey' ? 'active' : ''}" id="ptTabJourney">Study Journey</button>
        <button class="tab ${app.practiceTab === 'runner' ? 'active' : ''}" id="ptTabRun">Practice &amp; Mock</button>
        <button class="tab ${app.practiceTab === 'bank' ? 'active' : ''}" id="ptTabBank">Question Bank (${questions.length})</button>
      </div>
      <div class="row-wrap">
        <button class="btn btn-sm btn-soft" id="ptAutoCatBtn" title="Categorize every question into its canonical exam section, topic, type & Bloom level">Auto-Categorize All</button>
        <button class="btn btn-sm" id="ptShuffleKeysBtn" title="Randomize A/B/C/D answer positions across AI & unverified questions">Shuffle Answer Keys</button>
        <button class="btn btn-sm" id="ptAddQBtn">+ Add Question</button>
      </div>
    </div>`;

  // Active Test Session (works from Journey OR Practice & Mock!)
  if (app.activeTest) {
    return renderActiveTest(root, headerHtml, questions, ctx);
  }

  // STUDY JOURNEY: Notes -> Easy -> Moderate -> Hard -> Generate Same/Different Pattern
  if (app.practiceTab === 'journey') {
    const analytics = computeAnalytics(attempts, questions, [], folders);
    const topicNames = [...new Set([...questions.map((q) => q.topic || 'General'), ...docs.map((d) => d.topic || d.subject || 'General')])].filter(Boolean);
    const journeyStages = topicNames.map((topic) => {
      const tQs = questions.filter((q) => (q.topic || 'General') === topic);
      const tDocs = docs.filter((d) => d.topic === topic || tQs.some((q) => q.sourceDocId === d.id));
      const tNote = notes.find((n) => n.topic === topic || (n.title || '').toLowerCase().includes(topic.toLowerCase()));
      const subject = tQs[0]?.subject || tDocs[0]?.subject || 'General';
      const byDiff = (lvl) => {
        const list = tQs.filter((q) => (q.difficulty || 'intermediate') === lvl);
        let done = 0, right = 0, totalAtt = 0;
        for (const q of list) {
          const st = analytics.qStats[q.id];
          if (st) { done++; right += st.right; totalAtt += st.total; }
        }
        return { total: list.length, done, acc: totalAtt ? Math.round((right / totalAtt) * 100) : null, list };
      };
      const easy = byDiff('foundation');
      const mod = byDiff('intermediate');
      const hard = byDiff('advanced');
      const doneTotal = easy.done + mod.done + hard.done;
      const pct = tQs.length ? Math.round((doneTotal / tQs.length) * 100) : 0;
      return { topic, subject, tQs, tDocs, tNote, easy, mod, hard, doneTotal, toGo: Math.max(0, tQs.length - doneTotal), pct };
    });

    root.innerHTML = `${headerHtml}
      <div class="hero mb-3">
        <div>
          <span class="badge badge-accent">Guided Topic-by-Topic Path</span>
          <h2>Your Study Journey</h2>
          <p>Study short notes first, climb from <strong>Easy → Moderate → Hard</strong> inside each topic, and generate fresh <strong>Same Pattern</strong> or <strong>Different Pattern</strong> questions whenever you want deeper practice.</p>
        </div>
        <div class="hero-stats-pill">
          <div>
            <div class="text-xs text-muted fw-600">Questions Completed</div>
            <div class="kpi-value" style="color:var(--accent-text)">${analytics.completionPct}%</div>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${analytics.completionPct}%"></div></div>
          <div class="text-xs text-muted mono-num">${analytics.uniqueDone} done · ${analytics.remaining} to go</div>
        </div>
      </div>

      <div class="stack">
        ${
          journeyStages.length
            ? journeyStages.map((st) => `
            <div class="card journey-card">
              <div class="row-between">
                <div>
                  <div class="row-wrap" style="gap:8px">
                    <h3 style="margin:0;font-size:17px;font-weight:760">${escapeHtml(st.topic)}</h3>
                    <span class="badge">${escapeHtml(st.subject)}</span>
                  </div>
                  <div class="text-xs text-muted" style="margin-top:3px">${st.doneTotal}/${st.tQs.length} questions done · ${st.toGo} to go · ${st.tDocs.length} source PDF(s)</div>
                </div>
                <div class="row-wrap">
                  <button class="btn btn-xs" data-jgen="${escapeHtml(st.topic)}|same">+ Same Pattern</button>
                  <button class="btn btn-xs btn-soft" data-jgen="${escapeHtml(st.topic)}|different">+ Different Pattern</button>
                  <button class="btn btn-xs btn-primary" data-jgen="${escapeHtml(st.topic)}|max">+ Max Qs</button>
                </div>
              </div>
              <div class="progress-track"><div class="progress-fill ${st.pct >= 80 ? 'ok' : ''}" style="width:${st.pct}%"></div></div>

              <div class="journey-steps">
                <div class="journey-step ${st.tNote ? 'done' : ''}">
                  <div class="journey-step-head"><span class="step-num">1</span><span class="badge ${st.tNote ? 'badge-ok' : 'badge-warn'}">${st.tNote ? 'Ready' : 'Generate'}</span></div>
                  <strong class="text-sm">Short Notes</strong>
                  <div class="text-xs text-muted">${st.tNote ? escapeHtml(st.tNote.title.slice(0, 36)) : 'Create concise revision notes'}</div>
                  <button class="btn btn-xs ${st.tNote ? '' : 'btn-primary'}" data-jnote="${escapeHtml(st.topic)}">${st.tNote ? 'Read Notes →' : 'Create Notes'}</button>
                </div>

                <div class="journey-step ${st.easy.total > 0 && st.easy.done >= st.easy.total ? 'done' : ''}">
                  <div class="journey-step-head"><span class="step-num">2</span><span class="badge diff-foundation">Easy</span></div>
                  <strong class="text-sm">Foundation</strong>
                  <div class="text-xs text-muted mono-num">${st.easy.done}/${st.easy.total} done${st.easy.acc !== null ? ` · ${st.easy.acc}%` : ''}</div>
                  <button class="btn btn-xs" data-jstart="${escapeHtml(st.topic)}|foundation" ${st.easy.total ? '' : 'disabled'}>${st.easy.total ? 'Practice Easy →' : 'No Easy Qs'}</button>
                </div>

                <div class="journey-step ${st.mod.total > 0 && st.mod.done >= st.mod.total ? 'done' : ''}">
                  <div class="journey-step-head"><span class="step-num">3</span><span class="badge diff-intermediate">Moderate</span></div>
                  <strong class="text-sm">Intermediate</strong>
                  <div class="text-xs text-muted mono-num">${st.mod.done}/${st.mod.total} done${st.mod.acc !== null ? ` · ${st.mod.acc}%` : ''}</div>
                  <button class="btn btn-xs" data-jstart="${escapeHtml(st.topic)}|intermediate" ${st.mod.total ? '' : 'disabled'}>${st.mod.total ? 'Practice Mod →' : 'No Mod Qs'}</button>
                </div>

                <div class="journey-step ${st.hard.total > 0 && st.hard.done >= st.hard.total ? 'done' : ''}">
                  <div class="journey-step-head"><span class="step-num">4</span><span class="badge diff-advanced">Hard</span></div>
                  <strong class="text-sm">Advanced</strong>
                  <div class="text-xs text-muted mono-num">${st.hard.done}/${st.hard.total} done${st.hard.acc !== null ? ` · ${st.hard.acc}%` : ''}</div>
                  <button class="btn btn-xs" data-jstart="${escapeHtml(st.topic)}|advanced" ${st.hard.total ? '' : 'disabled'}>${st.hard.total ? 'Practice Hard →' : 'No Hard Qs'}</button>
                </div>
              </div>
            </div>`).join('')
            : `<div class="empty-state"><h3>Your journey starts with a PDF</h3><p>Upload a PDF in PDF library or Exam folders to automatically build your topic-by-topic learning path.</p></div>`
        }
      </div>`;

    bindPracticeHeader(root, ctx, folders, docs);

    root.querySelectorAll('[data-jnote]').forEach((btn) => btn.addEventListener('click', async () => {
      const topic = btn.dataset.jnote;
      const st = journeyStages.find((x) => x.topic === topic);
      if (st?.tNote) {
        return openModal({
          title: st.tNote.title,
          subtitle: `${st.subject} · ${st.topic} ${st.tNote.unverified ? '· Unverified' : '· Verified'}`,
          bodyHtml: `<div class="md-preview">${renderMarkdown(st.tNote.content)}</div>`,
          footerHtml: `<button class="btn btn-primary" id="jnClose">Done Reading</button>`,
          onMount(b, f, close) { f.querySelector('#jnClose').addEventListener('click', close); },
        });
      }
      const srcDocs = st?.tDocs?.length ? st.tDocs : docs;
      if (!srcDocs.length) return toast('Upload a PDF first.', 'warn');
      try {
        showTask(`Creating short notes for ${topic}`, 40, 'Using local source text...');
        const res = await generateStudyNotesAI(srcDocs, 'concise', topic);
        await db.put('notes', {
          id: uid('note'), folderId: srcDocs[0].folderId || '', docIds: srcDocs.map((d) => d.id),
          type: 'concise', title: `Short Notes — ${topic}`, subject: st?.subject || 'General', topic,
          unverified: true, model: res.model, sourceRefs: srcDocs.map((d) => ({ docName: d.fileName, page: 1 })),
          content: res.content, createdAt: Date.now(),
        });
        toast(`Short notes ready via ${res.model} (Unverified)!`, 'ok');
        renderPractice(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    }));

    root.querySelectorAll('[data-jstart]').forEach((btn) => btn.addEventListener('click', () => {
      const [topic, diff] = btn.dataset.jstart.split('|');
      const pool = questions.filter((q) => (q.topic || 'General') === topic && (q.difficulty || 'intermediate') === diff);
      if (!pool.length) return toast('No questions at this tier yet — click + Same/Different Pattern Qs!', 'warn');
      app.activeTest = {
        mode: 'practice',
        title: `${topic} · ${DIFFICULTY_META[diff].label}`,
        folderId: pool[0].folderId || '',
        topic,
        questionIds: [...pool].sort(() => Math.random() - 0.5).map((q) => q.id),
        answers: {},
        questionTimings: {},
        qStartedAt: Date.now(),
        index: 0,
        startedAt: Date.now(),
        submitted: false,
      };
      renderPractice(root, ctx);
    }));

    root.querySelectorAll('[data-jgen]').forEach((btn) => btn.addEventListener('click', async () => {
      const [topic, pattern] = btn.dataset.jgen.split('|');
      const st = journeyStages.find((x) => x.topic === topic);
      const srcDocs = st?.tDocs?.length ? st.tDocs : docs;
      if (!srcDocs.length) return toast('Upload a PDF with text first.', 'warn');
      try {
        const isMax = pattern === 'max';
        showTask(isMax ? 'Generating max questions' : `Generating ${pattern} pattern Qs`, 45, `Topic: ${topic}`);
        const newQs = await generateQuestionsAI(srcDocs, {
          count: isMax ? 'max' : 6,
          difficulty: 'mixed',
          topic,
          pattern: isMax ? 'same' : pattern,
          exampleQuestions: st?.tQs || [],
        });
        for (const q of newQs) await db.put('questions', q);
        toast(`Added ${newQs.length} ${isMax ? 'max' : `${pattern}-pattern`} questions (Unverified)!`, 'ok');
        renderPractice(root, ctx);
        updateSidebarCounts();
      } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
    }));
    return;
  }

  if (app.practiceTab === 'runner') {
    root.innerHTML = `${headerHtml}
      <div class="section-rule"><h3>Session setup &amp; tiers</h3></div>
      <div class="grid grid-2 mb-3">
        <div class="card card-soft">
          <h3 class="card-title mb-1">Configure Test Session</h3>
          <p class="card-sub mb-2">Practice mode gives immediate feedback; Mock mode grades everything at the end.</p>
          <div class="grid grid-2 mb-2">
            <div class="field"><label>Mode</label>
              <select class="select" id="trMode">
                <option value="practice">Practice Mode (Immediate feedback)</option>
                <option value="mock">Mock Examination (Results at end)</option>
              </select>
            </div>
            <div class="field"><label>Exam Folder</label>
              <select class="select" id="trFolder">
                <option value="">All exams</option>
                ${folders.map((f) => `<option value="${f.id}">${escapeHtml(f.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Topic</label>
              <select class="select" id="trTopic">
                <option value="">All topics</option>
                ${topics.map((t) => `<option value="${escapeHtml(t)}" ${app.bankFilter.topic === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Difficulty</label>
              <select class="select" id="trDiff">
                <option value="">All levels</option>
                <option value="foundation">Foundation (Recall)</option>
                <option value="intermediate">Intermediate (Application)</option>
                <option value="advanced">Advanced (Analysis)</option>
              </select>
            </div>
          </div>
          <div class="row-between">
            <div class="row-wrap">
              <label class="text-sm">Questions: <input class="input" type="number" id="trCount" value="5" min="1" max="50" style="width:72px;display:inline-block" /></label>
              <label class="checkbox-row"><input type="checkbox" id="trShuffle" checked /> Randomize</label>
            </div>
            <button class="btn btn-primary" id="trStartBtn">Start Session →</button>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title mb-2">Difficulty Standards</h3>
          <div class="stack-sm">
            ${Object.values(DIFFICULTY_META).map((d) => `
              <div style="padding:12px;border-radius:13px;background:var(--surface-muted);border:1px solid var(--border)">
                <div class="row-between"><span class="badge ${d.cls}">${d.label} — ${d.short}</span><span class="text-xs mono-num text-muted">${questions.filter((q) => q.difficulty === d.key).length} Qs</span></div>
                <p class="text-xs text-muted" style="margin:6px 0 0">${d.desc}</p>
              </div>`).join('')}
          </div>
        </div>
      </div>`;

    bindPracticeHeader(root, ctx, folders, docs);
    root.querySelector('#trStartBtn').addEventListener('click', () => {
      const mode = root.querySelector('#trMode').value;
      const fld = root.querySelector('#trFolder').value;
      const top = root.querySelector('#trTopic').value;
      const diff = root.querySelector('#trDiff').value;
      const count = Math.max(1, parseInt(root.querySelector('#trCount').value, 10) || 5);
      const shuffle = root.querySelector('#trShuffle').checked;
      let pool = questions.filter((q) => (!fld || q.folderId === fld) && (!top || q.topic === top) && (!diff || q.difficulty === diff));
      if (!pool.length) return toast('No questions match those filters.', 'warn');
      if (shuffle) pool = [...pool].sort(() => Math.random() - 0.5);
      pool = pool.slice(0, count);
      app.activeTest = {
        mode,
        title: top ? `${top} ${mode === 'mock' ? 'Mock' : 'Practice'}` : `${mode === 'mock' ? 'Mock Exam' : 'Practice Drill'}`,
        folderId: fld,
        topic: top || 'Mixed',
        questionIds: pool.map((q) => q.id),
        answers: {},
        questionTimings: {},
        qStartedAt: Date.now(),
        index: 0,
        startedAt: Date.now(),
        submitted: false,
      };
      renderPractice(root, ctx);
    });
    return;
  }

  // Question Bank Sub-tab
  const bf = app.bankFilter;
  const filtered = questions.filter((q) => {
    const s = bf.search.toLowerCase();
    return (!bf.folderId || q.folderId === bf.folderId)
      && (!bf.subject || q.subject === bf.subject)
      && (!bf.topic || q.topic === bf.topic)
      && (!bf.difficulty || q.difficulty === bf.difficulty)
      && (!bf.qType || (q.questionType || 'mcq') === bf.qType)
      && (!bf.origin || q.origin === bf.origin)
      && (!s || q.text.toLowerCase().includes(s) || (q.topic || '').toLowerCase().includes(s) || (q.sourceDocName || '').toLowerCase().includes(s));
  });

  root.innerHTML = `${headerHtml}
    <div class="card mb-2" style="padding:14px">
      <div class="grid grid-4" style="gap:10px">
        <input class="input" id="bfSearch" type="search" placeholder="Search questions..." value="${escapeHtml(bf.search)}" />
        <select class="select" id="bfFolder"><option value="">All exam folders</option>${folders.map((f) => `<option value="${f.id}" ${bf.folderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}</select>
        <select class="select" id="bfTopic"><option value="">All topics</option>${topics.map((t) => `<option value="${escapeHtml(t)}" ${bf.topic === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select>
        <select class="select" id="bfDiff"><option value="">All difficulties</option><option value="foundation" ${bf.difficulty === 'foundation' ? 'selected' : ''}>Foundation</option><option value="intermediate" ${bf.difficulty === 'intermediate' ? 'selected' : ''}>Intermediate</option><option value="advanced" ${bf.difficulty === 'advanced' ? 'selected' : ''}>Advanced</option></select>
      </div>
      <div class="row-between mt-1">
        <div class="row-wrap" style="gap:6px">
          <div class="filter-pills">
            ${[['', 'All Origins'], ['pdf', 'From PDF'], ['ai', 'AI Generated']].map(([k, l]) => `<button class="pill ${bf.origin === k ? 'active' : ''}" data-borig="${k}">${l}</button>`).join('')}
          </div>
          <select class="select doc-type-select" id="bfType" title="Filter by question type">
            <option value="">All Types</option>
            ${Object.values(QUESTION_TYPE_META).map((qt) => `<option value="${qt.key}" ${bf.qType === qt.key ? 'selected' : ''}>${qt.label}</option>`).join('')}
          </select>
        </div>
        <span class="text-xs text-muted">${filtered.length} of ${questions.length} shown</span>
      </div>
    </div>

    <div class="stack">
      ${
        filtered.length
          ? filtered.map((q) => {
              const d = DIFFICULTY_META[q.difficulty] || DIFFICULTY_META.intermediate;
              const qt = QUESTION_TYPE_META[q.questionType || 'mcq'] || QUESTION_TYPE_META.mcq;
              return `
          <div class="card q-card">
            <div class="row-between">
              <div class="row-wrap">
                <span class="badge ${d.cls}">${d.label}${q.bloomLevel ? ` · ${escapeHtml(q.bloomLevel)}` : ''}</span>
                <span class="badge ${q.groupingKind === 'group' ? 'badge-warn' : q.groupingKind === 'pair' ? 'badge-info' : 'badge-info'}">${escapeHtml(qt.label)}${q.groupingKind === 'pair' ? ' · Pair (2)' : q.groupingKind === 'group' ? ` · Long (${q.subQuestionCount || '3+'} sub-Qs)` : q.isGrouped && q.subQuestionCount ? ` · ${q.subQuestionCount} Sub-Qs` : ''}</span>
                ${q.examSection ? `<span class="badge">${escapeHtml(q.examSection)}</span>` : ''}
                <span class="badge ${q.origin === 'pdf' ? 'badge-info' : 'badge-accent'}">${q.origin === 'pdf' ? 'From PDF' : 'AI Generated'}</span>
                <span class="badge ${q.verified ? 'badge-ok' : 'badge-warn'}">${q.verified ? '✓ Verified' : 'Unverified'}</span>
                ${!q.solution ? '<span class="badge badge-bad">No solution yet</span>' : ''}
              </div>
              <button class="btn btn-xs btn-soft" data-info="${q.id}">Info · Source &amp; Edit</button>
            </div>
            <p class="q-text">${escapeHtml(q.text)}</p>
            <div class="text-xs text-muted">
              <strong>${escapeHtml(q.subject)}</strong>${q.chapter ? ` › ${escapeHtml(q.chapter)}` : ''} · ${escapeHtml(q.topic)} · Source: ${escapeHtml(q.sourceDocName || '—')} (p. ${q.sourcePage || 1})${q.matchReason?.startsWith('merged:') ? ' · <em>Merged from other PDF</em>' : ''}
            </div>
          </div>`;
            }).join('')
          : `<div class="empty-state"><h3>No matching questions</h3><p>Adjust your filters or generate questions from your PDFs.</p></div>`
      }
    </div>`;

  bindPracticeHeader(root, ctx, folders, docs);
  root.querySelector('#bfType')?.addEventListener('change', (e) => { bf.qType = e.target.value; renderPractice(root, ctx); });
  root.querySelector('#bfSearch').addEventListener('input', (e) => {
    bf.search = e.target.value; renderPractice(root, ctx);
    const el = root.querySelector('#bfSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
  });
  root.querySelector('#bfFolder').addEventListener('change', (e) => { bf.folderId = e.target.value; renderPractice(root, ctx); });
  root.querySelector('#bfTopic').addEventListener('change', (e) => { bf.topic = e.target.value; renderPractice(root, ctx); });
  root.querySelector('#bfDiff').addEventListener('change', (e) => { bf.difficulty = e.target.value; renderPractice(root, ctx); });
  root.querySelectorAll('[data-borig]').forEach((b) => b.addEventListener('click', () => { bf.origin = b.dataset.borig; renderPractice(root, ctx); }));
  root.querySelectorAll('[data-info]').forEach((b) => b.addEventListener('click', () => openQuestionInfo(b.dataset.info, () => renderPractice(root, ctx))));
}

function bindPracticeHeader(root, ctx, folders, docs) {
  root.querySelector('#ptTabJourney')?.addEventListener('click', () => { app.practiceTab = 'journey'; renderPractice(root, ctx); });
  root.querySelector('#ptTabRun')?.addEventListener('click', () => { app.practiceTab = 'runner'; renderPractice(root, ctx); });
  root.querySelector('#ptTabBank')?.addEventListener('click', () => { app.practiceTab = 'bank'; renderPractice(root, ctx); });
  root.querySelector('#ptAutoCatBtn')?.addEventListener('click', async () => {
    const [allQs, allDocs, allFolders] = await Promise.all([db.getAll('questions'), db.getAll('documents'), db.getAll('folders')]);
    if (!allQs.length) return toast('No questions to categorize yet.', 'warn');
    const allTopics = [...new Set(allFolders.flatMap((f) => f.topics || []))];
    const allBookmarks = allDocs.flatMap((d) => d.bookmarks || []);
    const docMap = Object.fromEntries(allDocs.map((d) => [d.id, d]));
    showTask('Categorizing all questions', 35, 'Matching sections, topics, types & Bloom tiers...');
    try {
      const res = await analyzeQuestionsWithAI(allQs, allTopics, allBookmarks, null, { useAI: false, docMap });
      toast(`Categorized ${res.updated} question(s) into exam sections, topics & Bloom tiers!${res.ambiguous ? ` (${res.ambiguous} ambiguous — use AI Refine in subfolders)` : ''}`, 'ok', 5000);
      renderPractice(root, ctx);
    } finally {
      hideTask();
    }
  });
  root.querySelector('#ptShuffleKeysBtn')?.addEventListener('click', async () => {
    const count = await rebalanceQuestionBankKeys();
    toast(`Shuffled A/B/C/D answer positions on ${count} question(s)!`, 'ok');
    renderPractice(root, ctx);
  });
  root.querySelector('#ptAddQBtn')?.addEventListener('click', () => {
    openModal({
      title: 'Add Question to Bank',
      bodyHtml: `<div class="stack">
        <div class="field"><label>Question Text</label><textarea class="textarea" id="aqText" style="min-height:76px"></textarea></div>
        ${[0, 1, 2, 3].map((i) => `<input class="input" id="aqC${i}" placeholder="Choice ${String.fromCharCode(65 + i)}" />`).join('')}
        <div class="grid grid-3">
          <div class="field"><label>Correct</label><select class="select" id="aqAns">${[0, 1, 2, 3].map((i) => `<option value="${i}">${String.fromCharCode(65 + i)}</option>`).join('')}</select></div>
          <div class="field"><label>Difficulty</label><select class="select" id="aqDiff"><option value="foundation">Foundation</option><option value="intermediate" selected>Intermediate</option><option value="advanced">Advanced</option></select></div>
          <div class="field"><label>Origin</label><select class="select" id="aqOrig"><option value="pdf">From PDF</option><option value="ai">AI Generated</option></select></div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Subject</label><input class="input" id="aqSubj" value="General" /></div>
          <div class="field"><label>Topic</label><input class="input" id="aqTopic" value="General" /></div>
          <div class="field"><label>Exam Folder</label><select class="select" id="aqFld"><option value="">None</option>${folders.map((f) => `<option value="${f.id}">${escapeHtml(f.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Source PDF</label><select class="select" id="aqDoc"><option value="">None</option>${docs.map((d) => `<option value="${d.id}">${escapeHtml(d.fileName)}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>Solution &amp; Explanation (leave blank to test AI solve later)</label><textarea class="textarea" id="aqSol" style="min-height:70px"></textarea></div>
      </div>`,
      footerHtml: `<button class="btn" id="aqX">Cancel</button><button class="btn btn-primary" id="aqSave">Add Question</button>`,
      onMount(body, footer, close) {
        footer.querySelector('#aqX').addEventListener('click', close);
        footer.querySelector('#aqSave').addEventListener('click', async () => {
          const text = body.querySelector('#aqText').value.trim();
          if (!text) return toast('Enter question text.', 'warn');
          const d = docs.find((x) => x.id === body.querySelector('#aqDoc').value);
          await db.put('questions', {
            id: uid('q'), text,
            choices: [0, 1, 2, 3].map((i) => body.querySelector(`#aqC${i}`).value.trim() || `Option ${String.fromCharCode(65 + i)}`),
            correctIndex: Number(body.querySelector('#aqAns').value),
            solution: body.querySelector('#aqSol').value.trim(),
            subject: body.querySelector('#aqSubj').value.trim() || 'General',
            topic: body.querySelector('#aqTopic').value.trim() || 'General',
            folderId: body.querySelector('#aqFld').value,
            difficulty: body.querySelector('#aqDiff').value,
            origin: body.querySelector('#aqOrig').value,
            sourceDocId: d?.id || '', sourceDocName: d?.fileName || '', sourcePage: 1, sourceExcerpt: '',
            verified: body.querySelector('#aqOrig').value === 'pdf',
            aiGeneratedAnswer: false, createdAt: Date.now(),
          });
          toast('Question added!', 'ok');
          close(); app.practiceTab = 'bank'; renderPractice(root, ctx); updateSidebarCounts();
        });
      },
    });
  });
}

function renderActiveTest(root, headerHtml, allQuestions, ctx) {
  const t = app.activeTest;
  const qMap = Object.fromEntries(allQuestions.map((q) => [q.id, q]));
  const qs = t.questionIds.map((id) => qMap[id]).filter(Boolean);

  if (t.submitted) {
    const correct = qs.filter((q) => t.answers[q.id] === q.correctIndex).length;
    const acc = qs.length ? Math.round((correct / qs.length) * 100) : 0;
    root.innerHTML = `${headerHtml}
      <div class="hero">
        <div>
          <span class="badge badge-accent">${t.mode === 'mock' ? 'Mock Examination' : 'Practice Mode'} Complete</span>
          <h2>Score: ${correct} / ${qs.length} (${acc}%)</h2>
          <p>Review every answer below, open the Info drawer for original PDF pages and source excerpts, or retake weak topics.</p>
          <div class="hero-actions">
            <button class="btn btn-primary" id="trDoneBtn">Back to Setup</button>
            <button class="btn" id="trPerfBtn">View Performance</button>
          </div>
        </div>
      </div>
      <div class="stack">
        ${qs.map((q, idx) => {
          const picked = t.answers[q.id];
          const ok = picked === q.correctIndex;
          return `
            <div class="card q-card">
              <div class="row-between">
                <div class="row-wrap">
                  <span class="badge ${ok ? 'badge-ok' : 'badge-bad'}">${ok ? '✓ Correct' : '✕ Incorrect'}</span>
                  <span class="badge">${DIFFICULTY_META[q.difficulty]?.label || q.difficulty}</span>
                  <span class="text-xs text-muted">Q${idx + 1} · ${escapeHtml(q.topic)}</span>
                </div>
                <button class="btn btn-xs btn-soft" data-rinfo="${q.id}">Info</button>
              </div>
              <p class="q-text">${escapeHtml(q.text)}</p>
              <div class="text-sm">Your answer: <strong>${picked != null ? escapeHtml(q.choices[picked]) : 'Skipped'}</strong> · Correct: <strong style="color:var(--ok)">${escapeHtml(q.choices[q.correctIndex])}</strong></div>
              ${q.solution ? `<div class="excerpt-box">${escapeHtml(q.solution)}</div>` : ''}
            </div>`;
        }).join('')}
      </div>`;
    root.querySelector('#trDoneBtn').addEventListener('click', () => { app.activeTest = null; renderPractice(root, ctx); });
    root.querySelector('#trPerfBtn').addEventListener('click', () => { app.activeTest = null; navigate('performance'); });
    root.querySelectorAll('[data-rinfo]').forEach((b) => b.addEventListener('click', () => openQuestionInfo(b.dataset.rinfo)));
    return;
  }

  const q = qs[t.index];
  if (!t.questionTimings) t.questionTimings = {};
  if (!t.qStartedAt) t.qStartedAt = Date.now();
  const commitCurrentTiming = () => {
    const elapsed = Math.max(1, Math.round((Date.now() - t.qStartedAt) / 1000));
    t.questionTimings[q.id] = (t.questionTimings[q.id] || 0) + elapsed;
    t.qStartedAt = Date.now();
  };
  const picked = t.answers[q.id];
  const reveal = t.mode === 'practice' && picked !== undefined;
  const pct = Math.round(((t.index + 1) / qs.length) * 100);
  const existingSec = t.questionTimings[q.id] || 0;

  root.innerHTML = `${headerHtml}
    <div class="card q-card" style="max-width:860px;margin:0 auto">
      <div class="row-between">
        <div class="row-wrap">
          <span class="badge badge-accent">${t.mode === 'mock' ? 'Mock Mode' : 'Practice Mode'}</span>
          <span class="badge ${DIFFICULTY_META[q.difficulty]?.cls || ''}">${DIFFICULTY_META[q.difficulty]?.label || q.difficulty}</span>
          <span class="text-xs text-muted">Question ${t.index + 1} of ${qs.length}</span>
          <span class="timer-pill" id="tqLiveTimer">${String(Math.floor(existingSec / 60)).padStart(2, '0')}:${String(existingSec % 60).padStart(2, '0')}</span>
        </div>
        <div class="row-wrap">
          <button class="btn btn-xs btn-soft" id="tqInfoBtn">Info</button>
          <button class="btn btn-xs btn-danger" id="tqQuitBtn">Exit</button>
        </div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <p class="q-text" style="font-size:17px">${escapeHtml(q.text)}</p>
      <div class="choice-list">
        ${q.choices.map((c, i) => {
          let cls = '';
          if (reveal) {
            if (i === q.correctIndex) cls = 'correct';
            else if (i === picked) cls = 'wrong';
          } else if (i === picked) cls = 'selected';
          return `<button class="choice-btn ${cls}" data-ans="${i}" ${reveal ? 'disabled' : ''}><span class="choice-key">${String.fromCharCode(65 + i)}</span><span>${escapeHtml(c)}</span></button>`;
        }).join('')}
      </div>
      ${reveal ? `<div class="excerpt-box"><strong>${picked === q.correctIndex ? 'Correct!' : 'Not quite.'}</strong> ${escapeHtml(q.solution || 'No explanation stored yet — click Info to generate one with local AI.')} <div class="text-xs text-muted mt-1">Source: ${escapeHtml(q.sourceDocName || '—')} p.${q.sourcePage || 1}</div></div>` : ''}
      <div class="row-between mt-1">
        <button class="btn btn-sm" id="tqPrev" ${t.index === 0 ? 'disabled' : ''}>← Previous</button>
        ${
          t.index < qs.length - 1
            ? `<button class="btn btn-primary" id="tqNext">Next Question →</button>`
            : `<button class="btn btn-primary" id="tqFinish">Submit &amp; View Results</button>`
        }
      </div>
    </div>`;

  // Lightweight live timer display (cleans up automatically on re-render/navigation)
  if (app._timerHandle) clearInterval(app._timerHandle);
  app._timerHandle = setInterval(() => {
    const el = root.querySelector('#tqLiveTimer');
    if (!el || !app.activeTest || app.activeTest.submitted) { clearInterval(app._timerHandle); return; }
    const total = existingSec + Math.floor((Date.now() - t.qStartedAt) / 1000);
    el.textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }, 1000);

  root.querySelector('#tqInfoBtn').addEventListener('click', () => openQuestionInfo(q.id));
  root.querySelector('#tqQuitBtn').addEventListener('click', () => { clearInterval(app._timerHandle); app.activeTest = null; renderPractice(root, ctx); });
  root.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', () => {
    commitCurrentTiming();
    t.answers[q.id] = Number(b.dataset.ans);
    renderPractice(root, ctx);
  }));
  root.querySelector('#tqPrev').addEventListener('click', () => { commitCurrentTiming(); t.index--; renderPractice(root, ctx); });
  root.querySelector('#tqNext')?.addEventListener('click', () => { commitCurrentTiming(); t.index++; renderPractice(root, ctx); });
  root.querySelector('#tqFinish')?.addEventListener('click', async () => {
    clearInterval(app._timerHandle);
    commitCurrentTiming();
    const correctCount = qs.filter((item) => t.answers[item.id] === item.correctIndex).length;
    const attempt = {
      id: uid('att'),
      mode: t.mode,
      title: t.title,
      folderId: t.folderId,
      topic: t.topic,
      questionIds: t.questionIds,
      answers: t.answers,
      questionTimings: t.questionTimings,
      correctCount,
      totalCount: qs.length,
      accuracy: Math.round((correctCount / qs.length) * 100),
      durationSec: Math.round((Date.now() - t.startedAt) / 1000),
      completedAt: Date.now(),
    };
    await db.put('attempts', attempt);
    t.submitted = true;
    toast(`Saved attempt: ${correctCount}/${qs.length} (${attempt.accuracy}%)`, 'ok');
    renderPractice(root, ctx);
  });
}

/* ==========================================================================
   VIEW 9: Flashcards (Purple)
   ========================================================================== */
async function renderFlashcards(root, ctx) {
  const [cards, docs, reviews] = await Promise.all([db.getAll('flashcards'), db.getAll('documents'), db.getAll('reviews')]);
  const subjects = [...new Set(cards.map((c) => c.subject).filter(Boolean))];
  const topics = [...new Set(cards.filter((c) => !app.cardFilter.subject || c.subject === app.cardFilter.subject).map((c) => c.topic).filter(Boolean))];
  const filtered = cards.filter((c) => (!app.cardFilter.subject || c.subject === app.cardFilter.subject) && (!app.cardFilter.topic || c.topic === app.cardFilter.topic));
  if (app.cardState.index >= filtered.length) app.cardState.index = 0;
  const active = filtered[app.cardState.index];

  root.innerHTML = `
    <div class="toolbar">
      <div class="row-wrap">
        <select class="select" id="fcSubj" style="width:180px"><option value="">All subjects</option>${subjects.map((s) => `<option value="${escapeHtml(s)}" ${app.cardFilter.subject === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}</select>
        <select class="select" id="fcTopic" style="width:190px"><option value="">All topics</option>${topics.map((t) => `<option value="${escapeHtml(t)}" ${app.cardFilter.topic === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select>
      </div>
      <div class="row-wrap">
        <button class="btn btn-sm" id="fcGenBtn">Generate from PDFs (AI)</button>
        <button class="btn btn-sm btn-primary" id="fcAddBtn">+ New Flashcard</button>
      </div>
    </div>

    ${
      active
        ? `
      <div class="stack" style="align-items:center">
        <div class="text-xs text-muted">Card ${app.cardState.index + 1} of ${filtered.length} · Click card to flip · ${reviews.length} total reviews logged</div>
        <div class="flashcard-scene">
          <div class="flashcard-3d ${app.cardState.flipped ? 'flipped' : ''}" id="fcFlipBox">
            <div class="flashcard-face">
              <div class="row-between">
                <span class="badge badge-accent">${escapeHtml(active.subject)} · ${escapeHtml(active.topic)}</span>
                <span class="badge ${active.unverified ? 'badge-warn' : 'badge-ok'}">${active.unverified ? 'AI · Unverified' : 'Verified'}</span>
              </div>
              <div class="flashcard-body">${escapeHtml(active.front)}</div>
              <div class="row-between text-xs text-muted">
                <span>${escapeHtml(active.sourceDocName || '')} ${active.sourcePage ? `p.${active.sourcePage}` : ''}</span>
                <span>Tap to reveal answer →</span>
              </div>
            </div>
            <div class="flashcard-face flashcard-back">
              <div class="row-between"><span class="badge badge-accent">Answer</span><span class="text-xs text-muted">Reviews: ${active.reviews || 0}</span></div>
              <div class="flashcard-body" style="white-space:pre-line">${escapeHtml(active.back)}</div>
              <div class="row-between text-xs text-muted"><span>Rate your recall below</span><span>Tap to flip back</span></div>
            </div>
          </div>
        </div>
        <div class="row-wrap mt-1">
          <button class="btn btn-sm" id="fcPrev">← Prev</button>
          <button class="btn btn-danger" id="fcAgain">Again (Need Review)</button>
          <button class="btn btn-primary" id="fcGotIt">Got it ✓</button>
          <button class="btn btn-sm" id="fcNext">Next →</button>
        </div>
      </div>`
        : `<div class="empty-state"><h3>No flashcards in this filter</h3><p>Add a card manually or generate flashcards from your uploaded PDFs with Ollama.</p></div>`
    }

    <div class="card mt-3">
      <div class="card-head"><div><h3 class="card-title">Recent Review History</h3><p class="card-sub">Stored locally in IndexedDB</p></div></div>
      <div class="row-wrap">
        ${reviews.slice(-10).reverse().map((r) => `<span class="badge ${r.result === 'got_it' ? 'badge-ok' : 'badge-bad'}">${r.result === 'got_it' ? 'Got it' : 'Again'} · ${escapeHtml(r.topic)}</span>`).join('') || '<span class="text-sm text-muted">No reviews yet.</span>'}
      </div>
    </div>
  `;

  root.querySelector('#fcSubj').addEventListener('change', (e) => { app.cardFilter.subject = e.target.value; app.cardFilter.topic = ''; app.cardState = { index: 0, flipped: false }; renderFlashcards(root, ctx); });
  root.querySelector('#fcTopic').addEventListener('change', (e) => { app.cardFilter.topic = e.target.value; app.cardState = { index: 0, flipped: false }; renderFlashcards(root, ctx); });
  root.querySelector('#fcFlipBox')?.addEventListener('click', () => { app.cardState.flipped = !app.cardState.flipped; root.querySelector('#fcFlipBox').classList.toggle('flipped', app.cardState.flipped); });
  root.querySelector('#fcPrev')?.addEventListener('click', () => { app.cardState = { index: (app.cardState.index - 1 + filtered.length) % filtered.length, flipped: false }; renderFlashcards(root, ctx); });
  root.querySelector('#fcNext')?.addEventListener('click', () => { app.cardState = { index: (app.cardState.index + 1) % filtered.length, flipped: false }; renderFlashcards(root, ctx); });

  const logReview = async (result) => {
    if (!active) return;
    active.reviews = (active.reviews || 0) + 1;
    active.lastResult = result;
    active.lastReviewedAt = Date.now();
    await db.put('flashcards', active);
    await db.put('reviews', { id: uid('rev'), cardId: active.id, result, subject: active.subject, topic: active.topic, reviewedAt: Date.now() });
    app.cardState = { index: (app.cardState.index + 1) % filtered.length, flipped: false };
    toast(result === 'got_it' ? 'Marked Got it!' : 'Marked Again — kept in rotation.', result === 'got_it' ? 'ok' : 'warn');
    renderFlashcards(root, ctx);
  };
  root.querySelector('#fcAgain')?.addEventListener('click', () => logReview('again'));
  root.querySelector('#fcGotIt')?.addEventListener('click', () => logReview('got_it'));

  root.querySelector('#fcAddBtn').addEventListener('click', () => {
    openModal({
      title: 'New Flashcard',
      bodyHtml: `<div class="stack">
        <div class="field"><label>Front (Question / Prompt)</label><textarea class="textarea" id="ncF" style="min-height:80px"></textarea></div>
        <div class="field"><label>Back (Answer)</label><textarea class="textarea" id="ncB" style="min-height:90px"></textarea></div>
        <div class="grid grid-2">
          <div class="field"><label>Subject</label><input class="input" id="ncS" value="General" /></div>
          <div class="field"><label>Topic</label><input class="input" id="ncT" value="General" /></div>
        </div>
      </div>`,
      footerHtml: `<button class="btn" id="ncX">Cancel</button><button class="btn btn-primary" id="ncSave">Add Card</button>`,
      onMount(body, footer, close) {
        footer.querySelector('#ncX').addEventListener('click', close);
        footer.querySelector('#ncSave').addEventListener('click', async () => {
          const front = body.querySelector('#ncF').value.trim();
          const back = body.querySelector('#ncB').value.trim();
          if (!front || !back) return toast('Fill both front and back.', 'warn');
          await db.put('flashcards', {
            id: uid('fc'), front, back,
            subject: body.querySelector('#ncS').value.trim() || 'General',
            topic: body.querySelector('#ncT').value.trim() || 'General',
            unverified: false, reviews: 0, createdAt: Date.now(),
          });
          toast('Flashcard added!', 'ok'); close(); renderFlashcards(root, ctx); updateSidebarCounts();
        });
      },
    });
  });

  root.querySelector('#fcGenBtn').addEventListener('click', async () => {
    if (!docs.length) return toast('Upload a PDF first.', 'warn');
    try {
      showTask('Generating Flashcards', 40, 'Using local Ollama...');
      const newCards = await generateFlashcardsAI(docs, { count: 6 });
      for (const c of newCards) await db.put('flashcards', c);
      toast(`Generated ${newCards.length} flashcards (Unverified)!`, 'ok');
      renderFlashcards(root, ctx);
      updateSidebarCounts();
    } catch (err) { toast(err.message, 'bad', 4500); } finally { hideTask(); }
  });
}

/* ==========================================================================
   VIEW 10: Performance Dashboard (Green)
   ========================================================================== */
async function renderPerformance(root, ctx) {
  const [attempts, questions, reviews, folders] = await Promise.all([
    db.getAll('attempts'), db.getAll('questions'), db.getAll('reviews'), db.getAll('folders'),
  ]);
  const s = computeAnalytics(attempts, questions, reviews, folders);

  // Build crisp SVG Donut
  const r = 52, circ = 2 * Math.PI * r, dash = (s.overallAcc / 100) * circ;
  const donutSvg = `
    <svg viewBox="0 0 140 140" style="max-width:155px;margin:0 auto;display:block">
      <circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--surface-inset)" stroke-width="14"/>
      <circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--accent-pastel)" stroke-width="14" stroke-linecap="round"
        stroke-dasharray="${dash} ${circ}" transform="rotate(-90 70 70)"/>
      <text x="70" y="68" text-anchor="middle" fill="var(--text)" font-size="24" font-weight="800">${s.overallAcc}%</text>
      <text x="70" y="86" text-anchor="middle" fill="var(--text-muted)" font-size="11">Accuracy</text>
    </svg>`;

  // Build crisp SVG Trend Line Chart
  let lineSvg = '<p class="text-sm text-muted">Complete tests to plot accuracy over time.</p>';
  if (s.trend.length) {
    const W = 520, H = 175, pad = 28;
    const pts = s.trend.map((a, i) => {
      const x = s.trend.length === 1 ? W / 2 : pad + (i / (s.trend.length - 1)) * (W - pad * 2);
      const y = H - pad - ((a.accuracy || 0) / 100) * (H - pad * 2);
      return { x, y, a };
    });
    const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaD = `${pathD} L${pts[pts.length - 1].x.toFixed(1)},${H - pad} L${pts[0].x.toFixed(1)},${H - pad} Z`;
    lineSvg = `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}">
      ${[0, 50, 100].map((v) => { const y = H - pad - (v / 100) * (H - pad * 2); return `<line x1="${pad}" y1="${y}" x2="${W - pad}" y2="${y}" stroke="var(--border)" stroke-dasharray="4 4"/><text x="4" y="${y + 4}" fill="var(--text-muted)" font-size="10">${v}%</text>`; }).join('')}
      <path d="${areaD}" fill="var(--accent-soft)"/>
      <path d="${pathD}" fill="none" stroke="var(--accent-pastel)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="5" fill="var(--surface-solid)" stroke="var(--accent-pastel)" stroke-width="2.5"/><text x="${p.x}" y="${p.y - 10}" text-anchor="middle" fill="var(--text)" font-size="10" font-weight="700">${p.a.accuracy}%</text>`).join('')}
    </svg></div>`;
  }

  const fmtAcc = (v) => v === null ? '<span class="text-muted">—</span>' : `<span class="badge ${v >= 75 ? 'badge-ok' : v >= 55 ? 'badge-warn' : 'badge-bad'}">${v}%</span>`;
  const fmtSec = (v) => v === null ? '—' : `${v}s`;

  const breakdownTable = (rows, labelHeader, key) => `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${labelHeader}</th><th>Done</th><th>To Go</th><th>Accuracy</th><th>Avg Time/Q</th></tr></thead>
        <tbody>
          ${rows.map((r) => `<tr>
            <td><strong>${escapeHtml(r[key])}</strong></td>
            <td class="mono-num">${r.done}/${r.totalInBank}</td>
            <td class="mono-num">${r.toGo}</td>
            <td>${fmtAcc(r.acc)}</td>
            <td class="mono-num">${fmtSec(r.avgTime)}</td>
          </tr>`).join('') || `<tr><td colspan="5" class="text-muted">No data yet.</td></tr>`}
        </tbody>
      </table>
    </div>`;

  root.innerHTML = `
    <div class="grid grid-4 mb-3">
      <div class="card kpi"><span class="kpi-top">Completion</span><span class="kpi-value">${s.completionPct}%</span><span class="kpi-meta mono-num">${s.uniqueDone} done · ${s.remaining} to go</span></div>
      <div class="card kpi"><span class="kpi-top">Avg Time / Q</span><span class="kpi-value">${s.avgTimeSec}s</span><span class="kpi-meta">${Math.round(s.totalDurationSec / 60)}m total practice time</span></div>
      <div class="card kpi"><span class="kpi-top">Accuracy Rate</span><span class="kpi-value">${s.overallAcc}%</span><span class="kpi-meta">${s.totalCorrect}/${s.totalQuestions} attempts right</span></div>
      <div class="card kpi"><span class="kpi-top">Flashcards</span><span class="kpi-value">${reviews.length}</span><span class="kpi-meta">${s.gotIt} Got it · ${s.again} Again</span></div>
    </div>

    <div class="section-rule"><h3>How to improve</h3></div>
    <div class="card card-soft mb-3">
      <div class="stack-sm">
        ${s.recommendations.map((rec) => `
          <div class="coach-item">
            <span class="coach-dot ${rec.level}"></span>
            <div style="flex:1">${escapeHtml(rec.text)}</div>
            ${rec.topic ? `<button class="btn btn-xs btn-primary" data-pdrill="${escapeHtml(rec.topic)}">Practice</button>` : ''}
          </div>`).join('')}
      </div>
    </div>

    <div class="grid grid-3 mb-3">
      <div class="card" style="display:flex;flex-direction:column;justify-content:center">${donutSvg}</div>
      <div class="card" style="grid-column:span 2">
        <div class="card-head"><div><h3 class="card-title">Progress Over Time</h3><p class="card-sub">Accuracy percentage per completed practice/mock session</p></div></div>
        ${lineSvg}
      </div>
    </div>

    <div class="section-rule"><h3>Section-wise, subject-wise &amp; difficulty breakdown</h3></div>
    <div class="grid grid-2 mb-3">
      <div class="card">
        <div class="card-head"><div><h3 class="card-title">Section / Exam Folder-wise</h3><p class="card-sub">Completion, accuracy &amp; pace per exam</p></div></div>
        ${breakdownTable(s.sections, 'Exam / Section', 'section')}
      </div>
      <div class="card">
        <div class="card-head"><div><h3 class="card-title">Subject-wise</h3><p class="card-sub">Spot which subject needs more attention</p></div></div>
        ${breakdownTable(s.subjects, 'Subject', 'subject')}
      </div>
    </div>

    <div class="card mb-3">
      <div class="card-head"><div><h3 class="card-title">Difficulty Tiers (Easy → Moderate → Hard)</h3><p class="card-sub">See which reasoning level slows you down or lowers accuracy</p></div></div>
      ${breakdownTable(s.difficulties, 'Difficulty', 'label')}
    </div>

    <div class="section-rule"><h3>Topic-wise performance &amp; weak spots</h3></div>
    <div class="grid grid-2 mb-3">
      <div class="card">
        <div class="card-head"><div><h3 class="card-title">Topic-wise Progress</h3><p class="card-sub">Sorted weakest first with exact remaining count</p></div></div>
        ${breakdownTable(s.topics, 'Topic', 'topic')}
      </div>

      <div class="card">
        <div class="card-head"><div><h3 class="card-title">Weak Topics</h3><p class="card-sub">Topics below 75% — drill them in Study Journey</p></div></div>
        <div class="stack-sm">
          ${s.weakTopics.length ? s.weakTopics.map((t) => `<div class="row-between" style="padding:10px 12px;border-radius:12px;background:var(--surface-inset);border:1px solid var(--border)"><div><strong>${escapeHtml(t.topic)}</strong><div class="text-xs text-muted">${t.acc}% · ${t.avgTime !== null ? `${t.avgTime}s/Q · ` : ''}${t.toGo} left</div></div><button class="btn btn-xs btn-primary" data-pdrill="${escapeHtml(t.topic)}">Practice</button></div>`).join('') : '<div class="notice notice-ok">No weak topics below 75%!</div>'}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><h3 class="card-title">Test History</h3><p class="card-sub">All completed practice &amp; mock sessions persisted locally</p></div></div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Session</th><th>Mode</th><th>Topic</th><th>Score</th><th>Accuracy</th><th>Duration</th><th>Date</th></tr></thead>
          <tbody>
            ${[...attempts].reverse().map((a) => `<tr>
              <td><strong>${escapeHtml(a.title)}</strong></td>
              <td><span class="badge ${a.mode === 'mock' ? 'badge-accent' : ''}">${escapeHtml(a.mode)}</span></td>
              <td>${escapeHtml(a.topic)}</td>
              <td class="mono-num">${a.correctCount}/${a.totalCount}</td>
              <td><span class="badge ${a.accuracy >= 75 ? 'badge-ok' : a.accuracy >= 55 ? 'badge-warn' : 'badge-bad'}">${a.accuracy}%</span></td>
              <td class="mono-num">${Math.floor((a.durationSec || 0) / 60)}m ${(a.durationSec || 0) % 60}s</td>
              <td>${formatDate(a.completedAt)}</td>
            </tr>`).join('') || '<tr><td colspan="7" class="text-muted">No completed tests yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-pdrill]').forEach((b) => b.addEventListener('click', () => navigate('practice', { practiceTab: 'journey', bankFilter: { topic: b.dataset.pdrill } })));
}

/* ==========================================================================
   Global Search Quick Jump (Ctrl+K)
   ========================================================================== */
async function openQuickSearchModal(initial = '') {
  const [docs, notes, qs] = await Promise.all([db.getAll('documents'), db.getAll('notes'), db.getAll('questions')]);
  const index = [
    ...PDF_TOOLS.map((t) => ({ type: 'PDF Tool', title: t.name, sub: t.cat, action: () => navigate('pdf-tools', { toolId: t.id }) })),
    ...HUB_TOOLS.map((t) => ({ type: 'Utility', title: t.name, sub: t.cat, action: () => navigate('tools') })),
    ...docs.map((d) => ({ type: 'PDF', title: d.fileName, sub: `${d.subject} · ${d.pageCount}p`, action: () => openPageInspector(d.id, 1) })),
    ...notes.map((n) => ({ type: 'Note', title: n.title, sub: n.topic, action: () => navigate('notes') })),
    ...qs.map((q) => ({ type: 'Question', title: q.text.slice(0, 72), sub: q.topic, action: () => openQuestionInfo(q.id) })),
  ];
  openModal({
    title: 'Quick Search',
    subtitle: 'Jump to PDFs, notes, questions, PDF tools, or local utilities.',
    bodyHtml: `<input class="input mb-2" id="qsInput" placeholder="Type to search..." value="${escapeHtml(initial)}" /><div class="stack-sm" id="qsResults" style="max-height:360px;overflow:auto"></div>`,
    footerHtml: `<button class="btn" id="qsClose">Close</button>`,
    onMount(body, footer, close) {
      const inp = body.querySelector('#qsInput');
      const res = body.querySelector('#qsResults');
      const render = () => {
        const term = inp.value.trim().toLowerCase();
        const hits = index.filter((i) => !term || i.title.toLowerCase().includes(term) || i.sub.toLowerCase().includes(term) || i.type.toLowerCase().includes(term)).slice(0, 14);
        res.innerHTML = hits.map((h, i) => `<button class="btn" style="justify-content:space-between;height:auto;padding:10px 12px" data-qhit="${i}"><span style="text-align:left"><strong>${escapeHtml(h.title)}</strong> <span class="text-xs text-muted">· ${escapeHtml(h.sub)}</span></span><span class="badge badge-accent">${h.type}</span></button>`).join('') || '<p class="text-sm text-muted">No matches.</p>';
        res.querySelectorAll('[data-qhit]').forEach((b) => b.addEventListener('click', () => { close(); hits[Number(b.dataset.qhit)].action(); }));
      };
      inp.addEventListener('input', render);
      render();
      setTimeout(() => inp.focus(), 40);
      footer.querySelector('#qsClose').addEventListener('click', close);
    },
  });
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */
async function init() {
  try {
    await db.open();
    await seedIfEmpty();
    if (!(await db.getSetting('rebalanced_keys_v1', false))) {
      await rebalanceQuestionBankKeys();
      await db.setSetting('rebalanced_keys_v1', true);
    }

    const savedTheme = await db.getSetting('theme', localStorage.getItem('studydesk_theme'));
    if (savedTheme) setTheme(savedTheme);

    const savedSection = await db.getSetting('lastSection', localStorage.getItem('studydesk_section') || 'overview');

    // Bind navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.section));
    });
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('quickUploadBtn').addEventListener('click', () => triggerUploadModal());
    document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);
    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('drawerCloseBtn').addEventListener('click', closeDrawer);
    document.getElementById('modalBackdrop').addEventListener('click', (e) => { if (e.target.id === 'modalBackdrop') closeModal(); });
    document.getElementById('drawerBackdrop').addEventListener('click', (e) => { if (e.target.id === 'drawerBackdrop') closeDrawer(); });

    // Mobile drawer
    document.getElementById('sidebarToggleBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebarBackdrop').classList.add('open');
    });
    document.getElementById('sidebarCloseBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('open');
    });
    document.getElementById('sidebarBackdrop').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('open');
    });

    // Global search shortcuts
    const gs = document.getElementById('globalSearchInput');
    gs.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { openQuickSearchModal(gs.value); gs.value = ''; }
    });
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openQuickSearchModal(); }
      if (e.key === 'Escape') { closeModal(); closeDrawer(); }
    });

    app.serverInfo = await checkLocalServer();
    await navigate(savedSection);
    refreshOllamaIndicator().catch(() => {});
  } catch (err) {
    document.getElementById('mainContent').innerHTML = `<div class="notice notice-warn"><strong>Initialization Error:</strong> ${escapeHtml(err.message || String(err))}</div>`;
  }
}

init();
