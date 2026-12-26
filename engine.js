/* ==========================================================================
   StudyDesk — Core Engine (engine.js)
   IndexedDB persistence · Sample data · PDF.js/PDF-lib loader · PDF ingestion
   Watermark cover · Markdown renderer · Local Ollama AI client
   ========================================================================== */

import { runOcrOnSource, cleanOcrClutter } from './ocr.js';

export const DB_NAME = 'StudyDeskDB';
export const DB_VERSION = 1;
export const DEFAULT_OLLAMA_HOST = 'http://127.0.0.1:11434';

export const DIFFICULTY_META = {
  foundation: {
    key: 'foundation',
    label: 'Foundation',
    short: 'Recall',
    desc: 'Recall and recognition of definitions, facts, and core terminology.',
    cls: 'diff-foundation',
  },
  intermediate: {
    key: 'intermediate',
    label: 'Intermediate',
    short: 'Application',
    desc: 'Application of concepts to solve standard problems and examples.',
    cls: 'diff-intermediate',
  },
  advanced: {
    key: 'advanced',
    label: 'Advanced',
    short: 'Analysis',
    desc: 'Multi-step reasoning, synthesis, edge cases, and deeper analysis.',
    cls: 'diff-advanced',
  },
};

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / Math.pow(1024, i);
  return `${v >= 10 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatDate(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function countWords(text) {
  const clean = String(text || '').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

/* ==========================================================================
   Safe Lightweight Markdown Renderer
   ========================================================================== */
export function renderMarkdown(raw) {
  const src = String(raw || '').replace(/\r\n/g, '\n');
  const codeBlocks = [];
  let text = src.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code class="lang-${escapeHtml(lang)}">${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
    return `\u0000CODEBLOCK_${idx}\u0000`;
  });

  const inline = (line) => {
    let s = escapeHtml(line);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s;
  };

  const lines = text.split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let inTable = false;

  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
    if (inTable) { out.push('</tbody></table>'); inTable = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^\u0000CODEBLOCK_(\d+)\u0000$/.test(trimmed)) {
      closeLists();
      const idx = Number(trimmed.match(/\d+/)[0]);
      out.push(codeBlocks[idx]);
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    // Markdown Table
    if (trimmed.includes('|') && i + 1 < lines.length && /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(lines[i + 1].trim())) {
      closeLists();
      const headers = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => `<th>${inline(c.trim())}</th>`).join('');
      out.push(`<table><thead><tr>${headers}</tr></thead><tbody>`);
      inTable = true;
      i++; // skip separator row
      continue;
    }
    if (inTable && trimmed.includes('|')) {
      const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => `<td>${inline(c.trim())}</td>`).join('');
      out.push(`<tr>${cells}</tr>`);
      continue;
    }

    if (/^###\s+/.test(trimmed)) {
      closeLists();
      out.push(`<h3>${inline(trimmed.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(trimmed)) {
      closeLists();
      out.push(`<h2>${inline(trimmed.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(trimmed)) {
      closeLists();
      out.push(`<h1>${inline(trimmed.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^>\s?/.test(trimmed)) {
      closeLists();
      out.push(`<blockquote>${inline(trimmed.replace(/^>\s?/, ''))}</blockquote>`);
    } else if (/^---+$/.test(trimmed)) {
      closeLists();
      out.push('<hr class="divider"/>');
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${inline(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeLists();
      out.push(`<p>${inline(trimmed)}</p>`);
    }
  }
  closeLists();
  return out.join('\n');
}

/* ==========================================================================
   Line Diff Utility (for PDF Comparison tool)
   ========================================================================== */
export function computeLineDiff(textA, textB) {
  const a = String(textA || '').split(/\r?\n/);
  const b = String(textB || '').split(/\r?\n/);
  const maxLines = 450;
  const aa = a.slice(0, maxLines);
  const bb = b.slice(0, maxLines);
  const m = aa.length;
  const n = bb.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aa[i] === bb[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aa[i] === bb[j]) {
      result.push({ type: 'same', line: aa[i] });
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', line: aa[i++] });
    } else {
      result.push({ type: 'add', line: bb[j++] });
    }
  }
  while (i < m) result.push({ type: 'del', line: aa[i++] });
  while (j < n) result.push({ type: 'add', line: bb[j++] });
  return {
    lines: result,
    truncated: a.length > maxLines || b.length > maxLines,
    added: result.filter((r) => r.type === 'add').length,
    removed: result.filter((r) => r.type === 'del').length,
  };
}

/* ==========================================================================
   External Library Loaders (Local ./vendor first, CDN fallback)
   ========================================================================== */
let pdfJsPromise = null;
let pdfLibPromise = null;

async function urlExists(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve();
      existing.addEventListener('load', resolve);
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)));
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.dataset.src = src;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = () => { s.remove(); reject(new Error(`Failed to load ${src}`)); };
    document.head.appendChild(s);
  });
}

export async function loadPdfJs() {
  if (window.__studyDeskPdfJs) return window.__studyDeskPdfJs;
  if (pdfJsPromise) return pdfJsPromise;

  pdfJsPromise = (async () => {
    // 1) Direct local same-origin ESM import (fastest, offline, zero worker CORS errors)
    try {
      const mod = await import('./vendor/pdfjs/pdf.mjs');
      mod.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.mjs', import.meta.url).href;
      window.__studyDeskPdfJs = mod;
      return mod;
    } catch (localErr) {
      console.warn('[StudyDesk] Local ./vendor/pdfjs/pdf.mjs load failed, trying fallbacks:', localErr);
    }

    // 2) Local UMD vendor copy
    if (await urlExists('./vendor/pdfjs/pdf.min.js')) {
      await loadScript('./vendor/pdfjs/pdf.min.js');
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
        window.__studyDeskPdfJs = window.pdfjsLib;
        return window.pdfjsLib;
      }
    }

    // 3) CDN UMD fallback with same-origin Blob worker (avoids cross-origin Worker/module fetch errors)
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    if (!window.pdfjsLib) throw new Error('PDF.js failed to initialize.');
    try {
      const workerResp = await fetch('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js');
      if (workerResp.ok) {
        const blob = new Blob([await workerResp.text()], { type: 'text/javascript' });
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      }
    } catch {
      // Leave default if blob fetch blocked
    }
    window.__studyDeskPdfJs = window.pdfjsLib;
    return window.pdfjsLib;
  })();

  try {
    return await pdfJsPromise;
  } catch (err) {
    pdfJsPromise = null;
    throw new Error('Could not load PDF.js. Verify ./vendor/pdfjs/pdf.mjs and pdf.worker.mjs exist.');
  }
}

