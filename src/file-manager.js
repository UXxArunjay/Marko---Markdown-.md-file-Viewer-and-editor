/**
 * File management module for Marko
 * Supports File System Access API with universal fallback,
 * Recently Opened Files, Most Opened Files tracking, Starred Favorites,
 * dirty state, and drag & drop.
 */

import { isAndroidNative, nativeSaveFile } from './native-file.js';
import { detectKind, isTextKind, decodeText, looksLikeText, bytesToBase64, base64ToBytes, OPEN_ACCEPT, extOf } from './formats.js';

const RECENT_FILES_KEY = 'md_view_recent_files';
const MAX_RECENTS = 50;

export class FileManager {
  constructor(options = {}) {
    this.currentFileHandle = null;
    this.currentFilePath = null;
    this.currentFileName = 'README.md';
    this.lastSavedContent = '';
    this.onFileLoaded = options.onFileLoaded || (() => {});
    this.onDirtyStateChange = options.onDirtyStateChange || (() => {});
    this.onHistoryChange = options.onHistoryChange || (() => {});
    this.beforeOpen = options.beforeOpen || null;
  }

  isSupportedFSA() {
    return typeof window !== 'undefined' && 'showOpenFilePicker' in window;
  }

  /**
   * Returns all stored file history records with schema normalization
   */
  getAllFileRecords() {
    try {
      const data = localStorage.getItem(RECENT_FILES_KEY);
      if (!data) return [];
      const raw = JSON.parse(data);
      if (!Array.isArray(raw)) return [];

      // Normalize items from older formats
      return raw.map((item, idx) => ({
        id: item.id || `doc_${item.timestamp || Date.now()}_${idx}`,
        name: item.name || 'Untitled.md',
        path: item.path || null,
        preview: item.preview || '',
        content: typeof item.content === 'string' ? item.content : null,
        size: typeof item.size === 'number' ? item.size : (item.content ? item.content.length : 0),
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
        openCount: typeof item.openCount === 'number' && item.openCount > 0 ? item.openCount : 1,
        isFavorite: Boolean(item.isFavorite),
        kind: item.kind || null
      }));
    } catch (e) {
      console.warn('[FileManager] Could not read file history:', e);
      return [];
    }
  }

