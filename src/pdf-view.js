/**
 * PDF viewer and editor.
 * Viewing: pdf.js (crisp pages, zoom, selectable text).
 * Editing: pdf-lib (rotate / delete / reorder pages, merge, extract, add text,
 * highlight, signature, fill forms). Every change rewrites the PDF bytes and
 * re-renders, with undo.
 */
import { escapeHtml } from './markdown-parser.js';

let pdfjs = null;
async function loadPdfJs() {
  if (!pdfjs) {
    pdfjs = await import('pdfjs-dist');
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  }
  return pdfjs;
}

let pdfLib = null;
async function loadPdfLib() {
  if (!pdfLib) pdfLib = await import('pdf-lib');
  return pdfLib;
}

const ICONS = {
  rotL: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/></svg>',
  rotR: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>',
  up: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>',
  down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>',
  del: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>'
};

export class PdfView {
  constructor(container, { onEditAsText, onDirtyChange, onSaveCopy, showToast } = {}) {
    this.container = container;
    this.onEditAsText = onEditAsText || (() => {});
    this.onDirtyChange = onDirtyChange || (() => {});
    this.onSaveCopy = onSaveCopy || (() => {});
    this.toast = showToast || ((m) => console.log(m));
    this.doc = null;
    this.bytes = null;
    this.scale = 1.2;
    this.renderToken = 0;
    this.loadToken = 0;
    this.observer = null;
    this.tool = null;
    this.signature = null;
    this.undoStack = [];
    this.dirty = false;
    this.busy = false;
  }

  // ------------------------------------------------------------------ load
  async load(bytes, fileName) {
    this.close();
    const token = this.loadToken;
    this.fileName = fileName;
    this.undoStack = [];
    this.setDirty(false);
    await this.openBytes(bytes, token);
  }

  async openBytes(bytes, token = this.loadToken, keepScroll = false) {
    const lib = await loadPdfJs();
    if (token !== this.loadToken) return;
    const scrollEl = this.container.querySelector('.pdf-scroll');
    const scrollTop = keepScroll && scrollEl ? scrollEl.scrollTop : 0;

    // pdf.js transfers the buffer to its worker: give it a copy
    const task = lib.getDocument({ data: bytes.slice(), isEvalSupported: false });
    const doc = await task.promise;
    if (token !== this.loadToken) {
      task.destroy().catch(() => {});
      return;
    }
    if (this.loadingTask) this.loadingTask.destroy().catch(() => {});
    this.loadingTask = task;
    this.doc = doc;
    this.bytes = bytes;
    if (!this.container.querySelector('.pdf-toolbar')) this.renderShell();
    this.updatePageInfo();
    await this.renderPages();
    if (keepScroll) {
      const el = this.container.querySelector('.pdf-scroll');
      if (el) el.scrollTop = scrollTop;
    }
  }

  setDirty(value) {
    this.dirty = value;
    this.onDirtyChange(value);
  }