export async function loadPdfLib() {
  if (window.PDFLib) return window.PDFLib;
  if (pdfLibPromise) return pdfLibPromise;

  pdfLibPromise = (async () => {
    if (await urlExists('./vendor/pdf-lib/pdf-lib.min.js')) {
      await loadScript('./vendor/pdf-lib/pdf-lib.min.js');
      if (window.PDFLib) return window.PDFLib;
    }
    try {
      await loadScript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    } catch {
      await loadScript('https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    }
    if (!window.PDFLib) throw new Error('PDF-lib failed to initialize.');
    return window.PDFLib;
  })();

  try {
    return await pdfLibPromise;
  } catch {
    pdfLibPromise = null;
    throw new Error('Could not load PDF-lib. Connect to the internet once or place pdf-lib.min.js in ./vendor/pdf-lib/.');
  }
}

export async function getVendorStatus() {
  const [pdfjsLocal, pdflibLocal, tessLocal] = await Promise.all([
    urlExists('./vendor/pdfjs/pdf.mjs').then(async (ok) => ok || urlExists('./vendor/pdfjs/pdf.min.js')),
    urlExists('./vendor/pdf-lib/pdf-lib.min.js'),
    urlExists('./vendor/tesseract/tesseract.min.js'),
  ]);
  return {
    pdfjs: { loaded: !!window.__studyDeskPdfJs, local: pdfjsLocal },
    pdflib: { loaded: !!window.PDFLib, local: pdflibLocal },
    tesseract: { loaded: !!window.Tesseract, local: tessLocal },
  };
}

/* ==========================================================================
   IndexedDB Storage Layer
   ========================================================================== */
const STORES = ['documents', 'folders', 'notes', 'questions', 'flashcards', 'attempts', 'reviews', 'settings'];

class StudyDeskStore {
  constructor() {
    this.db = null;
  }

  async open() {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: name === 'settings' ? 'key' : 'id' });
          }
        }
      };
      req.onsuccess = () => {
        this.db = req.result;
        resolve(this.db);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async tx(storeName, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      const store = t.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  getAll(storeName) {
    return this.tx(storeName, 'readonly', (s) => s.getAll());
  }

  get(storeName, key) {
    return this.tx(storeName, 'readonly', (s) => s.get(key));
  }

  put(storeName, value) {
    return this.tx(storeName, 'readwrite', (s) => s.put(value));
  }

  delete(storeName, key) {
    return this.tx(storeName, 'readwrite', (s) => s.delete(key));
  }

  clear(storeName) {
    return this.tx(storeName, 'readwrite', (s) => s.clear());
  }

  async getSetting(key, fallback = null) {
    const rec = await this.get('settings', key);
    return rec ? rec.value : fallback;
  }

  setSetting(key, value) {
    return this.put('settings', { key, value });
  }

  async clearAll() {
    for (const s of STORES) {
      await this.clear(s);
    }
  }
}

export const db = new StudyDeskStore();

/* ==========================================================================
   Sample Seed Data (runs only when IndexedDB is empty)
   ========================================================================== */
export function buildSampleDataset() {
  const now = Date.now();
  const day = 86400000;

  const folders = [
    {
      id: 'fld_gate_cs',
      parentId: '',
      icon: 'cpu',
      name: 'GATE Computer Science 2027',
      code: 'GATE-CS',
      description: 'Core algorithms, operating systems, DBMS, and discrete mathematics preparation.',
      subjects: ['Algorithms', 'Operating Systems'],
      topics: ['Dynamic Programming', 'Graph Shortest Paths', 'CPU Scheduling', 'Deadlocks'],
      targetDate: '2027-02-07',
      summary:
        '### Exam Overview (Sample)\n\nFocus areas from your uploaded lecture notes:\n\n- **Dynamic Programming**: Optimal substructure, overlapping subproblems, memoization vs tabulation, 0/1 Knapsack in `O(nW)` time.\n- **Shortest Paths**: Dijkstra requires non-negative weights; Bellman-Ford detects negative cycles in `O(VE)`.\n- **CPU Scheduling**: Shortest Remaining Time First (SRTF) minimizes average waiting time but risks starvation; Round Robin guarantees bounded response time.\n- **Deadlocks**: All four Coffman conditions must hold simultaneously for deadlock to occur.\n\n> *Tip:* Review **Deadlocks** and **Bellman-Ford** — your recent quiz accuracy there is below 70%.',
      createdAt: now - 14 * day,
      isSample: true,
    },
    {
      id: 'fld_gate_algo',
      parentId: 'fld_gate_cs',
      icon: 'brain',
      name: 'Algorithms',
      code: 'ALGO',
      description: 'Dynamic programming, greedy techniques, and graph shortest paths.',
      subjects: ['Algorithms'],
      topics: ['Dynamic Programming', 'Graph Shortest Paths'],
      targetDate: '2027-02-07',
      summary: '',
      createdAt: now - 13 * day,
      isSample: true,
    },
    {
      id: 'fld_gate_os',
      parentId: 'fld_gate_cs',
      icon: 'layers',
      name: 'Operating Systems',
      code: 'OS',
      description: 'CPU scheduling, synchronization, deadlocks, and memory management.',
      subjects: ['Operating Systems'],
      topics: ['CPU Scheduling', 'Deadlocks'],
      targetDate: '2027-02-07',
      summary: '',
      createdAt: now - 11 * day,
      isSample: true,
    },
    {
      id: 'fld_bio_mid',
      parentId: '',
      icon: 'atom',
      name: 'Modern Cell Biology — Midterm',
      code: 'BIO-204',
      description: 'Cellular respiration, membrane transport, and organelle signaling notes.',
      subjects: ['Cell Biology'],
      topics: ['ATP Synthesis', 'Membrane Transport'],
      targetDate: '2027-01-18',
      summary:
        '### Midterm High-Yield Summary (Sample)\n\n- **Cellular Respiration**: Glycolysis yields net 2 ATP & 2 NADH in cytosol; oxidative phosphorylation drives the majority of ATP via the proton gradient across the inner mitochondrial membrane.\n- **Membrane Transport**: Facilitated diffusion moves down the electrochemical gradient without ATP; active transport (e.g., Na⁺/K⁺ pump) uses ATP to move 3 Na⁺ out and 2 K⁺ in.',
      createdAt: now - 9 * day,
      isSample: true,
    },
  ];

  const documents = [
    {
      id: 'doc_algo_notes',
      fileName: 'Algorithms_DP_and_Graphs.pdf',
      fileSize: 482300,
      folderId: 'fld_gate_algo',
      docType: 'notes',
      subject: 'Algorithms',
      chapter: 'Chapter 4: Optimization',
      topic: 'Dynamic Programming',
      pageCount: 3,
      isScanned: false,
      isSample: true,
      hasOriginalBlob: false,
      createdAt: now - 12 * day,
      pages: [
        {
          pageNum: 1,
          originalText:
            'Dynamic Programming (DP) applies to optimization problems exhibiting two key properties: optimal substructure and overlapping subproblems. Unlike divide-and-conquer, DP stores solutions to subproblems in a table to avoid redundant computation. Top-down DP uses recursion with memoization, while bottom-up DP fills a table iteratively from base cases.',
          text:
            'Dynamic Programming (DP) applies to optimization problems exhibiting two key properties: optimal substructure and overlapping subproblems. Unlike divide-and-conquer, DP stores solutions to subproblems in a table to avoid redundant computation. Top-down DP uses recursion with memoization, while bottom-up DP fills a table iteratively from base cases.',
          corrected: false,
          isScanned: false,
          ocrDone: false,
          ocrConfidence: null,
          wordCount: 51,
          width: 595,
          height: 842,
          watermarkRegions: [],
        },
        {
          pageNum: 2,
          originalText:
            '0/1 Knapsack Problem: Given n items with weights w[i] and values v[i], and maximum capacity W, choose a subset maximizing value without exceeding W. State transition: dp[i][c] = max(dp[i-1][c], v[i] + dp[i-1][c - w[i]]) when w[i] <= c. Time complexity is O(nW) (pseudo-polynomial). Space can be optimized to O(W) by iterating capacity c backwards.',
          text:
            '0/1 Knapsack Problem: Given n items with weights w[i] and values v[i], and maximum capacity W, choose a subset maximizing value without exceeding W. State transition: dp[i][c] = max(dp[i-1][c], v[i] + dp[i-1][c - w[i]]) when w[i] <= c. Time complexity is O(nW) (pseudo-polynomial). Space can be optimized to O(W) by iterating capacity c backwards.',
          corrected: false,
          isScanned: false,
          ocrDone: false,
          ocrConfidence: null,
          wordCount: 57,
          width: 595,
          height: 842,
          watermarkRegions: [],
        },
        {
          pageNum: 3,
          originalText:
            'Shortest Path Algorithms: Dijkstra uses a greedy min-priority queue and requires non-negative edge weights; with a binary heap it runs in O((V + E) log V). Bellman-Ford relaxes all E edges V - 1 times in O(VE) time, supports negative weights, and detects negative-weight cycles on a V-th pass if any distance can still be reduced.',
          text:
            'Shortest Path Algorithms: Dijkstra uses a greedy min-priority queue and requires non-negative edge weights; with a binary heap it runs in O((V + E) log V). Bellman-Ford relaxes all E edges V - 1 times in O(VE) time, supports negative weights, and detects negative-weight cycles on a V-th pass if any distance can still be reduced.',
          corrected: false,
          isScanned: false,
          ocrDone: false,
          ocrConfidence: null,
          wordCount: 55,
          width: 595,
          height: 842,
          watermarkRegions: [],
        },
      ],
    },
    {
      id: 'doc_os_scan',
      fileName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      fileSize: 1245100,
      folderId: 'fld_gate_os',
      docType: 'questions',
      subject: 'Operating Systems',
      chapter: 'Chapter 6: Processes',
      topic: 'CPU Scheduling',
      pageCount: 2,
      isScanned: true,
      isSample: true,
      hasOriginalBlob: false,
      createdAt: now - 8 * day,
      pages: [
        {
          pageNum: 1,
          originalText:
            'CPU Scheduling Summary (Scanned Lecture Handout): First-Come First-Served (FCFS) is non-preemptive and suffers from the convoy effect. Shortest Remaining Time First (SRTF) is the preemptive version of SJF and achieves minimum average waiting time among scheduling algorithms, though long processes may starve. Round Robin assigns a fixed time quantum q for fair time-sharing.',
          text:
            'CPU Scheduling Summary (Scanned Lecture Handout): First-Come First-Served (FCFS) is non-preemptive and suffers from the convoy effect. Shortest Remaining Time First (SRTF) is the preemptive version of SJF and achieves minimum average waiting time among scheduling algorithms, though long processes may starve. Round Robin assigns a fixed time quantum q for fair time-sharing.',
          corrected: true,
          isScanned: true,
          ocrDone: true,
          ocrConfidence: 88,
          wordCount: 54,
          width: 595,
          height: 842,
          watermarkRegions: [{ x: 0.25, y: 0.88, w: 0.5, h: 0.06, color: '#ffffff' }],
        },
        {
          pageNum: 2,
          originalText:
            'Deadlock Characterization (Coffman Conditions): A deadlock occurs if and only if four conditions hold simultaneously: (1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, and (4) Circular Wait. Banker\'s algorithm performs deadlock avoidance by checking whether granting a resource request keeps the system in a safe state.',
          text:
            'Deadlock Characterization (Coffman Conditions): A deadlock occurs if and only if four conditions hold simultaneously: (1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, and (4) Circular Wait. Banker\'s algorithm performs deadlock avoidance by checking whether granting a resource request keeps the system in a safe state.',
          corrected: false,
          isScanned: true,
          ocrDone: false,
          ocrConfidence: 76,
          wordCount: 50,
          width: 595,
          height: 842,
          watermarkRegions: [],
        },
      ],
    },
    {
      id: 'doc_bio_cells',
      fileName: 'Cell_Respiration_and_Transport.pdf',
      fileSize: 368400,
      folderId: 'fld_bio_mid',
      docType: 'notes',
      subject: 'Cell Biology',
      chapter: 'Unit 2: Bioenergetics',
      topic: 'ATP Synthesis',
      pageCount: 2,
      isScanned: false,
      isSample: true,
      hasOriginalBlob: false,
      createdAt: now - 6 * day,
      pages: [
        {
          pageNum: 1,
          originalText:
            'Cellular Respiration: Glycolysis takes place in the cytosol and converts one glucose molecule into two pyruvate molecules, producing a net gain of 2 ATP and 2 NADH. The electron transport chain resides on the inner mitochondrial membrane, pumping protons (H+) into the intermembrane space to drive ATP synthase via chemiosmosis.',
          text:
            'Cellular Respiration: Glycolysis takes place in the cytosol and converts one glucose molecule into two pyruvate molecules, producing a net gain of 2 ATP and 2 NADH. The electron transport chain resides on the inner mitochondrial membrane, pumping protons (H+) into the intermembrane space to drive ATP synthase via chemiosmosis.',
          corrected: false,
          isScanned: false,
          ocrDone: false,
          ocrConfidence: null,
          wordCount: 51,
          width: 612,
          height: 792,
          watermarkRegions: [],
        },
        {
          pageNum: 2,
          originalText:
            'Membrane Transport: Facilitated diffusion uses channel or carrier proteins to move solutes down their concentration gradient without ATP hydrolysis. Primary active transport directly consumes ATP; the Na+/K+ ATPase pumps 3 sodium ions (Na+) out of the cell and 2 potassium ions (K+) into the cell per ATP hydrolyzed, maintaining the resting membrane potential.',
          text:
            'Membrane Transport: Facilitated diffusion uses channel or carrier proteins to move solutes down their concentration gradient without ATP hydrolysis. Primary active transport directly consumes ATP; the Na+/K+ ATPase pumps 3 sodium ions (Na+) out of the cell and 2 potassium ions (K+) into the cell per ATP hydrolyzed, maintaining the resting membrane potential.',
          corrected: false,
          isScanned: false,
          ocrDone: false,
          ocrConfidence: null,
          wordCount: 55,
          width: 612,
          height: 792,
          watermarkRegions: [],
        },
      ],
    },
  ];

  const questions = [
    {
      id: 'q_1',
      text: 'Which two properties must an optimization problem satisfy for Dynamic Programming to be applicable?',
      choices: [
        'Greedy choice property and matroid structure',
        'Optimal substructure and overlapping subproblems',
        'Negative edge weights and acyclic topology',
        'Constant space usage and linear recursion',
      ],
      correctIndex: 1,
      solution: 'DP stores answers to repeated subproblems and builds the global optimum from optimal sub-solutions (optimal substructure + overlapping subproblems).',
      topic: 'Dynamic Programming',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'foundation',
      difficultyReason: 'Direct recall of the two defining properties of Dynamic Programming.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 1,
      sourceExcerpt: 'optimal substructure and overlapping subproblems',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 10 * day,
    },
    {
      id: 'q_2',
      text: 'When optimizing the 0/1 Knapsack DP table from 2D O(nW) space down to 1D O(W) space, why must capacity c be iterated backwards?',
      choices: [
        'To reduce time complexity from O(nW) to O(n log W)',
        'So each item is only considered once instead of multiple times (preventing unbounded knapsack)',
        'Because JavaScript arrays allocate memory from the end',
        'To handle fractional item weights accurately',
      ],
      correctIndex: 1,
      solution: 'Iterating backwards ensures dp[c - w[i]] still holds values from the previous row (i - 1), guaranteeing every item is used at most once.',
      topic: 'Dynamic Programming',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'intermediate',
      difficultyReason: 'Requires understanding how state transitions depend on previous-row values.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 2,
      sourceExcerpt: 'Space can be optimized to O(W) by iterating capacity c backwards.',
      origin: 'ai',
      verified: false,
      aiGeneratedAnswer: true,
      createdAt: now - 9 * day,
    },
    {
      id: 'q_3',
      text: 'What is the time complexity of the 0/1 Knapsack DP formulation with n items and capacity W, and why is it called pseudo-polynomial?',
      choices: [
        'O(nW) — polynomial in the numeric value of W, but exponential in the bit-length of W',
        'O(2^n) — always exponential in the number of items n',
        'O(n log W) — logarithmic in capacity W',
        'O(n + W) — strictly linear in input size',
      ],
      correctIndex: 0,
      solution: 'W takes log2(W) bits to represent in binary, so O(nW) grows exponentially with the binary input size of W.',
      topic: 'Dynamic Programming',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'advanced',
      difficultyReason: 'Requires multi-step complexity analysis connecting numeric magnitude to bit-length representation.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 2,
      sourceExcerpt: 'Time complexity is O(nW) (pseudo-polynomial).',
      origin: 'ai',
      verified: false,
      aiGeneratedAnswer: true,
      createdAt: now - 9 * day,
    },
    {
      id: 'q_4',
      text: 'Which shortest-path algorithm can detect negative-weight cycles by performing one additional relaxation pass over all edges?',
      choices: [
        "Dijkstra's algorithm",
        'Bellman-Ford algorithm',
        'Prim’s algorithm',
        'Breadth-First Search',
      ],
      correctIndex: 1,
      solution: 'Bellman-Ford relaxes all E edges V - 1 times; if any distance still decreases on the V-th pass, a reachable negative-weight cycle exists.',
      topic: 'Graph Shortest Paths',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'foundation',
      difficultyReason: 'Direct identification of the algorithm property described in the source.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 3,
      sourceExcerpt: 'detects negative-weight cycles on a V-th pass if any distance can still be reduced.',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 8 * day,
    },
    {
      id: 'q_5',
      text: 'Why can Dijkstra’s greedy algorithm fail when a graph contains negative edge weights?',
      choices: [
        'Its min-priority queue overflows on negative keys',
        'Once a vertex is popped and finalized, a later path through a negative edge could still lower its distance',
        'It executes V - 1 relaxation passes instead of V passes',
        'Binary heaps cannot store negative integers',
      ],
      correctIndex: 1,
      solution: 'Dijkstra assumes extracted vertices already have their final shortest distance, which breaks if a negative edge decreases a distance later.',
      topic: 'Graph Shortest Paths',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'intermediate',
      difficultyReason: 'Applies the greedy invariant to evaluate failure conditions.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 3,
      sourceExcerpt: 'Dijkstra uses a greedy min-priority queue and requires non-negative edge weights',
      origin: 'ai',
      verified: false,
      aiGeneratedAnswer: true,
      createdAt: now - 7 * day,
    },
    {
      id: 'q_6',
      text: 'A dense graph has V = 500 vertices and E = 200,000 non-negative edges. Compare Dijkstra (binary heap) vs Bellman-Ford runtime order.',
      choices: [
        'Bellman-Ford O(VE) ≈ 10^8 beats Dijkstra O((V+E) log V) ≈ 1.8×10^6',
        'Dijkstra O((V+E) log V) is significantly faster than Bellman-Ford O(VE)',
        'Both run in identical O(V^2) time',
        'Bellman-Ford cannot run on non-negative edges',
      ],
      correctIndex: 1,
      solution: '', // Intentionally blank so user can test "Request Local AI Solution" immediately!
      topic: 'Graph Shortest Paths',
      subject: 'Algorithms',
      folderId: 'fld_gate_cs',
      difficulty: 'advanced',
      difficultyReason: 'Multi-step asymptotic substitution and comparison on concrete graph dimensions.',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 3,
      sourceExcerpt: 'with a binary heap it runs in O((V + E) log V). Bellman-Ford relaxes all E edges V - 1 times in O(VE) time',
      origin: 'pdf',
      verified: false,
      aiGeneratedAnswer: false,
      createdAt: now - 7 * day,
    },
    {
      id: 'q_7',
      text: 'Which CPU scheduling algorithm achieves the minimum average waiting time among scheduling policies?',
      choices: [
        'First-Come First-Served (FCFS)',
        'Round Robin with large quantum',
        'Shortest Remaining Time First (SRTF)',
        'Static Priority without preemption',
      ],
      correctIndex: 2,
      solution: 'SRTF is the preemptive variant of SJF and provably minimizes average waiting time, though long jobs may suffer starvation.',
      topic: 'CPU Scheduling',
      subject: 'Operating Systems',
      folderId: 'fld_gate_cs',
      difficulty: 'foundation',
      difficultyReason: 'Recall of scheduling optimality from lecture notes.',
      sourceDocId: 'doc_os_scan',
      sourceDocName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      sourcePage: 1,
      sourceExcerpt: 'Shortest Remaining Time First (SRTF) is the preemptive version of SJF and achieves minimum average waiting time',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 6 * day,
    },
    {
      id: 'q_8',
      text: 'Which condition is NOT one of the four Coffman conditions required for a deadlock?',
      choices: [
        'Mutual Exclusion',
        'Hold and Wait',
        'Starvation',
        'Circular Wait',
      ],
      correctIndex: 2,
      solution: 'The four Coffman conditions are Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait. Starvation is a separate liveness problem.',
      topic: 'Deadlocks',
      subject: 'Operating Systems',
      folderId: 'fld_gate_cs',
      difficulty: 'foundation',
      difficultyReason: 'Recognize the exact four Coffman conditions.',
      sourceDocId: 'doc_os_scan',
      sourceDocName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      sourcePage: 2,
      sourceExcerpt: '(1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, and (4) Circular Wait.',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 5 * day,
    },
    {
      id: 'q_9',
      text: 'How does Banker’s algorithm prevent entering a deadlocked state before allocating resources?',
      choices: [
        'By preempting all currently held locks every 10 ms',
        'By verifying whether granting the request leaves the system in a safe state',
        'By eliminating mutual exclusion on shared memory',
        'By sorting all PIDs in descending priority',
      ],
      correctIndex: 1,
      solution: 'Banker’s algorithm simulates allocation and checks if at least one safe completion sequence exists for all processes.',
      topic: 'Deadlocks',
      subject: 'Operating Systems',
      folderId: 'fld_gate_cs',
      difficulty: 'intermediate',
      difficultyReason: 'Applies deadlock avoidance concept to Banker’s algorithm behavior.',
      sourceDocId: 'doc_os_scan',
      sourceDocName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      sourcePage: 2,
      sourceExcerpt: "Banker's algorithm performs deadlock avoidance by checking whether granting a resource request keeps the system in a safe state.",
      origin: 'ai',
      verified: false,
      aiGeneratedAnswer: true,
      createdAt: now - 4 * day,
    },
    {
      id: 'q_10',
      text: 'Where does glycolysis take place, and what is its net energy carrier yield per glucose molecule?',
      choices: [
        'Mitochondrial matrix; 34 ATP and 2 FADH2',
        'Cytosol; net 2 ATP and 2 NADH',
        'Intermembrane space; 4 ATP and 2 CO2',
        'Chloroplast stroma; 2 ATP and 2 O2',
      ],
      correctIndex: 1,
      solution: 'Glycolysis operates in the cytosol and converts one glucose into two pyruvate molecules with a net yield of 2 ATP and 2 NADH.',
      topic: 'ATP Synthesis',
      subject: 'Cell Biology',
      folderId: 'fld_bio_mid',
      difficulty: 'foundation',
      difficultyReason: 'Core factual recall of glycolysis location and output.',
      sourceDocId: 'doc_bio_cells',
      sourceDocName: 'Cell_Respiration_and_Transport.pdf',
      sourcePage: 1,
      sourceExcerpt: 'Glycolysis takes place in the cytosol and converts one glucose molecule into two pyruvate molecules, producing a net gain of 2 ATP and 2 NADH.',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 5 * day,
    },
    {
      id: 'q_11',
      text: 'For every single ATP hydrolyzed by the Na⁺/K⁺ ATPase pump, what ions are transported across the membrane?',
      choices: [
        '3 Na⁺ pumped out and 2 K⁺ pumped into the cell',
        '2 Na⁺ pumped into the cell and 3 K⁺ pumped out',
        '1 Na⁺ out and 1 K⁺ in passively',
        '3 K⁺ pumped out and 2 H⁺ pumped in',
      ],
      correctIndex: 0,
      solution: 'This unequal 3:2 electrogenic export helps maintain the negative resting membrane potential.',
      topic: 'Membrane Transport',
      subject: 'Cell Biology',
      folderId: 'fld_bio_mid',
      difficulty: 'intermediate',
      difficultyReason: 'Connects ion stoichiometry to resting membrane potential.',
      sourceDocId: 'doc_bio_cells',
      sourceDocName: 'Cell_Respiration_and_Transport.pdf',
      sourcePage: 2,
      sourceExcerpt: 'pumps 3 sodium ions (Na+) out of the cell and 2 potassium ions (K+) into the cell per ATP hydrolyzed',
      origin: 'pdf',
      verified: true,
      aiGeneratedAnswer: false,
      createdAt: now - 3 * day,
    },
  ];

  const flashcards = [
    {
      id: 'fc_1',
      front: 'What are the two core properties required for Dynamic Programming?',
      back: 'Optimal substructure and overlapping subproblems.',
      subject: 'Algorithms',
      topic: 'Dynamic Programming',
      folderId: 'fld_gate_cs',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 1,
      unverified: false,
      reviews: 3,
      lastResult: 'got_it',
      lastReviewedAt: now - 1 * day,
      createdAt: now - 10 * day,
    },
    {
      id: 'fc_2',
      front: 'Time & space complexity of 0/1 Knapsack DP (optimized)?',
      back: 'Time: O(nW) (pseudo-polynomial).\nSpace: O(W) by iterating capacity c backwards.',
      subject: 'Algorithms',
      topic: 'Dynamic Programming',
      folderId: 'fld_gate_cs',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 2,
      unverified: false,
      reviews: 2,
      lastResult: 'again',
      lastReviewedAt: now - 2 * day,
      createdAt: now - 9 * day,
    },
    {
      id: 'fc_3',
      front: 'When should you pick Bellman-Ford over Dijkstra?',
      back: 'When edge weights can be negative, or when you need to detect negative-weight cycles (on the V-th pass).',
      subject: 'Algorithms',
      topic: 'Graph Shortest Paths',
      folderId: 'fld_gate_cs',
      sourceDocId: 'doc_algo_notes',
      sourceDocName: 'Algorithms_DP_and_Graphs.pdf',
      sourcePage: 3,
      unverified: true,
      reviews: 1,
      lastResult: 'again',
      lastReviewedAt: now - 1 * day,
      createdAt: now - 8 * day,
    },
    {
      id: 'fc_4',
      front: 'List all four Coffman conditions for deadlock.',
      back: '1. Mutual Exclusion\n2. Hold and Wait\n3. No Preemption\n4. Circular Wait',
      subject: 'Operating Systems',
      topic: 'Deadlocks',
      folderId: 'fld_gate_cs',
      sourceDocId: 'doc_os_scan',
      sourceDocName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      sourcePage: 2,
      unverified: false,
      reviews: 4,
      lastResult: 'got_it',
      lastReviewedAt: now - 1 * day,
      createdAt: now - 7 * day,
    },
    {
      id: 'fc_5',
      front: 'What is the convoy effect in CPU scheduling?',
      back: 'In non-preemptive FCFS, short processes get stuck waiting behind one long CPU-bound process.',
      subject: 'Operating Systems',
      topic: 'CPU Scheduling',
      folderId: 'fld_gate_cs',
      sourceDocId: 'doc_os_scan',
      sourceDocName: 'OS_Scheduling_Deadlocks_Scan.pdf',
      sourcePage: 1,
      unverified: true,
      reviews: 1,
      lastResult: 'got_it',
      lastReviewedAt: now - 3 * day,
      createdAt: now - 6 * day,
    },
    {
      id: 'fc_6',
      front: 'How does ATP synthase generate ATP during cellular respiration?',
      back: 'By using the proton (H⁺) gradient pumped into the intermembrane space via chemiosmosis.',
      subject: 'Cell Biology',
      topic: 'ATP Synthesis',
      folderId: 'fld_bio_mid',
      sourceDocId: 'doc_bio_cells',
      sourceDocName: 'Cell_Respiration_and_Transport.pdf',
      sourcePage: 1,
      unverified: false,
      reviews: 2,
      lastResult: 'got_it',
      lastReviewedAt: now - 2 * day,
      createdAt: now - 5 * day,
    },
  ];

  const notes = [
    {
      id: 'note_dp_concise',
      folderId: 'fld_gate_cs',
      docIds: ['doc_algo_notes'],
      type: 'concise',
      title: 'Concise Notes — Dynamic Programming & Shortest Paths',
      subject: 'Algorithms',
      topic: 'Dynamic Programming',
      unverified: true,
      model: 'Sample Seed',
      sourceRefs: [
        { docName: 'Algorithms_DP_and_Graphs.pdf', page: 1 },
        { docName: 'Algorithms_DP_and_Graphs.pdf', page: 2 },
        { docName: 'Algorithms_DP_and_Graphs.pdf', page: 3 },
      ],
      content: `## Dynamic Programming Essentials\n\n- Requires **optimal substructure** + **overlapping subproblems** *(Algorithms_DP_and_Graphs.pdf, p. 1)*.\n- **Top-down**: Recursion + memoization.\n- **Bottom-up**: Iterative table filling.\n\n## 0/1 Knapsack\n\n\`\`\`\ndp[i][c] = max(dp[i-1][c], v[i] + dp[i-1][c - w[i]])\n\`\`\`\n\n- Time: \`O(nW)\` (pseudo-polynomial) *(p. 2)*.\n- Space: \`O(W)\` if iterating \`c\` backwards.\n\n## Shortest Paths\n\n| Algorithm | Weights | Time | Negative Cycle Check |\n|---|---|---|---|\n| Dijkstra (bin heap) | Non-negative | \`O((V+E) log V)\` | No |\n| Bellman-Ford | Any | \`O(VE)\` | Yes (V-th pass) |`,
      createdAt: now - 9 * day,
    },
    {
      id: 'note_os_concepts',
      folderId: 'fld_gate_cs',
      docIds: ['doc_os_scan'],
      type: 'concepts',
      title: 'Important Concepts — Scheduling & Deadlocks',
      subject: 'Operating Systems',
      topic: 'Deadlocks',
      unverified: false,
      model: 'Manual / Sample',
      sourceRefs: [
        { docName: 'OS_Scheduling_Deadlocks_Scan.pdf', page: 1 },
        { docName: 'OS_Scheduling_Deadlocks_Scan.pdf', page: 2 },
      ],
      content: `## Key Takeaways\n\n1. **FCFS**: Non-preemptive; vulnerable to convoy effect.\n2. **SRTF**: Optimal average waiting time, but can starve long jobs.\n3. **Round Robin**: Fixed quantum \`q\` balances responsiveness.\n4. **Coffman Conditions**: All four must hold simultaneously — break *any one* to prevent deadlock.\n5. **Banker's Algorithm**: Avoidance via safe-state simulation *(p. 2)*.`,
      createdAt: now - 6 * day,
    },
    {
      id: 'note_bio_detailed',
      folderId: 'fld_bio_mid',
      docIds: ['doc_bio_cells'],
      type: 'detailed',
      title: 'Detailed Notes — Bioenergetics & Membrane Transport',
      subject: 'Cell Biology',
      topic: 'ATP Synthesis',
      unverified: true,
      model: 'Sample Seed',
      sourceRefs: [
        { docName: 'Cell_Respiration_and_Transport.pdf', page: 1 },
        { docName: 'Cell_Respiration_and_Transport.pdf', page: 2 },
      ],
      content: `## Cellular Respiration\n\nGlycolysis takes place in the **cytosol** and breaks one glucose into two pyruvate molecules, producing **2 net ATP** and **2 NADH** *(p. 1)*. Inside mitochondria, the electron transport chain builds a proton (\`H+\`) gradient across the inner membrane to power **ATP synthase** by chemiosmosis.\n\n## Membrane Transport Comparison\n\n> Facilitated diffusion requires membrane proteins but **no ATP**, whereas primary active transport directly hydrolyzes ATP.\n\n- **Na⁺/K⁺ ATPase**: Exports **3 Na⁺** and imports **2 K⁺** per ATP consumed, preserving resting membrane potential *(p. 2)*.`,
      createdAt: now - 4 * day,
    },
  ];

  const attempts = [
    {
      id: 'att_1',
      mode: 'practice',
      title: 'DP & Graphs Practice Drill',
      folderId: 'fld_gate_cs',
      topic: 'Dynamic Programming',
      questionIds: ['q_1', 'q_2', 'q_3', 'q_4', 'q_5'],
      answers: { q_1: 1, q_2: 1, q_3: 1, q_4: 1, q_5: 0 },
      correctCount: 3,
      totalCount: 5,
      accuracy: 60,
      durationSec: 215,
      completedAt: now - 5 * day,
    },
    {
      id: 'att_2',
      mode: 'practice',
      title: 'Operating Systems Quick Check',
      folderId: 'fld_gate_cs',
      topic: 'Deadlocks',
      questionIds: ['q_7', 'q_8', 'q_9'],
      answers: { q_7: 2, q_8: 2, q_9: 0 },
      correctCount: 2,
      totalCount: 3,
      accuracy: 67,
      durationSec: 132,
      completedAt: now - 3 * day,
    },
    {
      id: 'att_3',
      mode: 'mock',
      title: 'GATE + Bio Mixed Mock',
      folderId: 'fld_gate_cs',
      topic: 'Mixed',
      questionIds: ['q_1', 'q_4', 'q_7', 'q_8', 'q_10', 'q_11'],
      answers: { q_1: 1, q_4: 1, q_7: 2, q_8: 2, q_10: 1, q_11: 0 },
      correctCount: 5,
      totalCount: 6,
      accuracy: 83,
      durationSec: 298,
      completedAt: now - 1 * day,
    },
  ];

  const reviews = [
    { id: 'rev_1', cardId: 'fc_1', result: 'got_it', subject: 'Algorithms', topic: 'Dynamic Programming', reviewedAt: now - 1 * day },
    { id: 'rev_2', cardId: 'fc_2', result: 'again', subject: 'Algorithms', topic: 'Dynamic Programming', reviewedAt: now - 2 * day },
    { id: 'rev_3', cardId: 'fc_3', result: 'again', subject: 'Algorithms', topic: 'Graph Shortest Paths', reviewedAt: now - 1 * day },
    { id: 'rev_4', cardId: 'fc_4', result: 'got_it', subject: 'Operating Systems', topic: 'Deadlocks', reviewedAt: now - 1 * day },
    { id: 'rev_5', cardId: 'fc_5', result: 'got_it', subject: 'Operating Systems', topic: 'CPU Scheduling', reviewedAt: now - 3 * day },
    { id: 'rev_6', cardId: 'fc_6', result: 'got_it', subject: 'Cell Biology', topic: 'ATP Synthesis', reviewedAt: now - 2 * day },
  ];

  return { folders, documents, questions, flashcards, notes, attempts, reviews };
}

export async function seedIfEmpty() {
  const seeded = await db.getSetting('seeded_v1', false);
  const existingDocs = await db.getAll('documents');
  if (!seeded && existingDocs.length === 0) {
    await loadSampleData();
    await db.setSetting('seeded_v1', true);
    await db.setSetting('migrated_folders_v2', true);
    return true;
  }
  await migrateFoldersV2();
  return false;
}

async function migrateFoldersV2() {
  const done = await db.getSetting('migrated_folders_v2', false);
  if (done) return;
  const [folders, docs] = await Promise.all([db.getAll('folders'), db.getAll('documents')]);
  const sample = buildSampleDataset();
  const hasGate = folders.some((f) => f.id === 'fld_gate_cs');

  for (const f of folders) {
    let changed = false;
    if (f.parentId === undefined) { f.parentId = ''; changed = true; }
    if (!f.icon) {
      f.icon = f.id === 'fld_gate_cs' ? 'cpu' : f.id === 'fld_bio_mid' ? 'atom' : 'folder';
      changed = true;
    }
    if (changed) await db.put('folders', f);
  }
  if (hasGate) {
    for (const sub of sample.folders.filter((x) => x.parentId === 'fld_gate_cs')) {
      if (!folders.some((f) => f.id === sub.id)) await db.put('folders', sub);
    }
  }
  for (const d of docs) {
    let changed = false;
    if (!d.docType) {
      d.docType = d.id === 'doc_os_scan' ? 'questions' : 'notes';
      changed = true;
    }
    if (hasGate && d.id === 'doc_algo_notes' && d.folderId === 'fld_gate_cs') {
      d.folderId = 'fld_gate_algo';
      changed = true;
    }
    if (hasGate && d.id === 'doc_os_scan' && d.folderId === 'fld_gate_cs') {
      d.folderId = 'fld_gate_os';
      changed = true;
    }
    if (changed) await db.put('documents', d);
  }
  await db.setSetting('migrated_folders_v2', true);
}

export async function loadSampleData() {
  const data = buildSampleDataset();
  for (const f of data.folders) await db.put('folders', f);
  for (const d of data.documents) await db.put('documents', d);
  for (const q of data.questions) await db.put('questions', q);
  for (const c of data.flashcards) await db.put('flashcards', c);
  for (const n of data.notes) await db.put('notes', n);
  for (const a of data.attempts) await db.put('attempts', a);
  for (const r of data.reviews) await db.put('reviews', r);
  await db.setSetting('seeded_v1', true);
}

/* ==========================================================================
   PDF Processing & Page Rendering Pipeline
   ========================================================================== */
/* ==========================================================================
   Native Gzip Text Compression (.txt.gz) — saves massive IndexedDB space
   ========================================================================== */
export async function compressTextToGzip(text) {
  const rawBytes = new TextEncoder().encode(String(text || ''));
  if (typeof CompressionStream === 'function') {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return {
      blob: new Blob([buf], { type: 'application/gzip' }),
      rawBytes: rawBytes.byteLength,
      compressedBytes: buf.byteLength,
      codec: 'gzip',
    };
  }
  return {
    blob: new Blob([rawBytes], { type: 'text/plain;charset=utf-8' }),
    rawBytes: rawBytes.byteLength,
    compressedBytes: rawBytes.byteLength,
    codec: 'plain',
  };
}

export async function decompressGzipToText(blob, codec = 'gzip') {
  if (!blob) return '';
  if (codec === 'gzip' && typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('gzip');
    const stream = blob.stream().pipeThrough(ds);
    return await new Response(stream).text();
  }
  return await blob.text();
}

export function buildCombinedDocumentText(doc) {
  return (doc.pages || [])
    .map((p) => `=== ${doc.fileName} | Page ${p.pageNum} ===\n${(p.text || '').trim()}`)
    .join('\n\n');
}

/* ==========================================================================
   PDF Bookmark (Outline) Scanner — turns PDF bookmarks into Topic Sections!
   ========================================================================== */
export async function extractPdfBookmarks(pdfDoc, pageCount = 0) {
  try {
    const outline = await pdfDoc.getOutline();
    if (!Array.isArray(outline) || !outline.length) return [];

    const total = pageCount || pdfDoc.numPages || 1;
    const flat = [];

    const walk = async (items, level = 0) => {
      for (const item of items) {
        const title = String(item?.title || '').replace(/\s+/g, ' ').trim();
        let pageNum = null;
        try {
          let dest = item.dest;
          if (typeof dest === 'string') dest = await pdfDoc.getDestination(dest);
          if (Array.isArray(dest) && dest[0]) {
            const idx = await pdfDoc.getPageIndex(dest[0]);
            if (Number.isFinite(idx) && idx >= 0) pageNum = idx + 1;
          }
        } catch {
          pageNum = null;
        }
        if (title && title.length >= 2 && title.length <= 180 && pageNum) {
          flat.push({ title, pageNum, level });
        }
        if (Array.isArray(item.items) && item.items.length) {
          await walk(item.items, level + 1);
        }
      }
    };

    await walk(outline, 0);
    flat.sort((a, b) => a.pageNum - b.pageNum || a.level - b.level);

    // Deduplicate identical (title, pageNum) entries and compute exact page ranges
    const seen = new Set();
    const cleaned = [];
    for (const bm of flat) {
      const k = `${bm.title.toLowerCase()}@${bm.pageNum}`;
      if (seen.has(k)) continue;
      seen.add(k);
      cleaned.push(bm);
    }
    for (let i = 0; i < cleaned.length; i++) {
      const next = cleaned.slice(i + 1).find((x) => x.pageNum > cleaned[i].pageNum);
      cleaned[i].endPage = next ? next.pageNum - 1 : total;
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function matchPageToBookmark(pageNum, bookmarks = []) {
  if (!Array.isArray(bookmarks) || !bookmarks.length) return null;
  // Prefer deepest/most specific bookmark with a real page range covering pageNum
  const hits = bookmarks.filter(
    (b) => b.hasExplicitPage !== false && pageNum >= b.pageNum && pageNum <= (b.endPage || b.pageNum)
  );
  if (!hits.length) return null;
  hits.sort((a, b) => (b.level || 0) - (a.level || 0) || b.pageNum - a.pageNum);
  return hits[0];
}

/* ==========================================================================
   Printed TOC & "Set N" Section Scanner (catches page-8 Contents/Sets tables!)
   Works even when the PDF has NO internal binary bookmarks (getOutline() == []).
   ========================================================================== */
export function extractPrintedSetsAndToc(doc) {
  const pages = Array.isArray(doc?.pages) ? doc.pages : [];
  if (!pages.length) return [];

  const totalPages = doc.pageCount || pages.length;
  const setLineRe = /^\s*(?:((?:practice|mock|model|topic|revision|concept)?\s*set|unit|chapter|module|section|part|topic)\s*[-.#]?\s*([0-9]{1,3}|[IVXLCM]{1,5}|[A-Z]))(?:\s*[:\-–—.|]\s*|\s+)([A-Za-z][^\n]{1,90})$/i;
  const cleanTrailingPage = (raw) => {
    const s = String(raw || '').replace(/\.{2,}\s*/g, ' ').trim();
    // Match trailing page range like "12-20", "(pp. 12–20)", "p. 12", or bare "12"
    const m = s.match(/(?:\(?(?:pp?\.?\s*)?(\d{1,4})(?:\s*[-–—to]+\s*(\d{1,4}))?\)?)\s*$/i);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : null;
      const title = s.slice(0, m.index).replace(/[:\-–—.,\s]+$/, '').trim();
      if (title.length >= 2 && start >= 1 && start <= totalPages + 20) {
        return { title, startPage: start, endPage: end };
      }
    }
    return { title: s.replace(/[:\-–—.,\s]+$/, '').trim(), startPage: null, endPage: null };
  };

  // Pass 1: Detect any printed TOC / Index / Sets page (e.g. page 8 listing 3+ Sets/Units!)
  const tocEntries = [];
  let tocPdfPage = 0;

  for (const pg of pages) {
    const text = String(pg.text || '');
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const hits = [];

    for (const line of lines) {
      const m = line.match(setLineRe);
      if (!m) continue;
      const kind = m[1].replace(/\s+/g, ' ').trim();
      const num = m[2].trim();
      const parsed = cleanTrailingPage(m[3]);
      if (!parsed.title || parsed.title.length < 2) continue;
      // Ignore lines that look like full MCQ stems ending in '?'
      if (parsed.title.endsWith('?') || parsed.title.length > 160) continue;
      const label = line.replace(/\.{2,}\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/, '').replace(/\s+(?:\(?(?:pp?\.?\s*)?\d{1,4}(?:\s*[-–—to]+\s*\d{1,4})?\)?)\s*$/i, '').trim() || `${kind} ${num}: ${parsed.title}`;
      hits.push({ title: label, rawTitle: parsed.title, setKind: kind.toLowerCase(), printedStart: parsed.startPage, printedEnd: parsed.endPage, foundOnPage: pg.pageNum });
    }

    const isExplicitToc = /(?:table\s+of\s+contents|contents|index|list\s+of\s+sets|topic[\s\-]*wise\s+(?:sets?|sections?|index|distribution))/i.test(text);
    if (hits.length >= 3 || (isExplicitToc && hits.length >= 2)) {
      if (!tocPdfPage) tocPdfPage = pg.pageNum;
      tocEntries.push(...hits);
    }
  }

  // Compute smart page offset if TOC prints relative page numbers (e.g., Set 1 -> p.1 on PDF page 9 after TOC on p.8)
  if (tocEntries.length) {
    const withPages = tocEntries.filter((e) => Number.isFinite(e.printedStart));
    let offset = 0;
    if (withPages.length && withPages[0].printedStart < tocPdfPage) {
      offset = tocPdfPage; // Printed page 1 starts immediately after TOC page (e.g. page 8 -> PDF page 9)
    }

    const normalized = [];
    const seen = new Set();
    for (const e of withPages.length ? tocEntries : tocEntries) {
      const key = e.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const startPage = e.printedStart ? Math.min(totalPages, Math.max(1, e.printedStart + offset)) : null;
      const endPage = e.printedEnd ? Math.min(totalPages, Math.max(startPage || 1, e.printedEnd + offset)) : null;
      normalized.push({
        title: e.title,
        rawTitle: e.rawTitle,
        pageNum: startPage || e.foundOnPage,
        endPage,
        level: 0,
        source: 'toc-set',
        tocPage: e.foundOnPage,
        hasExplicitPage: !!startPage,
      });
    }

    // Fill missing endPages for entries that have page numbers
    const paged = normalized.filter((n) => n.hasExplicitPage).sort((a, b) => a.pageNum - b.pageNum);
    for (let i = 0; i < paged.length; i++) {
      if (!paged[i].endPage) {
        const next = paged[i + 1];
        paged[i].endPage = next && next.pageNum > paged[i].pageNum ? next.pageNum - 1 : totalPages;
      }
    }
    if (normalized.length >= 2) return normalized;
  }

  // Pass 2: Scan in-body page headers (e.g. PDF page 15 starts with "SET 2: Operating Systems")
  const bodySets = [];
  const seenBody = new Set();
  for (const pg of pages) {
    const topLines = String(pg.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8);
    for (const line of topLines) {
      const m = line.match(setLineRe);
      if (!m) continue;
      const parsed = cleanTrailingPage(m[3]);
      if (!parsed.title || parsed.title.endsWith('?') || parsed.title.split(/\s+/).length > 9) continue;
      const label = `${m[1].replace(/\b\w/g, (c) => c.toUpperCase())} ${m[2]}: ${parsed.title}`;
      const k = label.toLowerCase();
      if (seenBody.has(k)) continue;
      seenBody.add(k);
      bodySets.push({ title: label, rawTitle: parsed.title, pageNum: pg.pageNum, endPage: null, level: 0, source: 'toc-set', hasExplicitPage: true });
    }
  }
  for (let i = 0; i < bodySets.length; i++) {
    const next = bodySets[i + 1];
    bodySets[i].endPage = next && next.pageNum > bodySets[i].pageNum ? next.pageNum - 1 : totalPages;
  }
  return bodySets;
}

/* Reads pages 1..12 with studydesk-qwen to extract printed Bookmarks / Sets / TOC / Chapters + offset */
export async function extractFrontPagesTocWithAI(doc, maxPages = 12) {
  const pages = Array.isArray(doc?.pages) ? doc.pages.slice(0, maxPages) : [];
  if (!pages.length || !(await hasOllamaModelReady())) return [];

  const totalPages = doc.pageCount || doc.pages.length || 1;
  // Compact front-matter digest prioritizing pages with Contents / Sets / Units / numbers
  const digestParts = [];
  let used = 0;
  for (const pg of pages) {
    const txt = String(pg.text || '').trim();
    if (!txt) continue;
    const priority = /(?:contents|index|set\s*\d|chapter|unit|module|section|topic)/i.test(txt);
    const slice = txt.slice(0, priority ? 1400 : 420);
    const chunk = `[PDF Page ${pg.pageNum}]\n${slice}\n\n`;
    if (used + chunk.length > 7500) break;
    digestParts.push(chunk);
    used += chunk.length;
  }
  if (!digestParts.length) return [];

  try {
    const res = await callOllamaChat([
      {
        role: 'user',
        content: `Read these first ${pages.length} pages of "${doc.fileName}" (${totalPages} total pages). Extract EVERY printed Bookmark, Table of Contents entry, Set (e.g. "Set 1", "Practice Set 2"), Chapter, Unit, or Topic-wise Section with its printed starting page number if shown.\nReturn ONLY JSON: {"tocPage":8,"sections":[{"title":"Set 1: Topic Name","printedPage":1}]}\n\n${digestParts.join('')}`,
      },
    ], { formatJson: true, temperature: 0.1, numCtx: 4096 });

    const parsed = extractJsonFromText(res.text);
    const rawSections = Array.isArray(parsed?.sections) ? parsed.sections : [];
    if (!rawSections.length) return [];

    const tocPage = Number(parsed?.tocPage) || 0;
    const valid = rawSections
      .map((s) => ({
        title: String(s?.title || '').replace(/\s+/g, ' ').trim(),
        printedPage: s?.printedPage != null && Number.isFinite(Number(s.printedPage)) ? Number(s.printedPage) : null,
      }))
      .filter((s) => s.title.length >= 2 && s.title.length <= 100);

    if (!valid.length) return [];

    // Compute relative offset if printed page numbers start below the TOC page (e.g. Set 1 -> p.1 after p.8 TOC)
    const firstNum = valid.find((x) => x.printedPage !== null)?.printedPage ?? null;
    const offset = tocPage > 0 && firstNum !== null && firstNum < tocPage ? tocPage : 0;

    const out = valid.map((s) => ({
      title: s.title,
      pageNum: s.printedPage !== null ? Math.min(totalPages, Math.max(1, s.printedPage + offset)) : (tocPage || 1),
      endPage: null,
      level: 0,
      source: 'ai-toc',
      tocPage: tocPage || null,
      hasExplicitPage: s.printedPage !== null,
    }));

    const paged = out.filter((x) => x.hasExplicitPage).sort((a, b) => a.pageNum - b.pageNum);
    for (let i = 0; i < paged.length; i++) {
      const next = paged[i + 1];
      paged[i].endPage = next && next.pageNum > paged[i].pageNum ? next.pageNum - 1 : totalPages;
    }
    return out;
  } catch {
    return [];
  }
}

export async function discoverTopicsWithAI(doc, bookmarks = [], maxTopics = 10) {
  if (Array.isArray(bookmarks) && bookmarks.length) {
    return bookmarks.slice(0, 24).map((b) => b.title);
  }
  const printedSets = extractPrintedSetsAndToc(doc);
  if (printedSets.length) {
    return printedSets.slice(0, 24).map((s) => s.title);
  }
  if (await hasOllamaModelReady()) {
    try {
      const context = buildContextFromDocs([doc], 7000);
      const res = await callOllamaChat([
        { role: 'system', content: 'Return ONLY valid JSON: {"topics":["Topic 1","Topic 2",...]} listing clean, distinct chapter/topic names present in the text.' },
        { role: 'user', content: `Extract up to ${maxTopics} concise study topic section names from this PDF:\n\n${context}` },
      ], { formatJson: true, temperature: 0.2 });
      const parsed = extractJsonFromText(res.text);
      const list = Array.isArray(parsed?.topics) ? parsed.topics.map((t) => String(t).trim()).filter(Boolean) : [];
      if (list.length) return list.slice(0, maxTopics);
    } catch {
      // fall through to local heading detector
    }
  }
  return discoverTopicsFromDoc(doc, maxTopics);
}

/**
 * Re-scans all PDFs inside a folder/subfolder (bookmarks + AI + headings),
 * populates topic sections, assigns every question to the right topic,
 * classifies difficulty levels, and builds Short Notes from Notes PDFs.
 */
/* ==========================================================================
   Multi-PDF Common Section Builder
   Analyzes multiple PDFs together, deduplicates questions, classifies true
   cognitive difficulty & groups ALL questions into one common specified section.
   ========================================================================== */
export function findCommonTopicsAcrossPdfs(docs = []) {
  if (!docs.length) return [];
  const docTopics = docs.map((d) => {
    const names = [
      ...(d.bookmarks || []).map((b) => b.rawTitle || b.title),
      ...(d.detectedTopics || []),
      ...(d.topic ? [d.topic] : []),
    ].filter(Boolean);
    return new Set(names.map((n) => n.replace(/^(?:set|unit|chapter|module)\s*\d+[:\-.\s]+/i, '').trim()).filter((n) => n.length >= 3));
  });
  const freq = new Map();
  for (const s of docTopics) {
    for (const name of s) {
      const k = name.toLowerCase();
      const prev = freq.get(k);
      if (prev) prev.count++;
      else freq.set(k, { name, count: 1 });
    }
  }
  return [...freq.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 10)
    .map((x) => x.name);
}

export async function buildCommonSectionAcrossPdfs({
  docIds = [],
  sectionName = '',
  targetFolderId = '',
  createNewFolder = true,
  onProgress = null,
} = {}) {
  const emit = (stage, pct, detail = '') => { if (onProgress) onProgress({ stage, pct, detail }); };
  const [allDocs, allQs] = await Promise.all([db.getAll('documents'), db.getAll('questions')]);
  const selectedDocs = allDocs.filter((d) => docIds.includes(d.id));
  if (!selectedDocs.length) throw new Error('Select at least one PDF to analyze.');

  const cleanSection = String(sectionName || '').trim()
    || findCommonTopicsAcrossPdfs(selectedDocs)[0]
    || 'Combined Question Set';

  emit('Analyzing selected PDFs', 15, `${selectedDocs.length} PDF(s) → "${cleanSection}"`);

  // Ensure target folder exists (either new common folder or chosen existing folder)
  let folderId = targetFolderId;
  let folder = folderId ? await db.get('folders', folderId) : null;
  if (!folder && createNewFolder) {
    folderId = uid('fld');
    folder = {
      id: folderId,
      parentId: '',
      icon: 'layers',
      name: cleanSection,
      code: cleanSection.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'COMMON',
      description: `Common question section combining ${selectedDocs.length} PDF(s): ${selectedDocs.map((d) => d.fileName).join(', ')}`,
      subjects: [...new Set(selectedDocs.map((d) => d.subject || 'General'))],
      topics: [cleanSection],
      topicMeta: { [cleanSection]: { source: 'common-multi-pdf', docCount: selectedDocs.length } },
      targetDate: '',
      summary: '',
      createdAt: Date.now(),
    };
    await db.put('folders', folder);
  } else if (folder) {
    folder.topics = [...new Set([...(folder.topics || []), cleanSection])];
    folder.topicMeta = {
      ...(folder.topicMeta || {}),
      [cleanSection]: { source: 'common-multi-pdf', docCount: selectedDocs.length },
    };
    await db.put('folders', folder);
  }

  // Gather all existing questions linked to selected PDFs + extract any missing MCQs
  const docIdSet = new Set(selectedDocs.map((d) => d.id));
  const pool = allQs.filter((q) => docIdSet.has(q.sourceDocId));
  const seenKey = new Set(pool.map((q) => q.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 75)));
  let addedFromPdfs = 0;

  for (let i = 0; i < selectedDocs.length; i++) {
    const doc = selectedDocs[i];
    emit('Extracting PDF questions', 28 + (i / selectedDocs.length) * 35, doc.fileName);
    const extracted = extractQuestionsFromDoc(doc, [cleanSection]);
    for (const q of extracted) {
      const k = q.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 75);
      if (seenKey.has(k)) continue;
      seenKey.add(k);
      pool.push(q);
      addedFromPdfs++;
    }
  }

  // Clone/assign all unique questions into the common specified section with difficulty & grouping tags!
  emit('Categorizing difficulty', 78, `Tagging ${pool.length} questions as Easy / Moderate / Hard...`);
  let easy = 0, mod = 0, hard = 0;
  const savedQuestions = [];
  const existingInFolder = new Set(
    allQs.filter((q) => q.folderId === folderId && (q.topic || '').toLowerCase() === cleanSection.toLowerCase())
      .map((q) => q.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 75))
  );

  for (const srcQ of pool) {
    const k = srcQ.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 75);
    const struct = analyzeQuestionStructure(srcQ.text, srcQ.sourceExcerpt || '');
    const heur = classifyDifficultyHeuristic(`${srcQ.text} ${srcQ.solution || ''}`);
    const difficulty = ['foundation', 'intermediate', 'advanced'].includes(srcQ.difficulty)
      ? srcQ.difficulty
      : heur.difficulty;

    if (difficulty === 'foundation') easy++;
    else if (difficulty === 'advanced') hard++;
    else mod++;

    if (existingInFolder.has(k)) continue;
    existingInFolder.add(k);

    const copy = {
      ...srcQ,
      id: srcQ.folderId === folderId ? srcQ.id : uid('q'),
      folderId: folderId || srcQ.folderId || '',
      topic: cleanSection,
      originalTopic: srcQ.originalTopic || srcQ.topic || '',
      difficulty,
      difficultyReason: srcQ.difficultyReason || heur.reason,
      questionType: srcQ.questionType || struct.questionType,
      isGrouped: typeof srcQ.isGrouped === 'boolean' ? srcQ.isGrouped : struct.isGrouped,
      subQuestionCount: Number(srcQ.subQuestionCount) || struct.subQuestionCount,
      groupingKind: srcQ.groupingKind || struct.groupingKind,
      updatedAt: Date.now(),
    };
    await db.put('questions', copy);
    savedQuestions.push(copy);
  }

  if (folder) {
    const updatedQs = await db.getAll('questions');
    const fQs = updatedQs.filter((q) => q.folderId === folderId);
    folder.setSummaries = summarizeSetStructures(fQs, folder.topics || [cleanSection]);
    await db.put('folders', folder);
  }

  emit('Done', 100, `${savedQuestions.length} questions grouped into "${cleanSection}"`);
  return {
    folderId,
    sectionName: cleanSection,
    totalQuestions: pool.length,
    savedCount: savedQuestions.length,
    addedFromPdfs,
    easy,
    mod,
    hard,
    sourceDocsCount: selectedDocs.length,
  };
}

export async function organizeFolderByBookmarksAndAI(folderId, onProgress = null, opts = {}) {
  const { useAI = false } = opts;
  const emit = (stage, pct, detail = '') => { if (onProgress) onProgress({ stage, pct, detail }); };
  const [folder, allDocs, allQs] = await Promise.all([
    db.get('folders', folderId),
    db.getAll('documents'),
    db.getAll('questions'),
  ]);
  if (!folder) throw new Error('Folder not found.');

  const fDocs = allDocs.filter((d) => d.folderId === folderId);
  const fQs = allQs.filter((q) => q.folderId === folderId);
  const topicMeta = { ...(folder.topicMeta || {}) };
  const topicList = [];
  const seenTopic = new Set();
  const addTopic = (name, meta = {}) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seenTopic.has(key)) {
      seenTopic.add(key);
      topicList.push(clean);
    }
    topicMeta[clean] = { ...(topicMeta[clean] || {}), ...meta };
  };

  let bookmarksFound = 0;
  let questionsAdded = 0;
  let notesBuilt = 0;

  for (let i = 0; i < fDocs.length; i++) {
    const doc = fDocs[i];
    emit('Scanning PDF bookmarks', 15 + (i / Math.max(1, fDocs.length)) * 45, doc.fileName);

    // Re-read real PDF bookmarks from originalBlob if not yet cached
    if ((!Array.isArray(doc.bookmarks) || !doc.bookmarks.length) && doc.originalBlob) {
      try {
        const pdfjs = await loadPdfJs();
        const ab = await doc.originalBlob.arrayBuffer();
        const pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(ab.slice(0)), disableFontFace: true, useSystemFonts: true }).promise;
        doc.bookmarks = await extractPdfBookmarks(pdfDoc, doc.pageCount);
      } catch {
        doc.bookmarks = [];
      }
    }

    if (doc.bookmarks?.length) {
      bookmarksFound += doc.bookmarks.length;
      for (const bm of doc.bookmarks) {
        addTopic(bm.title, { source: bm.source || 'bookmark', startPage: bm.pageNum, endPage: bm.endPage, docName: doc.fileName });
      }
      doc.detectedTopics = doc.bookmarks.map((b) => b.title);
    } else {
      // Check printed Table of Contents / "Set N" pages (e.g., page 8 Sets index!)
      const printedSets = extractPrintedSetsAndToc(doc);
      if (printedSets.length) {
        doc.bookmarks = printedSets;
        bookmarksFound += printedSets.length;
        for (const s of printedSets) {
          addTopic(s.title, { source: 'toc-set', startPage: s.hasExplicitPage ? s.pageNum : null, endPage: s.hasExplicitPage ? s.endPage : null, tocPage: s.tocPage || null, docName: doc.fileName });
        }
        doc.detectedTopics = printedSets.map((s) => s.title);
      } else if (useAI) {
        // Use specialized studydesk-qwen to read front pages 1..12 for Sets / Contents / Sections!
        emit('Reading front pages (AI)', 35, `studydesk-qwen scanning pp. 1–12 of ${doc.fileName}...`);
        const aiSets = await extractFrontPagesTocWithAI(doc, 12);
        if (aiSets.length) {
          doc.bookmarks = aiSets;
          bookmarksFound += aiSets.length;
          for (const s of aiSets) {
            addTopic(s.title, { source: 'ai-toc', startPage: s.hasExplicitPage ? s.pageNum : null, endPage: s.hasExplicitPage ? s.endPage : null, tocPage: s.tocPage || null, docName: doc.fileName });
          }
          doc.detectedTopics = aiSets.map((s) => s.title);
        } else {
          const discovered = await discoverTopicsWithAI(doc, [], 10);
          for (const t of discovered) addTopic(t, { source: 'ai', docName: doc.fileName });
          doc.detectedTopics = discovered;
        }
      } else {
        const discovered = discoverTopicsFromDoc(doc, 10);
        for (const t of discovered) addTopic(t, { source: 'heading', docName: doc.fileName });
        doc.detectedTopics = discovered;
      }
    }
    await db.put('documents', doc);
  }

  // Keep any existing custom folder topics
  for (const t of folder.topics || []) addTopic(t, topicMeta[t] || { source: 'manual' });

  // Extract any missing MCQs from Questions PDFs in this folder
  emit('Matching Q&A & topics', 65, 'Assigning questions to bookmark/topic sections...');
  const existingKeys = new Set(fQs.map((q) => q.text.toLowerCase().slice(0, 60)));
  for (const doc of fDocs) {
    if ((doc.docType || '') === 'questions' || detectDocTypeHeuristic(doc) === 'questions') {
      const found = extractQuestionsFromDoc(doc, topicList);
      for (const q of found) {
        const k = q.text.toLowerCase().slice(0, 60);
        if (existingKeys.has(k)) continue;
        existingKeys.add(k);
        await db.put('questions', q);
        fQs.push(q);
        questionsAdded++;
      }
    }
  }

  // Fast instant pass by default (<50ms for 200 Qs); pass { useAI: true } for deep Qwen 2.5 3B refinement
  emit(useAI ? 'AI refining topics' : 'Categorizing instantly', 72, 'Mapping bookmarks, types & cognitive difficulty...');
  const allBookmarks = fDocs.flatMap((d) => d.bookmarks || []);
  const analysis = await analyzeQuestionsWithAI(fQs, topicList, allBookmarks, onProgress, { useAI });
  const reassigned = analysis.updated;
  for (const q of fQs) {
    if (q.topic) addTopic(q.topic);
  }

  // Auto-build Short Notes for topics from any Notes PDFs inside this folder
  emit('Building short notes', 85, 'Matching Notes PDFs to each topic...');
  const notesPdfs = fDocs.filter((d) => (d.docType || 'notes') === 'notes');
  if (notesPdfs.length && topicList.length) {
    const existingNotes = await db.getAll('notes');
    for (const np of notesPdfs) {
      const missingTopics = topicList.filter(
        (t) => !existingNotes.some((n) => n.folderId === folderId && (n.topic || '').toLowerCase() === t.toLowerCase())
      );
      if (missingTopics.length) {
        const built = await autoBuildShortNotesByTopic(np, missingTopics.slice(0, 12), folderId);
        notesBuilt += built.length;
      }
    }
  }

  // Step 2: Explicitly analyze each Set's question types & grouping (Single / Pair / Long 3+ sub-Q set!)
  emit('Analyzing set structures', 92, 'Counting Single, Pair & Long (3+ sub-Q) sets per topic...');
  const setSummaries = summarizeSetStructures(fQs, topicList);
  folder.topics = topicList;
  folder.topicMeta = topicMeta;
  folder.setSummaries = setSummaries;
  await db.put('folders', folder);
  emit('Done', 100, `${topicList.length} topics · ${bookmarksFound} bookmarks`);
  return { topicsCount: topicList.length, bookmarksFound, questionsAdded, reassigned, notesBuilt, setSummaries, model: analysis.model };
}

