/* ==========================================================================
   StudyDesk — Local Tesseract.js OCR Engine (ocr.js)
   Loads local ./vendor/tesseract/tesseract.min.js first, falls back to CDN.
   Runs entirely client-side inside the browser.
   ========================================================================== */

let tesseractLoadPromise = null;
let activeWorker = null;
let activeWorkerLang = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve(true);
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)));
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.src = src;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve(true);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(script);
  });
}

async function urlExists(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadTesseract() {
  if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
    return window.Tesseract;
  }
  if (tesseractLoadPromise) return tesseractLoadPromise;

  tesseractLoadPromise = (async () => {
    const localUrl = './vendor/tesseract/tesseract.min.js';
    const cdnUrl = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

    if (await urlExists(localUrl)) {
      await loadScriptOnce(localUrl);
      if (window.Tesseract) return window.Tesseract;
    }

    await loadScriptOnce(cdnUrl);
    if (!window.Tesseract) {
      throw new Error('Tesseract.js loaded but window.Tesseract is unavailable.');
    }
    return window.Tesseract;
  })();

  try {
    return await tesseractLoadPromise;
  } catch (err) {
    tesseractLoadPromise = null;
    throw new Error(
      'Unable to load Tesseract.js OCR engine. Connect to the internet once or place tesseract.min.js in ./vendor/tesseract/.'
    );
  }
}

export async function isTesseractAvailable() {
  if (window.Tesseract) return true;
  return urlExists('./vendor/tesseract/tesseract.min.js');
}

/**
 * Preprocess a source canvas for cleaner OCR accuracy:
 * - Optional watermark region whiteout masking
 * - Grayscale + gentle contrast boost
 * - Optional binary thresholding for noisy scans
 */
export function preprocessCanvasForOcr(sourceCanvas, options = {}) {
  const {
    grayscale = true,
    contrast = 1.28,
    threshold = false,
    thresholdValue = 165,
    maskRegions = [],
    maskColor = '#ffffff',
  } = options;

  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(sourceCanvas, 0, 0);

  // Cover any user-selected watermark regions before OCR
  if (Array.isArray(maskRegions) && maskRegions.length > 0) {
    ctx.fillStyle = maskColor;
    for (const r of maskRegions) {
      const rx = r.x * out.width;
      const ry = r.y * out.height;
      const rw = r.w * out.width;
      const rh = r.h * out.height;
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  if (grayscale || threshold) {
    const img = ctx.getImageData(0, 0, out.width, out.height);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let val = (lum - 128) * contrast + 128;
      if (val < 0) val = 0;
      if (val > 255) val = 255;
      if (threshold) {
        val = val >= thresholdValue ? 255 : 0;
      }
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }
    ctx.putImageData(img, 0, 0);
  }

  return out;
}

export async function getOcrWorker(lang = 'eng', onProgress = null) {
  if (activeWorker && activeWorkerLang === lang) {
    return activeWorker;
  }
  await terminateOcrWorker();

  const Tesseract = await loadTesseract();
  const logger = (msg) => {
    if (!onProgress) return;
    const statusMap = {
      'loading tesseract core': 'Loading OCR core',
      'initializing tesseract': 'Initializing OCR engine',
      'loading language traineddata': `Loading ${lang} language model`,
      'initializing api': 'Preparing OCR API',
      'recognizing text': 'Recognizing text',
    };
    const label = statusMap[msg.status] || msg.status || 'Running OCR';
    const progress = typeof msg.progress === 'number' ? Math.round(msg.progress * 100) : 0;
    onProgress({ stage: label, progress, rawStatus: msg.status });
  };

  const workerOptions = { logger };
  if (await urlExists('./vendor/tesseract/worker.min.js')) {
    workerOptions.workerPath = './vendor/tesseract/worker.min.js';
  }
  if (await urlExists('./vendor/tesseract/tesseract-core.wasm.js')) {
    workerOptions.corePath = './vendor/tesseract/tesseract-core.wasm.js';
  }

  activeWorker = await Tesseract.createWorker(lang, 1, workerOptions);
  activeWorkerLang = lang;
  return activeWorker;
}

/**
 * Removes unnecessary OCR / PDF clutter while preserving real study & question text:
 * - Email addresses, URLs / random links, Telegram / YouTube / WhatsApp promos
 * - Advertisement & coaching boilerplate lines
 * - Standalone phone/contact spam lines (never strips numeric exam questions!)
 * Returns { text, removedCount }
 */
export function cleanOcrClutter(rawText) {
  const input = String(rawText || '').replace(/\r\n/g, '\n');
  if (!input.trim()) return { text: '', removedCount: 0 };

  const adLineRe = /(?:join\s+(?:our\s+)?(?:telegram|whatsapp|channel|group|discord)|subscribe\s+(?:to\s+)?(?:our|now|channel|youtube)|follow\s+us\s+on|download\s+(?:our\s+|the\s+)?app|visit\s+(?:our\s+)?(?:website|portal|site)|for\s+(?:more\s+)?(?:free\s+)?(?:pdfs?|notes|updates|study\s+material)|click\s+here\s+to|all\s+rights\s+reserved|copyright\s*©|©\s*\d{4}|sponsored\s+by|advertisement|promo\s*code|use\s+code\s+[a-z0-9]+|enroll\s+now|register\s+now|call\s*(?:\/|\s+or\s+)?\s*whatsapp|helpline\s*(?:no|number|:))/i;
  const linkOnlyRe = /(?:https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.com\/|youtu\.be\/|youtube\.com\/|instagram\.com\/|facebook\.com\/|linkedin\.com\/|twitter\.com\/|x\.com\/|telegram\.me\/)\S*/gi;
  const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const phoneAdRe = /^(?:(?:mob|mobile|ph|phone|tel|contact|call|whatsapp)\s*[:.\-]?\s*)?(?:\+?\d{1,3}[\s\-]?)?\(?\d{3,5}\)?[\s\-]?\d{3,5}[\s\-]?\d{2,5}\s*$/i;
  const handlePromoRe = /^(?:@\w{3,}|t\.me\/\w+|ig\s*:\s*@?\w+|fb\s*:\s*\S+)\s*$/i;

  const kept = [];
  let removedCount = 0;

  for (const rawLine of input.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      kept.push('');
      continue;
    }

    // Never drop numbered exam questions or MCQ choices even if short
    const looksLikeQuestion = /^(?:Q\.?\s*\d+|\d+\s*[.)]|\(?[A-Da-d][).:])\s+/.test(trimmed);

    // Drop pure advertisement / promo / contact lines
    if (!looksLikeQuestion && (adLineRe.test(trimmed) || phoneAdRe.test(trimmed) || handlePromoRe.test(trimmed))) {
      removedCount++;
      continue;
    }

    // Strip inline URLs & emails from remaining lines
    let cleaned = trimmed
      .replace(linkOnlyRe, '')
      .replace(emailRe, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s|•\-:,;]+|[\s|•\-:,;]+$/g, '')
      .trim();

    if (!cleaned || cleaned.length <= 1) {
      removedCount++;
      continue;
    }
    if (cleaned !== trimmed) removedCount++;
    kept.push(cleaned);
  }

  return {
    text: kept.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    removedCount,
  };
}

