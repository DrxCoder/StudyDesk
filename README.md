# StudyDesk

**StudyDesk** is a local-first web workspace inspired by Jellykit's browser-based tools. It turns uploaded PDFs into organized exam folders, searchable study notes, source-grounded question banks, 3D flashcards, mock tests, and performance analytics — while bundling **26 local PDF tools** and **12 everyday browser utilities**.

Everything stays on your machine (IndexedDB + local browser engines + optional local Ollama). There are **no mandatory cloud services** and **no build step**.

---

## Quick Start (Windows)

Double-click **`start.cmd`**, or run from a terminal:

```bash
node server.mjs --open
```

StudyDesk opens at **http://127.0.0.1:4173**.

> **Port already in use?** Pass a different port: `node server.mjs --port 4180`

### Requirements

- **Node.js 18+** (uses built-in modules only — zero `npm install` needed!)
- A modern desktop or mobile browser (Chrome, Edge, Firefox, Safari)
- *(Optional)* **Ollama** running locally at `http://127.0.0.1:11434` for AI study material generation

---

## Setting Up Local AI (Ollama)

1. Install Ollama from https://ollama.com/
2. Pull a model (examples):
   ```bash
   ollama pull llama3.2
   # or
   ollama pull qwen2.5:7b
   ```
3. Ensure Ollama is running:
   ```bash
   ollama serve
   ```
4. Start StudyDesk via `start.cmd` or `node server.mjs`.
   - `server.mjs` automatically proxies `/api/ollama/*` to `http://127.0.0.1:11434/api/*` so the browser avoids CORS errors.
   - Click the **Local AI** status card at the bottom of the sidebar to test the connection and select your preferred model.

### Grounding & Verification Policy

- StudyDesk prompts Ollama to use **only supplied PDF text** and preserve `[filename.pdf, p. X]` references.
- Every AI-generated note, flashcard, question, or solution is explicitly marked **Unverified** until you review and verify it yourself.
- AI answers never silently overwrite verified manual entries.

---

## Fully Offline / Air-Gapped Vendor Setup (Optional)

By default, StudyDesk checks `./vendor/` first and falls back to loading **PDF.js**, **PDF-lib**, and **Tesseract.js** from CDN on demand (first use only). For 100% offline use without internet access, place local copies at:

```text
vendor/
├── pdfjs/
│   ├── pdf.mjs (or pdf.min.js)
│   └── pdf.worker.mjs (or pdf.worker.min.js)
├── pdf-lib/
│   └── pdf-lib.min.js
└── tesseract/
    ├── tesseract.min.js
    ├── worker.min.js
    └── tesseract-core.wasm.js
```

Once present, the Settings modal automatically shows them as **Local Vendor**.

---

## Running in Browser Preview / Static Mode

If you open StudyDesk in a hosted Canvas or static preview that cannot run Node.js, OCR workers, or Ollama:

- StudyDesk automatically launches in **Preview Mode** with realistic sample data stored in IndexedDB (2 exam folders, 3 sample documents including a scanned handout, 11 questions across Foundation/Intermediate/Advanced tiers including one blank-solution question for testing AI solving, 6 flashcards, 3 study notes, 3 test attempts, and review logs).
- All UI views, dynamic per-section themes, light/dark modes, the Question Info drawer, watermark region preview, test runner, 3D flashcards, performance charts, and local utilities work immediately.
- Run `start.cmd` or `node server.mjs` locally to unlock the Ollama proxy and full local workflow.

---

## Project Structure

| File | Purpose |
|---|---|
| `index.html` | Semantic SPA shell, sidebar navigation, modals, Question Info drawer |
| `style.css` | Jellykit-inspired design system, 10 dynamic window palettes, light & deep dark modes |
| `app.js` | Main controller connecting all 10 views, test runner, flashcards, SVG analytics |
| `engine.js` | IndexedDB store, PDF.js/PDF-lib loader, PDF ingestion, watermark cover, Ollama client |
| `ocr.js` | Local Tesseract.js OCR worker with Canvas preprocessing & watermark masking |
| `pdf-tools.js` | Searchable catalog of 26 functional PDF tools with favorites & categories |
| `tool-hub.js` | Searchable catalog of 12 local utilities (text, JSON, CSV, image, color, units) |
| `server.mjs` | Zero-dependency Node.js static server, health check & Ollama CORS proxy |
| `start.cmd` | One-click Windows launcher |
| `README.md` | Setup, offline vendoring, and architecture guide |

---

## Dynamic Per-Section Color Palettes

Each sidebar section dynamically themes the **entire window** (sidebar, ambient background gradients, cards, buttons, borders, and highlights) in both light and deep near-black dark modes:

1. **Overview** — Muted violet
2. **PDF library** — Blue
3. **Exam folders** — Amber
4. **Scanned PDFs** — Teal
5. **PDF tools** — Rose
6. **Tools catalog** — Cyan
7. **Study notes** — Indigo
8. **Practice tests** — Coral
9. **Flashcards** — Purple
10. **Performance** — Green

---

## Honest Feature Notes

- **Watermark Cover / Remove**: Vector watermark unpainting across arbitrary PDF producers is inherently lossy, so StudyDesk clearly marks this tool as **Cover Mode** — letting you drag-select any region on a live preview canvas, pick a solid or frosted fill, mask it for OCR, and export a **new covered copy** while preserving your original PDF untouched.
- **PDF Compression**: Offers both *Lossless Object Stream* saving (keeps selectable text) and *Raster JPEG Recompress* (shrinks large scans while turning pages into images — clearly warned in the UI).
- **Backup & Restore**: In Settings, export/import your workspace JSON (notes, folders, extracted text, questions, flashcards, test history). Binary original PDFs remain safely in browser IndexedDB.