/* ==========================================================================
   Official Syllabus Library, Web Fetcher & 2-Level Chapter → Topic Hierarchy
   Step 1: Derive Chapters -> Topics from PDF Contents/Bookmarks/Sets/Official Syllabus.
   Step 2: Map each PDF's questions strictly into its exact Chapter -> Topic.
   Step 3: Route matching questions from OTHER PDFs into the SAME sections.
   ========================================================================== */
export const OFFICIAL_SYLLABI = [
  {
    id: 'gate-cs',
    exam: 'GATE',
    subject: 'Computer Science & IT',
    source: 'Official GATE CS Syllabus (Standardized)',
    chapters: [
      { title: 'Engineering & Discrete Mathematics', topics: ['Propositional & Predicate Logic', 'Sets, Relations & Graph Theory', 'Linear Algebra & Matrices', 'Calculus & Probability'] },
      { title: 'Digital Logic & Computer Organization', topics: ['Boolean Algebra & K-Maps', 'Combinational & Sequential Circuits', 'Pipelining & CPU Hazards', 'Cache & Memory Hierarchy'] },
      { title: 'Programming & Data Structures', topics: ['Arrays, Stacks & Queues', 'Linked Lists & Trees (BST/AVL)', 'Heaps & Hashing', 'Recursion & Pointers'] },
      { title: 'Algorithms', topics: ['Asymptotic Analysis & Recurrences', 'Divide & Conquer / Sorting', 'Greedy Algorithms', 'Dynamic Programming', 'Graph Algorithms (BFS/DFS/Shortest Path/MST)'] },
      { title: 'Theory of Computation & Compiler Design', topics: ['DFA, NFA & Regular Languages', 'CFG & Pushdown Automata', 'Turing Machines & Decidability', 'Lexical Analysis & Parsing'] },
      { title: 'Operating Systems', topics: ['Processes, Threads & CPU Scheduling', 'Synchronization & Deadlocks', 'Memory Management & Paging', 'File Systems & Disk Scheduling'] },
      { title: 'Databases (DBMS)', topics: ['ER Model & Relational Algebra', 'SQL & Integrity Constraints', 'Normalization (1NF–BCNF)', 'Transactions, ACID & Indexing (B+ Trees)'] },
      { title: 'Computer Networks', topics: ['OSI/TCP-IP & Data Link Layer (CRC/Sliding Window)', 'IP Addressing, Subnetting & Routing', 'TCP, UDP & Congestion Control', 'Application Layer (HTTP, DNS, SMTP)'] },
    ],
  },
  {
    id: 'cat-mba',
    exam: 'CAT',
    subject: 'MBA Entrance (VARC / DILR / QA)',
    source: 'Official CAT Syllabus Pattern',
    chapters: [
      { title: 'Quantitative Aptitude — Arithmetic', topics: ['Percentages', 'Profit & Loss', 'Ratio & Proportion', 'Time & Work', 'Speed, Time & Distance', 'Simple & Compound Interest', 'Averages & Ages'] },
      { title: 'Quantitative Aptitude — Algebra & Numbers', topics: ['Number System', 'Linear & Quadratic Equations', 'Inequalities & Logarithms', 'Progressions (AP / GP)', 'Functions & Graphs'] },
      { title: 'Quantitative Aptitude — Geometry & Modern Math', topics: ['Triangles, Circles & Polygons', 'Mensuration (Area & Volume)', 'Permutation, Combination & Probability', 'Set Theory & Venn Diagrams'] },
      { title: 'Data Interpretation & Logical Reasoning', topics: ['Data Interpretation (Tables/Charts)', 'Caselet DI', 'Seating Arrangement & Puzzles', 'Games & Tournaments', 'Routes, Networks & Scheduling'] },
      { title: 'Verbal Ability & Reading Comprehension', topics: ['Reading Comprehension', 'Para Jumbles', 'Para Summary & Odd Sentence Out', 'Cloze Test & Grammar'] },
    ],
  },
  {
    id: 'jee-physics',
    exam: 'JEE Main / Advanced',
    subject: 'Physics',
    source: 'NTA JEE Official Physics Syllabus',
    chapters: [
      { title: 'Mechanics', topics: ['Kinematics & Projectile Motion', 'Laws of Motion & Friction', 'Work, Energy & Power', 'Rotational Motion & Torque', 'Gravitation & Properties of Matter'] },
      { title: 'Thermodynamics & Waves', topics: ['Kinetic Theory of Gases', 'Laws of Thermodynamics & Entropy', 'Simple Harmonic Motion', 'Waves & Sound'] },
      { title: 'Electricity & Magnetism', topics: ['Electrostatics & Gauss Law', 'Capacitance & Current Electricity', 'Moving Charges & Magnetism', 'Electromagnetic Induction & AC'] },
      { title: 'Optics & Modern Physics', topics: ['Ray Optics & Lens Formula', 'Wave Optics (Interference & Diffraction)', 'Dual Nature, Atoms & Nuclei', 'Semiconductors & Electronic Devices'] },
    ],
  },
  {
    id: 'jee-chemistry',
    exam: 'JEE Main / Advanced',
    subject: 'Chemistry',
    source: 'NTA JEE Official Chemistry Syllabus',
    chapters: [
      { title: 'Physical Chemistry', topics: ['Mole Concept & Stoichiometry', 'Atomic Structure', 'Chemical Thermodynamics', 'Chemical & Ionic Equilibrium', 'Electrochemistry & Chemical Kinetics', 'Solutions & Colligative Properties'] },
      { title: 'Inorganic Chemistry', topics: ['Periodic Table & Chemical Bonding', 'Coordination Compounds', 'p-Block, d-Block & f-Block Elements'] },
      { title: 'Organic Chemistry', topics: ['General Organic Chemistry (GOC)', 'Hydrocarbons & Haloalkanes', 'Alcohols, Phenols, Aldehydes & Ketones', 'Amines & Biomolecules'] },
    ],
  },
  {
    id: 'jee-math',
    exam: 'JEE Main / Advanced',
    subject: 'Mathematics',
    source: 'NTA JEE Official Mathematics Syllabus',
    chapters: [
      { title: 'Algebra', topics: ['Complex Numbers & Quadratic Equations', 'Matrices & Determinants', 'Permutations, Combinations & Binomial Theorem', 'Sequences, Series & Probability'] },
      { title: 'Calculus', topics: ['Limits, Continuity & Differentiability', 'Applications of Derivatives', 'Indefinite & Definite Integrals', 'Differential Equations'] },
      { title: 'Coordinate Geometry, Vectors & Trigonometry', topics: ['Straight Lines & Circles', 'Conic Sections (Parabola, Ellipse, Hyperbola)', 'Vectors & 3D Geometry', 'Trigonometry & Inverse Trig'] },
    ],
  },
  {
    id: 'neet-biology',
    exam: 'NEET',
    subject: 'Biology (Botany & Zoology)',
    source: 'NMC / NTA NEET Official Biology Syllabus',
    chapters: [
      { title: 'Cell Structure & Biomolecules', topics: ['Cell Theory & Organelles', 'Cell Membrane & Transport', 'Biomolecules & Enzymes', 'Cell Cycle & Division'] },
      { title: 'Plant Physiology', topics: ['Photosynthesis', 'Respiration in Plants (Glycolysis & ATP)', 'Plant Growth & Regulators'] },
      { title: 'Human Physiology', topics: ['Breathing & Circulation', 'Excretory & Neural Control', 'Endocrine System & Locomotion'] },
      { title: 'Genetics & Biotechnology', topics: ['Principles of Inheritance', 'Molecular Basis of Inheritance (DNA/RNA)', 'Biotechnology Principles & Applications'] },
      { title: 'Ecology & Diversity', topics: ['Diversity in Living World', 'Biodiversity & Conservation', 'Ecosystems & Environmental Issues'] },
    ],
  },
  {
    id: 'upsc-gs',
    exam: 'UPSC CSE Prelims',
    subject: 'General Studies Paper I',
    source: 'Official UPSC Prelims GS Syllabus',
    chapters: [
      { title: 'Indian Polity & Governance', topics: ['Indian Constitution & Basic Structure', 'Fundamental Rights, DPSP & Duties', 'Parliament, Executive & Judiciary', 'Federalism, Amendments & Panchayati Raj'] },
      { title: 'History of India', topics: ['Ancient & Medieval India', 'Art, Architecture & Culture', 'Modern History (1857–1947) & National Movement'] },
      { title: 'Geography & Environment', topics: ['Physical & Indian Geography', 'Monsoon, Rivers & Soils', 'Ecology, Biodiversity & Protected Areas', 'Climate Change & Environmental Laws'] },
      { title: 'Indian Economy', topics: ['National Income (GDP/GNP) & Growth', 'Monetary Policy, RBI & Banking', 'Fiscal Policy, Budget & Taxation', 'External Sector & Balance of Payments'] },
      { title: 'Science & Technology', topics: ['Space, Defence & IT', 'Biotechnology & Health', 'Energy & Emerging Technologies'] },
    ],
  },
  {
    id: 'ssc-cgl',
    exam: 'SSC CGL',
    subject: 'Tier I & II Combined',
    source: 'Official SSC CGL Syllabus',
    chapters: [
      { title: 'Quantitative Aptitude', topics: ['Percentages', 'Profit & Loss', 'Ratio & Proportion', 'Time & Work', 'Speed, Time & Distance', 'Simple & Compound Interest', 'Number System', 'Algebra', 'Geometry & Mensuration', 'Trigonometry', 'Data Interpretation'] },
      { title: 'General Intelligence & Reasoning', topics: ['Analogy & Classification', 'Number & Letter Series', 'Coding-Decoding', 'Blood Relations', 'Direction Sense', 'Syllogism', 'Seating Arrangement & Puzzles'] },
      { title: 'English Comprehension', topics: ['Reading Comprehension', 'Cloze Test & Fillers', 'Spotting Errors & Grammar', 'Vocabulary & Idioms', 'Active/Passive & Direct/Indirect Speech'] },
      { title: 'General Awareness', topics: ['Indian Polity & Constitution', 'Modern & Ancient History', 'Geography & Environment', 'Economy & Banking', 'General Science'] },
    ],
  },
  {
    id: 'banking-ibps',
    exam: 'IBPS / SBI PO & Clerk',
    subject: 'Banking Exams',
    source: 'Standard IBPS / SBI Syllabus',
    chapters: [
      { title: 'Quantitative Aptitude', topics: ['Simplification & Approximation', 'Number Series & Quadratic Equations', 'Percentages', 'Profit & Loss', 'Ratio & Proportion', 'Time & Work', 'Speed, Time & Distance', 'Simple & Compound Interest', 'Data Interpretation', 'Caselet DI'] },
      { title: 'Reasoning Ability', topics: ['Seating Arrangement & Puzzles', 'Syllogism', 'Inequalities', 'Coding-Decoding', 'Blood Relations', 'Direction Sense', 'Data Sufficiency'] },
      { title: 'English Language', topics: ['Reading Comprehension', 'Cloze Test & Fillers', 'Spotting Errors & Grammar', 'Para Jumbles'] },
      { title: 'Banking & General Awareness', topics: ['RBI & Monetary Policy', 'Banking Terms & Basel Norms', 'Economy & Current Affairs'] },
    ],
  },
  {
    id: 'clat-law',
    exam: 'CLAT',
    subject: 'Law Entrance (UG)',
    source: 'Consortium of NLUs Official Pattern',
    chapters: [
      { title: 'Legal Reasoning', topics: ['Constitutional Law', 'Law of Torts', 'Contract Law', 'Criminal Law (IPC / BNS)', 'Principle & Fact Application'] },
      { title: 'Logical Reasoning', topics: ['Reading Comprehension & Inference', 'Strengthen & Weaken Arguments', 'Syllogism', 'Blood Relations', 'Seating Arrangement & Puzzles'] },
      { title: 'English Language', topics: ['Reading Comprehension', 'Vocabulary & Idioms', 'Spotting Errors & Grammar'] },
      { title: 'Quantitative Techniques', topics: ['Percentages', 'Ratio & Proportion', 'Profit & Loss', 'Data Interpretation', 'Averages & Ages'] },
    ],
  },
  {
    id: 'commerce-econ',
    exam: 'Commerce / CA / B.Com',
    subject: 'Accounting, Finance & Economics',
    source: 'Standard University & CA Foundation Syllabus',
    chapters: [
      { title: 'Financial Accounting', topics: ['Journal, Ledger & Trial Balance', 'Depreciation & Inventory Valuation', 'Final Accounts & Cash Flow', 'Partnership & Company Accounts'] },
      { title: 'Corporate Finance & Costing', topics: ['Financial Ratio Analysis', 'Capital Budgeting (NPV & IRR)', 'Cost of Capital (WACC) & Leverage', 'Working Capital Management'] },
      { title: 'Micro & Macroeconomics', topics: ['Demand, Supply & Elasticity', 'Market Structures (Monopoly & Oligopoly)', 'National Income (GDP) & Inflation', 'Fiscal & Monetary Policy'] },
      { title: 'Taxation & Business Law', topics: ['GST & Income Tax', 'Indian Contract & Partnership Act', 'Companies Act & SEBI'] },
    ],
  },
];