  saveAllFileRecords(records) {
    let list = records.slice(0, MAX_RECENTS);
    // localStorage is ~5 MB. Cached document bodies can exceed that, which used to make
    // every later history write fail silently. Drop cached content from the oldest
    // records until it fits (favorites keep their content as long as possible).
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(list));
        this.onHistoryChange();
        return true;
      } catch (e) {
        const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        if (!isQuota) {
          console.warn('[FileManager] Could not save file history:', e);
          return false;
        }
        const byAge = list
          .map((r, i) => ({ r, i }))
          .filter(x => x.r.content)
          .sort((a, b) => (Number(a.r.isFavorite) - Number(b.r.isFavorite)) || ((a.r.timestamp || 0) - (b.r.timestamp || 0)));
        if (byAge.length > 0) {
          list[byAge[0].i] = { ...byAge[0].r, content: null };
        } else if (list.length > 1) {
          list = list.slice(0, Math.max(1, Math.floor(list.length / 2)));
        } else {
          console.warn('[FileManager] File history too large for storage:', e);
          return false;
        }
      }
    }
    return false;
  }

  /**
   * 1. Recently Opened Files: Sorted by last opened timestamp descending
   */
  getRecentFiles(limit = 20) {
    const list = this.getAllFileRecords();
    list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return list.slice(0, limit);
  }

  /**
   * 2. Most Opened Files: Sorted by frequency (openCount) descending
   */
  getMostOpenedFiles(limit = 10) {
    const list = this.getAllFileRecords();
    list.sort((a, b) => {
      const diff = (b.openCount || 1) - (a.openCount || 1);
      if (diff !== 0) return diff;
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
    return list.slice(0, limit);
  }

  /**
   * 3. Favorite Files: All documents marked as favorite
   */
  getFavoriteFiles() {
    const list = this.getAllFileRecords();
    return list.filter(item => item.isFavorite).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }

  /**
   * Check if a document is starred as favorite
   */
  isFavorite(nameOrPath) {
    if (!nameOrPath) return false;
    const records = this.getAllFileRecords();
    const item = records.find(r => (r.path && r.path === nameOrPath) || r.name === nameOrPath);
    return Boolean(item && item.isFavorite);
  }

  /**
   * Toggle favorite state for a document
   */
  toggleFavorite(nameOrPath, fallbackContent = null) {
    if (!nameOrPath) return false;
    const records = this.getAllFileRecords();
    let target = records.find(r => (r.path && r.path === nameOrPath) || r.name === nameOrPath);

    if (target) {
      target.isFavorite = !target.isFavorite;
    } else {
      // If starring an active file not yet in records, create entry
      const key = String(nameOrPath);
      const looksLikePath = key.includes('\\') || key.includes('/');
      target = {
        id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: looksLikePath ? key.split(/[/\\]/).pop() : key,
        path: looksLikePath ? key : null,
        preview: fallbackContent ? fallbackContent.replace(/^[#\s\-*`>]+/gm, '').trim().slice(0, 120) : '',
        content: fallbackContent ? fallbackContent.slice(0, 200000) : null,
        size: fallbackContent ? fallbackContent.length : 0,
        timestamp: Date.now(),
        openCount: 1,
        isFavorite: true
      };
      records.unshift(target);
    }

    this.saveAllFileRecords(records);
    return target.isFavorite;
  }

  /**
   * Records or updates a file open event in history
   */
  recordFileOpen({ name, path = null, content = '', size = 0, kind = null, cache = true }) {
    if (!name) return;
    try {
      const records = this.getAllFileRecords();
      const preview = content
        ? content.replace(/^[#\s\-*`>]+/gm, '').trim().slice(0, 120)
        : '';

      // Find existing entry by matching path or name
      const existingIdx = records.findIndex(r => (path && r.path === path) || (!path && !r.path && r.name === name));

      let record;
      if (existingIdx !== -1) {
        record = records.splice(existingIdx, 1)[0];
        record.timestamp = Date.now();
        record.openCount = (record.openCount || 1) + 1;
        record.preview = preview || record.preview;
        if (content && cache) {
          record.content = content.length < 500000 ? content : content.slice(0, 500000);
        } else if (!cache) {
          record.content = null;
        }
        if (size) record.size = size;
        if (path) record.path = path;
        if (kind) record.kind = kind;
      } else {
        record = {
          id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          name,
          path: path || null,
          preview,
          content: cache && content && content.length < 500000 ? content : null,
          kind: kind || null,
          size: size || (content ? content.length : 0),
          timestamp: Date.now(),
          openCount: 1,
          isFavorite: false
        };
      }

      records.unshift(record);
      this.saveAllFileRecords(records);
    } catch (e) {
      console.warn('[FileManager] Could not record file open:', e);
    }
  }

  // Alias for backward compatibility
  saveToRecentFiles(fileName, previewSnippet) {
    this.recordFileOpen({
      name: fileName,
      path: this.currentFilePath,
      content: previewSnippet || this.lastSavedContent
    });
  }

  /**
   * Remove a file from history
   */
  removeFromHistory(nameOrId) {
    let records = this.getAllFileRecords();
    // Prefer an exact id match so removing one card doesn't remove every file with the same name
    if (records.some(r => r.id === nameOrId)) {
      records = records.filter(r => r.id !== nameOrId);
    } else {
      records = records.filter(r => r.name !== nameOrId && r.path !== nameOrId);
    }
    this.saveAllFileRecords(records);
  }

  clearHistory() {
    try { localStorage.removeItem(RECENT_FILES_KEY); } catch {}
    this.onHistoryChange();
  }

  /** Ask the app whether unsaved changes may be discarded before opening something else */
  async canDiscard() {
    try {
      return this.beforeOpen ? Boolean(await this.beforeOpen()) : true;
    } catch {
      return true;
    }
  }

  static isTextDocumentName(name) {
    return /\.(md|markdown|mdown|mkd|mkdn|txt)$/i.test(name || '');
  }

  /**
   * Read a File/Blob into the payload the app understands:
   * { name, kind, content (text kinds), bytes (binary kinds), size, mimeType }
   */
  async readFileObject(file) {
    let kind = detectKind(file.name, file.type);
    if (file.size > MAX_OPEN_BYTES) {
      throw new Error(`"${file.name}" is too large to open (over ${Math.round(MAX_OPEN_BYTES / 1048576)} MB).`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (kind === 'unsupported') {
      if (!looksLikeText(bytes)) {
        throw new Error(`Marko can't open "${file.name}". Supported: Markdown, text and code, Word (.docx), Excel and CSV, PDF and images.`);
      }
      kind = 'text';
    }
    if (isTextKind(kind, file.name)) {
      return { name: file.name, kind, content: decodeText(bytes), bytes: null, size: file.size, mimeType: file.type };
    }
    return { name: file.name, kind, content: null, bytes, size: file.size, mimeType: file.type };
  }

  /** Convert an Electron read-file result into the same payload shape */
  static fromElectronResult(res) {
    const kind = res.kind || detectKind(res.fileName);
    if (res.encoding === 'base64') {
      return { name: res.fileName, kind, content: null, bytes: base64ToBytes(res.data), size: res.size, filePath: res.filePath };
    }
    return { name: res.fileName, kind: kind === 'unsupported' ? 'text' : kind, content: res.content, bytes: null, size: res.size, filePath: res.filePath };
  }

  applyLoaded(payload, { handle = null, filePath = null } = {}) {
    this.currentFileHandle = handle;
    this.currentFilePath = filePath;
    this.currentFileName = payload.name;
    this.currentKind = payload.kind;
    this.lastSavedContent = payload.content;
    this.recordFileOpen({
      name: payload.name,
      path: filePath,
      content: payload.content || '',
      size: payload.size,
      kind: payload.kind,
      cache: isTextKind(payload.kind, payload.name)
    });
    this.onFileLoaded({ ...payload, handle, filePath });
  }

  /**
   * Open a file using the native File System Access API if available,
   * otherwise the standard file picker input.
   */
  async openFile() {
    if (!(await this.canDiscard())) return { cancelled: true };

    if (this.isSupportedFSA() && !(typeof window !== 'undefined' && window.electronAPI)) {
      try {
        const [handle] = await window.showOpenFilePicker({ multiple: false, excludeAcceptAllOption: false });
        const file = await handle.getFile();
        const payload = await this.readFileObject(file);
        this.applyLoaded(payload, { handle });
        return { success: true, name: file.name };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
        if (err && err.message && !/picker|showOpenFilePicker/i.test(err.message)) {
          return { success: false, error: err.message };
        }
        console.warn('Native picker failed, falling back to input:', err);
      }
    }

    // Universal fallback (Electron, Android, Firefox, Safari)
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = OPEN_ACCEPT;
      input.style.display = 'none';
      document.body.appendChild(input);

      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(result);
      };

      // Without this the promise never resolved when the user closed the picker
      input.addEventListener('cancel', () => finish({ cancelled: true }));
      input.addEventListener('change', async () => {
        if (!input.files || input.files.length === 0) {
          finish({ cancelled: true });
          return;
        }
        try {
          const file = input.files[0];
          const payload = await this.readFileObject(file);
          this.applyLoaded(payload, { filePath: this.getNativePath(file) });
          finish({ success: true, name: file.name });
        } catch (err) {
          console.error('[FileManager] Could not read selected file:', err);
          finish({ success: false, error: err && err.message });
        }
      });

      input.click();
    });
  }

  /**
   * Real disk path of a File object (Electron only); null elsewhere
   */
  getNativePath(file) {
    try {
      if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.getPathForFile) {
        return window.electronAPI.getPathForFile(file) || null;
      }
    } catch {}
    return null;
  }

  /**
   * Open directly from a history record (Recent, Favorite, Most Opened)
   */
  async openRecord(record) {
    if (!record) return { success: false };
    if (!(await this.canDiscard())) return { cancelled: true };

    // 1. Electron with a real path: read the current version from disk
    if (record.path && typeof window !== 'undefined' && window.electronAPI && window.electronAPI.readFile) {
      try {
        const res = await window.electronAPI.readFile(record.path);
        if (res && res.success) {
          const payload = FileManager.fromElectronResult(res);
          this.applyLoaded(payload, { filePath: res.filePath });
          return { success: true, name: payload.name };
        }
        if (res && res.error && !record.content) {
          return { success: false, error: res.error };
        }
      } catch (err) {
        console.warn('[FileManager] Direct disk read failed, falling back to cache:', err);
      }
    }

    // 2. Cached text content
    if (typeof record.content === 'string') {
      const kind = record.kind || detectKind(record.name);
      this.applyLoaded(
        { name: record.name, kind: isTextKind(kind, record.name) ? kind : 'markdown', content: record.content, bytes: null, size: record.size },
        { filePath: record.path || null }
      );
      return { success: true, name: record.name };
    }

    // 3. Ask the user to pick the file again (unsaved-changes check already done)
    const prevHook = this.beforeOpen;
    this.beforeOpen = null;
    try {
      return await this.openFile();
    } finally {
      this.beforeOpen = prevHook;
    }
  }

  /**
   * Save text back to where it came from; otherwise Save As.
   */
  async saveFile(content) {
    if (this.currentKind && !isTextKind(this.currentKind, this.currentFileName)) {
      return { success: false, error: 'This file must be saved in its own format.' };
    }
    const res = await this.writeToCurrentTarget(content, 'utf8');
    if (res) {
      if (res.success) {
        this.lastSavedContent = content;
        this.onDirtyStateChange(false);
        this.recordFileOpen({ name: this.currentFileName, path: this.currentFilePath, content, size: content.length, kind: this.currentKind });
      }
      if (res.success || res.cancelled) return res;
    }
    return this.saveFileAs(content, this.currentFileName);
  }

  /**
   * Save binary data (docx, xlsx...) back to the current file, or Save As.
   * @param {Uint8Array} bytes
   */
  async saveBinary(bytes, mimeType, suggestedName = this.currentFileName) {
    const res = await this.writeToCurrentTarget(bytes, 'base64');
    if (res && (res.success || res.cancelled)) {
      if (res.success) this.recordFileOpen({ name: this.currentFileName, path: this.currentFilePath, size: bytes.length, kind: this.currentKind, cache: false });
      return res;
    }

    const fileName = sanitizeName(suggestedName);
    if (this.isSupportedFSA() && 'showSaveFilePicker' in window) {
      try {
        const ext = extOf(fileName);
        const handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: fileName, accept: { [mimeType || 'application/octet-stream']: [`.${ext}`] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(bytes);
        await writable.close();
        this.currentFileHandle = handle;
        this.currentFilePath = null;
        this.currentFileName = handle.name || fileName;
        return { success: true, name: this.currentFileName };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
        console.warn('Save picker failed, using download fallback:', err);
      }
    }

    if (isAndroidNative()) {
      const out = await nativeSaveFile(fileName, '', mimeType || 'application/octet-stream', bytesToBase64(bytes));
      if (out.cancelled) return { cancelled: true };
      if (!out.success) return { success: false, error: out.error };
      this.currentFileName = out.fileName || fileName;
      return { success: true, name: this.currentFileName };
    }

    downloadBlob(new Blob([bytes], { type: mimeType || 'application/octet-stream' }), fileName);
    return { success: true, name: fileName, downloaded: true };
  }

  /**
   * Save bytes as a NEW file (e.g. pages extracted from a PDF). The open
   * document and its location are left unchanged.
   */
  async saveBinaryCopy(bytes, mimeType, fileName) {
    const name = sanitizeName(fileName);
    const ext = extOf(name);
    if (this.isSupportedFSA() && 'showSaveFilePicker' in window) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: name, accept: { [mimeType || 'application/octet-stream']: [`.${ext}`] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(bytes);
        await writable.close();
        return { success: true, name: handle.name || name };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
      }
    }
    if (isAndroidNative()) {
      const out = await nativeSaveFile(name, '', mimeType || 'application/octet-stream', bytesToBase64(bytes));
      if (out.cancelled) return { cancelled: true };
      return out.success ? { success: true, name: out.fileName || name } : { success: false, error: out.error };
    }
    downloadBlob(new Blob([bytes], { type: mimeType || 'application/octet-stream' }), name);
    return { success: true, name, downloaded: true };
  }

  /**
   * Write to the file the document came from (Electron path or FSA handle).
   * Returns null when there is no writable target.
   */
  async writeToCurrentTarget(data, encoding) {
    if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.saveFile && this.currentFilePath) {
      try {
        const payload = encoding === 'base64' ? bytesToBase64(data) : data;
        const res = await window.electronAPI.saveFile(this.currentFilePath, payload, encoding);
        if (res && res.success) return { success: true, name: this.currentFileName };
        console.warn('Electron save failed:', res && res.error);
        return { success: false, error: res && res.error };
      } catch (err) {
        console.warn('Electron direct save failed:', err);
      }
    }
    if (this.currentFileHandle && this.currentFileHandle.createWritable) {
      try {
        const writable = await this.currentFileHandle.createWritable();
        await writable.write(data);
        await writable.close();
        return { success: true, name: this.currentFileName };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
        console.warn('Error saving to handle:', err);
      }
    }
    return null;
  }

  /**
   * Prompt user to Save As (text documents)
   */
  async saveFileAs(content, suggestedName = 'document.md') {
    const baseName = sanitizeName(suggestedName || 'document.md');
    const fileName = extOf(baseName) ? baseName : `${baseName}.md`;
    const mime = /\.(md|markdown)$/i.test(fileName) ? 'text/markdown' : 'text/plain';

    if (this.isSupportedFSA() && 'showSaveFilePicker' in window) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: fileName, accept: { [mime]: [`.${extOf(fileName)}`] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        const file = await handle.getFile();
        this.currentFileHandle = handle;
        // New location: forget the old path so later saves don't overwrite the old file
        this.currentFilePath = null;
        this.currentFileName = file.name;
        this.lastSavedContent = content;
        this.onDirtyStateChange(false);
        this.recordFileOpen({ name: file.name, content, size: file.size, kind: this.currentKind });
        return { success: true, name: file.name };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
        console.warn('Save As picker failed, using download fallback:', err);
      }
    }

    // Android app: system "Save as" picker (blob downloads do nothing in the WebView)
    if (isAndroidNative()) {
      const res = await nativeSaveFile(fileName, content, mime);
      if (res.cancelled) return { cancelled: true };
      if (!res.success) return { success: false, error: res.error };
      const savedName = res.fileName || fileName;
      this.currentFileHandle = null;
      this.currentFilePath = null;
      this.currentFileName = savedName;
      this.lastSavedContent = content;
      this.onDirtyStateChange(false);
      this.recordFileOpen({ name: savedName, content, size: content.length, kind: this.currentKind });
      return { success: true, name: savedName };
    }

    downloadBlob(new Blob([content], { type: `${mime};charset=utf-8` }), fileName);
    this.currentFileHandle = null;
    this.currentFilePath = null;
    this.currentFileName = fileName;
    this.lastSavedContent = content;
    this.onDirtyStateChange(false);
    this.recordFileOpen({ name: fileName, content, size: content.length, kind: this.currentKind });
    return { success: true, name: fileName, downloaded: true };
  }

  /**
   * Read dropped file from Drag & Drop event
   */
  async handleDroppedFile(file) {
    if (!file) return null;
    let payload;
    try {
      payload = await this.readFileObject(file);
    } catch (err) {
      return { rejected: true, name: file.name, error: err.message };
    }
    if (!(await this.canDiscard())) return null;
    // Previously the old path was kept, so Ctrl+S after a drop overwrote the PREVIOUS file
    this.applyLoaded(payload, { filePath: this.getNativePath(file) });
    return { name: file.name };
  }

  setCurrentFile(name, content, handle = null, filePath = null, kind = null) {
    this.currentFileName = name;
    this.lastSavedContent = content;
    this.currentFileHandle = handle;
    this.currentFilePath = filePath;
    this.currentKind = kind || detectKind(name);
    if (this.currentKind === 'unsupported') this.currentKind = 'text';
    this.onDirtyStateChange(false);
  }

  isDirty(currentContent) {
    // null = "never saved in this form" (renamed, restored draft); only meaningful for text-based kinds
    if (this.lastSavedContent == null) {
      return this.lastSavedContent === null && ['markdown', 'text', 'docx'].includes(this.currentKind || 'markdown');
    }
    return currentContent !== this.lastSavedContent;
  }
}

const MAX_OPEN_BYTES = 100 * 1024 * 1024;

function sanitizeName(name) {
  return String(name || 'document').replace(/[\\/:*?"<>|]+/g, '_');
}

/**
 * Trigger a download for a Blob. The object URL is revoked later: revoking it
 * synchronously cancels the download in some Chromium / WebView builds.
 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}
