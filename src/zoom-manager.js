/**
 * Zoom for Marko: Ctrl +, Ctrl -, Ctrl 0, Ctrl + mouse wheel,
 * touchpad pinch (browsers send it as Ctrl + wheel) and two-finger pinch on touch screens.
 * Zoom is smooth (any value from 50% to 300%) and is remembered between sessions.
 */
const MIN = 0.5;
const MAX = 3;
const KEY = 'marko_zoom';

export class ZoomManager {
  constructor(app) {
    this.app = app;
    this.level = 1;
    try { this.level = this.clamp(parseFloat(localStorage.getItem(KEY)) || 1); } catch { /* ignore */ }
    this.pinch = null;
    this.pdfTimer = null;
    this.baseEditorSize = null;
    this.bind();
    this.apply(false);
  }

  clamp(v) { return Math.min(MAX, Math.max(MIN, v)); }

  isPdf() { return this.app.kind === 'pdf' && this.app.pdfView; }

  /** Multiply the current zoom by a factor. */
  zoomBy(factor) {
    if (this.isPdf()) {
      const pv = this.app.pdfView;
      pv.setScale(Math.min(5, Math.max(0.3, pv.scale * factor)));
      this.hud(`${Math.round(pv.scale * 100)}%`);
      return;
    }
    this.setLevel(this.level * factor);
  }

  reset() {
    if (this.isPdf()) { this.app.pdfView.fitWidth(); return; }
    this.setLevel(1);
  }

  setLevel(v, remember = true) {
    this.level = this.clamp(v);
    this.apply(true);
    if (remember) { try { localStorage.setItem(KEY, String(this.level)); } catch { /* ignore */ } }
  }

  hud(text) {
    const tm = this.app.touchManager;
    if (tm && tm.showZoomIndicator) tm.showZoomIndicator(text);
  }

  apply(showHud) {
    const { viewerProse, editorTextarea } = this.app.dom;
    const prose = viewerProse || document.getElementById('viewerProse');
    if (prose) prose.style.zoom = this.level === 1 ? '' : String(this.level);
    const ta = editorTextarea;
    if (ta) {
      ta.style.fontSize = '';
      if (this.level !== 1) {
        const base = parseFloat(getComputedStyle(ta).fontSize) || 15;
        ta.style.fontSize = `${(base * this.level).toFixed(2)}px`;
      }
    }
    if (showHud) this.hud(`${Math.round(this.level * 100)}%`);
  }

  bind() {
    // Keyboard: Ctrl + / Ctrl - / Ctrl 0 (also numpad)
    window.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key;
      if (k === '+' || k === '=' || k === 'Add') {
        e.preventDefault(); e.stopPropagation(); this.zoomBy(1.1);
      } else if (k === '-' || k === '_' || k === 'Subtract') {
        e.preventDefault(); e.stopPropagation(); this.zoomBy(1 / 1.1);
      } else if (k === '0') {
        e.preventDefault(); e.stopPropagation(); this.reset();
      }
    }, true);

    // Ctrl + wheel and touchpad pinch (sent as Ctrl + wheel)
    window.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const dy = Math.max(-60, Math.min(60, e.deltaY * unit));
      this.zoomBy(Math.exp(-dy * 0.01));
    }, { passive: false });

    // Two-finger pinch on touch screens
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const inContent = (el) => el && el.closest && el.closest('#viewerContainer, #editorContainer, #pdfContainer, .document-panel');

    window.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2 && inContent(e.target)) {
        this.pinch = {
          d0: dist(e.touches) || 1,
          level0: this.level,
          scale0: this.isPdf() ? this.app.pdfView.scale : 1
        };
      }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!this.pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const ratio = dist(e.touches) / this.pinch.d0;
      if (this.isPdf()) {
        const pv = this.app.pdfView;
        const target = Math.min(5, Math.max(0.3, this.pinch.scale0 * ratio));
        this.hud(`${Math.round(target * 100)}%`);
        clearTimeout(this.pdfTimer);
        this.pdfTimer = setTimeout(() => pv.setScale(target), 120);
      } else {
        this.setLevel(this.pinch.level0 * ratio, false);
      }
    }, { passive: false });

    const end = (e) => {
      if (!this.pinch || (e.touches && e.touches.length >= 2)) return;
      this.pinch = null;
      try { localStorage.setItem(KEY, String(this.level)); } catch { /* ignore */ }
    };
    window.addEventListener('touchend', end, { passive: true });
    window.addEventListener('touchcancel', end, { passive: true });
  }
}