export function normalizeChapterTree(rawChapters = [], defaultSource = 'manual') {
  const out = [];
  const seenCh = new Set();
  for (let i = 0; i < (rawChapters || []).length; i++) {
    const ch = rawChapters[i];
    const title = String(ch?.title || ch?.chapter || '').replace(/\s+/g, ' ').trim();
    if (!title || title.length < 2) continue;
    const chKey = title.toLowerCase();
    let target = seenCh.has(chKey) ? out.find((x) => x.title.toLowerCase() === chKey) : null;
    if (!target) {
      seenCh.add(chKey);
      target = {
        id: ch?.id || `ch_${i + 1}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
        title,
        startPage: Number.isFinite(Number(ch?.startPage)) && Number(ch.startPage) > 0 ? Number(ch.startPage) : null,
        endPage: Number.isFinite(Number(ch?.endPage)) && Number(ch.endPage) > 0 ? Number(ch.endPage) : null,
        hasExplicitPage: ch?.hasExplicitPage === true || (Number.isFinite(Number(ch?.startPage)) && Number(ch.startPage) > 0 && ch?.hasExplicitPage !== false),
        source: ch?.source || defaultSource,
        docName: ch?.docName || '',
        topics: [],
      };
      out.push(target);
    }
    const seenTopic = new Set(target.topics.map((t) => t.title.toLowerCase()));
    const rawTopics = Array.isArray(ch?.topics) ? ch.topics : [];
    for (const rt of rawTopics) {
      const tTitle = String(typeof rt === 'string' ? rt : rt?.title || '').replace(/\s+/g, ' ').trim();
      if (!tTitle || tTitle.length < 2) continue;
      if (seenTopic.has(tTitle.toLowerCase())) continue;
      seenTopic.add(tTitle.toLowerCase());
      const sp = typeof rt === 'object' && Number.isFinite(Number(rt?.startPage)) && Number(rt.startPage) > 0 ? Number(rt.startPage) : null;
      const ep = typeof rt === 'object' && Number.isFinite(Number(rt?.endPage)) && Number(rt.endPage) > 0 ? Number(rt.endPage) : null;
      target.topics.push({
        title: tTitle,
        startPage: sp,
        endPage: ep,
        hasExplicitPage: typeof rt === 'object' ? (rt?.hasExplicitPage !== false && !!sp) : false,
        source: (typeof rt === 'object' && rt?.source) || target.source || defaultSource,
        docName: (typeof rt === 'object' && rt?.docName) || target.docName || '',
      });
    }
  }
  return out;
}

export function flattenTreeTopics(chapters = []) {
  const flat = [];
  const seen = new Set();
  for (const ch of chapters || []) {
    if ((ch.topics || []).length) {
      for (const t of ch.topics) {
        const k = t.title.toLowerCase();
        if (!seen.has(k)) { seen.add(k); flat.push({ chapter: ch.title, topic: t.title, startPage: t.startPage, endPage: t.endPage, hasExplicitPage: t.hasExplicitPage, source: t.source, docName: t.docName }); }
      }
    } else if (ch.title) {
      const k = ch.title.toLowerCase();
      if (!seen.has(k)) { seen.add(k); flat.push({ chapter: ch.title, topic: ch.title, startPage: ch.startPage, endPage: ch.endPage, hasExplicitPage: ch.hasExplicitPage, source: ch.source, docName: ch.docName }); }
    }
  }
  return flat;
}

export function parseSyllabusOutlineText(rawText = '', fallbackChapter = 'Core Syllabus') {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const chapters = [];
  let current = null;
  const chRe = /^(?:#{1,2}\s+|(?:chapter|unit|module|part|section|paper)\s*[-.#:]?\s*(?:\d+|[IVXLCM]+|[A-Z])?\s*[:\-–—.]?\s*|\d+[.)]\s+)(.+)$/i;
  const subRe = /^(?:###\s+|[-*•+]\s+|\d+\.\d+(?:\.\d+)*[.)]?\s+)(.+)$/;

  const pushTopic = (ch, rawTopic) => {
    const clean = String(rawTopic || '').replace(/\.{2,}\s*\d+$/, '').replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 220) return;
    if (!ch.topics.some((t) => t.title.toLowerCase() === clean.toLowerCase())) {
      ch.topics.push({ title: clean, source: 'syllabus-text' });
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const isIndented = /^\s{2,}|\t/.test(rawLine);

    if (isIndented || subRe.test(trimmed)) {
      const m = trimmed.match(subRe);
      const body = m ? m[1] : trimmed;
      if (!current) {
        current = { title: fallbackChapter, source: 'syllabus-text', topics: [] };
        chapters.push(current);
      }
      if (/[,;]/.test(body) && body.split(/[,;]/).every((p) => p.trim().length <= 50)) {
        body.split(/[,;]/).forEach((p) => pushTopic(current, p));
      } else {
        pushTopic(current, body);
      }
      continue;
    }

    // Inline "Chapter 1: Algebra — Quadratics, Logarithms, Sequences"
    if (chRe.test(trimmed) && (/\s[—–]\s/.test(trimmed) || (trimmed.match(/:/g) || []).length >= 2) && trimmed.includes(',')) {
      const dashIdx = trimmed.search(/\s[—–]\s/);
      const splitIdx = dashIdx >= 0 ? dashIdx : trimmed.lastIndexOf(': ');
      const chTitle = trimmed.slice(0, splitIdx).replace(/^#+\s*/, '').trim();
      const rest = trimmed.slice(splitIdx).replace(/^[\s:—–]+/, '').trim();
      current = { title: chTitle, source: 'syllabus-text', topics: [] };
      chapters.push(current);
      rest.split(/[,;]/).forEach((p) => pushTopic(current, p));
      continue;
    }

    if (chRe.test(trimmed) || (trimmed.endsWith(':') && trimmed.length <= 75)) {
      const m = trimmed.match(chRe);
      const chTitle = (m ? (trimmed.startsWith('#') ? m[1] : trimmed) : trimmed.slice(0, -1))
        .replace(/^#+\s*/, '')
        .replace(/:\s*$/, '')
        .trim();
      if (chTitle.length >= 2 && chTitle.length <= 95) {
        current = { title: chTitle, source: 'syllabus-text', topics: [] };
        chapters.push(current);
      }
      continue;
    }

    if (trimmed.length <= 180) {
      if (!current) {
        current = { title: trimmed, source: 'syllabus-text', topics: [] };
        chapters.push(current);
      } else {
        pushTopic(current, trimmed);
      }
    }
  }
  return normalizeChapterTree(chapters, 'syllabus-text');
}

export async function fetchOfficialSyllabusFromWeb(query = '', directUrl = '', pageid = '') {
  const endpoint = directUrl
    ? `/api/syllabus-url?url=${encodeURIComponent(directUrl.trim())}`
    : `/api/syllabus?q=${encodeURIComponent(query.trim())}${pageid ? `&pageid=${encodeURIComponent(String(pageid))}` : ''}`;
  try {
    const resp = await fetch(endpoint, { signal: AbortSignal.timeout(14000) });
    const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error || `Failed to fetch syllabus (HTTP ${resp.status})` };
    }
    const chapters = normalizeChapterTree(data.chapters || [], 'web-syllabus');
    return {
      ok: true,
      source: data.source || 'web',
      title: data.title || query || directUrl,
      url: data.url || directUrl,
      matchedSyllabusSection: data.matchedSyllabusSection || '',
      alternatives: data.alternatives || [],
      outlineText: data.outlineText || '',
      chapters,
    };
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach StudyDesk syllabus endpoint (${err instanceof Error ? err.message : String(err)}). Ensure the local server is running or use a built-in Official Syllabus.`,
    };
  }
}

/* Converts flat or nested bookmarks into a clean 2-level Chapter -> Topic tree */
function bookmarksToChapterTree(bookmarks = [], doc = null) {
  if (!Array.isArray(bookmarks) || !bookmarks.length) return [];
  const docName = doc?.fileName || '';
  const hasLevels = bookmarks.some((b) => (b.level || 0) >= 1);

  if (hasLevels) {
    const chapters = [];
    let current = null;
    for (const bm of bookmarks) {
      const lvl = bm.level || 0;
      if (lvl === 0) {
        current = {
          title: bm.title,
          startPage: bm.hasExplicitPage !== false ? bm.pageNum : null,
          endPage: bm.hasExplicitPage !== false ? bm.endPage : null,
          hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
          source: bm.source || 'bookmark',
          docName,
          topics: [],
        };
        chapters.push(current);
      } else {
        if (!current) {
          current = {
            title: doc?.subject && doc.subject !== 'General' ? doc.subject : (doc?.fileName || 'Main Chapter').replace(/\.pdf$/i, ''),
            startPage: bm.pageNum || null,
            endPage: bm.endPage || null,
            hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
            source: bm.source || 'bookmark',
            docName,
            topics: [],
          };
          chapters.push(current);
        }
        current.topics.push({
          title: bm.title,
          startPage: bm.hasExplicitPage !== false ? bm.pageNum : null,
          endPage: bm.hasExplicitPage !== false ? bm.endPage : null,
          hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
          source: bm.source || 'bookmark',
          docName,
        });
      }
    }
    return normalizeChapterTree(chapters, 'bookmark');
  }

  // Flat bookmarks: group topics beneath Chapter/Unit/Part/Module headers if present, else under subject/document chapter
  const chapterHeadRe = /^(?:chapter|unit|module|part|paper|section)\s*[-.#]?\s*(?:\d+|[IVXLCM]+|[A-Z])\b/i;
  const hasExplicitChapters = bookmarks.some((b) => chapterHeadRe.test(b.title));
  if (hasExplicitChapters) {
    const chapters = [];
    let current = null;
    for (const bm of bookmarks) {
      if (chapterHeadRe.test(bm.title)) {
        current = {
          title: bm.title,
          startPage: bm.hasExplicitPage !== false ? bm.pageNum : null,
          endPage: bm.hasExplicitPage !== false ? bm.endPage : null,
          hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
          source: bm.source || 'bookmark',
          docName,
          topics: [],
        };
        chapters.push(current);
      } else {
        if (!current) {
          current = { title: doc?.subject && doc.subject !== 'General' ? doc.subject : 'Overview', source: bm.source || 'bookmark', docName, topics: [] };
          chapters.push(current);
        }
        current.topics.push({
          title: bm.title,
          startPage: bm.hasExplicitPage !== false ? bm.pageNum : null,
          endPage: bm.hasExplicitPage !== false ? bm.endPage : null,
          hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
          source: bm.source || 'bookmark',
          docName,
        });
      }
    }
    return normalizeChapterTree(chapters, 'bookmark');
  }

  // All flat Sets (e.g. Set 1, Set 2, Set 3) -> group under document subject / name chapter
  const rootTitle = doc?.subject && doc.subject !== 'General'
    ? doc.subject
    : (doc?.fileName || 'Topics').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  return normalizeChapterTree([{
    title: rootTitle,
    startPage: bookmarks[0]?.hasExplicitPage !== false ? bookmarks[0]?.pageNum : null,
    endPage: bookmarks[bookmarks.length - 1]?.hasExplicitPage !== false ? bookmarks[bookmarks.length - 1]?.endPage : null,
    hasExplicitPage: false,
    source: bookmarks[0]?.source || 'toc-set',
    docName,
    topics: bookmarks.map((bm) => ({
      title: bm.title,
      startPage: bm.hasExplicitPage !== false ? bm.pageNum : null,
      endPage: bm.hasExplicitPage !== false ? bm.endPage : null,
      hasExplicitPage: bm.hasExplicitPage !== false && !!bm.pageNum,
      source: bm.source || 'toc-set',
      docName,
    })),
  }], 'toc-set');
}

/* Reconstructs intact lines from PDF.js getTextContent() using Y-coordinates & X-indentation
   so Contents tables ("1.1 Percentages ........ 12") stay verbatim on one row! */
export function reconstructPageLinesByY(textContent) {
  const items = Array.isArray(textContent?.items) ? textContent.items : [];
  if (!items.length) return '';

  const positioned = [];
  for (const it of items) {
    const str = String(it?.str ?? '');
    if (!str) continue;
    const tx = Array.isArray(it?.transform) ? it.transform : null;
    const x = tx ? Number(tx[4]) || 0 : 0;
    const y = tx ? Number(tx[5]) || 0 : 0;
    const h = Number(it?.height) || (tx ? Math.abs(Number(tx[3])) : 10) || 10;
    positioned.push({ str, x, y, h, hasEOL: !!it?.hasEOL });
  }
  if (!positioned.length) return '';

  // Fallback if transform coordinates are all zero
  if (positioned.every((p) => p.x === 0 && p.y === 0)) {
    return positioned.map((p) => p.str + (p.hasEOL ? '\n' : ' ')).join('').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Group items into visual rows by baseline Y (tolerance = ~45% of line height)
  positioned.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const p of positioned) {
    const tol = Math.max(2.5, Math.min(8, (p.h || 10) * 0.45));
    let row = null;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 4); i--) {
      if (Math.abs(rows[i].y - p.y) <= tol) { row = rows[i]; break; }
    }
    if (!row) {
      row = { y: p.y, items: [] };
      rows.push(row);
    }
    row.items.push(p);
  }

  // Compute left margin baseline to preserve relative indentation on Contents/outline pages
  const minX = Math.min(...rows.map((r) => Math.min(...r.items.map((it) => it.x))));
  const outLines = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    const firstX = row.items[0].x;
    const indentPx = Math.max(0, firstX - minX);
    const indentSpaces = indentPx >= 12 ? '  '.repeat(Math.min(4, Math.floor(indentPx / 14))) : '';
    let line = '';
    for (let i = 0; i < row.items.length; i++) {
      const cur = row.items[i];
      if (i > 0) {
        const prev = row.items[i - 1];
        const approxPrevWidth = prev.str.length * Math.max(3.8, (prev.h || 10) * 0.48);
        const gap = cur.x - (prev.x + approxPrevWidth);
        if (gap > 2.5 && !line.endsWith(' ') && !cur.str.startsWith(' ')) {
          line += gap > 22 ? '  ' : ' ';
        }
      }
      line += cur.str;
    }
    const trimmed = line.replace(/\s+$/g, '');
    if (trimmed.trim()) outLines.push(indentSpaces + trimmed.trimStart());
  }
  return outLines.join('\n').trim();
}

/* Parses a printed Contents / Index / TOC page VERBATIM into exact 2-level Chapters -> Topics.
   Preserves exact original wording, casing, numbering (1.1, Chapter I, SET 1), and punctuation! */