/**
 * Run local OCR on a Canvas, Image, or Blob.
 * Returns { text, rawText, clutterRemoved, confidence, words }
 */
export async function runOcrOnSource(source, options = {}) {
  const {
    lang = 'eng',
    preprocess = true,
    removeClutter = true,
    maskRegions = [],
    threshold = false,
    onProgress = null,
  } = options;

  let target = source;
  if (preprocess && source instanceof HTMLCanvasElement) {
    target = preprocessCanvasForOcr(source, {
      grayscale: true,
      contrast: 1.25,
      threshold,
      maskRegions,
    });
  }

  const worker = await getOcrWorker(lang, onProgress);
  const { data } = await worker.recognize(target);
  const rawText = (data.text || '').trim();
  const cleaned = removeClutter ? cleanOcrClutter(rawText) : { text: rawText, removedCount: 0 };
  return {
    text: cleaned.text,
    rawText,
    clutterRemoved: cleaned.removedCount,
    confidence: Math.round(data.confidence || 0),
    words: Array.isArray(data.words) ? data.words.length : cleaned.text.split(/\s+/).filter(Boolean).length,
  };
}

export async function terminateOcrWorker() {
  if (activeWorker) {
    try {
      await activeWorker.terminate();
    } catch {
      // ignore termination race
    }
    activeWorker = null;
    activeWorkerLang = null;
  }
}

export const OCR_LANGUAGES = [
  { code: 'eng', label: 'English (eng)' },
  { code: 'hin', label: 'Hindi (hin)' },
  { code: 'eng+hin', label: 'English + Hindi' },
  { code: 'fra', label: 'French (fra)' },
  { code: 'deu', label: 'German (deu)' },
  { code: 'spa', label: 'Spanish (spa)' },
  { code: 'por', label: 'Portuguese (por)' },
  { code: 'ita', label: 'Italian (ita)' },
  { code: 'jpn', label: 'Japanese (jpn)' },
  { code: 'chi_sim', label: 'Chinese Simplified' },
];