  // ------------------------------------------------------------- toolbar
  renderShell() {
    this.container.innerHTML = `
      <div class="pdf-toolbar">
        <span class="pdf-pages" id="pdfPageInfo"></span>
        <div class="pdf-tools" role="toolbar" aria-label="PDF tools">
          <button class="btn-action btn-text" data-tool="text" title="Click on a page to type text">Add text</button>
          <button class="btn-action btn-text" data-tool="highlight" title="Drag over a page to highlight">Highlight</button>
          <button class="btn-action btn-text" data-act="sign" title="Draw your signature, then click where it goes">Sign</button>
          <button class="btn-action btn-text" data-act="form" title="Fill in the form fields of this PDF">Fill form</button>
          <span class="pdf-sep"></span>
          <button class="btn-action btn-text" data-act="merge" title="Add the pages of another PDF at the end">Add PDF</button>
          <button class="btn-action btn-text" data-act="extract" title="Save some pages as a new PDF">Extract pages</button>
          <button class="btn-action btn-text" data-act="text" title="Copy the text into a new document you can edit">Edit as text</button>
          <span class="pdf-sep"></span>
          <button class="btn-action btn-text" data-act="undo" id="pdfUndo" title="Undo the last change" disabled>Undo</button>
        </div>
        <div class="pdf-zoom">
          <button class="icon-btn" data-act="out" title="Zoom out" aria-label="Zoom out">−</button>
          <button class="btn-action btn-text" data-act="fit" title="Fit to width" id="pdfZoomLabel">${Math.round(this.scale * 100)}%</button>
          <button class="icon-btn" data-act="in" title="Zoom in" aria-label="Zoom in">+</button>
        </div>
      </div>
      <p class="pdf-hint" id="pdfHint" hidden></p>
      <div class="pdf-scroll"><div class="pdf-pages-wrap" id="pdfPagesWrap"></div></div>`;

    this.container.querySelector('.pdf-toolbar').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.dataset.tool) return this.setTool(this.tool === btn.dataset.tool ? null : btn.dataset.tool);
      const act = btn.dataset.act;
      if (act === 'in') this.setScale(this.scale * 1.15);
      if (act === 'out') this.setScale(this.scale / 1.15);
      if (act === 'fit') this.fitWidth();
      if (act === 'text') this.extractText().then((md) => this.onEditAsText(md));
      if (act === 'sign') this.openSignaturePad();
      if (act === 'form') this.openFormFiller();
      if (act === 'merge') this.mergeFromFile();
      if (act === 'extract') this.extractPages();
      if (act === 'undo') this.undo();
    });
  }

  setTool(tool) {
    this.tool = tool;
    this.container.classList.toggle('pdf-tool-active', Boolean(tool));
    this.container.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-active', b.dataset.tool === tool));
    const hint = this.container.querySelector('#pdfHint');
    const text = {
      text: 'Click where the text should go. Press Esc to stop.',
      highlight: 'Drag across the area to highlight. Press Esc to stop.',
      sign: 'Click where your signature should go. Press Esc to stop.'
    }[tool];
    hint.hidden = !text;
    hint.textContent = text || '';
  }

  updatePageInfo() {
    const el = this.container.querySelector('#pdfPageInfo');
    if (el && this.doc) el.textContent = `${this.doc.numPages} page${this.doc.numPages === 1 ? '' : 's'}`;
    const undo = this.container.querySelector('#pdfUndo');
    if (undo) undo.disabled = this.undoStack.length === 0;
  }

  setScale(scale) {
    this.scale = Math.min(4, Math.max(0.4, scale));
    const label = this.container.querySelector('#pdfZoomLabel');
    if (label) label.textContent = `${Math.round(this.scale * 100)}%`;
    this.renderPages();
  }

  async fitWidth() {
    const page = await this.doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const width = this.container.querySelector('.pdf-scroll').clientWidth - 48;
    this.setScale(width / vp.width);
  }

  // ---------------------------------------------------------------- pages
  async renderPages() {
    const lib = pdfjs;
    const token = ++this.renderToken;
    const wrap = this.container.querySelector('#pdfPagesWrap');
    if (!wrap || !this.doc) return;
    wrap.innerHTML = '';
    if (this.observer) this.observer.disconnect();

    const first = await this.doc.getPage(1);
    if (token !== this.renderToken) return;
    const baseVp = first.getViewport({ scale: this.scale });
    const count = this.doc.numPages;

    for (let n = 1; n <= count; n++) {
      const pageEl = document.createElement('div');
      pageEl.className = 'pdf-page';
      pageEl.dataset.page = String(n);
      // Pages can differ in size and rotation: size each placeholder from its own page
      // (capped so huge documents still open instantly)
      let vp = baseVp;
      if (n > 1 && count <= 400) {
        try { vp = (await this.doc.getPage(n)).getViewport({ scale: this.scale }); } catch { vp = baseVp; }
        if (token !== this.renderToken) return;
      }
      pageEl.style.width = `${vp.width}px`;
      pageEl.style.height = `${vp.height}px`;
      pageEl.setAttribute('aria-label', `Page ${n}`);
      pageEl.innerHTML = `
        <div class="pdf-page-tools">
          <span class="pdf-page-num">${n}</span>
          <button class="icon-btn" data-page-act="rotl" title="Rotate left">${ICONS.rotL}</button>
          <button class="icon-btn" data-page-act="rotr" title="Rotate right">${ICONS.rotR}</button>
          <button class="icon-btn" data-page-act="up" title="Move up" ${n === 1 ? 'disabled' : ''}>${ICONS.up}</button>
          <button class="icon-btn" data-page-act="down" title="Move down" ${n === count ? 'disabled' : ''}>${ICONS.down}</button>
          <button class="icon-btn" data-page-act="del" title="Delete page" ${count === 1 ? 'disabled' : ''}>${ICONS.del}</button>
        </div>`;
      wrap.appendChild(pageEl);
      this.bindPage(pageEl, n - 1);
    }

    this.observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && !entry.target.dataset.rendered) {
          entry.target.dataset.rendered = '1';
          this.renderPage(lib, Number(entry.target.dataset.page), entry.target, token);
        }
      });
    }, { root: this.container.querySelector('.pdf-scroll'), rootMargin: '600px 0px' });
    wrap.querySelectorAll('.pdf-page').forEach((el) => this.observer.observe(el));
  }

  async renderPage(lib, n, pageEl, token) {
    try {
      const page = await this.doc.getPage(n);
      if (token !== this.renderToken) return;
      const viewport = page.getViewport({ scale: this.scale });
      pageEl._viewport = viewport;
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      pageEl.style.width = `${viewport.width}px`;
      pageEl.style.height = `${viewport.height}px`;
      pageEl.querySelectorAll('canvas, .textLayer').forEach((el) => el.remove());
      pageEl.appendChild(canvas);
      await page.render({
        canvas,
        canvasContext: canvas.getContext('2d'),
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null
      }).promise;
      if (token !== this.renderToken) return;

      if (lib.TextLayer) {
        const textDiv = document.createElement('div');
        textDiv.className = 'textLayer';
        pageEl.appendChild(textDiv);
        pageEl.style.setProperty('--scale-factor', String(this.scale));
        pageEl.style.setProperty('--total-scale-factor', String(this.scale));
        const textLayer = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport });
        await textLayer.render();
      }
    } catch (err) {
      pageEl.insertAdjacentHTML('beforeend', `<p class="pdf-page-error">Page ${n} could not be shown: ${escapeHtml(err.message || String(err))}</p>`);
    }
  }

  /** Mouse handling for page tools and annotation tools */
  bindPage(pageEl, index) {
    pageEl.querySelector('.pdf-page-tools').addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.pageAct;
      if (!act) return;
      e.stopPropagation();
      if (act === 'rotl') this.rotatePage(index, -90);
      if (act === 'rotr') this.rotatePage(index, 90);
      if (act === 'up') this.movePage(index, index - 1);
      if (act === 'down') this.movePage(index, index + 1);
      if (act === 'del') this.deletePage(index);
    });

    const local = (e) => {
      const r = pageEl.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    pageEl.addEventListener('click', (e) => {
      if (!pageEl._viewport || e.target.closest('.pdf-page-tools, .pdf-text-input')) return;
      if (this.tool === 'text') this.startTextInput(pageEl, index, local(e));
      if (this.tool === 'sign' && this.signature) this.placeSignature(pageEl, index, local(e));
    });

    let start = null;
    let box = null;
    pageEl.addEventListener('pointerdown', (e) => {
      if (this.tool !== 'highlight' || !pageEl._viewport || e.target.closest('.pdf-page-tools')) return;
      e.preventDefault();
      start = local(e);
      box = document.createElement('div');
      box.className = 'pdf-highlight-draft';
      pageEl.appendChild(box);
      pageEl.setPointerCapture(e.pointerId);
    });
    pageEl.addEventListener('pointermove', (e) => {
      if (!start || !box) return;
      const p = local(e);
      Object.assign(box.style, {
        left: `${Math.min(start.x, p.x)}px`, top: `${Math.min(start.y, p.y)}px`,
        width: `${Math.abs(p.x - start.x)}px`, height: `${Math.abs(p.y - start.y)}px`
      });
    });
    pageEl.addEventListener('pointerup', (e) => {
      if (!start || !box) return;
      const end = local(e);
      box.remove();
      const a = start;
      start = null;
      box = null;
      if (Math.abs(end.x - a.x) < 4 || Math.abs(end.y - a.y) < 4) return;
      this.addHighlight(pageEl, index, a, end);
    });
  }

  toPdf(pageEl, point) {
    const [x, y] = pageEl._viewport.convertToPdfPoint(point.x, point.y);
    return { x, y };
  }

  // -------------------------------------------------------------- editing
  /** Load a pdf-lib document, apply a change, save, re-render (with undo). */
  async mutate(change, { keepScroll = true } = {}) {
    if (this.busy) return false;
    this.busy = true;
    try {
      const { PDFDocument } = await loadPdfLib();
      let pdf;
      try {
        pdf = await PDFDocument.load(this.bytes, { updateMetadata: false });
      } catch (err) {
        if (/encrypt/i.test(err.message || '')) {
          this.toast('This PDF is password-protected, so it can\'t be changed.', 'error');
          return false;
        }
        throw err;
      }
      const result = await change(pdf, pdfLib);
      if (result === false) return false;
      const next = await pdf.save();
      this.undoStack.push(this.bytes);
      if (this.undoStack.length > 20) this.undoStack.shift();
      this.setDirty(true);
      await this.openBytes(next, this.loadToken, keepScroll);
      this.updatePageInfo();
      return true;
    } catch (err) {
      console.error('[Marko] PDF edit failed:', err);
      this.toast(`Couldn't change the PDF: ${err.message || err}`, 'error');
      return false;
    } finally {
      this.busy = false;
    }
  }

  async undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    await this.openBytes(prev, this.loadToken, true);
    this.setDirty(this.undoStack.length > 0);
    this.updatePageInfo();
  }

  rotatePage(index, delta) {
    return this.mutate((pdf, { degrees }) => {
      const page = pdf.getPage(index);
      page.setRotation(degrees((((page.getRotation().angle + delta) % 360) + 360) % 360));
    });
  }

  deletePage(index) {
    if (!confirm(`Delete page ${index + 1}?`)) return;
    return this.mutate((pdf) => {
      if (pdf.getPageCount() <= 1) return false;
      pdf.removePage(index);
    });
  }

  movePage(from, to) {
    return this.mutate(async (pdf) => {
      if (to < 0 || to >= pdf.getPageCount()) return false;
      const [copy] = await pdf.copyPages(pdf, [from]);
      pdf.removePage(from);
      pdf.insertPage(to, copy);
    });
  }

  startTextInput(pageEl, index, point) {
    pageEl.querySelector('.pdf-text-input')?.remove();
    const input = document.createElement('input');
    input.className = 'pdf-text-input';
    input.placeholder = 'Type, then press Enter';
    const fontPx = 12 * this.scale;
    Object.assign(input.style, { left: `${point.x}px`, top: `${point.y - fontPx}px`, fontSize: `${fontPx}px` });
    pageEl.appendChild(input);
    input.focus();
    let finished = false;
    const done = async (commit) => {
      // Enter removes the input, which fires blur: only handle the first call
      if (finished) return;
      finished = true;
      const text = input.value;
      input.remove();
      if (!commit || !text.trim()) return;
      const at = this.toPdf(pageEl, { x: point.x, y: point.y - 2 * this.scale });
      const rotation = pageEl._viewport.rotation || 0;
      await this.mutate(async (pdf, { StandardFonts, rgb, degrees }) => {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const charset = new Set(font.getCharacterSet());
        const safe = [...text].map((ch) => (charset.has(ch.codePointAt(0)) ? ch : '?')).join('');
        // Rotated pages: turn the text so it still reads upright on screen
        pdf.getPage(index).drawText(safe, { x: at.x, y: at.y, size: 12, font, color: rgb(0.08, 0.1, 0.16), rotate: degrees(rotation) });
        if (safe !== text) this.toast('Some characters aren\'t available in the PDF font and were replaced with "?".', 'info');
      });
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(true);
      if (e.key === 'Escape') done(false);
      e.stopPropagation();
    });
    input.addEventListener('blur', () => done(true), { once: true });
  }

  addHighlight(pageEl, index, a, b) {
    const p1 = this.toPdf(pageEl, a);
    const p2 = this.toPdf(pageEl, b);
    return this.mutate((pdf, { rgb, BlendMode }) => {
      pdf.getPage(index).drawRectangle({
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y),
        color: rgb(1, 0.87, 0.2),
        opacity: 0.45,
        blendMode: BlendMode.Multiply
      });
    });
  }

  placeSignature(pageEl, index, point) {
    const widthCss = 170 * this.scale / 1.2;
    const heightCss = widthCss * (this.signature.height / this.signature.width);
    // Anchor on the corner that is bottom-left on screen, then rotate with the page
    const anchor = this.toPdf(pageEl, { x: point.x - widthCss / 2, y: point.y + heightCss / 2 });
    const rotation = pageEl._viewport.rotation || 0;
    return this.mutate(async (pdf, { degrees }) => {
      const png = await pdf.embedPng(this.signature.png);
      pdf.getPage(index).drawImage(png, {
        x: anchor.x,
        y: anchor.y,
        width: widthCss / this.scale,
        height: heightCss / this.scale,
        rotate: degrees(rotation)
      });
    }).then((ok) => { if (ok) this.setTool(null); });
  }

  // -------------------------------------------------------------- dialogs
  /** Small in-app replacement for window.prompt(). Resolves to the text, or null when cancelled. */
  askText(title, label, value = '', okLabel = 'OK') {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay is-active';
      overlay.innerHTML = `
        <div class="modal-box" role="dialog" aria-label="${escapeHtml(title)}">
          <div class="modal-header"><h3 class="modal-title">${escapeHtml(title)}</h3></div>
          <div class="modal-body">
            <label class="field"><span>${escapeHtml(label)}</span><input type="text" class="pdf-ask-input" value="${escapeHtml(value)}" /></label>
          </div>
          <div class="modal-footer">
            <button class="btn-action" data-act="cancel">Cancel</button>
            <button class="btn-action btn-primary" data-act="ok">${escapeHtml(okLabel)}</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      const input = overlay.querySelector('input');
      const finish = (result) => { overlay.remove(); resolve(result); };
      overlay.addEventListener('click', (e) => {
        const act = e.target.closest('button')?.dataset.act;
        if (act === 'cancel' || e.target === overlay) finish(null);
        if (act === 'ok') finish(input.value);
      });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(input.value);
        if (e.key === 'Escape') finish(null);
      });
      input.focus();
      input.select();
    });
  }

  openSignaturePad() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay is-active';
    overlay.innerHTML = `
      <div class="modal-box sign-box" role="dialog" aria-label="Draw your signature">
        <div class="modal-header"><h3 class="modal-title">Your signature</h3></div>
        <div class="modal-body">
          <p class="field-help">Draw with your mouse, finger or pen.</p>
          <canvas class="sign-pad" width="560" height="200"></canvas>
        </div>
        <div class="modal-footer">
          <button class="btn-action" data-act="clear">Clear</button>
          <button class="btn-action" data-act="cancel">Cancel</button>
          <button class="btn-action btn-primary" data-act="use">Use signature</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const canvas = overlay.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#13235a';
    let drawing = false;
    let drawn = false;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
    };
    canvas.addEventListener('pointerdown', (e) => { drawing = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); });
    canvas.addEventListener('pointermove', (e) => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); drawn = true; });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    overlay.addEventListener('click', async (e) => {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'clear') { ctx.clearRect(0, 0, canvas.width, canvas.height); drawn = false; }
      if (act === 'cancel') overlay.remove();
      if (act === 'use') {
        if (!drawn) { this.toast('Draw your signature first', 'info'); return; }
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        this.signature = { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
        overlay.remove();
        this.setTool('sign');
      }
    });
  }

  async openFormFiller() {
    const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } = await loadPdfLib();
    let pdf;
    try {
      pdf = await PDFDocument.load(this.bytes);
    } catch {
      this.toast('This PDF is password-protected, so it can\'t be filled in.', 'error');
      return;
    }
    const fields = pdf.getForm().getFields();
    if (!fields.length) {
      this.toast('This PDF has no form fields. Use "Add text" to write on it.', 'info');
      return;
    }
    const rows = fields.map((f, i) => {
      const name = escapeHtml(f.getName());
      if (f instanceof PDFTextField) return `<label class="field"><span>${name}</span><input data-i="${i}" type="text" value="${escapeHtml(f.getText() || '')}" /></label>`;
      if (f instanceof PDFCheckBox) return `<label class="check-row"><input data-i="${i}" type="checkbox" ${f.isChecked() ? 'checked' : ''} /><span>${name}</span></label>`;
      if (f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup) {
        const opts = f.getOptions();
        const sel = f instanceof PDFRadioGroup ? f.getSelected() : (f.getSelected() || [])[0];
        return `<label class="field"><span>${name}</span><select data-i="${i}"><option value=""></option>${opts.map((o) => `<option ${o === sel ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select></label>`;
      }
      return '';
    }).join('');

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay is-active';
    overlay.innerHTML = `
      <div class="modal-box form-box" role="dialog" aria-label="Fill in form">
        <div class="modal-header"><h3 class="modal-title">Fill in form</h3></div>
        <div class="modal-body form-fields">${rows}</div>
        <div class="modal-footer">
          <button class="btn-action" data-act="cancel">Cancel</button>
          <button class="btn-action btn-primary" data-act="apply">Fill in</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', async (e) => {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'cancel') overlay.remove();
      if (act !== 'apply') return;
      const values = [...overlay.querySelectorAll('[data-i]')].map((el) => ({
        i: Number(el.dataset.i), value: el.type === 'checkbox' ? el.checked : el.value
      }));
      overlay.remove();
      await this.mutate((doc, lib) => {
        const list = doc.getForm().getFields();
        for (const { i, value } of values) {
          const f = list[i];
          if (!f) continue;
          if (f instanceof lib.PDFTextField) f.setText(String(value));
          else if (f instanceof lib.PDFCheckBox) (value ? f.check() : f.uncheck());
          else if (value && (f instanceof lib.PDFDropdown || f instanceof lib.PDFOptionList || f instanceof lib.PDFRadioGroup)) f.select(String(value));
        }
      });
    });
  }

  mergeFromFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.multiple = true;
    input.addEventListener('change', async () => {
      const files = [...(input.files || [])];
      if (!files.length) return;
      const extra = await Promise.all(files.map((f) => f.arrayBuffer()));
      const ok = await this.mutate(async (pdf, { PDFDocument }) => {
        for (const buf of extra) {
          const other = await PDFDocument.load(buf);
          const pages = await pdf.copyPages(other, other.getPageIndices());
          pages.forEach((p) => pdf.addPage(p));
        }
      }, { keepScroll: false });
      if (ok) this.toast(`Added ${files.length} PDF${files.length === 1 ? '' : 's'} at the end`, 'success');
    });
    input.click();
  }

  parseRange(text, count) {
    const pages = new Set();
    for (const part of String(text).split(/[,\s]+/).filter(Boolean)) {
      const m = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return null;
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      for (let n = Math.min(a, b); n <= Math.max(a, b); n++) if (n >= 1 && n <= count) pages.add(n - 1);
    }
    return [...pages].sort((x, y) => x - y);
  }

  async extractPages() {
    const count = this.doc.numPages;
    // window.prompt() isn't available in Electron, so ask in an in-app dialog
    const text = await this.askText('Extract pages', `Which pages? (1-${count}, for example 1-3, 5)`, `1-${count}`, 'Save as new PDF');
    if (text === null) return;
    const indices = this.parseRange(text, count);
    if (!indices || !indices.length) {
      this.toast('Type page numbers like 1-3, 5', 'error');
      return;
    }
    const { PDFDocument } = await loadPdfLib();
    const src = await PDFDocument.load(this.bytes);
    const out = await PDFDocument.create();
    (await out.copyPages(src, indices)).forEach((p) => out.addPage(p));
    const bytes = await out.save();
    const base = (this.fileName || 'document.pdf').replace(/\.pdf$/i, '');
    this.onSaveCopy(bytes, `${base} (pages ${text.replace(/\s+/g, '')}).pdf`);
  }

  // ----------------------------------------------------------------- text
  async extractText() {
    const parts = [`# ${this.fileName ? this.fileName.replace(/\.pdf$/i, '') : 'PDF text'}\n`];
    for (let n = 1; n <= this.doc.numPages; n++) {
      const page = await this.doc.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      let lastY = null;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) text += '\n';
        text += item.str;
        if (item.hasEOL) text += '\n';
        lastY = y;
      }
      parts.push(`\n<!-- Page ${n} -->\n\n${text.replace(/\n{3,}/g, '\n\n').trim()}\n`);
    }
    return parts.join('');
  }

  async getPlainText(limit = 60000) {
    if (!this.doc) return '';
    const text = await this.extractText();
    return text.slice(0, limit);
  }

  handleKey(e) {
    if (e.key === 'Escape' && this.tool) {
      this.setTool(null);
      return true;
    }
    return false;
  }

  close() {
    this.loadToken = (this.loadToken || 0) + 1;
    this.renderToken++;
    if (this.observer) this.observer.disconnect();
    if (this.loadingTask) {
      try { this.loadingTask.destroy().catch(() => {}); } catch {}
      this.loadingTask = null;
    }
    this.doc = null;
    this.bytes = null;
    this.tool = null;
    this.undoStack = [];
    this.dirty = false;
    this.container.classList.remove('pdf-tool-active');
    this.container.innerHTML = '';
  }
}