export function extractPrintedHierarchyFromDoc(doc) {
  const pages = Array.isArray(doc?.pages) ? doc.pages : [];
  if (!pages.length) return { subject: doc?.subject || '', tocPage: null, contentsPageNums: [], rawContentsText: '', chapters: [] };
  const totalPages = doc.pageCount || pages.length;

  const stripDotsKeepTitle = (raw) => {
    const s = String(raw || '').replace(/\.{2,}\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    // Match trailing printed page number or range (e.g. "12", "12-20", "pp. 12–20", "(12)")
    const m = s.match(/(?:\s+(?:\(?(?:pp?\.?\s*)?(\d{1,4})(?:\s*[-–—to]+\s*(\d{1,4}))?\)?))\s*$/i);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : null;
      const title = s.slice(0, m.index).replace(/[.\s]+$/, '').trim();
      // Keep verbatim title & guard against year/number-only lines like "2026"
      if (title.length >= 2 && /[A-Za-z]/.test(title) && start >= 1 && start <= totalPages + 40) {
        return { title, printedStart: start, printedEnd: end };
      }
    }
    return { title: s.replace(/\.{2,}\s*$/, '').trim(), printedStart: null, printedEnd: null };
  };

  const tocHeaderRe = /(?:^|\n)\s*(?:table\s+of\s+contents|\bcontents\b|\bindex\b|syllabus\s*(?:overview|structure|contents)?|list\s+of\s+(?:chapters|units|sets|topics)|topic[\s\-]*wise\s+(?:index|contents|sets?|chapters?))\s*$/im;
  const looseTocRe = /(?:table\s+of\s+contents|\bcontents\b|syllabus\s+overview|list\s+of\s+(?:chapters|units|sets|topics))/i;
  const chapterPrefixRe = /^(?:(?:chapter|unit|module|part|paper|section)\s*[-.#]?\s*(?:[0-9]{1,3}|[IVXLCM]{1,6}|[A-Z])\b|\d{1,2}\.(?!\d)\s+|[IVXLCM]{1,5}\.\s+)/i;
  const topicPrefixRe = /^(?:\d{1,2}\.\d{1,2}(?:\.\d{1,2})?[.)]?\s+|(?:practice|mock|model|topic|revision|concept)?\s*set\s*[-.#]?\s*(?:[0-9]{1,3}|[IVXLCM]{1,5})\b|topic\s*[-.#]?\s*[0-9]{1,3}\b|[-•*▪◦]\s+)/i;
  const pageOnlyRe = /^(?:pp?\.?\s*)?(\d{1,4})(?:\s*[-–—to]+\s*(\d{1,4}))?$/i;

  // Step 1: Identify exact Contents page(s) (handle multi-page Contents up to 3 consecutive pages!)
  const scanLimit = Math.min(25, pages.length);
  const tocPageObjs = [];
  for (let i = 0; i < scanLimit; i++) {
    const pg = pages[i];
    const txt = String(pg.text || '');
    const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const hasHeader = tocHeaderRe.test(txt) || (lines.slice(0, 6).some((l) => looseTocRe.test(l)));
    const dotLeaderRows = lines.filter((l) => /\.{2,}\s*\d{1,4}\s*$/.test(l)).length;
    const trailingNumRows = lines.filter((l) => /[A-Za-z].*\s+\d{1,4}(?:\s*[-–—]\s*\d{1,4})?\s*$/.test(l) && !l.endsWith('?')).length;
    const structuredRows = lines.filter((l) => chapterPrefixRe.test(l) || topicPrefixRe.test(l)).length;

    const isContinuation = tocPageObjs.length > 0
      && pg.pageNum === tocPageObjs[tocPageObjs.length - 1].pageNum + 1
      && (dotLeaderRows >= 2 || trailingNumRows >= 3 || structuredRows >= 3);

    if (hasHeader || dotLeaderRows >= 3 || (structuredRows >= 3 && trailingNumRows >= 2) || isContinuation) {
      tocPageObjs.push(pg);
      if (tocPageObjs.length >= 4) break;
    } else if (tocPageObjs.length > 0) {
      break;
    }
  }

  const tocPage = tocPageObjs[0]?.pageNum || null;
  const contentsPageNums = tocPageObjs.map((p) => p.pageNum);
  const rawContentsText = tocPageObjs
    .map((p) => (tocPageObjs.length > 1 ? `--- PDF Page ${p.pageNum} ---\n` : '') + String(p.text || '').trim())
    .join('\n\n')
    .trim();

  const collected = [];
  const skipExactRe = /^(?:table\s+of\s+contents|contents|index|syllabus|page\s*(?:no\.?)?|s\.?\s*no\.?|sr\.?\s*no\.?|chapters?\s+page(?:\s*no\.?)?|topics?\s+page(?:\s*no\.?)?|\d{1,4})$/i;

  for (const pg of tocPageObjs) {
    const rawLines = String(pg.text || '').split(/\r?\n/);
    for (let li = 0; li < rawLines.length; li++) {
      const rawLine = rawLines[li];
      const indentLen = (rawLine.match(/^\s*/) || [''])[0].length;
      let trimmed = rawLine.trim();
      if (!trimmed || trimmed.length < 2) continue;
      if (skipExactRe.test(trimmed)) continue;
      if (trimmed.endsWith('?') || /^\(?[A-Da-d][).:]\s+/.test(trimmed)) continue;
      if (trimmed.length > 180) continue;

      // Combine split-line entry: line = "Percentages", next line = "12"
      let parsed = stripDotsKeepTitle(trimmed);
      if (parsed.printedStart === null && li + 1 < rawLines.length) {
        const nextTrim = rawLines[li + 1].trim();
        const pOnly = nextTrim.match(pageOnlyRe);
        if (pOnly) {
          const st = Number(pOnly[1]);
          const en = pOnly[2] ? Number(pOnly[2]) : null;
          if (st >= 1 && st <= totalPages + 40) {
            parsed = { title: parsed.title, printedStart: st, printedEnd: en };
            li++;
          }
        }
      }

      if (!parsed.title || skipExactRe.test(parsed.title) || !/[A-Za-z]/.test(parsed.title)) continue;

      // Classify Chapter vs Topic strictly preserving EXACT verbatim title!
      const isTopicPrefix = topicPrefixRe.test(parsed.title);
      const isChapterPrefix = chapterPrefixRe.test(parsed.title) && !isTopicPrefix;
      const isIndented = indentLen >= 2;
      const kind = isTopicPrefix ? 'topic' : isChapterPrefix ? 'chapter' : isIndented ? 'topic' : 'item';

      collected.push({
        kind,
        title: parsed.title, // EXACT verbatim title as printed in PDF!
        printedStart: parsed.printedStart,
        printedEnd: parsed.printedEnd,
        foundOnPage: pg.pageNum,
        indentLen,
      });
    }
  }

  // Upgrade plain 'item' rows intelligently:
  // If ANY explicit chapter rows exist, items without page numbers (or bold section headers) act as chapters, others as topics under current chapter.
  const hasExplicitCh = collected.some((c) => c.kind === 'chapter');
  const hasExplicitTp = collected.some((c) => c.kind === 'topic');
  for (const item of collected) {
    if (item.kind !== 'item') continue;
    if (!hasExplicitCh && !hasExplicitTp) {
      // Unnumbered flat TOC (e.g. "Percentages ... 12"): keep every single row verbatim!
      item.kind = 'topic';
    } else if (hasExplicitCh) {
      item.kind = item.printedStart === null && item.indentLen === 0 ? 'chapter' : 'topic';
    } else {
      item.kind = 'chapter';
    }
  }

  if (!collected.length) {
    const flat = extractPrintedSetsAndToc(doc);
    if (flat.length) {
      return {
        subject: doc.subject || '',
        tocPage: flat[0]?.tocPage || null,
        contentsPageNums: flat[0]?.tocPage ? [flat[0].tocPage] : [],
        rawContentsText,
        chapters: bookmarksToChapterTree(flat, doc),
      };
    }
    return { subject: doc.subject || '', tocPage, contentsPageNums, rawContentsText, chapters: [] };
  }

  // Relative page offset (e.g. Contents on p.8 prints "1" -> PDF page 9)
  const firstPrinted = collected.find((x) => Number.isFinite(x.printedStart))?.printedStart ?? null;
  const lastTocPage = contentsPageNums.length ? Math.max(...contentsPageNums) : (tocPage || 0);
  const offset = lastTocPage > 0 && firstPrinted !== null && firstPrinted < lastTocPage ? lastTocPage : 0;

  const toPdfRange = (item) => {
    const startPage = Number.isFinite(item.printedStart) ? Math.min(totalPages, Math.max(1, item.printedStart + offset)) : null;
    const endPage = Number.isFinite(item.printedEnd) ? Math.min(totalPages, Math.max(startPage || 1, item.printedEnd + offset)) : null;
    return { startPage, endPage, hasExplicitPage: !!startPage };
  };

  const chapters = [];
  let current = null;
  for (const item of collected) {
    const range = toPdfRange(item);
    if (item.kind === 'chapter') {
      current = { title: item.title, ...range, source: 'contents-page', docName: doc.fileName || '', topics: [] };
      chapters.push(current);
    } else {
      if (!current) {
        const rootTitle = doc.subject && doc.subject !== 'General'
          ? doc.subject
          : (doc.fileName || 'Contents').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
        current = { title: rootTitle, startPage: range.startPage, endPage: null, hasExplicitPage: false, source: 'contents-page', docName: doc.fileName || '', topics: [] };
        chapters.push(current);
      }
      current.topics.push({ title: item.title, ...range, source: 'contents-page', docName: doc.fileName || '' });
    }
  }

  // Fill missing endPages for paged topics and chapters
  const allTopicsPaged = chapters.flatMap((c) => c.topics).filter((t) => t.hasExplicitPage && t.startPage).sort((a, b) => a.startPage - b.startPage);
  for (let i = 0; i < allTopicsPaged.length; i++) {
    if (!allTopicsPaged[i].endPage) {
      const next = allTopicsPaged[i + 1];
      allTopicsPaged[i].endPage = next && next.startPage > allTopicsPaged[i].startPage ? next.startPage - 1 : totalPages;
    }
  }
  const pagedChapters = chapters.filter((c) => c.hasExplicitPage && c.startPage).sort((a, b) => a.startPage - b.startPage);
  for (let i = 0; i < pagedChapters.length; i++) {
    if (!pagedChapters[i].endPage) {
      const next = pagedChapters[i + 1];
      pagedChapters[i].endPage = next && next.startPage > pagedChapters[i].startPage ? next.startPage - 1 : totalPages;
    }
  }

  return {
    subject: doc.subject || '',
    tocPage,
    contentsPageNums,
    rawContentsText,
    chapters: normalizeChapterTree(chapters, 'contents-page'),
  };
}

/* Uses studydesk-qwen on front pages 1..20 to extract EXACT VERBATIM Chapters -> Topics */
export async function extractFrontPagesHierarchyWithAI(doc, maxPages = 20) {
  const pages = Array.isArray(doc?.pages) ? doc.pages.slice(0, maxPages) : [];
  if (!pages.length || !(await hasOllamaModelReady())) return { subject: '', tocPage: null, rawContentsText: '', chapters: [] };

  const totalPages = doc.pageCount || doc.pages.length || 1;
  const digestParts = [];
  let used = 0;
  for (const pg of pages) {
    const txt = String(pg.text || '').trim();
    if (!txt) continue;
    const priority = /(?:contents|index|syllabus|chapter|unit|module|section|set\s*\d|topic|\.{3,}\s*\d+)/i.test(txt);
    const slice = txt.slice(0, priority ? 3500 : 320);
    const chunk = `[PDF Page ${pg.pageNum}]\n${slice}\n\n`;
    if (used + chunk.length > 11000) break;
    digestParts.push(chunk);
    used += chunk.length;
  }
  if (!digestParts.length) return { subject: '', tocPage: null, rawContentsText: '', chapters: [] };

  try {
    const res = await callOllamaChat([
      {
        role: 'user',
        content: `Read these first ${pages.length} pages of "${doc.fileName}" (${totalPages} pages). Copy EVERY Chapter (or Unit/Module/Section/Part) and EVERY Topic (or Set/Sub-section) CHARACTER-FOR-CHARACTER EXACTLY AS PRINTED on the Contents / Index / Syllabus page. Do NOT rename, shorten, paraphrase, re-case, drop numbering, reorder, merge, or invent any entry!\nReturn ONLY JSON: {"subject":"...","tocPage":8,"chapters":[{"title":"EXACT printed chapter title","printedPage":1,"topics":[{"title":"EXACT printed topic title","printedPage":1}]}]}\n\n${digestParts.join('')}`,
      },
    ], { formatJson: true, temperature: 0.05, numCtx: 4096 });

    const parsed = extractJsonFromText(res.text);
    const rawChapters = Array.isArray(parsed?.chapters) ? parsed.chapters : [];
    const tocPage = Number(parsed?.tocPage) || null;
    if (!rawChapters.length) return { subject: parsed?.subject || '', tocPage, rawContentsText: '', chapters: [] };

    const allNums = [];
    for (const c of rawChapters) {
      if (Number.isFinite(Number(c?.printedPage))) allNums.push(Number(c.printedPage));
      for (const t of c?.topics || []) {
        if (Number.isFinite(Number(t?.printedPage))) allNums.push(Number(t.printedPage));
      }
    }
    const firstNum = allNums.length ? Math.min(...allNums) : null;
    const offset = tocPage && firstNum !== null && firstNum < tocPage ? tocPage : 0;

    const mapped = rawChapters.map((c) => {
      const cp = Number.isFinite(Number(c?.printedPage)) && Number(c.printedPage) > 0 ? Math.min(totalPages, Number(c.printedPage) + offset) : null;
      return {
        title: String(c?.title || '').trim(),
        startPage: cp,
        endPage: null,
        hasExplicitPage: !!cp,
        source: 'ai-toc',
        docName: doc.fileName || '',
        topics: (Array.isArray(c?.topics) ? c.topics : []).map((t) => {
          const tp = Number.isFinite(Number(t?.printedPage)) && Number(t.printedPage) > 0 ? Math.min(totalPages, Number(t.printedPage) + offset) : null;
          return {
            title: String(typeof t === 'string' ? t : t?.title || '').trim(),
            startPage: tp,
            endPage: null,
            hasExplicitPage: !!tp,
            source: 'ai-toc',
            docName: doc.fileName || '',
          };
        }),
      };
    });

    const pagedTopics = mapped.flatMap((c) => c.topics).filter((t) => t.hasExplicitPage && t.startPage).sort((a, b) => a.startPage - b.startPage);
    for (let i = 0; i < pagedTopics.length; i++) {
      const next = pagedTopics[i + 1];
      pagedTopics[i].endPage = next && next.startPage > pagedTopics[i].startPage ? next.startPage - 1 : totalPages;
    }
    const pagedChs = mapped.filter((c) => c.hasExplicitPage && c.startPage).sort((a, b) => a.startPage - b.startPage);
    for (let i = 0; i < pagedChs.length; i++) {
      const next = pagedChs[i + 1];
      pagedChs[i].endPage = next && next.startPage > pagedChs[i].startPage ? next.startPage - 1 : totalPages;
    }

    const rawContentsText = tocPage ? String(doc.pages.find((p) => p.pageNum === tocPage)?.text || '').trim() : '';
    return { subject: String(parsed?.subject || '').trim(), tocPage, rawContentsText, chapters: normalizeChapterTree(mapped, 'ai-toc') };
  } catch {
    return { subject: '', tocPage: null, rawContentsText: '', chapters: [] };
  }
}

/* Builds the best 2-level Subject -> Chapter -> Topic hierarchy for a PDF */
export async function buildChapterTopicHierarchy(doc, { useAI = false, officialSyllabus = null } = {}) {
  if (!doc && officialSyllabus?.chapters?.length) {
    return {
      subject: officialSyllabus.subject || officialSyllabus.exam || 'Syllabus',
      tocPage: null,
      contentsPageNums: [],
      rawContentsText: '',
      source: officialSyllabus.source || 'official-syllabus',
      chapters: normalizeChapterTree(officialSyllabus.chapters, 'official-syllabus'),
    };
  }
  if (!doc) return { subject: '', tocPage: null, contentsPageNums: [], rawContentsText: '', source: 'none', chapters: [] };

  // 1) Binary PDF Bookmarks (highest fidelity when nested)
  if ((!Array.isArray(doc.bookmarks) || !doc.bookmarks.length) && doc.originalBlob) {
    try {
      const pdfjs = await loadPdfJs();
      const ab = await doc.originalBlob.arrayBuffer();
      const pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(ab.slice(0)), disableFontFace: true, useSystemFonts: true }).promise;
      doc.bookmarks = await extractPdfBookmarks(pdfDoc, doc.pageCount);
    } catch {
      doc.bookmarks = doc.bookmarks || [];
    }
  }
  if (doc.bookmarks?.length && doc.bookmarks.some((b) => b.source !== 'ai-toc' && b.source !== 'toc-set')) {
    const bmChapters = bookmarksToChapterTree(doc.bookmarks, doc);
    if (bmChapters.length) {
      return { subject: doc.subject || '', tocPage: null, contentsPageNums: [], rawContentsText: doc.bookmarks.map((b) => `${'  '.repeat(b.level || 0)}${b.title} (p. ${b.pageNum})`).join('\n'), source: 'bookmark', chapters: bmChapters };
    }
  }

  // 2) Printed Contents / TOC / Sets Page (EXACT verbatim extraction)
  const printed = extractPrintedHierarchyFromDoc(doc);
  if (printed.chapters.length && (printed.chapters.length >= 2 || printed.chapters[0]?.topics?.length >= 2)) {
    return {
      subject: printed.subject || doc.subject || '',
      tocPage: printed.tocPage,
      contentsPageNums: printed.contentsPageNums || [],
      rawContentsText: printed.rawContentsText || '',
      source: 'contents-page',
      chapters: printed.chapters,
    };
  }

  // 3) AI Front-Page Reader (optional when useAI is true — verbatim prompt!)
  if (useAI) {
    const aiTree = await extractFrontPagesHierarchyWithAI(doc, 20);
    if (aiTree.chapters.length) {
      return {
        subject: aiTree.subject || doc.subject || '',
        tocPage: aiTree.tocPage,
        contentsPageNums: aiTree.tocPage ? [aiTree.tocPage] : [],
        rawContentsText: aiTree.rawContentsText || printed.rawContentsText || '',
        source: 'ai-toc',
        chapters: aiTree.chapters,
      };
    }
  }

  // 4) Selected Official Syllabus (built-in or fetched from web)
  if (officialSyllabus?.chapters?.length) {
    return {
      subject: officialSyllabus.subject || doc.subject || '',
      tocPage: null,
      contentsPageNums: [],
      rawContentsText: printed.rawContentsText || '',
      source: officialSyllabus.source || 'official-syllabus',
      chapters: normalizeChapterTree(officialSyllabus.chapters, officialSyllabus.source || 'official-syllabus'),
    };
  }

  // 5) Fallback: Heading/Taxonomy grouping
  const headings = discoverTopicsFromDoc(doc, 12);
  if (headings.length) {
    const grouped = new Map();
    for (const h of headings) {
      const tax = classifySectionAndTopicByTaxonomy(h);
      const chTitle = tax.section || (doc.subject && doc.subject !== 'General' ? doc.subject : 'General Topics');
      if (!grouped.has(chTitle)) grouped.set(chTitle, []);
      grouped.get(chTitle).push({ title: h, source: 'heading', docName: doc.fileName || '' });
    }
    const chapters = [...grouped.entries()].map(([title, topics]) => ({ title, source: 'heading', docName: doc.fileName || '', topics }));
    return { subject: doc.subject || '', tocPage: null, contentsPageNums: [], rawContentsText: printed.rawContentsText || '', source: 'heading', chapters: normalizeChapterTree(chapters, 'heading') };
  }

  return { subject: doc.subject || '', tocPage: null, contentsPageNums: [], rawContentsText: printed.rawContentsText || '', source: 'none', chapters: [] };
}

function normalizeStemKey(text = '') {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
}

function cleanSectionPrefix(str = '') {
  return String(str || '')
    .replace(/^(?:(?:practice|mock|model|topic|revision|concept)?\s*set|chapter|unit|module|part|topic|section)\s*[-.#]?\s*(?:\d+(?:\.\d+)*|[IVXLCM]+|[A-Z])\s*[:\-–—.|]?\s*/i, '')
    .trim();
}

function topicTokens(str = '') {
  const stop = new Set(['and', 'the', 'for', 'with', 'from', 'into', 'part', 'unit', 'chapter', 'set', 'topic', 'introduction', 'basics', 'overview', 'questions', 'practice', 'problems', 'notes']);
  return [...new Set(
    cleanSectionPrefix(str)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stop.has(w))
  )];
}

/* Strictly matches a question into the existing Chapter -> Topic tree */
export function matchQuestionToChapterTopic(q, chapters = [], { isPrimaryDoc = false, pageText = '' } = {}) {
  if (!Array.isArray(chapters) || !chapters.length) {
    return { chapter: '', topic: q?.topic || '', confidence: 0, matchReason: 'unmatched' };
  }

  const pageNum = Number(q?.sourcePage || 0);
  // 1) Exact page range match when question comes from the PRIMARY PDF owning the TOC/Bookmarks
  if (isPrimaryDoc && pageNum > 0) {
    const topicHits = [];
    for (const ch of chapters) {
      for (const t of ch.topics || []) {
        if (t.hasExplicitPage && t.startPage && pageNum >= t.startPage && pageNum <= (t.endPage || t.startPage)) {
          topicHits.push({ chapter: ch.title, topic: t.title, span: (t.endPage || t.startPage) - t.startPage });
        }
      }
    }
    if (topicHits.length) {
      topicHits.sort((a, b) => a.span - b.span);
      return { chapter: topicHits[0].chapter, topic: topicHits[0].topic, confidence: 1.0, matchReason: 'page-range' };
    }
    const chHits = chapters
      .filter((ch) => ch.hasExplicitPage && ch.startPage && pageNum >= ch.startPage && pageNum <= (ch.endPage || ch.startPage))
      .sort((a, b) => (a.endPage || a.startPage) - a.startPage - ((b.endPage || b.startPage) - b.startPage));
    if (chHits.length) {
      const ch = chHits[0];
      // Try matching topic inside that chapter first
      if ((ch.topics || []).length) {
        const inner = matchQuestionToChapterTopic(q, [ch], { isPrimaryDoc: false, pageText });
        if (inner.confidence >= 0.4) return { ...inner, matchReason: 'chapter-page+topic' };
      }
      return { chapter: ch.title, topic: ch.topics?.[0]?.title || ch.title, confidence: 0.75, matchReason: 'chapter-page' };
    }
  }

  // 2) Exact topic title & token overlap over stem + choices + solution + original topic
  const richLow = ` ${q?.text || ''} ${(q?.choices || []).join(' ')} ${q?.solution || ''} ${q?.topic || ''} ${q?.sourceExcerpt || ''} `.toLowerCase();
  const tax = classifySectionAndTopicByTaxonomy(`${richLow} ${pageText.slice(0, 260)}`);
  const taxTopicLow = (tax.topic || '').toLowerCase();
  const taxTokens = topicTokens(tax.topic || '');

  let best = { chapter: '', topic: '', score: 0, matchReason: 'unmatched' };
  for (const ch of chapters) {
    const chTokens = topicTokens(ch.title);
    const chBonus = chTokens.some((tk) => richLow.includes(tk)) || (tax.section && ch.title.toLowerCase().includes(tax.section.toLowerCase().split(' ')[0])) ? 1.2 : 0;

    for (const t of ch.topics || []) {
      const cleaned = cleanSectionPrefix(t.title).toLowerCase();
      let score = 0;
      let reason = 'topic-exact';

      if (cleaned.length >= 3 && richLow.includes(cleaned)) score += 6;
      const tToks = topicTokens(t.title);
      if (tToks.length) {
        let hits = 0;
        for (const tk of tToks) {
          if (richLow.includes(tk)) hits++;
        }
        score += (hits / tToks.length) * 4.2 + Math.min(hits, 3) * 0.6;
      }

      // Bridge via web-backed competitive exam taxonomy (e.g. "complete a work in 12 days" -> "Time & Work"!)
      if (taxTopicLow && cleaned.length >= 3) {
        if (cleaned.includes(taxTopicLow) || taxTopicLow.includes(cleaned)) {
          score += 5.5;
          reason = 'taxonomy-bridge';
        } else if (taxTokens.length && tToks.length) {
          const shared = taxTokens.filter((tk) => tToks.includes(tk)).length;
          if (shared > 0) {
            score += (shared / Math.max(taxTokens.length, tToks.length)) * 4.5;
            reason = 'taxonomy-bridge';
          }
        }
      }

      // Small boost if the question's existing topic name matches
      if (q?.topic && cleanSectionPrefix(q.topic).toLowerCase() === cleaned && cleaned.length >= 3) {
        score += 3.5;
      }

      score += chBonus * 0.4;
      if (score > best.score) {
        best = { chapter: ch.title, topic: t.title, score, matchReason: reason };
      }
    }

    // Chapter-only fallback when chapter has no topics
    if (!(ch.topics || []).length && chBonus > 0 && chBonus + 1.2 > best.score) {
      best = { chapter: ch.title, topic: ch.title, score: chBonus + 1.2, matchReason: 'chapter-match' };
    }
  }

  if (best.score >= 2.2) {
    return {
      chapter: best.chapter,
      topic: best.topic,
      confidence: Math.min(1, best.score / 8),
      matchReason: best.matchReason,
    };
  }
  return { chapter: '', topic: tax.topic || q?.topic || '', confidence: 0, matchReason: 'unmatched' };
}

/* ==========================================================================
   Strict 3-Stage Organizer:
   1) Build Subject -> Chapter -> Topic tree from Primary PDF Contents/Bookmarks or Official Syllabus.
   2) Organize Primary PDF questions strictly into those Chapters & Topics.
   3) Route matching questions from OTHER PDFs into the EXACT SAME Chapter -> Topic sections.
   ========================================================================== */
export async function organizeFolderBySyllabusAndContents(folderId, onProgress = null, opts = {}) {
  const {
    useAI = false,
    officialSyllabus = null,
    primaryDocId = '',
    mergeOtherPdfs = true,
    extraDocIds = [],
  } = opts;
  const emit = (stage, pct, detail = '') => { if (onProgress) onProgress({ stage, pct, detail }); };

  const [folder, allDocs, allQs] = await Promise.all([
    db.get('folders', folderId),
    db.getAll('documents'),
    db.getAll('questions'),
  ]);
  if (!folder) throw new Error('Folder not found.');

  const folderDocs = allDocs.filter((d) => d.folderId === folderId);
  const extraDocs = allDocs.filter((d) => extraDocIds.includes(d.id) && d.folderId !== folderId);

  // STEP 1 — Pick primary PDF (one with Contents/Bookmarks, or explicitly chosen) & build Chapter -> Topic tree
  let primaryDoc = null;
  if (primaryDocId) primaryDoc = allDocs.find((d) => d.id === primaryDocId) || null;
  if (!primaryDoc && folderDocs.length) {
    // Score folder PDFs by richness of bookmarks / Contents / page count
    const scoreDoc = (d) => {
      let s = (d.bookmarks?.length || 0) * 5 + (d.docType === 'reference' ? 6 : 0) + Math.min(d.pageCount || 0, 50) * 0.1;
      const front = (d.pages || []).slice(0, 12).map((p) => p.text || '').join('\n');
      if (/(?:table\s+of\s+contents|\bcontents\b|syllabus|index)/i.test(front)) s += 15;
      if (/(?:chapter|unit|module)\s*\d/i.test(front)) s += 6;
      return s;
    };
    primaryDoc = [...folderDocs].sort((a, b) => scoreDoc(b) - scoreDoc(a))[0];
  }

  emit('Step 1: Building Chapters & Topics', 16, officialSyllabus ? `Official Syllabus: ${officialSyllabus.subject || officialSyllabus.exam}` : (primaryDoc?.fileName || 'Scanning contents...'));
  const treeResult = await buildChapterTopicHierarchy(primaryDoc, { useAI, officialSyllabus });
  let chapters = treeResult.chapters || [];

  // If primary doc had no TOC/bookmarks, scan other folder PDFs to see if one carries a Contents page
  if (!chapters.length && folderDocs.length > 1) {
    for (const candidate of folderDocs) {
      if (primaryDoc && candidate.id === primaryDoc.id) continue;
      const alt = await buildChapterTopicHierarchy(candidate, { useAI, officialSyllabus });
      if (alt.chapters.length) {
        primaryDoc = candidate;
        chapters = alt.chapters;
        treeResult.source = alt.source;
        treeResult.tocPage = alt.tocPage;
        treeResult.subject = alt.subject;
        break;
      }
    }
  }

  if (primaryDoc && chapters.length) {
    primaryDoc.syllabusTree = chapters;
    primaryDoc.rawContentsText = treeResult.rawContentsText || primaryDoc.rawContentsText || '';
    primaryDoc.contentsPageNums = treeResult.contentsPageNums || primaryDoc.contentsPageNums || [];
    await db.put('documents', primaryDoc);
  }

  // Build lookup & compatibility flat topicMeta
  const flatTopics = flattenTreeTopics(chapters);
  const topicList = flatTopics.map((x) => x.topic);
  const topicMeta = { ...(folder.topicMeta || {}) };
  for (const ft of flatTopics) {
    topicMeta[ft.topic] = {
      ...(topicMeta[ft.topic] || {}),
      chapter: ft.chapter,
      source: ft.source || treeResult.source,
      startPage: ft.startPage || null,
      endPage: ft.endPage || null,
      tocPage: treeResult.tocPage || null,
      docName: ft.docName || primaryDoc?.fileName || '',
      pdfSources: [...new Set([...(topicMeta[ft.topic]?.pdfSources || []), ...(ft.docName ? [ft.docName] : [])])],
    };
  }

  // Helper to ensure every question has accurate structure + Bloom difficulty
  const docMap = Object.fromEntries(allDocs.map((d) => [d.id, d]));
  const enrichQuestionMeta = (q, srcDoc) => {
    const struct = analyzeQuestionStructure(q.text, q.sourceExcerpt || '');
    const heur = classifyDifficultyHeuristic(`${q.text} ${q.solution || ''}`);
    const srcPg = srcDoc?.pages?.find((p) => p.pageNum === Number(q.sourcePage || 1));
    const pageHdr = srcPg ? detectPageSectionHeader(srcPg.text) : null;
    const tax = classifySectionAndTopicByTaxonomy(`${q.text || ''} ${(q.choices || []).join(' ')} ${q.solution || ''}`);
    q.questionType = struct.questionType;
    q.isGrouped = struct.isGrouped;
    q.subQuestionCount = struct.subQuestionCount;
    q.groupingKind = struct.groupingKind;
    if (struct.subQuestions.length) q.subQuestions = struct.subQuestions;
    if (tax.section) q.examSection = tax.section;
    else if (pageHdr?.section) q.examSection = pageHdr.section;
    if ((!q.subject || q.subject === 'General') && (treeResult.subject || q.examSection)) {
      q.subject = treeResult.subject || q.examSection.replace(/\s*\([^)]*\)\s*$/, '');
    }
    q.difficulty = heur.difficulty;
    q.bloomLevel = heur.bloomLevel;
    q.difficultyReason = heur.reason;
    q.updatedAt = Date.now();
  };

  // Deduplication index across this folder's questions
  const folderQs = allQs.filter((q) => q.folderId === folderId);
  const byStem = new Map();
  for (const q of folderQs) byStem.set(normalizeStemKey(q.text), q);

  let primaryOrganized = 0;
  let mergedFromOthers = 0;
  let unmatchedCount = 0;
  let questionsAdded = 0;

  // STEP 2 — Strictly extract & organize PRIMARY PDF questions into its Chapters & Topics
  if (primaryDoc) {
    emit('Step 2: Organizing Primary PDF', 45, primaryDoc.fileName);
    const extractedPrimary = extractQuestionsFromDoc(primaryDoc, topicList);
    for (const q of extractedPrimary) {
      const k = normalizeStemKey(q.text);
      if (byStem.has(k)) continue;
      q.folderId = folderId;
      byStem.set(k, q);
      folderQs.push(q);
      questionsAdded++;
    }
  }

  for (const q of folderQs) {
    if (!primaryDoc || q.sourceDocId !== primaryDoc.id) continue;
    const srcPg = primaryDoc.pages?.find((p) => p.pageNum === Number(q.sourcePage || 1));
    const hit = matchQuestionToChapterTopic(q, chapters, { isPrimaryDoc: true, pageText: srcPg?.text || '' });
    if (hit.chapter) {
      q.chapter = hit.chapter;
      q.topic = hit.topic;
      q.matchReason = hit.matchReason;
      if (topicMeta[q.topic]) {
        topicMeta[q.topic].pdfSources = [...new Set([...(topicMeta[q.topic].pdfSources || []), primaryDoc.fileName])];
      }
      primaryOrganized++;
    } else {
      q.matchReason = 'unmatched';
    }
    enrichQuestionMeta(q, primaryDoc);
    await db.put('questions', q);
  }

  // STEP 3 — Cross-PDF Merging: route questions from OTHER PDFs into the EXACT SAME Chapter -> Topic sections!
  const otherDocs = mergeOtherPdfs
    ? [...folderDocs.filter((d) => !primaryDoc || d.id !== primaryDoc.id), ...extraDocs]
    : [];
  const otherDocIdSet = new Set(otherDocs.map((d) => d.id));

  if (otherDocs.length) {
    emit('Step 3: Merging Other PDFs', 68, `Matching ${otherDocs.length} other PDF(s) into same Chapters & Topics...`);
    for (const oDoc of otherDocs) {
      // Include questions already stored from oDoc (even if from another folder when explicitly pulled via extraDocIds)
      const existingFromODoc = allQs.filter((q) => q.sourceDocId === oDoc.id && q.folderId !== folderId);
      const extracted = extractQuestionsFromDoc(oDoc, topicList);
      const candidates = [...existingFromODoc, ...extracted];

      for (const rawQ of candidates) {
        const k = normalizeStemKey(rawQ.text);
        if (byStem.has(k)) continue;
        const srcPg = oDoc.pages?.find((p) => p.pageNum === Number(rawQ.sourcePage || 1));
        const hit = matchQuestionToChapterTopic(rawQ, chapters, { isPrimaryDoc: false, pageText: srcPg?.text || '' });

        const qCopy = {
          ...rawQ,
          id: rawQ.folderId === folderId ? rawQ.id : uid('q'),
          folderId,
        };
        if (hit.chapter) {
          qCopy.chapter = hit.chapter;
          qCopy.topic = hit.topic;
          qCopy.matchReason = `merged:${hit.matchReason}`;
          if (topicMeta[qCopy.topic]) {
            topicMeta[qCopy.topic].pdfSources = [...new Set([...(topicMeta[qCopy.topic].pdfSources || []), oDoc.fileName])];
          }
          mergedFromOthers++;
        } else {
          // Keep unmatched questions honest in an explicit bucket rather than stuffing them into a wrong topic
          const fallbackTopic = rawQ.topic || 'Additional Questions';
          qCopy.chapter = 'Unmatched / Additional Topics';
          qCopy.topic = fallbackTopic;
          qCopy.matchReason = 'unmatched';
          unmatchedCount++;
          let addCh = chapters.find((c) => c.title === 'Unmatched / Additional Topics');
          if (!addCh) {
            addCh = { id: 'ch_unmatched', title: 'Unmatched / Additional Topics', source: 'other-pdf', docName: oDoc.fileName, topics: [] };
            chapters.push(addCh);
          }
          if (!addCh.topics.some((t) => t.title.toLowerCase() === fallbackTopic.toLowerCase())) {
            addCh.topics.push({ title: fallbackTopic, source: 'other-pdf', docName: oDoc.fileName });
          }
          topicMeta[fallbackTopic] = {
            ...(topicMeta[fallbackTopic] || {}),
            chapter: 'Unmatched / Additional Topics',
            source: 'other-pdf',
            pdfSources: [...new Set([...(topicMeta[fallbackTopic]?.pdfSources || []), oDoc.fileName])],
          };
        }
        enrichQuestionMeta(qCopy, oDoc);
        byStem.set(k, qCopy);
        folderQs.push(qCopy);
        questionsAdded++;
        await db.put('questions', qCopy);
      }
    }
  }

  // Also re-map any pre-existing questions in this folder belonging to other folder PDFs
  for (const q of folderQs) {
    if (primaryDoc && q.sourceDocId === primaryDoc.id) continue;
    if (!q.chapter || (otherDocIdSet.has(q.sourceDocId) && q.matchReason !== 'unmatched')) {
      const sDoc = docMap[q.sourceDocId];
      const srcPg = sDoc?.pages?.find((p) => p.pageNum === Number(q.sourcePage || 1));
      const hit = matchQuestionToChapterTopic(q, chapters, { isPrimaryDoc: false, pageText: srcPg?.text || '' });
      if (hit.chapter) {
        q.chapter = hit.chapter;
        q.topic = hit.topic;
        q.matchReason = otherDocIdSet.has(q.sourceDocId) ? `merged:${hit.matchReason}` : hit.matchReason;
        if (sDoc?.fileName && topicMeta[q.topic]) {
          topicMeta[q.topic].pdfSources = [...new Set([...(topicMeta[q.topic].pdfSources || []), sDoc.fileName])];
        }
        mergedFromOthers++;
      } else if (!q.chapter) {
        q.chapter = 'Unmatched / Additional Topics';
        unmatchedCount++;
      }
      enrichQuestionMeta(q, sDoc);
      await db.put('questions', q);
    }
  }

  // Optional AI pass only on remaining unmatched/ambiguous items
  let aiModel = 'Fast Local';
  if (useAI) {
    const unmatchedQs = folderQs.filter((q) => q.matchReason === 'unmatched' || !q.chapter);
    if (unmatchedQs.length) {
      emit('AI refining unmatched Qs', 82, `${unmatchedQs.length} question(s) → studydesk-qwen...`);
      const resAi = await analyzeQuestionsWithAI(unmatchedQs, topicList, primaryDoc?.bookmarks || [], onProgress, { useAI: true, docMap });
      aiModel = resAi.model;
      // Re-match AI-tagged questions back into the exact Chapter -> Topic tree
      for (const q of unmatchedQs) {
        const hit = matchQuestionToChapterTopic(q, chapters, { isPrimaryDoc: false });
        if (hit.chapter) {
          q.chapter = hit.chapter;
          q.topic = hit.topic;
          q.matchReason = 'ai-matched';
          await db.put('questions', q);
        }
      }
    }
  }

  // Build Short Notes matched by Topic from Notes PDFs in the folder
  emit('Matching Short Notes', 90, 'Aligning Notes PDFs with Chapter & Topic tree...');
  let notesBuilt = 0;
  const notesPdfs = folderDocs.filter((d) => (d.docType || 'notes') === 'notes');
  if (notesPdfs.length && topicList.length) {
    const existingNotes = await db.getAll('notes');
    for (const np of notesPdfs) {
      const missingTopics = topicList.filter(
        (t) => !existingNotes.some((n) => n.folderId === folderId && (n.topic || '').toLowerCase() === t.toLowerCase())
      );
      if (missingTopics.length) {
        const built = await autoBuildShortNotesByTopic(np, missingTopics.slice(0, 14), folderId);
        notesBuilt += built.length;
      }
    }
  }

  const finalTopicNames = [...new Set([...flattenTreeTopics(chapters).map((x) => x.topic), ...(folder.topics || [])])];
  const setSummaries = summarizeSetStructures(folderQs, finalTopicNames);

  folder.syllabusTree = chapters;
  folder.syllabusMeta = {
    source: treeResult.source,
    subject: treeResult.subject || folder.subjects?.[0] || folder.name,
    tocPage: treeResult.tocPage || null,
    contentsPageNums: treeResult.contentsPageNums || [],
    rawContentsText: treeResult.rawContentsText || '',
    primaryDocId: primaryDoc?.id || '',
    primaryDocName: primaryDoc?.fileName || '',
    updatedAt: Date.now(),
  };
  folder.topics = finalTopicNames;
  folder.topicMeta = topicMeta;
  folder.setSummaries = setSummaries;
  await db.put('folders', folder);

  emit('Done', 100, `${chapters.length} chapters · ${flatTopics.length} topics`);
  return {
    chaptersCount: chapters.length,
    topicsCount: flatTopics.length,
    source: treeResult.source,
    primaryDocName: primaryDoc?.fileName || '',
    tocPage: treeResult.tocPage || null,
    primaryOrganized,
    mergedFromOthers,
    unmatchedCount,
    questionsAdded,
    notesBuilt,
    model: aiModel,
  };
}

export async function pullOtherPdfsIntoFolderTree(folderId, extraDocIds = [], onProgress = null) {
  const folder = await db.get('folders', folderId);
  if (!folder) throw new Error('Folder not found.');
  const existingSyllabus = folder.syllabusTree?.length
    ? { subject: folder.syllabusMeta?.subject || folder.name, source: folder.syllabusMeta?.source || 'folder-tree', chapters: folder.syllabusTree }
    : null;
  return organizeFolderBySyllabusAndContents(folderId, onProgress, {
    useAI: false,
    officialSyllabus: existingSyllabus,
    primaryDocId: folder.syllabusMeta?.primaryDocId || '',
    mergeOtherPdfs: true,
    extraDocIds,
  });
}

/* ==========================================================================
   Smart PDF Auto-Classifier & Topic Discoverer (AI + local heuristic)
   ========================================================================== */
export function detectDocTypeHeuristic(doc) {
  const joined = (doc.pages || []).map((p) => p.text || '').join('\n');
  const qHits = (joined.match(/(?:^|\n)\s*(?:Q(?:uestion)?\s*\.?\s*\d{1,3}[.):\-]|\d{1,3}\s*[.)])\s+[\s\S]{10,200}?\(?[Aa][).:]/g) || []).length;
  const hasKey = /(?:answer\s*key|detailed\s*solutions|hints?\s*&\s*explanations?|multiple\s*choice)/i.test(joined);
  if (qHits >= 2 || (hasKey && qHits >= 1)) return 'questions';
  if (/(?:syllabus|course\s*outline|grading\s*policy|table\s*of\s*contents|curriculum)/i.test(joined.slice(0, 1200))) return 'reference';
  return 'notes';
}

export function discoverTopicsFromDoc(doc, maxTopics = 6) {
  const sentences = collectSentencesFromDocs([doc]);
  const rawHeadings = [];
  for (const pg of doc.pages || []) {
    for (const line of String(pg.text || '').split(/\r?\n/)) {
      const t = line.trim();
      if (t.length >= 4 && t.length <= 48 && /^[A-Z][A-Za-z0-9 &/\-:,]+$/.test(t) && !/(?:answer|solution|page|question|option|copyright|chapter \d+$)/i.test(t)) {
        const wc = t.split(/\s+/).length;
        if (wc >= 1 && wc <= 5) rawHeadings.push(t.replace(/[:\-]+$/, '').trim());
      }
    }
  }
  const uniqueHeadings = [];
  const seen = new Set();
  for (const h of rawHeadings) {
    const k = h.toLowerCase();
    if (!seen.has(k)) { seen.add(k); uniqueHeadings.push(h); }
    if (uniqueHeadings.length >= maxTopics) break;
  }
  if (uniqueHeadings.length >= 2) return uniqueHeadings;

  const terms = extractKeyTerms(sentences).slice(0, maxTopics);
  const out = [...uniqueHeadings];
  for (const tm of terms) {
    const pretty = tm.term.charAt(0).toUpperCase() + tm.term.slice(1);
    if (!seen.has(pretty.toLowerCase())) { seen.add(pretty.toLowerCase()); out.push(pretty); }
    if (out.length >= maxTopics) break;
  }
  return out.length ? out : [doc.topic || doc.subject || 'General'];
}

export function matchTextToTopic(text, knownTopics = [], fallback = 'General') {
  const low = String(text || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const topic of knownTopics) {
    const words = String(topic).toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    let score = 0;
    if (low.includes(String(topic).toLowerCase())) score += 5;
    for (const w of words) if (low.includes(w)) score += 1;
    if (score > bestScore) { bestScore = score; best = topic; }
  }
  return best || fallback;
}

export async function autoBuildShortNotesByTopic(doc, topics = [], folderId = '') {
  const sentences = collectSentencesFromDocs([doc]);
  if (!sentences.length || !topics.length) return [];
  const created = [];
  for (const topic of topics) {
    const tLow = topic.toLowerCase();
    const words = tLow.split(/\s+/).filter((w) => w.length >= 3);
    const matched = sentences.filter((s) => {
      const sl = s.text.toLowerCase();
      return sl.includes(tLow) || words.some((w) => sl.includes(w));
    }).slice(0, 8);
    if (!matched.length) continue;

    const noteRec = {
      id: uid('note'),
      folderId: folderId || doc.folderId || '',
      docIds: [doc.id],
      type: 'concise',
      title: `Short Notes — ${topic}`,
      subject: doc.subject || 'General',
      topic,
      unverified: true,
      model: 'Auto-Matched Notes',
      sourceRefs: matched.slice(0, 3).map((m) => ({ docName: doc.fileName, page: m.page })),
      content: `### ${topic}\n\n${matched.map((m) => `- ${m.text} *(${doc.fileName}, p. ${m.page})*`).join('\n')}\n\n> *Auto-matched from **${doc.fileName}** · Marked **Unverified**.*`,
      createdAt: Date.now(),
    };
    await db.put('notes', noteRec);
    created.push(noteRec);
  }
  return created;
}

/* ==========================================================================
   Automatic Question Extractor (matches inline + end-of-PDF answers & solutions!)
   ========================================================================== */
export function extractQuestionsFromDoc(doc, knownTopics = []) {
  const extracted = [];
  const fullTextByPage = (doc.pages || []).map((p) => ({ pageNum: p.pageNum, text: String(p.text || '') }));
  if (!fullTextByPage.length) return extracted;

  // 1) Scan ALL pages for Answer Keys & Detailed Solutions sections
  const answerKey = new Map();
  const solutionMap = new Map();
  const solutionPageMap = new Map();
  let inSolutionSection = false;

  for (const { pageNum, text } of fullTextByPage) {
    if (/(?:answer\s*key|detailed\s*solutions?|hints?\s*(?:&|and)\s*explanations?|answers?\s*(?:&|and)\s*explanations?|^solutions\s*$)/im.test(text)) {
      inSolutionSection = true;
    }

    // Parse compact answer key entries anywhere in answer/solution pages (or if explicitly labeled)
    if (inSolutionSection || /answer\s*key/i.test(text)) {
      const keyPairs = text.matchAll(/(?:Q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*[.\-):]\s*\(?([A-Da-d])\)?(?=\s|$|,|;|\.)/g);
      for (const km of keyPairs) {
        const num = Number(km[1]);
        const idx = km[2].toUpperCase().charCodeAt(0) - 65;
        if (num >= 1 && num <= 500 && !answerKey.has(num)) {
          answerKey.set(num, idx);
          solutionPageMap.set(num, pageNum);
        }
      }
    }

    // Parse numbered solution blocks when inside a Solutions section
    if (inSolutionSection) {
      const solStartRe = /(?:^|\n)\s*(?:Sol(?:ution)?|Exp(?:lanation)?|Q(?:uestion)?|Ans(?:wer)?)?\s*\.?\s*(\d{1,3})\s*[.):\-]\s+/gi;
      const solStarts = [...text.matchAll(solStartRe)];
      for (let i = 0; i < solStarts.length; i++) {
        const sm = solStarts[i];
        const num = Number(sm[1]);
        const start = sm.index + sm[0].length;
        const end = i + 1 < solStarts.length ? solStarts[i + 1].index : text.length;
        const body = text.slice(start, end).replace(/\s+/g, ' ').trim();
        if (body.length >= 12 && body.length <= 1200) {
          // Skip lines that are just options from an unlabelled question page
          if (/\(?[Aa][).:]\s+/.test(body) && /\(?[Bb][).:]\s+/.test(body) && /\(?[Cc][).:]\s+/.test(body)) continue;
          const inlineAns = body.match(/^(?:Correct\s*(?:Answer|Option)?|Ans(?:wer)?)\s*[:\-]?\s*\(?([A-Da-d])\)?/i)
            || body.match(/^\(?([A-Da-d])\)?\s*[:.\-]/);
          if (inlineAns && !answerKey.has(num)) {
            answerKey.set(num, inlineAns[1].toUpperCase().charCodeAt(0) - 65);
          }
          const prevSol = solutionMap.get(num) || '';
          const looksLikeKeyOnly = /^[A-Da-d]\)?\s*(?:Detailed\s*Solutions?|Solutions?)?$/i.test(body.trim());
          if (!looksLikeKeyOnly && body.length > prevSol.length) {
            solutionMap.set(num, body);
            solutionPageMap.set(num, pageNum);
          }
        }
      }
    }
  }

  // 2) Extract numbered MCQ blocks from every page
  for (const { pageNum, text } of fullTextByPage) {
    if (!text.trim()) continue;
    // Skip pure Answer Key / Solutions header pages if no options are present
    const normalized = text.replace(/\r\n/g, '\n');
    const qStartRe = /(?:^|\n)\s*(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})\s*[.):\-]|(\d{1,3})\s*[.)])\s+/gi;
    const starts = [...normalized.matchAll(qStartRe)];
    if (!starts.length) continue;

    for (let idx = 0; idx < starts.length; idx++) {
      const m = starts[idx];
      const qNum = Number(m[1] || m[2] || idx + 1);
      const blockStart = m.index + m[0].length;
      const blockEnd = idx + 1 < starts.length ? starts[idx + 1].index : normalized.length;
      const block = normalized.slice(blockStart, blockEnd).trim();
      if (block.length < 18 || block.length > 2200) continue;

      const optRegex = /(?:^|[\s\n])\(?([A-Da-d])[).:]\s+([\s\S]*?)(?=(?:[\s\n]\(?[A-Da-d][).:]\s+)|(?:[\s\n](?:Ans(?:wer)?|Correct|Sol(?:ution)?|Explanation)\s*[:\-])|$)/gi;
      const opts = [...block.matchAll(optRegex)];
      const letterMap = {};
      let firstOptIdx = -1;
      for (const om of opts) {
        const key = om[1].toUpperCase();
        if (!letterMap[key]) {
          const val = om[2].replace(/\s+/g, ' ').trim();
          if (val && val.length <= 280) {
            letterMap[key] = val;
            if (firstOptIdx === -1) firstOptIdx = om.index;
          }
        }
      }

      const has4 = letterMap.A && letterMap.B && letterMap.C && letterMap.D;
      const has3 = !has4 && letterMap.A && letterMap.B && letterMap.C;
      if (!has4 && !has3) continue;

      const qStem = block.slice(0, firstOptIdx).replace(/\s+/g, ' ').trim();
      if (qStem.length < 12) continue;

      const choices = has4
        ? [letterMap.A, letterMap.B, letterMap.C, letterMap.D]
        : [letterMap.A, letterMap.B, letterMap.C, 'None of the above'];

      // Match inline first, then end-of-PDF Answer Key / Solutions section!
      const ansMatch = block.match(/(?:Ans(?:wer)?|Correct\s*(?:Answer|Option)?)\s*[:\-]\s*\(?([A-Da-d])\)?\b/i);
      const solMatch = block.match(/(?:Sol(?:ution)?|Explanation|Hint)\s*[:\-]\s*([\s\S]{5,600})/i);

      let correctIndex = 0;
      let hasExplicitAnswer = false;
      let answerSourcePage = pageNum;
      if (ansMatch) {
        correctIndex = ansMatch[1].toUpperCase().charCodeAt(0) - 65;
        hasExplicitAnswer = true;
      } else if (answerKey.has(qNum)) {
        correctIndex = answerKey.get(qNum);
        hasExplicitAnswer = true;
        answerSourcePage = solutionPageMap.get(qNum) || pageNum;
      }

      let solution = solMatch ? solMatch[1].replace(/\s+/g, ' ').trim() : '';
      if (!solution && solutionMap.has(qNum)) {
        solution = solutionMap.get(qNum);
        answerSourcePage = solutionPageMap.get(qNum) || answerSourcePage;
      }
      if (solution && answerSourcePage !== pageNum) {
        solution = `${solution} (Matched from p. ${answerSourcePage})`;
      }

      const diffInfo = classifyDifficultyHeuristic(`${qStem} ${solution}`);
      const struct = analyzeQuestionStructure(qStem, block);
      const bmHit = matchPageToBookmark(pageNum, doc.bookmarks || []);
      const topic = bmHit
        ? bmHit.title
        : matchTextToTopic(`${qStem} ${solution}`, knownTopics, doc.topic || doc.subject || 'General');

      extracted.push({
        id: uid('q'),
        text: qStem,
        choices,
        correctIndex: Math.min(3, Math.max(0, correctIndex)),
        solution,
        topic,
        subject: doc.subject || 'General',
        folderId: doc.folderId || '',
        questionType: struct.questionType,
        isGrouped: struct.isGrouped,
        subQuestionCount: struct.subQuestionCount,
        subQuestions: struct.subQuestions,
        difficulty: diffInfo.difficulty,
        difficultyReason: `${diffInfo.reason} (Copied from PDF${hasExplicitAnswer ? `, Answer matched p.${answerSourcePage}` : ''})`,
        sourceDocId: doc.id,
        sourceDocName: doc.fileName,
        sourcePage: pageNum,
        answerSourcePage: hasExplicitAnswer ? answerSourcePage : null,
        sourceExcerpt: block.slice(0, 320).replace(/\s+/g, ' ').trim(),
        origin: 'pdf',
        verified: hasExplicitAnswer,
        aiGeneratedAnswer: false,
        createdAt: Date.now(),
      });
    }
  }

  return extracted;
}

export async function ingestPdfFile(file, options = {}, onProgress = null) {
  const {
    folderId = '',
    docType = 'notes',
    subject = 'General',
    chapter = '',
    topic = '',
    autoOcr = false,
    ocrLang = 'eng',
  } = options;

  const emit = (stage, pct, detail = '') => {
    if (onProgress) onProgress({ stage, pct: Math.round(pct), detail });
  };

  emit('Reading PDF', 5, `Loading ${file.name}`);
  const arrayBuffer = await file.arrayBuffer();
  // Preserve exact untouched original PDF Blob separately
  const originalBlob = new Blob([arrayBuffer.slice(0)], { type: 'application/pdf' });

  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer.slice(0)),
    disableFontFace: true,
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  const pages = [];
  let scannedCount = 0;

  for (let p = 1; p <= pageCount; p++) {
    const basePct = 10 + ((p - 1) / pageCount) * (autoOcr ? 55 : 85);
    emit('Extracting text', basePct, `${file.name} · page ${p}/${pageCount}`);

    let rawText = '';
    let width = 595;
    let height = 842;
    try {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      width = Math.round(viewport.width);
      height = Math.round(viewport.height);
      const textContent = await page.getTextContent();
      rawText = reconstructPageLinesByY(textContent);
    } catch {
      rawText = '';
    }

    const isScanned = rawText.length < 40;
    if (isScanned) scannedCount++;
    const clutterRes = rawText ? cleanOcrClutter(rawText) : { text: '', removedCount: 0 };

    pages.push({
      pageNum: p,
      originalText: rawText,
      text: clutterRes.text,
      clutterRemoved: clutterRes.removedCount,
      corrected: false,
      isScanned,
      ocrDone: false,
      ocrConfidence: null,
      wordCount: countWords(clutterRes.text),
      width,
      height,
      watermarkRegions: [],
    });
  }

  // Automatic local Tesseract OCR on scanned pages
  if (autoOcr && scannedCount > 0) {
    let ocrIndex = 0;
    for (const pg of pages) {
      if (!pg.isScanned) continue;
      ocrIndex++;
      try {
        const canvas = document.createElement('canvas');
        const page = await pdfDoc.getPage(pg.pageNum);
        const vp = page.getViewport({ scale: 1.8 });
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;

        const result = await runOcrOnSource(canvas, {
          lang: ocrLang,
          preprocess: true,
          onProgress: (m) => {
            const p = 65 + (((ocrIndex - 1) + m.progress / 100) / scannedCount) * 32;
            emit(`OCR page ${pg.pageNum}`, p, `${m.stage} (${ocrIndex}/${scannedCount})`);
          },
        });
        if (result.text) {
          pg.originalText = result.rawText || result.text;
          pg.text = result.text;
          pg.clutterRemoved = (pg.clutterRemoved || 0) + (result.clutterRemoved || 0);
          pg.wordCount = countWords(result.text);
        }
        pg.ocrDone = true;
        pg.ocrConfidence = result.confidence;
      } catch (err) {
        pg.ocrError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  // Read real PDF bookmarks (Outline), and fall back to printed TOC / "Set N" pages (e.g. page 8!)
  emit('Reading bookmarks & sets', 87, 'Scanning PDF outline and Contents/Sets pages...');
  let bookmarks = await extractPdfBookmarks(pdfDoc, pageCount);
  if (!bookmarks.length) {
    bookmarks = extractPrintedSetsAndToc({ fileName: file.name, pageCount, pages });
  }

  // Auto-detect PDF category (notes vs questions vs reference) if requested
  const tempDoc = { fileName: file.name, pages, bookmarks, subject: subject || 'General', topic: topic || '' };
  const resolvedDocType = docType === 'auto'
    ? detectDocTypeHeuristic(tempDoc)
    : ['notes', 'questions', 'reference'].includes(docType)
    ? docType
    : 'notes';

  // Compress extracted text into a real .txt.gz blob to minimize storage
  emit('Compressing text', 90, 'Packing extracted text as .txt.gz...');
  const combinedText = buildCombinedDocumentText(tempDoc);
  const compressed = await compressTextToGzip(combinedText);

  // Discover topic sections (prefers real PDF bookmarks -> Ollama AI -> headings!)
  const targetFolder = folderId ? await db.get('folders', folderId) : null;
  const discoveredTopics = await discoverTopicsWithAI(tempDoc, bookmarks, 10);
  const knownTopics = [...new Set([...(targetFolder?.topics || []), ...discoveredTopics])];

  const docRecord = {
    id: uid('doc'),
    fileName: file.name,
    fileSize: file.size,
    folderId,
    docType: resolvedDocType,
    subject: subject || targetFolder?.subjects?.[0] || 'General',
    chapter: chapter || '',
    topic: topic || discoveredTopics[0] || '',
    bookmarks,
    detectedTopics: discoveredTopics,
    pageCount,
    isScanned: scannedCount > 0,
    scannedPages: scannedCount,
    hasOriginalBlob: true,
    originalBlob,
    compressedTextBlob: compressed.blob,
    textCodec: compressed.codec,
    rawTextBytes: compressed.rawBytes,
    compressedTextBytes: compressed.compressedBytes,
    extractedQuestionCount: 0,
    autoNotesCount: 0,
    pages,
    createdAt: Date.now(),
  };

  // Automatically copy existing MCQs + matched Answers & Solutions from the PDF
  emit('Scanning questions', 94, 'Matching questions, answers & solutions...');
  const copiedQuestions = extractQuestionsFromDoc(docRecord, knownTopics);
  docRecord.extractedQuestionCount = copiedQuestions.length;
  for (const q of copiedQuestions) {
    await db.put('questions', q);
  }

  // Update folder/subfolder topics automatically from uploaded PDF
  const finalTopics = [...new Set([
    ...(targetFolder?.topics || []),
    ...copiedQuestions.map((q) => q.topic),
    ...(resolvedDocType === 'notes' ? discoveredTopics : []),
  ])].filter(Boolean);

  if (targetFolder) {
    targetFolder.topics = finalTopics;
    const meta = { ...(targetFolder.topicMeta || {}) };
    for (const bm of bookmarks) {
      meta[bm.title] = { source: 'bookmark', startPage: bm.pageNum, endPage: bm.endPage, docName: file.name };
    }
    targetFolder.topicMeta = meta;
    await db.put('folders', targetFolder);
  }

  // When a Notes PDF is uploaded, automatically create topic-matched short notes!
  if (resolvedDocType === 'notes' && finalTopics.length) {
    emit('Creating short notes', 97, 'Matching notes to topics...');
    const createdNotes = await autoBuildShortNotesByTopic(docRecord, finalTopics.slice(0, 8), folderId);
    docRecord.autoNotesCount = createdNotes.length;
  }

  await db.put('documents', docRecord);
  const savedPct = compressed.rawBytes > 0 ? Math.round((1 - compressed.compressedBytes / compressed.rawBytes) * 100) : 0;
  emit('Done', 100, `${file.name} · ${resolvedDocType} · ${savedPct}% compressed · ${copiedQuestions.length} Qs matched`);
  return docRecord;
}

/**
 * Renders either the real PDF page from doc.originalBlob (via PDF.js)
 * OR a crisp synthetic page preview for built-in sample documents.
 */
export async function renderDocPageToCanvas(doc, pageNum, canvas, scale = 1.35) {
  const pg = (doc.pages || []).find((p) => p.pageNum === Number(pageNum)) || doc.pages?.[0];
  if (doc.originalBlob) {
    const pdfjs = await loadPdfJs();
    const ab = await doc.originalBlob.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(ab) }).promise;
    const safeNum = Math.min(Math.max(1, Number(pageNum) || 1), pdf.numPages);
    const page = await pdf.getPage(safeNum);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    if (pg?.watermarkRegions?.length) {
      applyWatermarkCoverToCanvas(canvas, pg.watermarkRegions);
    }
    return { width: canvas.width, height: canvas.height, isSynthetic: false };
  }

  // Synthetic faithful page sheet for sample docs
  const w = Math.round((pg?.width || 595) * (scale * 0.85));
  const h = Math.round((pg?.height || 842) * (scale * 0.85));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = pg?.isScanned ? '#f7f4ec' : '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper border
  ctx.strokeStyle = '#d8dce5';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Header band
  const pad = Math.round(w * 0.08);
  ctx.fillStyle = '#6366f1';
  ctx.fillRect(pad, Math.round(pad * 0.72), w - pad * 2, 3);

  ctx.fillStyle = '#475569';
  ctx.font = `600 ${Math.max(10, Math.round(w * 0.022))}px Inter, sans-serif`;
  ctx.fillText(doc.fileName, pad, Math.round(pad * 0.6));
  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${doc.pageCount}`, w - pad, Math.round(pad * 0.6));
  ctx.textAlign = 'left';

  // Sample watermark band (shows region covering demo!)
  if (pg?.isScanned) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${Math.max(14, Math.round(w * 0.042))}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('SAMPLE SCAN · STUDYDESK', w / 2, h * 0.91);
    ctx.restore();
  }

  // Body title
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${Math.max(14, Math.round(w * 0.032))}px Inter, sans-serif`;
  ctx.fillText(`${doc.subject || 'Notes'} — ${doc.topic || doc.chapter || 'Excerpt'}`, pad, pad * 1.45);

  // Word-wrap extracted text
  ctx.fillStyle = '#1e293b';
  const fontSize = Math.max(12, Math.round(w * 0.025));
  ctx.font = `400 ${fontSize}px Inter, sans-serif`;
  const lineH = fontSize * 1.6;
  const maxWidth = w - pad * 2;
  const words = String(pg?.text || '').split(/\s+/);
  let line = '';
  let y = pad * 2.05;

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth) {
      ctx.fillText(line, pad, y);
      line = word;
      y += lineH;
      if (y > h - pad * 1.5) break;
    } else {
      line = test;
    }
  }
  if (line && y <= h - pad * 1.5) ctx.fillText(line, pad, y);

  // Footer note
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 ${Math.max(9, Math.round(w * 0.018))}px Inter, sans-serif`;
  ctx.fillText('Built-in sample preview · Upload any PDF to render real PDF.js pages', pad, h - pad * 0.5);

  if (pg?.watermarkRegions?.length) {
    applyWatermarkCoverToCanvas(canvas, pg.watermarkRegions);
  }
  return { width: w, height: h, isSynthetic: true };
}

export function applyWatermarkCoverToCanvas(canvas, regions = []) {
  const ctx = canvas.getContext('2d');
  for (const r of regions) {
    const x = Math.round(r.x * canvas.width);
    const y = Math.round(r.y * canvas.height);
    const w = Math.round(r.w * canvas.width);
    const h = Math.round(r.h * canvas.height);
    if (r.mode === 'blur') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = r.color || '#ffffff';
      ctx.fillRect(x, y, w, h);
    }
  }
}

export function hexToRgbNorm(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16) || 0xffffff;
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Exports a COPY of a PDF with solid region cover rectangles (watermark covering).
 * Never alters the stored original PDF.
 */
export async function exportCoveredPdfCopy(doc, regionsByPage = {}) {
  if (!doc.originalBlob) {
    throw new Error('This is a built-in sample document without a raw PDF binary. Upload a real PDF to export a covered copy.');
  }
  const PDFLib = await loadPdfLib();
  const ab = await doc.originalBlob.arrayBuffer();
  const pdfDoc = await PDFLib.PDFDocument.load(ab);
  const pages = pdfDoc.getPages();

  pages.forEach((page, idx) => {
    const pNum = idx + 1;
    const regions = regionsByPage[pNum] || doc.pages?.find((p) => p.pageNum === pNum)?.watermarkRegions || [];
    const { width, height } = page.getSize();
    for (const r of regions) {
      const c = hexToRgbNorm(r.color || '#ffffff');
      page.drawRectangle({
        x: r.x * width,
        y: height - (r.y + r.h) * height,
        width: r.w * width,
        height: r.h * height,
        color: PDFLib.rgb(c.r, c.g, c.b),
        opacity: r.mode === 'blur' ? 0.92 : 1,
      });
    }
  });

  const outBytes = await pdfDoc.save();
  return new Blob([outBytes], { type: 'application/pdf' });
}

/* ==========================================================================
   Local Ollama AI Client (prefers server.mjs proxy to avoid CORS)
   ========================================================================== */
export async function getOllamaConfig() {
  const host = (await db.getSetting('ollamaHost', DEFAULT_OLLAMA_HOST)) || DEFAULT_OLLAMA_HOST;
  const model = (await db.getSetting('ollamaModel', '')) || '';
  return { host: host.replace(/\/+$/, ''), model };
}

async function ollamaFetch(endpoint, options = {}, customHost = null) {
  const { host } = await getOllamaConfig();
  const targetHost = (customHost || host || DEFAULT_OLLAMA_HOST).replace(/\/+$/, '');
  const isLocalProxyCandidate = location.protocol === 'http:' || location.protocol === 'https:';

  // Try StudyDesk local server proxy first (avoids CORS in browser)
  if (isLocalProxyCandidate && endpoint.startsWith('/api/')) {
    try {
      const proxyPath = `/api/ollama${endpoint.slice('/api'.length)}`;
      const res = await fetch(proxyPath, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'X-Ollama-Host': targetHost,
          ...(options.headers || {}),
        },
      });
      if (res.ok) return await res.json();
      if (res.status !== 404 && res.status !== 405) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Ollama proxy error (${res.status})`);
      }
    } catch (err) {
      // Fall through to direct fetch if server proxy is absent
      if (String(err.message || '').includes('Could not reach local Ollama')) {
        throw err;
      }
    }
  }

  const res = await fetch(`${targetHost}${endpoint}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) {
    throw new Error(`Ollama request failed (${res.status}). Verify Ollama is running at ${targetHost}.`);
  }
  return res.json();
}

export async function checkOllamaStatus(customHost = null) {
  try {
    const data = await ollamaFetch('/api/tags', { method: 'GET', signal: AbortSignal.timeout(2500) }, customHost);
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
    return { online: true, models };
  } catch (err) {
    return { online: false, models: [], error: err instanceof Error ? err.message : String(err) };
  }
}

/* Authoritative Competitive-Exam Section & Topic Taxonomy
   Grounded in CAT, GATE, JEE, NEET, SSC, UPSC & Banking syllabi. */
export const EXAM_SECTION_TAXONOMY = [
  {
    section: 'Quantitative Aptitude',
    topics: [
      { topic: 'Percentages', kw: ['percent', '%', 'percentage', 'increase by', 'decrease by', 'successive discount'] },
      { topic: 'Profit & Loss', kw: ['cost price', 'selling price', 'marked price', 'profit', 'loss', 'discount', 'cp', 'sp', 'mp'] },
      { topic: 'Ratio & Proportion', kw: ['ratio', 'proportion', 'mixture', 'alligation', 'partnerships', 'shares'] },
      { topic: 'Time & Work', kw: ['time and work', 'days to complete', 'complete a work', 'finish a work', 'finish a job', 'how many days', 'days together', 'alone can', 'pipes', 'cistern', 'efficiency', 'together complete', 'work done'] },
      { topic: 'Speed, Time & Distance', kw: ['speed', 'distance', 'train', 'boats', 'streams', 'upstream', 'downstream', 'km/h', 'm/s', 'relative speed'] },
      { topic: 'Simple & Compound Interest', kw: ['simple interest', 'compound interest', 'principal', 'annum', 'si', 'ci', 'installment'] },
      { topic: 'Averages & Ages', kw: ['average', 'mean age', 'weighted average', 'present age', 'years ago'] },
      { topic: 'Number System', kw: ['divisible', 'remainder', 'hcf', 'lcm', 'prime', 'unit digit', 'factor', 'integer'] },
      { topic: 'Algebra', kw: ['quadratic', 'polynomial', 'equation', 'roots', 'inequality', 'logarithm', 'exponent', 'linear equation'] },
      { topic: 'Geometry & Mensuration', kw: ['triangle', 'circle', 'chord', 'tangent', 'radius', 'volume', 'surface area', 'perimeter', 'cylinder', 'cone', 'sphere'] },
      { topic: 'Trigonometry', kw: ['sin', 'cos', 'tan', 'cot', 'sec', 'cosec', 'angle of elevation', 'height and distance'] },
      { topic: 'Permutation, Combination & Probability', kw: ['probability', 'permutation', 'combination', 'ways to arrange', 'dice', 'cards', 'coin tossed', 'at least one'] },
      { topic: 'Progressions (AP / GP)', kw: ['arithmetic progression', 'geometric progression', 'nth term', 'sum of n terms', 'common difference', 'common ratio'] },
    ],
  },
  {
    section: 'Logical Reasoning & DI',
    topics: [
      { topic: 'Data Interpretation', kw: ['bar graph', 'pie chart', 'line graph', 'following table', 'radar chart', 'sales in', 'expenditure', 'revenue'] },
      { topic: 'Caselet DI', kw: ['caselet', 'missing data', 'study the information', 'data given below', 'total students'] },
      { topic: 'Seating Arrangement & Puzzles', kw: ['facing north', 'circular table', 'linear row', 'sitting', 'floor', 'box', 'puzzle', 'adjacent to', 'opposite to', 'immediate left'] },
      { topic: 'Blood Relations', kw: ['mother of', 'father of', 'brother of', 'sister of', 'maternal', 'paternal', 'son-in-law', 'nephew', 'cousin'] },
      { topic: 'Syllogism', kw: ['some .* are', 'all .* are', 'no .* is', 'conclusion', 'syllogism', 'follows'] },
      { topic: 'Coding-Decoding', kw: ['coded as', 'code language', 'in a certain code', 'decipher'] },
      { topic: 'Direction Sense', kw: ['walks towards', 'north', 'south', 'east', 'west', 'turns right', 'turns left', 'starting point'] },
      { topic: 'Number & Letter Series', kw: ['next term', 'missing number', 'wrong number', 'series', 'odd one out', 'analogy'] },
      { topic: 'Data Sufficiency', kw: ['statement i alone', 'statement ii alone', 'data sufficient', 'both statements together', 'neither statement'] },
    ],
  },
  {
    section: 'Verbal Ability & RC',
    topics: [
      { topic: 'Reading Comprehension', kw: ['passage', 'author', 'inferred', 'central theme', 'tone of the', 'main idea', 'comprehension'] },
      { topic: 'Para Jumbles', kw: ['rearrange', 'proper sequence', 'coherent paragraph', 'sentence p, q, r, s', 'parajumble'] },
      { topic: 'Cloze Test & Fillers', kw: ['fill in the blank', 'cloze', 'most appropriate word', 'suitable word'] },
      { topic: 'Spotting Errors & Grammar', kw: ['grammatical error', 'error in', 'sentence correction', 'no error', 'underlined part'] },
      { topic: 'Vocabulary & Idioms', kw: ['synonym', 'antonym', 'idiom', 'phrase means', 'one word substitution', 'opposite in meaning'] },
    ],
  },
  {
    section: 'Computer Science (GATE)',
    topics: [
      { topic: 'Dynamic Programming', kw: ['dynamic programming', 'knapsack', 'memoization', 'tabulation', 'overlapping subproblems', 'optimal substructure', 'lcs'] },
      { topic: 'Algorithms & Graph Theory', kw: ['dijkstra', 'bellman-ford', 'kruskal', 'prim', 'time complexity', 'asymptotic', 'big-o', 'dfs', 'bfs', 'binary search', 'sorting', 'greedy'] },
      { topic: 'Data Structures', kw: ['binary tree', 'bst', 'avl', 'heap', 'stack', 'queue', 'linked list', 'hash table', 'hashing', 'trie'] },
      { topic: 'CPU Scheduling', kw: ['fcfs', 'sjf', 'srtf', 'round robin', 'time quantum', 'waiting time', 'turnaround', 'convoy effect', 'preemptive'] },
      { topic: 'Deadlocks & Synchronization', kw: ['deadlock', 'coffman', 'banker', 'semaphore', 'mutex', 'critical section', 'circular wait', 'hold and wait', 'safe state'] },
      { topic: 'Memory Management', kw: ['paging', 'tlb', 'virtual memory', 'page fault', 'thrashing', 'lru', 'cache', 'segmentation', 'page replacement'] },
      { topic: 'DBMS & SQL', kw: ['normalization', 'bcnf', '3nf', 'sql', 'join', 'acid', 'transaction', 'serializability', 'foreign key', 'b+ tree'] },
      { topic: 'Computer Networks', kw: ['tcp', 'udp', 'ip address', 'subnet', 'osi', 'http', 'dns', 'routing', 'sliding window', 'crc', 'csma'] },
      { topic: 'Theory of Computation', kw: ['dfa', 'nfa', 'regular language', 'context-free', 'pumping lemma', 'turing machine', 'decidable', 'automata'] },
      { topic: 'Digital Logic & COA', kw: ['pipeline', 'hazard', 'k-map', 'boolean', 'flip-flop', 'mux', 'alu', 'instruction set', 'risc'] },
    ],
  },
  {
    section: 'Engineering Math & JEE',
    topics: [
      { topic: 'Matrices & Determinants', kw: ['matrix', 'eigenvalue', 'eigenvector', 'determinant', 'rank of', 'trace of', 'invertible'] },
      { topic: 'Calculus', kw: ['derivative', 'integral', 'limit', 'continuity', 'differentiable', 'maxima', 'minima', 'differential equation'] },
      { topic: 'Mechanics & Physics', kw: ['velocity', 'acceleration', 'momentum', 'kinetic energy', 'potential energy', 'newton', 'torque', 'friction', 'gravitation'] },
      { topic: 'Thermodynamics & Optics', kw: ['entropy', 'enthalpy', 'carnot', 'isothermal', 'adiabatic', 'refraction', 'lens', 'interference', 'diffraction'] },
      { topic: 'Electrostatics & Circuits', kw: ['coulomb', 'electric field', 'capacitor', 'resistor', 'kirchhoff', 'inductor', 'magnetic flux', 'faraday'] },
      { topic: 'Chemistry', kw: ['molarity', 'molality', 'ph ', 'equilibrium', 'hybridization', 'oxidation', 'organic', 'benzene', 'alkene', 'thermochemistry'] },
    ],
  },
  {
    section: 'Legal Reasoning (CLAT / Law)',
    topics: [
      { topic: 'Constitutional Law', kw: ['constitution', 'fundamental right', 'writ', 'habeas corpus', 'mandamus', 'judicial review', 'article ', 'basic structure', 'supreme court', 'high court'] },
      { topic: 'Law of Torts', kw: ['tort', 'negligence', 'defamation', 'nuisance', 'strict liability', 'vicarious liability', 'trespass', 'volenti non fit', 'damages', 'plaintiff', 'defendant'] },
      { topic: 'Contract Law', kw: ['contract', 'offer and acceptance', 'consideration', 'breach of contract', 'void agreement', 'indemnity', 'bailment', 'promissory', 'minors agreement'] },
      { topic: 'Criminal Law (IPC / BNS)', kw: ['murder', 'culpable homicide', 'theft', 'extortion', 'robbery', 'mens rea', 'actus reus', 'criminal', 'ipc', 'bns', 'offence', 'guilty', 'convicted', 'accused', 'self-defence'] },
      { topic: 'Principle & Fact Application', kw: ['principle:', 'facts:', 'legal principle', 'decide whether', 'liable for', 'sued', 'cannot be held liable', 'validly enforce'] },
    ],
  },
  {
    section: 'Commerce, Accounting & Economics',
    topics: [
      { topic: 'Financial Accounting', kw: ['balance sheet', 'debit', 'credit', 'journal entry', 'depreciation', 'ledger', 'trial balance', 'assets', 'liabilities', 'equity', 'goodwill', 'cash flow'] },
      { topic: 'Corporate Finance & Ratio Analysis', kw: ['npv', 'irr', 'wacc', 'current ratio', 'ebitda', 'dividend', 'shareholder', 'bond yield', 'working capital', 'leverage'] },
      { topic: 'Micro & Macroeconomics', kw: ['elasticity', 'marginal cost', 'marginal revenue', 'gdp', 'gnp', 'inflation', 'fiscal deficit', 'monetary policy', 'repo rate', 'demand curve', 'supply curve', 'oligopoly', 'monopoly'] },
      { topic: 'Taxation & Business Law', kw: ['gst', 'income tax', 'tds', 'companies act', 'partnership act', 'negotiable instrument', 'sebi', 'insolvency'] },
    ],
  },
  {
    section: 'General Studies & Polity (UPSC / SSC)',
    topics: [
      { topic: 'Indian Polity & Constitution', kw: ['constitution', 'article ', 'fundamental right', 'parliament', 'supreme court', 'president', 'governor', 'amendment', 'dpsp', 'panchayat'] },
      { topic: 'Modern & Ancient History', kw: ['mughal', 'maurya', 'gandhi', 'congress', 'revolt of 1857', 'treaty', 'british', 'harappan', 'vedic', 'ashoka'] },
      { topic: 'Geography & Environment', kw: ['river', 'monsoon', 'plateau', 'biosphere', 'biodiversity', 'climate change', 'national park', 'latitude', 'soil'] },
      { topic: 'Economy & Banking', kw: ['gdp', 'inflation', 'repo rate', 'rbi', 'fiscal deficit', 'monetary policy', 'balance of payments', 'cpi', 'wpi', 'basel'] },
      { topic: 'Cell Biology & Life Sciences', kw: ['glycolysis', 'atp', 'mitochondria', 'membrane', 'osmosis', 'enzyme', 'dna', 'rna', 'ribosome', 'chemiosmosis', 'cell'] },
    ],
  },
];

/* Detects explicit running section headers near the top of any PDF page
   (e.g. "SECTION A: Quantitative Aptitude", "PART II - Legal Reasoning", "VERBAL ABILITY") */
export function detectPageSectionHeader(pageText = '') {
  const topLines = String(pageText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 6);
  const explicitRe = /^(?:section|part|paper|module|subject)\s*[-:.#]?\s*[A-Z0-9IVX]+\s*[:\-–—|]\s*(.{3,60})$/i;
  const knownHeaders = [
    ['Quantitative Aptitude', /(?:quantitative\s+(?:aptitude|techniques?|ability)|quant\b|arithmetic)/i],
    ['Logical Reasoning & DI', /(?:data\s+interpretation|logical\s+reasoning|analytical\s+reasoning|dilr|di\s*&\s*lr|reasoning\s+ability)/i],
    ['Verbal Ability & RC', /(?:verbal\s+ability|reading\s+comprehension|english\s+language|english\s+comprehension|varc)/i],
    ['Legal Reasoning (CLAT / Law)', /(?:legal\s+reasoning|legal\s+aptitude|jurisprudence|constitutional\s+law)/i],
    ['Computer Science (GATE)', /(?:computer\s+science|algorithms?|operating\s+systems?|database|dbms|computer\s+networks?)/i],
    ['Engineering Math & JEE', /(?:engineering\s+mathematics|physics|chemistry|mathematics\b)/i],
    ['Commerce, Accounting & Economics', /(?:accountancy|accounting|economics|commerce|financial\s+management|business\s+studies)/i],
    ['General Studies & Polity (UPSC / SSC)', /(?:general\s+(?:studies|awareness|knowledge)|current\s+affairs|indian\s+polity|history|geography|biology)/i],
  ];
  for (const line of topLines) {
    const m = line.match(explicitRe);
    const candidate = m ? m[1].trim() : line;
    if (candidate.length > 62) continue;
    for (const [sec, re] of knownHeaders) {
      if (re.test(candidate)) return { section: sec, rawHeader: line };
    }
  }
  return null;
}

export function classifySectionAndTopicByTaxonomy(text) {
  const low = ` ${String(text || '').toLowerCase()} `;
  let best = { section: '', topic: '', score: 0 };
  for (const grp of EXAM_SECTION_TAXONOMY) {
    for (const entry of grp.topics) {
      let score = 0;
      for (const kw of entry.kw) {
        if (kw.includes('.*')) {
          if (new RegExp(kw, 'i').test(low)) score += 3;
        } else if (low.includes(kw)) {
          score += kw.includes(' ') ? 3 : kw.length >= 6 ? 2 : 1;
        }
      }
      if (score > best.score) {
        best = { section: grp.section, topic: entry.topic, score };
      }
    }
  }
  // Unit & symbol boosters when keywords alone are terse (e.g. short math/physics/econ questions)
  if (best.score < 2) {
    if (/\b(?:rs\.?|inr|₹|\$)\s*\d+/.test(low) && /\b(?:cost|sold|bought|price|profit|discount|loss|interest|rate)\b/.test(low)) {
      return { section: 'Quantitative Aptitude', topic: 'Profit & Loss', score: 3 };
    }
    if (/\b(?:m\/s|km\/h|m\/s\^?2|newton|joule|watt|ohm|volt|ampere|hertz|kelvin)\b/.test(low)) {
      return { section: 'Engineering Math & JEE', topic: 'Mechanics & Physics', score: 2 };
    }
    if (/\b(?:mol\/l|molar|ph\s*=|h2o|co2|nacl|h2so4|alkane|alkene|benzene)\b/.test(low)) {
      return { section: 'Engineering Math & JEE', topic: 'Chemistry', score: 2 };
    }
    if (/\bo\([nvwelog\s+\-*^0-9]+\)|\bbig[- ]?o\b|\btheta\([nvwelog\s+\-*^0-9]+\)|\bomega\([nvwelog\s+\-*^0-9]+\)/i.test(low)) {
      return { section: 'Computer Science (GATE)', topic: 'Algorithms & Graph Theory', score: 3 };
    }
  }
  return best.score >= 2 ? best : { section: '', topic: '', score: 0 };
}

export const QUESTION_TYPE_META = {
  mcq: { key: 'mcq', label: 'MCQ', desc: 'Single-choice standalone question' },
  'passage-group': { key: 'passage-group', label: 'Reading Comp Set', desc: 'Lengthy passage/comprehension with linked sub-questions (typically 3–6)' },
  'caselet-di': { key: 'caselet-di', label: 'Caselet / DI', desc: 'Table, graph, chart, or caselet Data Interpretation set' },
  'puzzle-seating': { key: 'puzzle-seating', label: 'Puzzle / Seating', desc: 'Linear, circular, floor, or scheduling constraint puzzle set' },
  'matrix-match': { key: 'matrix-match', label: 'Match the Following', desc: 'Column/List I & II cross-matching (JEE / UPSC)' },
  'statement-based': { key: 'statement-based', label: 'Statement MCQ', desc: 'Evaluate numbered statements (Only 1, Both 1 & 2, etc.)' },
  'assertion-reason': { key: 'assertion-reason', label: 'Assertion-Reason', desc: 'Assertion (A) and Reason (R) causation pair' },
  'data-sufficiency': { key: 'data-sufficiency', label: 'Data Sufficiency', desc: 'Determine whether Statement I / II suffice to answer' },
  'cloze-error': { key: 'cloze-error', label: 'Cloze / Grammar', desc: 'Cloze test, spotting errors, sentence correction, or para jumble' },
  'multi-select': { key: 'multi-select', label: 'MSQ (Multi-Select)', desc: 'One or more correct options (GATE / JEE Adv)' },
  numerical: { key: 'numerical', label: 'NAT / Numerical', desc: 'Numerical Answer Type / TITA computation' },
  'short-answer': { key: 'short-answer', label: 'Short Answer', desc: 'Open-ended or descriptive prompt' },
};

/* Smart model picker: always prefers stronger instruction models over tiny 1b models */
export function pickBestOllamaModel(models = []) {
  if (!Array.isArray(models) || !models.length) return '';
  const priority = [
    /^studydesk-qwen/i,
    /^qwen2\.5:7b/i,
    /^qwen2\.5:3b/i,
    /^gemma3:4b/i,
    /^llama3\.1:8b/i,
    /^llama3\.2:3b/i,
    /^mistral/i,
    /^qwen/i,
    /3b|4b|7b|8b/i,
  ];
  for (const re of priority) {
    const hit = models.find((m) => re.test(m));
    if (hit) return hit;
  }
  return models[0];
}

/* Detect lengthy grouped passage/caselet sets with 4–6 (or 2–8) sub-questions + question type */
export function analyzeQuestionStructure(rawText = '', fullBlock = '') {
  const combined = fullBlock && fullBlock !== rawText ? `${rawText || ''}\n${fullBlock}` : String(rawText || fullBlock || '');
  const low = combined.toLowerCase();

  // Check explicit grouped direction ranges like "Q.1-Q.5", "questions 1 to 6", "answer the following 5 questions"
  const dirRange = combined.match(/(?:directions?|instructions?|passage|comprehension|caselet|study\s+the\s+(?:table|data|graph|chart|information|following))[\s\S]{0,180}?(?:q\.?|questions?)\s*(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})/i);
  let rangeCount = 0;
  if (dirRange) {
    const a = Number(dirRange[1]), b = Number(dirRange[2]);
    if (b > a && b - a <= 10) rangeCount = b - a + 1;
  }

  // Count inline sub-questions: (i)/(ii)/(iii)/(iv)/(v)/(vi) or 1. / 2. / 3. / 4. or (a)..(f) parts inside a lengthy stem
  const romanHits = combined.match(/(?:^|[\s\n])(?:\((?:i|ii|iii|iv|v|vi|vii)\)|(?:i|ii|iii|iv|v|vi)\.)\s+[A-Za-z0-9]/gi) || [];
  const subNumHits = combined.match(/(?:^|\n)\s*\(\d\)\s+[A-Za-z0-9]|(?:^|\n)\s*[a-f]\)\s+[A-Za-z0-9]/gi) || [];
  const uniqueSubLabels = Math.max(rangeCount, new Set(romanHits.map((x) => x.trim().toLowerCase().slice(0, 4))).size);
  const wordCount = combined.split(/\s+/).filter(Boolean).length;

  const isDataCaselet = /(study the (?:table|data|graph|chart|diagram|figure|bar|pie)|caselet|following table shows|data given below|missing\s+di|radar chart)/i.test(combined);
  const isPuzzle = /(circular table|facing (?:the )?(?:centre|center|north|south|inside|outside)|linear row|floor[- ]based|seating arrangement|sitting (?:next|opposite|adjacent|between)|live on different floors|scheduled on)/i.test(combined);
  const isDataSufficiency = /(statement\s+(?:i|1)\s+alone\s+is\s+sufficient|both\s+statements?\s+(?:i|1)\s+and\s+(?:ii|2)\s+together|data\s+sufficient|neither\s+statement\s+(?:i|1))/i.test(low);
  const isMatrixMatch = /(match\s+the\s+following|match\s+(?:list|column)\s*[- ]?(?:i|1)\s+with\s+(?:list|column)\s*[- ]?(?:ii|2)|correct\s+matching)/i.test(low);
  const isClozeOrError = /(spot(?:ting)?\s+the\s+error|no\s+error|cloze\s+test|rearrange\s+the\s+(?:following\s+)?sentences|para\s*jumble|underlined\s+part|grammatical\s+error)/i.test(low);
  const isPassage = /(read the (?:following )?(?:passage|excerpt|paragraph|text)|comprehension|directions?\s*[:\-]|based on the passage)/i.test(combined);
  const isAssertion = /(assertion\s*\(?a\)?|reason\s*\(?r\)?)/i.test(low);
  const isMultiSelect = /(one or more|select all that apply|multiple correct|msq|which of the following (?:statements )?are true)/i.test(low);
  const isNumerical = /(type in the answer|tita|nat\b|rounded?\s+(?:off\s+)?to|up to \d+ decimal|calculate|find the value|compute the|evaluate|determine the exact)/i.test(low) && /\d/.test(combined);
  const isStatement = /(statement\s*(?:i|1|ii|2)|consider the following statements|how many of the (?:above )?statements|only\s+1\b|both\s+1\s+and\s+2)/i.test(low);

  // Extract visible sub-question lines if present (e.g. (i) ..., (ii) ...)
  const subQuestions = [];
  const seenSubLbl = new Set();
  if (romanHits.length >= 2) {
    const parts = combined.matchAll(/(?:^|[\s\n])(\((?:i|ii|iii|iv|v|vi|vii)\)|(?:i|ii|iii|iv|v|vi)\.)\s+([^\n]{8,220})/gi);
    for (const pm of parts) {
      const lbl = pm[1].trim();
      const key = lbl.toLowerCase();
      if (seenSubLbl.has(key)) continue;
      seenSubLbl.add(key);
      subQuestions.push({ label: lbl, text: pm[2].trim() });
    }
  }

  let questionType = 'mcq';
  let isGrouped = false;
  let subQuestionCount = 0;

  if (isPuzzle && (rangeCount >= 2 || uniqueSubLabels >= 2 || wordCount >= 70)) {
    questionType = 'puzzle-seating';
    isGrouped = true;
    subQuestionCount = Math.max(rangeCount, subQuestions.length, uniqueSubLabels >= 2 ? uniqueSubLabels : 4);
  } else if (isDataCaselet && (rangeCount >= 2 || uniqueSubLabels >= 2 || wordCount >= 90)) {
    questionType = 'caselet-di';
    isGrouped = true;
    subQuestionCount = Math.max(rangeCount, subQuestions.length, uniqueSubLabels >= 2 ? uniqueSubLabels : 3);
  } else if (isPassage && (rangeCount >= 2 || uniqueSubLabels >= 2 || wordCount >= 110)) {
    questionType = 'passage-group';
    isGrouped = true;
    subQuestionCount = Math.max(rangeCount, subQuestions.length, uniqueSubLabels >= 2 ? uniqueSubLabels : 3);
  } else if (rangeCount >= 3 || (subQuestions.length >= 3 && wordCount >= 55) || (subNumHits.length >= 3 && isPassage)) {
    questionType = 'passage-group';
    isGrouped = true;
    subQuestionCount = Math.max(rangeCount, subQuestions.length, subNumHits.length >= 3 ? subNumHits.length : 3);
  } else if (rangeCount === 2 || subQuestions.length === 2 || /(?:next\s+two|following\s+two|pair\s+of\s+questions|q\.?\s*\d+\s*(?:and|&)\s*\d+)/i.test(low)) {
    // Linked PAIR of 2 questions!
    questionType = isPuzzle ? 'puzzle-seating' : isDataCaselet ? 'caselet-di' : isPassage ? 'passage-group' : 'mcq';
    isGrouped = true;
    subQuestionCount = 2;
  } else if (isAssertion) {
    questionType = 'assertion-reason';
  } else if (isDataSufficiency) {
    questionType = 'data-sufficiency';
  } else if (isMatrixMatch) {
    questionType = 'matrix-match';
  } else if (isStatement) {
    questionType = 'statement-based';
  } else if (isClozeOrError) {
    questionType = 'cloze-error';
  } else if (isMultiSelect) {
    questionType = 'multi-select';
  } else if (isNumerical) {
    questionType = 'numerical';
  }

  // Exact 3-bucket classification: 'single' | 'pair' (2 sub-Qs) | 'group' (3+ sub-Qs)
  const groupingKind = subQuestionCount >= 3 ? 'group' : subQuestionCount === 2 ? 'pair' : 'single';

  return { questionType, isGrouped, subQuestionCount, groupingKind, subQuestions };
}

/* Step 2 after bookmark/Set detection: summarizes each Set's question types & Single / Pair / Long (3+) counts */
export function summarizeSetStructures(questions = [], topics = []) {
  const summaries = {};
  const ensure = (t) => {
    const key = t || 'General';
    if (!summaries[key]) {
      summaries[key] = { topic: key, total: 0, single: 0, pair: 0, group: 0, subQuestionsTotal: 0, types: {} };
    }
    return summaries[key];
  };
  for (const t of topics) ensure(t);

  for (const q of questions) {
    const bucket = ensure(q.topic || 'General');
    const struct = analyzeQuestionStructure(q.text, q.sourceExcerpt || '');
    const kind = q.groupingKind || struct.groupingKind || (q.subQuestionCount >= 3 ? 'group' : q.subQuestionCount === 2 ? 'pair' : 'single');
    const qType = q.questionType || struct.questionType || 'mcq';
    const subN = Number(q.subQuestionCount) || struct.subQuestionCount || (kind === 'pair' ? 2 : kind === 'group' ? 3 : 0);

    bucket.total++;
    bucket[kind] = (bucket[kind] || 0) + 1;
    bucket.subQuestionsTotal += kind === 'single' ? 1 : subN;
    bucket.types[qType] = (bucket.types[qType] || 0) + 1;
  }
  return summaries;
}

const COGNITIVE_DIFFICULTY_RUBRIC = `CRITICAL DIFFICULTY RUBRIC — NEVER judge difficulty by length or word count!
- "foundation" (Easy / Recall): Direct fact, definition, single lookup from passage, or 1-step recall — EVEN IF the question or passage is long!
- "intermediate" (Moderate / Application): Applying a formula/rule, interpreting data/tables, comparing 2 items, or 2-step derivation.
- "advanced" (Hard / Multi-step Analysis): Multi-step logical deduction, proof/contradiction, subtle edge-case traps, combining 2+ concepts, optimization, or complex synthesis — EVEN IF the question is very short (1 sentence)!

QUESTION TYPES (pick exact key):
- "passage-group": lengthy comprehension/directions set with 4-6 linked sub-questions
- "caselet-di": data interpretation / table / caselet set with multiple sub-questions
- "assertion-reason": Assertion (A) and Reason (R) pair
- "statement-based": evaluating numbered statements (I, II, III)
- "multi-select": multiple correct options
- "numerical": calculation requiring numeric result
- "mcq": standard standalone single-choice question`;

/* True unbiased Fisher-Yates choice shuffler — fixes the "always Option A" glitch! */
export function shuffleQuestionChoices(q) {
  const choices = Array.isArray(q?.choices) ? [...q.choices] : [];
  const ci = Number(q?.correctIndex);
  if (choices.length < 2 || !Number.isInteger(ci) || ci < 0 || ci >= choices.length) return q;

  // Don't shuffle position-dependent choices like "All of the above" / "Both A and B"
  const hasPosRef = choices.some((c) => /\b(?:all of the above|none of the above|both\s*\(?[ab]\)?\s*and\s*\(?[bc]\)?|only\s*\(?[a-d]\)?)\b/i.test(String(c)));
  if (hasPosRef) return q;

  const tagged = choices.map((text, idx) => ({ text, isCorrect: idx === ci }));
  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  const newCorrect = tagged.findIndex((t) => t.isCorrect);
  return {
    ...q,
    choices: tagged.map((t) => t.text),
    correctIndex: newCorrect >= 0 ? newCorrect : 0,
  };
}

export async function rebalanceQuestionBankKeys() {
  const all = await db.getAll('questions');
  let changed = 0;
  for (const q of all) {
    // Only shuffle AI-generated or unverified questions (never scramble verified PDF-matched keys!)
    if (q.origin === 'pdf' && q.verified) continue;
    const updated = shuffleQuestionChoices(q);
    if (updated.correctIndex !== q.correctIndex || updated.choices.join('\0') !== q.choices.join('\0')) {
      updated.updatedAt = Date.now();
      await db.put('questions', updated);
      changed++;
    }
  }
  return changed;
}

/* Fast-first Question Analyzer: Instant bookmark -> page header -> web-backed taxonomy -> structure -> Bloom pass (<50ms).
   Optional deep AI pass (studydesk-qwen) runs with full choices + numCtx 4096 ONLY on ambiguous items. */
export async function analyzeQuestionsWithAI(questions = [], topics = [], bookmarks = [], onProgress = null, opts = {}) {
  const { useAI = false, docMap = null } = opts;
  if (!questions.length) return { updated: 0, model: 'Fast Local', aiUpdated: 0 };

  const allDocs = docMap ? null : await db.getAll('documents');
  const resolvedDocMap = docMap || Object.fromEntries((allDocs || []).map((d) => [d.id, d]));

  // PASS 1: Ultra-fast instant classification (bookmarks -> page header -> full-text + choices taxonomy -> Bloom)
  let updated = 0;
  const ambiguous = [];

  for (const q of questions) {
    const struct = analyzeQuestionStructure(q.text, q.sourceExcerpt || '');
    const bm = matchPageToBookmark(q.sourcePage || 1, bookmarks);
    const srcDoc = resolvedDocMap[q.sourceDocId];
    const srcPg = srcDoc?.pages?.find((p) => p.pageNum === Number(q.sourcePage || 1));
    const pageHdr = srcPg ? detectPageSectionHeader(srcPg.text) : null;
    const richText = `${q.text || ''} ${(q.choices || []).join(' ')} ${q.solution || ''} ${q.sourceExcerpt || ''}`;
    const tax = classifySectionAndTopicByTaxonomy(richText);
    const heur = classifyDifficultyHeuristic(`${q.text} ${q.solution || ''}`);

    q.questionType = struct.questionType;
    q.isGrouped = struct.isGrouped;
    q.subQuestionCount = struct.subQuestionCount;
    q.groupingKind = struct.groupingKind;
    if (struct.subQuestions.length) q.subQuestions = struct.subQuestions;

    // Assign canonical examSection (taxonomy > running page header)
    if (tax.section) q.examSection = tax.section;
    else if (pageHdr?.section) q.examSection = pageHdr.section;

    // Promote vague 'General' subject automatically
    if ((!q.subject || q.subject === 'General') && q.examSection) {
      q.subject = q.examSection.replace(/\s*\([^)]*\)\s*$/, '');
    }

    let topicMatched = false;
    if (bm) {
      q.topic = bm.title;
      topicMatched = true;
    } else if (tax.topic) {
      // Only map to a folder topic if that folder topic genuinely matches tax.topic
      const exactFolderHit = topics.find((t) => t.toLowerCase().includes(tax.topic.toLowerCase()) || tax.topic.toLowerCase().includes(t.toLowerCase()));
      q.topic = exactFolderHit || tax.topic;
      topicMatched = true;
    } else if (topics.length) {
      const m = matchTextToTopic(`${q.text} ${q.solution || ''}`, topics, '');
      if (m) { q.topic = m; topicMatched = true; }
    }

    q.difficulty = heur.difficulty;
    q.bloomLevel = heur.bloomLevel;
    q.difficultyReason = heur.reason;
    q.updatedAt = Date.now();
    await db.put('questions', q);
    updated++;
    if (!topicMatched || !q.examSection) ambiguous.push(q);
  }

  if (!useAI) {
    return { updated, model: 'Fast Local', ambiguous: ambiguous.length, aiUpdated: 0 };
  }

  // PASS 2 (optional): Full-context studydesk-qwen refinement on ambiguous items (WITH choices + section list + numCtx 4096!)
  const targets = ambiguous.length ? ambiguous : questions;
  const cfg = await getOllamaConfig();
  const status = await checkOllamaStatus(cfg.host);
  const bestModel = status.online && status.models.length ? pickBestOllamaModel(status.models) : '';
  if (!bestModel) return { updated, model: 'Fast Local', aiUpdated: 0 };
  if (!cfg.model || /1b/i.test(cfg.model)) await db.setSetting('ollamaModel', bestModel);

  const canonicalSections = EXAM_SECTION_TAXONOMY.map((s) => s.section);
  const batchSize = 6;
  let aiUpdated = 0;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    if (onProgress) onProgress({ stage: `AI classifying (${bestModel})`, pct: Math.round(35 + (i / targets.length) * 55), detail: `Batch ${Math.floor(i / batchSize) + 1} · ${batch.length} Qs` });
    try {
      const itemsText = batch.map((q, idx) => {
        const choicesStr = (q.choices || []).slice(0, 4).map((c, ci) => `${String.fromCharCode(65 + ci)}) ${String(c).slice(0, 60)}`).join(' | ');
        return `#${idx}: ${String(q.text || '').slice(0, 360)}\nOptions: ${choicesStr}`;
      }).join('\n---\n');
      const topicListStr = topics.slice(0, 18).join(', ');
      const res = await callOllamaChat([
        {
          role: 'system',
          content: `Classify each exam question into its exact examSection, topic, and Revised Bloom difficulty (NEVER judge by length!).\nAllowed examSection values: ${canonicalSections.join(' | ')}.\nReturn ONLY JSON: {"items":[{"idx":0,"examSection":"...","topic":"...","difficulty":"foundation","bloomLevel":"Remember"}]}.`,
        },
        {
          role: 'user',
          content: `${topicListStr ? `Folder Topics: ${topicListStr}\n` : ''}\nQuestions:\n${itemsText}`,
        },
      ], { model: bestModel, formatJson: true, temperature: 0.1, numCtx: 4096 });

      const parsed = extractJsonFromText(res.text);
      const list = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
      for (const item of list) {
        const q = batch[Number(item.idx)];
        if (!q) continue;
        if (item.examSection && String(item.examSection).trim().length >= 3) {
          q.examSection = String(item.examSection).trim();
          if (!q.subject || q.subject === 'General') q.subject = q.examSection.replace(/\s*\([^)]*\)\s*$/, '');
        }
        if (item.topic && String(item.topic).trim().length >= 2) {
          q.topic = String(item.topic).trim();
        }
        const d = String(item.difficulty || '').split('|')[0].trim().toLowerCase();
        if (['foundation', 'intermediate', 'advanced'].includes(d)) {
          q.difficulty = d;
          q.bloomLevel = String(item.bloomLevel || q.bloomLevel || (d === 'advanced' ? 'Analyze' : d === 'intermediate' ? 'Apply' : 'Remember'));
          q.difficultyReason = `Classified by ${bestModel} (Bloom: ${q.bloomLevel})`;
        }
        q.updatedAt = Date.now();
        await db.put('questions', q);
        aiUpdated++;
      }
    } catch (err) {
      console.warn('[StudyDesk] AI batch classify skipped:', err?.message || err);
    }
  }
  return { updated, model: bestModel, aiUpdated };
}

export async function callOllamaChat(messages, opts = {}) {
  const cfg = await getOllamaConfig();
  let model = opts.model || cfg.model;
  const status = await checkOllamaStatus(cfg.host);
  if (!model || (status.online && status.models.length && !status.models.includes(model)) || (status.online && /1b/i.test(model) && status.models.some((m) => !/1b/i.test(m)))) {
    if (!status.online) {
      throw new Error(
        'Local Ollama is offline. Start it with `ollama serve`, pull a model (e.g. `ollama pull qwen2.5:3b`), and check Settings.'
      );
    }
    if (!status.models.length) {
      throw new Error('Ollama is running but no models are installed. Run `ollama pull qwen2.5:3b` first.');
    }
    model = pickBestOllamaModel(status.models);
    opts.model = model;
    await db.setSetting('ollamaModel', model);
  }

  const forceCpu = await db.getSetting('ollamaForceCpu', true);
  const baseOptions = {
    temperature: opts.temperature ?? 0.2,
    repeat_penalty: 1.12,
    num_ctx: opts.numCtx ?? 4096,
  };
  if (forceCpu) baseOptions.num_gpu = 0;

  const payload = {
    model: opts.model || model,
    messages,
    stream: false,
    options: baseOptions,
  };
  if (opts.formatJson) payload.format = 'json';

  let data;
  try {
    data = await ollamaFetch('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, cfg.host);
  } catch (err) {
    // Automatic safe CPU retry if GPU backend hits repeat-limit / driver glitch
    if (!forceCpu) {
      payload.options.num_gpu = 0;
      data = await ollamaFetch('/api/chat', {
        method: 'POST',
        body: JSON.stringify(payload),
      }, cfg.host);
    } else {
      throw err;
    }
  }

  let text = data?.message?.content || data?.response || '';
  if (/@{6,}|([^\s])\1{14,}/.test(text) && payload.options.num_gpu !== 0) {
    payload.options.num_gpu = 0;
    const retry = await ollamaFetch('/api/chat', { method: 'POST', body: JSON.stringify(payload) }, cfg.host);
    text = retry?.message?.content || retry?.response || text;
  }

  return {
    text,
    model: payload.model,
  };
}

export function extractJsonFromText(text) {
  const raw = String(text || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1].trim());
    const startObj = raw.indexOf('{');
    const startArr = raw.indexOf('[');
    const start =
      startObj === -1 ? startArr : startArr === -1 ? startObj : Math.min(startObj, startArr);
    const end = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
    if (start >= 0 && end > start) {
      return JSON.parse(raw.slice(start, end + 1));
    }
    throw new Error('AI response could not be parsed as JSON.');
  }
}

export function buildContextFromDocs(docs, maxChars = 14000) {
  const chunks = [];
  let used = 0;
  for (const doc of docs) {
    for (const pg of doc.pages || []) {
      const txt = (pg.text || '').trim();
      if (!txt) continue;
      const header = `[Source: ${doc.fileName} | Page: ${pg.pageNum}]\n`;
      const piece = `${header}${txt}\n\n`;
      if (used + piece.length > maxChars) {
        const remain = maxChars - used;
        if (remain > 150) chunks.push(piece.slice(0, remain));
        return chunks.join('');
      }
      chunks.push(piece);
      used += piece.length;
    }
  }
  return chunks.join('');
}

const STRICT_GROUNDING_SYS = `You are StudyDesk, a strict local study assistant.
CRITICAL RULES:
1. Use ONLY facts explicitly present in the supplied PDF source text. Never add outside facts.
2. Always preserve exact document name and page references like [filename.pdf, p. X].
3. If the supplied text does not contain enough information, state that explicitly instead of guessing.
4. Keep formatting crisp, clear, and student-friendly.`;

/* ==========================================================================
   Built-in Instant Local Extractive Generator (works with 0 Ollama models!)
   Strictly grounded in supplied PDF text; always marked Unverified.
   ========================================================================== */
const STOP_WORDS = new Set([
  'the','and','for','that','this','with','from','have','were','which','their','about','would','there','could','should','other','these','those','into','over','after','before','under','between','through','during','without','within','using','used','uses','such','also','more','most','many','some','only','when','where','while','both','each','than','then','them','they','been','being','will','shall','must','does','done','make','made','like','just','very','well','even','much','same','here','what','your','ours','ourselves','because','however','therefore','thus','hence','given','since','every','either','neither','whether','cannot','often','always','never','first','second','third','page','figure','table','section','chapter','example',
]);

function collectSentencesFromDocs(docs) {
  const out = [];
  for (const doc of docs) {
    for (const pg of doc.pages || []) {
      const txt = String(pg.text || '').replace(/\s+/g, ' ').trim();
      if (txt.length < 25) continue;
      const parts = txt.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length >= 35 && s.length <= 360);
      for (const s of parts) {
        out.push({ text: s, doc, page: pg.pageNum });
      }
    }
  }
  return out;
}

function extractKeyTerms(sentences) {
  const freq = new Map();
  for (const item of sentences) {
    const tokens = item.text.match(/\b[A-Za-z][A-Za-z0-9+/\-]{2,}\b/g) || [];
    for (const raw of tokens) {
      const low = raw.toLowerCase();
      if (STOP_WORDS.has(low) || low.length < 4 || /^\d+$/.test(low)) continue;
      const prev = freq.get(low);
      if (prev) prev.count++;
      else freq.set(low, { term: raw, count: 1 });
    }
  }
  return [...freq.values()].sort((a, b) => b.count - a.count || b.term.length - a.term.length);
}

function classifyDifficultyHeuristic(sentence) {
  // Authoritative Revised Bloom's Taxonomy (Anderson & Krathwohl) — NEVER judges by length!
  const low = String(sentence || '').toLowerCase();

  // Bloom's 4-6: Analyze / Evaluate / Create (HOTS — Advanced / Hard)
  const analyzeRe = /\b(analy[sz]e|compare and contrast|distinguish|dissect|investigate|deduce|infer|prove|contradict|justify|critique|evaluate|assess|prioritize|design|formulate|devise|counterexample|worst[- ]case|amortized|trade[- ]?off|edge case|optimi[sz]e|minimi[sz]e|maximi[sz]e|cannot be determined|necessary and sufficient|if and only if|implicit|assumption|strengthen|weaken|flaw in|tone of the author)\b/;
  const upscGateHardPattern = /(assertion.*reason|how many of the (?:above )?statements|both\s+statements\s+together|neither\s+statement|missing\s+di|tournament\s+matrix|probability.*given that|conditional probability|seating arrangement.*opposite|only\s+1\b.*only\s+2)/;
  if (analyzeRe.test(low) || upscGateHardPattern.test(low)) {
    const isEval = /\b(justify|critique|evaluate|assess|prioritize|strengthen|weaken|prove)\b/.test(low);
    return {
      difficulty: 'advanced',
      bloomLevel: isEval ? 'Evaluate' : 'Analyze',
      reason: `Bloom's ${isEval ? 'Evaluate' : 'Analyze'} (HOTS): tests multi-step reasoning, inference, causation, or constraint synthesis — independent of length.`,
    };
  }

  // Bloom's 3: Apply (Intermediate / Moderate)
  const applyRe = /\b(calculate|compute|solve|demonstrate|implement|execute|apply|convert|substitute|find the value|trace|derive|percentage growth|ratio of|weighted average|how many days|speed of|rate of|profit|discount|simple interest|compound interest|yield|produce|resulting|output of|time complexity)\b/;
  if (applyRe.test(low)) {
    return {
      difficulty: 'intermediate',
      bloomLevel: 'Apply',
      reason: `Bloom's Apply: requires executing a formula, rule, or method in a concrete problem — independent of length.`,
    };
  }

  // Bloom's 1-2: Remember & Understand (LOTS — Foundation / Easy)
  const understandRe = /\b(explain|describe|summari[sz]e|paraphrase|classify|illustrate|interpret|main idea|central theme)\b/;
  const isUnderstand = understandRe.test(low);
  return {
    difficulty: 'foundation',
    bloomLevel: isUnderstand ? 'Understand' : 'Remember',
    reason: `Bloom's ${isUnderstand ? 'Understand' : 'Remember'} (LOTS): direct recall, definition, or single-fact lookup — even inside a lengthy passage.`,
  };
}

function generateStudyNotesLocal(docs, mode = 'concise', customTopic = '') {
  const sentences = collectSentencesFromDocs(docs);
  if (!sentences.length) throw new Error('Selected PDFs have no extracted text yet. Run OCR on scanned pages first.');

  const focus = customTopic ? sentences.filter((s) => s.text.toLowerCase().includes(customTopic.toLowerCase())) : [];
  const pool = focus.length >= 2 ? focus : sentences;
  const maxBullets = mode === 'detailed' ? 18 : mode === 'concepts' ? 12 : 8;
  const picked = pool.slice(0, maxBullets);

  const heading = mode === 'exam-summary'
    ? 'Exam Summary (Local Extractive)'
    : mode === 'detailed'
    ? `Detailed Notes${customTopic ? ` — ${customTopic}` : ''}`
    : mode === 'concepts'
    ? `Key Concepts & Terms${customTopic ? ` — ${customTopic}` : ''}`
    : `Concise Revision Notes${customTopic ? ` — ${customTopic}` : ''}`;

  const terms = extractKeyTerms(pool).slice(0, 8).map((t) => `\`${t.term}\``).join(', ');
  const bullets = picked.map((s) => `- ${s.text} *(${s.doc.fileName}, p. ${s.page})*`).join('\n');

  const content = [
    `### ${heading}`,
    '',
    terms ? `**Key terms detected:** ${terms}` : '',
    '',
    bullets,
    '',
    `> *Generated locally without an Ollama model (source-grounded excerpts, marked **Unverified**). Run \`ollama pull llama3.2\` for richer LLM summaries.*`,
  ].filter(Boolean).join('\n');

  return { content, model: 'Local Extractive' };
}

function generateQuestionsLocal(docs, { count = 5, difficulty = 'mixed', topic = '', folderId = '', pattern = 'same', exampleQuestions = [] } = {}) {
  const sentences = collectSentencesFromDocs(docs);
  if (!sentences.length) throw new Error('Selected PDFs have no extracted text yet. Run OCR on scanned pages first.');

  const allTerms = extractKeyTerms(sentences);
  const filtered = topic ? sentences.filter((s) => s.text.toLowerCase().includes(topic.toLowerCase())) : [];
  const pool = filtered.length ? filtered : sentences;
  const maxAllowed = count === 'max' ? Math.min(80, Math.max(15, pool.length)) : Math.max(1, Number(count) || 5);
  const ordered = [...pool].sort(() => Math.random() - 0.5);

  const results = [];
  const usedExcerpts = new Set();

  // Pattern templates for "same" vs "different" practice styles
  const buildStem = (item, target, blanked, idx) => {
    if (pattern === 'different') {
      const style = idx % 3;
      if (style === 0) return `Which concept from ${item.doc.fileName} (p. ${item.page}) best matches this statement: "${blanked}"?`;
      if (style === 1) return `In the context of ${topic || item.doc.subject || 'this topic'}, if the following rule holds — "${blanked}" — what missing term completes it?`;
      return `Analyze the source note from p. ${item.page}: "${blanked}". Which option correctly completes the relationship?`;
    }
    if (exampleQuestions.length && idx % 2 === 0) {
      return `(${item.doc.fileName}, p. ${item.page}) ${blanked}`;
    }
    return `According to ${item.doc.fileName} (p. ${item.page}), fill in the blank: ${blanked}`;
  };

  for (const item of ordered) {
    if (results.length >= maxAllowed) break;
    if (usedExcerpts.has(item.text)) continue;

    // Pick a salient term occurring inside this sentence
    const candidates = allTerms.filter((t) => {
      if (t.term.length < 4) return false;
      const re = new RegExp(`\\b${t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return re.test(item.text);
    });
    const target = candidates[Math.min(candidates.length - 1, results.length % Math.max(1, candidates.length))];
    if (!target) continue;

    const re = new RegExp(`\\b${target.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const blanked = item.text.replace(re, '________');
    if (blanked === item.text) continue;

    const diffInfo = classifyDifficultyHeuristic(item.text);
    if (difficulty !== 'mixed' && count !== 'max' && diffInfo.difficulty !== difficulty && results.length < Math.min(maxAllowed, 2) && ordered.length > maxAllowed * 2) {
      continue;
    }

    // Build 3 distractors from other terms in the same PDF corpus
    const distractors = [];
    const shuffledTerms = [...allTerms].sort(() => Math.random() - 0.5);
    for (const cand of shuffledTerms) {
      if (cand.term.toLowerCase() === target.term.toLowerCase()) continue;
      if (distractors.some((d) => d.toLowerCase() === cand.term.toLowerCase())) continue;
      distractors.push(cand.term);
      if (distractors.length === 3) break;
    }
    while (distractors.length < 3) {
      distractors.push(['Parameter', 'Algorithm', 'Process', 'Mechanism'][distractors.length] || `Option ${distractors.length + 1}`);
    }

    const shuffledQ = shuffleQuestionChoices({
      choices: [target.term, ...distractors],
      correctIndex: 0,
    });
    usedExcerpts.add(item.text);

    results.push({
      id: uid('q'),
      text: buildStem(item, target, blanked, results.length),
      choices: shuffledQ.choices,
      correctIndex: shuffledQ.correctIndex,
      solution: `From ${item.doc.fileName}, p. ${item.page}: "${item.text}"`,
      topic: topic || item.doc.topic || item.doc.subject || 'General',
      subject: item.doc.subject || 'General',
      folderId: folderId || item.doc.folderId || '',
      difficulty: difficulty === 'mixed' ? diffInfo.difficulty : difficulty,
      difficultyReason: `${diffInfo.reason} (Local Extractive · ${pattern === 'different' ? 'Different Pattern' : 'Same Pattern'})`,
      sourceDocId: item.doc.id || '',
      sourceDocName: item.doc.fileName,
      sourcePage: item.page,
      sourceExcerpt: item.text,
      origin: 'ai',
      patternType: pattern,
      verified: false,
      aiGeneratedAnswer: true,
      createdAt: Date.now(),
    });
  }

  if (!results.length) {
    throw new Error('Could not find enough rich sentences to build questions. Try uploading a text-rich PDF or running OCR first.');
  }
  return results;
}

function generateFlashcardsLocal(docs, { count = 6, topic = '', folderId = '' } = {}) {
  const sentences = collectSentencesFromDocs(docs);
  if (!sentences.length) throw new Error('Selected PDFs have no extracted text yet. Run OCR first.');
  const terms = extractKeyTerms(sentences);
  const cards = [];
  const used = new Set();

  for (const t of terms) {
    if (cards.length >= count) break;
    const hit = sentences.find((s) => !used.has(s.text) && new RegExp(`\\b${t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s.text));
    if (!hit) continue;
    used.add(hit.text);
    cards.push({
      id: uid('fc'),
      front: `What does your PDF say about "${t.term}"?`,
      back: hit.text,
      subject: hit.doc.subject || 'General',
      topic: topic || hit.doc.topic || 'General',
      folderId: folderId || hit.doc.folderId || '',
      sourceDocId: hit.doc.id || '',
      sourceDocName: hit.doc.fileName,
      sourcePage: hit.page,
      unverified: true,
      reviews: 0,
      lastResult: null,
      lastReviewedAt: null,
      createdAt: Date.now(),
    });
  }
  return cards;
}

async function hasOllamaModelReady() {
  try {
    const cfg = await getOllamaConfig();
    const st = await checkOllamaStatus(cfg.host);
    return st.online && st.models.length > 0;
  } catch {
    return false;
  }
}

export async function generateStudyNotesAI(docs, mode = 'concise', customTopic = '') {
  const context = buildContextFromDocs(docs);
  if (!context.trim()) throw new Error('Selected PDFs have no extracted text yet. Run OCR first.');

  if (!(await hasOllamaModelReady())) {
    return generateStudyNotesLocal(docs, mode, customTopic);
  }

  const modePrompt = {
    concise: 'Generate concise, high-yield bullet-point revision notes in Markdown.',
    detailed: 'Generate thorough, well-structured detailed study notes in Markdown with headings, examples from the text, and a summary table where helpful.',
    concepts: 'Extract the most important concepts, definitions, formulas, and key distinctions in Markdown.',
    'exam-summary': 'Write a concise exam-ready summary highlighting the core topics, must-know facts, and likely focus areas grounded strictly in these PDFs.',
  }[mode] || 'Generate concise study notes in Markdown.';

  try {
    const res = await callOllamaChat([
      { role: 'system', content: STRICT_GROUNDING_SYS },
      {
        role: 'user',
        content: `${modePrompt}${customTopic ? `\nFocus topic: ${customTopic}.` : ''}\nCite [filename, p. X] for claims.\n\nSUPPLIED PDF CONTENT:\n${context}`,
      },
    ]);
    return { content: res.text.trim(), model: res.model };
  } catch {
    return generateStudyNotesLocal(docs, mode, customTopic);
  }
}

export async function generateQuestionsAI(docs, { count = 5, difficulty = 'mixed', topic = '', folderId = '', pattern = 'same', exampleQuestions = [] } = {}) {
  const context = buildContextFromDocs(docs);
  if (!context.trim()) throw new Error('Selected PDFs have no extracted text yet. Run OCR on scanned pages first.');

  if (!(await hasOllamaModelReady())) {
    return generateQuestionsLocal(docs, { count, difficulty, topic, folderId, pattern, exampleQuestions });
  }

  const diffRule =
    difficulty === 'mixed'
      ? 'Mix foundation (recall), intermediate (application), and advanced (multi-step reasoning).'
      : `Target difficulty: ${difficulty} (${DIFFICULTY_META[difficulty]?.desc || ''}).`;

  const examplesBlock = exampleQuestions.length
    ? `\nEXISTING QUESTIONS (learn from their style & concepts):\n${exampleQuestions.slice(0, 4).map((q, i) => `${i + 1}. ${q.text}`).join('\n')}`
    : '';
  const patternRule =
    pattern === 'different'
      ? 'Use DIFFERENT question patterns than the existing ones (e.g. scenario-based, reverse elimination, multi-step comparison, cause-effect).'
      : 'Follow the SAME pattern and phrasing style as the existing PDF questions, using fresh concepts from the source text.';

  const reqCount = count === 'max' ? 20 : Math.max(1, Number(count) || 5);
  try {
    const res = await callOllamaChat(
      [
        {
          role: 'system',
          content: `${STRICT_GROUNDING_SYS}\nVary correctIndex evenly across 0, 1, 2, 3 (do NOT always put the answer at 0!).\nReturn ONLY valid JSON: {"questions":[{"text":"...","choices":["A","B","C","D"],"correctIndex":2,"solution":"...","topic":"...","difficulty":"foundation|intermediate|advanced","difficultyReason":"...","sourceDocName":"...","sourcePage":1,"sourceExcerpt":"exact short quote"}]}.`,
        },
        {
          role: 'user',
          content: `Create ${count === 'max' ? 'as many high-quality unique' : `exactly ${reqCount}`} multiple-choice questions as possible using ONLY the supplied PDF text. ${diffRule} ${patternRule}${topic ? ` Focus topic: ${topic}.` : ''}${examplesBlock}\n\nSUPPLIED PDF CONTENT:\n${context}`,
        },
      ],
      { formatJson: true, temperature: pattern === 'different' ? 0.5 : 0.28 }
    );

    const parsed = extractJsonFromText(res.text);
    const rawList = Array.isArray(parsed) ? parsed : parsed.questions || [];
    const mapped = rawList.map((q) => {
      const matchedDoc = docs.find((d) => d.fileName === q.sourceDocName) || docs[0];
      const diff = ['foundation', 'intermediate', 'advanced'].includes(String(q.difficulty).toLowerCase())
        ? String(q.difficulty).toLowerCase()
        : 'intermediate';
      return shuffleQuestionChoices({
        id: uid('q'),
        text: String(q.text || '').trim(),
        choices: Array.isArray(q.choices) && q.choices.length >= 2 ? q.choices.slice(0, 4).map(String) : ['Option A', 'Option B', 'Option C', 'Option D'],
        correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
        solution: String(q.solution || '').trim(),
        topic: topic || String(q.topic || matchedDoc?.topic || 'General'),
        subject: matchedDoc?.subject || 'General',
        folderId: folderId || matchedDoc?.folderId || '',
        difficulty: diff,
        difficultyReason: String(q.difficultyReason || `Suggested by ${res.model}`),
        sourceDocId: matchedDoc?.id || '',
        sourceDocName: matchedDoc?.fileName || String(q.sourceDocName || ''),
        sourcePage: Number(q.sourcePage) || 1,
        sourceExcerpt: String(q.sourceExcerpt || '').trim(),
        origin: 'ai',
        patternType: pattern,
        verified: false,
        aiGeneratedAnswer: true,
        createdAt: Date.now(),
      });
    }).filter((q) => q.text);
    return mapped.length ? mapped : generateQuestionsLocal(docs, { count, difficulty, topic, folderId, pattern, exampleQuestions });
  } catch {
    return generateQuestionsLocal(docs, { count, difficulty, topic, folderId, pattern, exampleQuestions });
  }
}

export async function generateFlashcardsAI(docs, { count = 6, topic = '', folderId = '' } = {}) {
  const context = buildContextFromDocs(docs);
  if (!context.trim()) throw new Error('Selected PDFs have no extracted text yet. Run OCR first.');

  if (!(await hasOllamaModelReady())) {
    return generateFlashcardsLocal(docs, { count, topic, folderId });
  }

  try {
    const res = await callOllamaChat(
      [
        {
          role: 'system',
          content: `${STRICT_GROUNDING_SYS}\nReturn ONLY valid JSON: {"flashcards":[{"front":"...","back":"...","topic":"...","sourceDocName":"...","sourcePage":1}]}.`,
        },
        {
          role: 'user',
          content: `Create exactly ${count} crisp study flashcards from ONLY the supplied PDF text.${topic ? ` Focus topic: ${topic}.` : ''}\n\nSUPPLIED PDF CONTENT:\n${context}`,
        },
      ],
      { formatJson: true, temperature: 0.3 }
    );

    const parsed = extractJsonFromText(res.text);
    const rawList = Array.isArray(parsed) ? parsed : parsed.flashcards || [];
    const mapped = rawList.map((c) => {
      const matchedDoc = docs.find((d) => d.fileName === c.sourceDocName) || docs[0];
      return {
        id: uid('fc'),
        front: String(c.front || '').trim(),
        back: String(c.back || '').trim(),
        subject: matchedDoc?.subject || 'General',
        topic: topic || String(c.topic || matchedDoc?.topic || 'General'),
        folderId: folderId || matchedDoc?.folderId || '',
        sourceDocId: matchedDoc?.id || '',
        sourceDocName: matchedDoc?.fileName || String(c.sourceDocName || ''),
        sourcePage: Number(c.sourcePage) || 1,
        unverified: true,
        reviews: 0,
        lastResult: null,
        lastReviewedAt: null,
        createdAt: Date.now(),
      };
    }).filter((c) => c.front && c.back);
    return mapped.length ? mapped : generateFlashcardsLocal(docs, { count, topic, folderId });
  } catch {
    return generateFlashcardsLocal(docs, { count, topic, folderId });
  }
}

export async function solveQuestionAI(question, sourcePageText = '') {
  if (!(await hasOllamaModelReady())) {
    const excerpt = (question.sourceExcerpt || sourcePageText || '').trim();
    const correctChoice = question.choices?.[question.correctIndex] || '';
    const diffInfo = classifyDifficultyHeuristic(`${question.text} ${excerpt}`);
    return {
      correctIndex: question.correctIndex,
      solution: excerpt
        ? `Based on the supplied source (${question.sourceDocName || 'PDF'}, p. ${question.sourcePage || 1}): "${excerpt.slice(0, 320)}" — this supports option ${String.fromCharCode(65 + (question.correctIndex || 0))} (${correctChoice}). (Generated locally without an Ollama model — please verify.)`
        : `No source excerpt available. Pull a local Ollama model (e.g. ollama pull llama3.2) for full step-by-step explanations.`,
      difficulty: diffInfo.difficulty,
      difficultyReason: diffInfo.reason,
      model: 'Local Extractive',
    };
  }

  const choicesText = (question.choices || [])
    .map((c, i) => `${String.fromCharCode(65 + i)}) ${c}`)
    .join('\n');
  const contextBlock = sourcePageText
    ? `\nSOURCE PDF EXCERPT (${question.sourceDocName}, p. ${question.sourcePage}):\n${sourcePageText.slice(0, 6000)}`
    : '';

  const res = await callOllamaChat(
    [
      {
        role: 'system',
        content: `${STRICT_GROUNDING_SYS}\nReturn ONLY valid JSON: {"correctIndex":0,"solution":"clear step-by-step explanation","difficulty":"foundation|intermediate|advanced","difficultyReason":"why"}.`,
      },
      {
        role: 'user',
        content: `Solve this question using the supplied source excerpt. Be honest if the excerpt is insufficient.\n\nQuestion: ${question.text}\nChoices:\n${choicesText}${contextBlock}`,
      },
    ],
    { formatJson: true }
  );

  const parsed = extractJsonFromText(res.text);
  return {
    correctIndex: Number.isInteger(parsed.correctIndex) ? parsed.correctIndex : question.correctIndex,
    solution: String(parsed.solution || res.text).trim(),
    difficulty: ['foundation', 'intermediate', 'advanced'].includes(parsed.difficulty) ? parsed.difficulty : question.difficulty,
    difficultyReason: String(parsed.difficultyReason || '').trim(),
    model: res.model,
  };
}

export async function suggestDifficultyAI(question) {
  if (!(await hasOllamaModelReady())) {
    const h = classifyDifficultyHeuristic(`${question.text} ${question.solution || ''}`);
    return { difficulty: h.difficulty, reason: `${h.reason} (Local heuristic)`, model: 'Local Extractive' };
  }
  const res = await callOllamaChat(
    [
      {
        role: 'system',
        content: `${COGNITIVE_DIFFICULTY_RUBRIC}\nReturn ONLY valid JSON: {"difficulty":"foundation|intermediate|advanced","questionType":"mcq|passage-group|caselet-di|statement-based|assertion-reason|multi-select|numerical","isGrouped":false,"subQuestionCount":0,"reason":"cognitive reasoning explanation — NEVER say it is hard just because it is long"}.`,
      },
      {
        role: 'user',
        content: `Question: ${question.text}\nChoices: ${(question.choices || []).join(' | ')}\nSolution: ${question.solution || 'N/A'}`,
      },
    ],
    { formatJson: true }
  );
  const parsed = extractJsonFromText(res.text);
  const diff = ['foundation', 'intermediate', 'advanced'].includes(parsed.difficulty) ? parsed.difficulty : 'intermediate';
  return {
    difficulty: diff,
    questionType: QUESTION_TYPE_META[parsed.questionType] ? parsed.questionType : question.questionType || 'mcq',
    isGrouped: typeof parsed.isGrouped === 'boolean' ? parsed.isGrouped : !!question.isGrouped,
    subQuestionCount: Number(parsed.subQuestionCount) || question.subQuestionCount || 0,
    reason: String(parsed.reason || '').trim(),
    model: res.model,
  };
}

/* ==========================================================================
   Server Health Check & Data Export/Import
   ========================================================================== */
export async function checkLocalServer() {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') {
    return { localServer: false, previewMode: true };
  }
  try {
    const r = await fetch('/api/health', { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return { localServer: false };
    return await r.json();
  } catch {
    return { localServer: false };
  }
}

export async function exportWorkspaceBackup() {
  const [folders, documents, notes, questions, flashcards, attempts, reviews] = await Promise.all([
    db.getAll('folders'),
    db.getAll('documents'),
    db.getAll('notes'),
    db.getAll('questions'),
    db.getAll('flashcards'),
    db.getAll('attempts'),
    db.getAll('reviews'),
  ]);
  const payload = {
    app: 'StudyDesk',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    documents: documents.map(({ originalBlob, ...meta }) => ({ ...meta, hasOriginalBlob: false })),
    notes,
    questions,
    flashcards,
    attempts,
    reviews,
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function importWorkspaceBackup(file) {
  const data = JSON.parse(await file.text());
  if (!data || data.app !== 'StudyDesk') throw new Error('Invalid StudyDesk backup JSON file.');
  for (const key of ['folders', 'documents', 'notes', 'questions', 'flashcards', 'attempts', 'reviews']) {
    if (Array.isArray(data[key])) {
      for (const item of data[key]) await db.put(key, item);
    }
  }
}
