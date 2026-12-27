import '@fontsource-variable/literata';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import './pdf-text-layer.css';
import './design.css';
import { SAMPLE_DOCS } from './sample-docs.js';
import {
  renderMarkdownToHtml,
  renderMermaidDiagrams,
  extractOutline,
  calculateDocStats,
  updateMermaidTheme,
  escapeHtml
} from './markdown-parser.js';
import { FileManager } from './file-manager.js';
import { MarkdownEditor } from './editor.js';
import { DocumentOutline } from './outline.js';
import { DocumentSearch } from './search.js';
import { ExportManager } from './export-manager.js';
import { AIService } from './ai-service.js';
import { AssistantUI } from './assistant-ui.js';
import {
  detectKind, isTextKind, canSaveKind, languageFor, docxToMarkdown, markdownToDocx, MIME, extOf, base64ToBytes, KIND_LABEL
} from './formats.js';
import { SheetView } from './sheet-view.js';
import { PdfView } from './pdf-view.js';
import { APP_INFO, checkForAppUpdates } from './version-info.js';
import { HomepageView } from './homepage-view.js';
import { TouchManager } from './touch-manager.js';
import { ZoomManager } from './zoom-manager.js';
import { ReadAloud } from './read-aloud.js';
import { USER_MANUAL_NAME, USER_MANUAL_CONTENT } from './user-manual-content.js';

// ==========================================================================
// Application State & Controller
// ==========================================================================

class AppController {
  constructor() {
    this.currentMode = 'view'; // DEFAULT IS 'view' as required
    this.currentFileName = 'README.md';
    this.currentContent = '';
    this.hasDocument = false;
    this.theme = localStorage.getItem('md_view_theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    this.isHomepageActive = false;

    // Zen Fullscreen & Reading Preferences State
    this.isFullscreen = false;
    this.singleTapFullscreenEnabled = localStorage.getItem('marko_single_tap_fullscreen') !== 'false';
    this.readingFont = localStorage.getItem('marko_font_family') || 'serif';
    this.readingFontSize = localStorage.getItem('marko_font_size') || '16';
    this.readingWidth = localStorage.getItem('marko_reading_width') || '860';

    // DOM Elements
    this.dom = {
      body: document.body,
      currentFileName: document.getElementById('currentFileName'),
      dirtyIndicator: document.getElementById('dirtyIndicator'),
      currentFilePill: document.getElementById('currentFilePill'),

      // Reading Progress Bar & Zen Mode HUD
      readingProgressBar: document.getElementById('readingProgressBar'),
      zenFloatingHud: document.getElementById('zenFloatingHud'),
      btnExitZen: document.getElementById('btnExitZen'),

      // Branding & Version
      brandBadge: document.getElementById('brandBadge'),
      headerVersionBadge: document.getElementById('headerVersionBadge'),

      // Navigation & Homepage Buttons
      btnNavHome: document.getElementById('btnNavHome'),
      btnHeaderFavorite: document.getElementById('btnHeaderFavorite'),
      btnNavManual: document.getElementById('btnNavManual'),

      // Mode buttons
      btnModeView: document.getElementById('btnModeView'),
      btnModeEdit: document.getElementById('btnModeEdit'),
      btnModeSplit: document.getElementById('btnModeSplit'),

      // Action buttons
      btnNewFile: document.getElementById('btnNewFile'),
      btnOpenFile: document.getElementById('btnOpenFile'),
      btnSaveFile: document.getElementById('btnSaveFile'),
      btnSidebarToggle: document.getElementById('btnSidebarToggle'),
      btnAssistantToggle: document.getElementById('btnAssistantToggle'),
      sheetContainer: document.getElementById('sheetContainer'),
      pdfContainer: document.getElementById('pdfContainer'),
      imageContainer: document.getElementById('imageContainer'),
      btnFullscreenToggle: document.getElementById('btnFullscreenToggle'),
      btnTypographyToggle: document.getElementById('btnTypographyToggle'),

      // Containers
      appSidebar: document.getElementById('appSidebar'),
      sidebarScrollBody: document.getElementById('sidebarScrollBody'),
      sidebarBtnHome: document.getElementById('sidebarBtnHome'),
      sidebarBtnOpen: document.getElementById('sidebarBtnOpen'),
      sidebarBtnManual: document.getElementById('sidebarBtnManual'),
      outlineContainer: document.getElementById('outlineContainer'),
      sidebarFavoritesContainer: document.getElementById('sidebarFavoritesContainer'),
      recentFilesContainer: document.getElementById('recentFilesContainer'),
      sidebarMostOpenedContainer: document.getElementById('sidebarMostOpenedContainer'),
      sidebarFavBadge: document.getElementById('sidebarFavBadge'),
      sidebarRecentsBadge: document.getElementById('sidebarRecentsBadge'),
      sidebarMostOpenedBadge: document.getElementById('sidebarMostOpenedBadge'),

      // Sidebar Section Toggles
      btnToggleTOC: document.getElementById('btnToggleTOC'),
      btnToggleFavorites: document.getElementById('btnToggleFavorites'),
      btnToggleRecents: document.getElementById('btnToggleRecents'),
      btnToggleMostOpened: document.getElementById('btnToggleMostOpened'),
      sidebarSectionTOC: document.getElementById('sidebarSectionTOC'),
      sidebarSectionFavorites: document.getElementById('sidebarSectionFavorites'),
      sidebarSectionRecents: document.getElementById('sidebarSectionRecents'),
      sidebarSectionMostOpened: document.getElementById('sidebarSectionMostOpened'),

      // Panes
      homepageContainer: document.getElementById('homepageContainer'),
      viewerContainer: document.getElementById('viewerContainer'),
      viewerProse: document.getElementById('viewerProse'),
      editorContainer: document.getElementById('editorContainer'),
      editorTextarea: document.getElementById('editorTextarea'),

      // Stats
      statWords: document.getElementById('statWords'),
      statReadingTime: document.getElementById('statReadingTime'),
      statCharacters: document.getElementById('statCharacters'),
      statLines: document.getElementById('statLines'),

      // Search
      searchBarContainer: document.getElementById('searchBarContainer'),
      searchInput: document.getElementById('searchInput'),
      searchMatchCount: document.getElementById('searchMatchCount'),
      btnSearchToggle: document.getElementById('btnSearchToggle'),
      btnSearchPrev: document.getElementById('btnSearchPrev'),
      btnSearchNext: document.getElementById('btnSearchNext'),
      btnSearchClose: document.getElementById('btnSearchClose'),

      // Dropdowns
      exportDropdownContainer: document.getElementById('exportDropdownContainer'),
      btnExportDropdown: document.getElementById('btnExportDropdown'),
      themeDropdownContainer: document.getElementById('themeDropdownContainer'),
      btnThemeDropdown: document.getElementById('btnThemeDropdown'),

      // Export Actions
      btnExportPdf: document.getElementById('btnExportPdf'),
      btnExportHtml: document.getElementById('btnExportHtml'),
      btnExportMarkdown: document.getElementById('btnExportMarkdown'),
      btnCopyHtml: document.getElementById('btnCopyHtml'),
      btnCopyMarkdown: document.getElementById('btnCopyMarkdown'),

      // Modals
      newFileModal: document.getElementById('newFileModal'),
      btnCloseNewModal: document.getElementById('btnCloseNewModal'),
      shortcutsModal: document.getElementById('shortcutsModal'),
      btnShortcutsToggle: document.getElementById('btnShortcutsToggle'),
      btnCloseShortcutsModal: document.getElementById('btnCloseShortcutsModal'),
      btnModalOpenManual: document.getElementById('btnModalOpenManual'),

      // Marko Hub Modal Elements
      modalVersionBadge: document.getElementById('modalVersionBadge'),
      btnCheckForUpdates: document.getElementById('btnCheckForUpdates'),
      updateCheckResult: document.getElementById('updateCheckResult'),
      updateStatusText: document.getElementById('updateStatusText'),
      changelogTimelineContainer: document.getElementById('changelogTimelineContainer'),
      techSpecsGrid: document.getElementById('techSpecsGrid'),
      chkSingleTapFullscreen: document.getElementById('chkSingleTapFullscreen'),
      fontFamilyChoices: document.getElementById('fontFamilyChoices'),
      fontSizeChoices: document.getElementById('fontSizeChoices'),
      readingWidthChoices: document.getElementById('readingWidthChoices'),

      // Overlay & Toasts
      dropzoneOverlay: document.getElementById('dropzoneOverlay'),
      toastContainer: document.getElementById('toastContainer'),
      btnPwaInstall: document.getElementById('btnPwaInstall'),

      // Default App Banner & Buttons
      defaultAppBanner: document.getElementById('defaultAppBanner'),
      btnSetAsDefault: document.getElementById('btnSetAsDefault'),
      btnDismissDefaultBanner: document.getElementById('btnDismissDefaultBanner'),
      btnNeverAskDefault: document.getElementById('btnNeverAskDefault'),
      btnModalSetDefault: document.getElementById('btnModalSetDefault'),

      // Mobile Drawer & Navigation Elements
      sidebarBackdrop: document.getElementById('sidebarBackdrop'),
      btnSidebarCloseMobile: document.getElementById('btnSidebarCloseMobile'),
      btnMobileMore: document.getElementById('btnMobileMore'),
      mobileBottomNav: document.getElementById('mobileBottomNav'),
      mNavView: document.getElementById('mNavView'),
      mNavEdit: document.getElementById('mNavEdit'),
      mNavSave: document.getElementById('mNavSave'),
      mDirtyDot: document.getElementById('mDirtyDot'),
      mNavAssistant: document.getElementById('mNavAssistant'),
      mNavMore: document.getElementById('mNavMore'),

      // Mobile Bottom Sheet Elements
      mobileActionsSheet: document.getElementById('mobileActionsSheet'),
      mobileSheetBackdrop: document.getElementById('mobileSheetBackdrop'),
      btnCloseMobileSheet: document.getElementById('btnCloseMobileSheet'),
      mSheetDocName: document.getElementById('mSheetDocName'),
      mSheetHome: document.getElementById('mSheetHome'),
      mSheetManual: document.getElementById('mSheetManual'),
      mSheetFavorite: document.getElementById('mSheetFavorite'),
      mSheetFavLabel: document.getElementById('mSheetFavLabel'),
      mSheetNew: document.getElementById('mSheetNew'),
      mSheetOpen: document.getElementById('mSheetOpen'),
      mSheetSearch: document.getElementById('mSheetSearch'),
      mSheetTOC: document.getElementById('mSheetTOC'),
      mSheetExportPdf: document.getElementById('mSheetExportPdf'),
      mSheetExportHtml: document.getElementById('mSheetExportHtml'),
      mSheetExportMd: document.getElementById('mSheetExportMd'),
      mSheetFullscreen: document.getElementById('mSheetFullscreen'),
      mSheetTypography: document.getElementById('mSheetTypography'),
      mSheetTheme: document.getElementById('mSheetTheme'),
      mSheetThemeLabel: document.getElementById('mSheetThemeLabel'),
      mSheetAbout: document.getElementById('mSheetAbout')
    };

    // Subsystems
    this.fileManager = new FileManager({
      onFileLoaded: (fileData) => this.handleFileLoaded(fileData),
      onDirtyStateChange: (isDirty) => this.updateDirtyIndicator(isDirty),
      onHistoryChange: () => {
        this.updateSidebarFileSections();
        if (this.isHomepageActive && this.homepage) {
          this.homepage.render();
        }
      },
      beforeOpen: () => this.confirmDiscardChanges()
    });

    this.renderToken = 0;
    this.splitRenderTimer = null;

    this.editor = new MarkdownEditor(this.dom.editorTextarea, {
      onChange: (newContent) => this.handleContentChange(newContent)
    });

    this.outline = new DocumentOutline(
      this.dom.outlineContainer,
      this.dom.viewerProse,
      (headingId) => {
        // If on mobile screen, auto-collapse sidebar after heading click
        if (window.innerWidth <= 768) {
          this.closeMobileSidebar();
        }
      }
    );

    this.search = new DocumentSearch(this.dom.viewerProse, {
      onMatchesChanged: (current, total) => {
        this.dom.searchMatchCount.textContent = `${current} of ${total}`;
      }
    });

    this.previousAiContent = null;
    this.kind = 'markdown';
    this.docTextForAI = null;
    this.sheetView = null;
    this.pdfView = null;
    this.imageUrl = null;
    this.aiService = new AIService();
    this.assistant = new AssistantUI({
      aiService: this.aiService,
      getDocContext: () => ({
        fileName: this.currentFileName,
        content: ['markdown', 'text', 'docx'].includes(this.kind) ? this.currentContent : (this.docTextForAI || ''),
        wordCount: this.dom.statWords ? parseInt(this.dom.statWords.textContent.replace(/,/g, ''), 10) || 0 : 0,
        selection: this.getSelectedText()
      }),
      onApplyContent: (newContent) => this.applyAiContent(newContent),
      onInsertAtCursor: (snippet) => this.insertSnippetAtCursor(snippet),
      showToast: (msg, type) => this.showToast(msg, type)
    });

    this.homepage = new HomepageView(this, this.dom.homepageContainer);
    this.touchManager = new TouchManager(this);
    this.zoom = new ZoomManager(this);
    this.readAloud = new ReadAloud(this);

    this.deferredPrompt = null;
    this.init();
  }

  init() {
    this.applyTheme(this.theme);
    this.applyTypographySettings();
    this.setMode('view'); // ALWAYS VIEW MODE BY DEFAULT
    if (window.innerWidth <= 768) {
      this.closeMobileSidebar();
    }

    // Default startup shows the Redesigned Homepage (Requirement 4)
    // and does NOT display the manual automatically (Requirement 5)
    this.showHomepage();

    this.initEventListeners();
    this.initEditorToolbar();
    this.initDragAndDrop();
    this.initReadingProgress();
    this.initZenFullscreen();
    this.initMarkoHubModal();
    this.initTypographyControls();
    this.initAutoSave();
    this.initPwa();
    this.initElectronIntegration();
    this.initMobileIntegration();
    this.updateSidebarFileSections();
  }

  initMobileIntegration() {
    if (typeof window === 'undefined') return;

    window.handleAndroidOpenFile = (fileData) => {
      if (fileData && typeof fileData.error === 'string') {
        this.showToast(fileData.error, 'error');
        return;
      }
      if (!fileData || (typeof fileData.content !== 'string' && typeof fileData.base64 !== 'string')) return;
      if (!this.confirmDiscardChanges()) return;
      const name = fileData.fileName || 'document';
      let kind = detectKind(name, fileData.mimeType);
      if (typeof fileData.base64 === 'string') {
        const bytes = base64ToBytes(fileData.base64);
        if (kind === 'unsupported' || isTextKind(kind, name)) kind = kind === 'unsupported' ? 'pdf' : kind;
        this.fileManager.applyLoaded({ name, kind, content: null, bytes, size: bytes.length, mimeType: fileData.mimeType });
      } else {
        if (!isTextKind(kind, name)) kind = 'text';
        this.fileManager.applyLoaded({ name, kind, content: fileData.content, bytes: null, size: fileData.content.length });
      }
    };

    if (window.__pendingAndroidFile) {
      window.handleAndroidOpenFile(window.__pendingAndroidFile);
      window.__pendingAndroidFile = null;
    }
  }

  initElectronIntegration() {
    if (typeof window !== 'undefined' && window.electronAPI) {
      // 1. Check for initial file passed via Windows argument / double-click
      const openFromOs = (fileData, announce) => {
        if (!fileData) return;
        if (fileData.error) {
          this.showToast(fileData.error, 'error');
          return;
        }
        if (typeof fileData.content !== 'string' && typeof fileData.data !== 'string') return;
        if (!this.confirmDiscardChanges()) return;
        void announce;
        this.fileManager.applyLoaded(FileManager.fromElectronResult(fileData), { filePath: fileData.filePath || null });
      };

      window.electronAPI.getInitialFile()
        .then((fileData) => openFromOs(fileData, false))
        .catch((err) => console.error('[Marko] Initial file error:', err));

      // 2. Listen for files opened while app is already running
      window.electronAPI.onOpenFile((fileData) => openFromOs(fileData, true));

      // 3. Check if Marko is default Markdown viewer
      this.checkDefaultAppStatus();
    }
  }

  // ------------------------------------------------------------------------
  // Mode Management: View / Edit / Split
  // ------------------------------------------------------------------------
  setMode(mode) {
    this.currentMode = mode;
    // Only swap the mode-* class; overwriting className wiped view-homepage,
    // is-fullscreen and font classes.
    this.dom.body.classList.remove('mode-view', 'mode-edit', 'mode-split');
    this.dom.body.classList.add(`mode-${mode}`);

    this.dom.btnModeView.classList.toggle('is-active', mode === 'view');
    this.dom.btnModeEdit.classList.toggle('is-active', mode === 'edit');
    this.dom.btnModeSplit.classList.toggle('is-active', mode === 'split');

    if (this.dom.mNavView) this.dom.mNavView.classList.toggle('is-active', mode === 'view');
    if (this.dom.mNavEdit) this.dom.mNavEdit.classList.toggle('is-active', mode === 'edit');

    if (mode === 'view' || mode === 'split') {
      this.renderMarkdown();
    }

    if (mode === 'edit') {
      this.dom.editorTextarea.focus();
    }
  }

  toggleViewEditMode() {
    if (this.currentMode === 'view') {
      this.setMode('edit');
    } else {
      this.setMode('view');
    }
  }

  // ------------------------------------------------------------------------
  // Document Loading, Homepage & Views
  // ------------------------------------------------------------------------
  showHomepage() {
    this.isHomepageActive = true;
    document.body.classList.add('view-homepage');
    if (this.dom.btnNavHome) {
      this.dom.btnNavHome.classList.add('is-active');
    }
    if (this.dom.sidebarBtnHome) {
      this.dom.sidebarBtnHome.classList.add('is-active');
    }
    this.dom.currentFileName.textContent = 'Home';
    if (this.dom.mSheetDocName) {
      this.dom.mSheetDocName.textContent = 'Home';
    }
    this.updateHeaderFavoritePill();
    if (this.homepage) {
      this.homepage.render();
    }
  }

  showDocumentView() {
    this.isHomepageActive = false;
    document.body.classList.remove('view-homepage');
    if (this.dom.btnNavHome) {
      this.dom.btnNavHome.classList.remove('is-active');
    }
    if (this.dom.sidebarBtnHome) {
      this.dom.sidebarBtnHome.classList.remove('is-active');
    }
    this.dom.currentFileName.textContent = this.currentFileName;
    if (this.dom.mSheetDocName) {
      this.dom.mSheetDocName.textContent = this.currentFileName;
    }
  }

  /**
   * Returns true when it is safe to replace the current document.
   * Asks before throwing away unsaved edits (previously they were lost silently).
   */
  confirmDiscardChanges() {
    if (!this.fileManager || !this.isDocumentDirty()) return true;
    try {
      return window.confirm(`"${this.currentFileName}" has unsaved changes.\n\nDiscard them and continue?`);
    } catch {
      return true;
    }
  }

  openUserManual() {
    if (!this.confirmDiscardChanges()) return;
    this.loadDocument(USER_MANUAL_NAME, USER_MANUAL_CONTENT);
    
  }

  openTemplate(key) {
    if (!this.confirmDiscardChanges()) return;
    const doc = SAMPLE_DOCS[key] || SAMPLE_DOCS.blank;
    this.loadDocument(doc.name, doc.content);
    if (this.dom.newFileModal) {
      this.dom.newFileModal.classList.remove('is-active');
    }
    
  }

  updateHeaderFavoritePill() {
    if (!this.dom.btnHeaderFavorite) return;
    if (this.isHomepageActive) {
      this.dom.btnHeaderFavorite.style.display = 'none';
      return;
    }
    this.dom.btnHeaderFavorite.style.display = 'inline-flex';
    const isFav = this.fileManager.isFavorite(this.fileManager.currentFilePath || this.currentFileName);
    this.dom.btnHeaderFavorite.classList.toggle('is-starred', isFav);
    this.dom.btnHeaderFavorite.title = isFav ? 'Starred in Favorites (Click to unstar)' : 'Add to Favorites (Click to star)';
    const poly = this.dom.btnHeaderFavorite.querySelector('polygon');
    if (poly) {
      poly.setAttribute('fill', isFav ? 'currentColor' : 'none');
    }
    if (this.dom.mSheetFavLabel) {
      this.dom.mSheetFavLabel.textContent = isFav ? 'Unstar' : 'Star';
    }
  }

  toggleCurrentFavorite() {
    if (this.isHomepageActive) return;
    const key = this.fileManager.currentFilePath || this.currentFileName;
    const isNowFav = this.fileManager.toggleFavorite(key, this.currentContent);
    this.updateHeaderFavoritePill();
    this.updateSidebarFileSections();
    if (this.homepage) {
      this.homepage.render();
    }
    this.showToast(isNowFav ? `Starred "${this.currentFileName}"` : `Unstarred "${this.currentFileName}"`, 'success');
  }

  isDocumentDirty() {
    if (!this.hasDocument) return false;
    if (this.kind === 'sheet') return Boolean(this.sheetView && this.sheetView.dirty);
    if (this.kind === 'pdf') return Boolean(this.pdfView && this.pdfView.dirty);
    if (this.kind === 'image') return false;
    return this.fileManager.isDirty(this.currentContent);
  }

  /** Body classes and controls for the kind of file that is open */
  setDocKind(kind) {
    this.kind = kind;
    const body = document.body;
    ['markdown', 'text', 'docx', 'sheet', 'pdf', 'image'].forEach((k) => body.classList.remove(`kind-${k}`));
    body.classList.add(`kind-${kind}`);
    const editable = ['markdown', 'text', 'docx'].includes(kind);
    [this.dom.btnModeEdit, this.dom.btnModeSplit, this.dom.mNavEdit].forEach((b) => { if (b) b.disabled = !editable; });
    if (this.dom.btnSaveFile) this.dom.btnSaveFile.disabled = !canSaveKind(kind);
    if (this.dom.mNavSave) this.dom.mNavSave.disabled = !canSaveKind(kind);
    if (this.dom.currentFilePill) this.dom.currentFilePill.dataset.kind = KIND_LABEL[kind] || '';
    // A viewer failing to close must never block opening the next file
    try { if (kind !== 'sheet' && this.sheetView) this.sheetView.clear(); } catch (err) { console.warn(err); }
    try { if (kind !== 'pdf' && this.pdfView) this.pdfView.close(); } catch (err) { console.warn(err); }
    try { if (kind !== 'image') this.closeImage(); } catch (err) { console.warn(err); }
    this.docxConfirmed = false;
  }

  /** Shared setup for files shown in their own viewer (sheet, pdf, image) */
  openInViewer(name, kind, handle, filePath) {
    this.docSerial = (this.docSerial || 0) + 1;
    this.hasDocument = true;
    this.showDocumentView();
    this.currentFileName = name;
    this.currentContent = '';
    this.docTextForAI = null;
    this.dom.currentFileName.textContent = name;
    if (this.dom.mSheetDocName) this.dom.mSheetDocName.textContent = name;
    this.editor.setContent('');
    this.fileManager.setCurrentFile(name, null, handle, filePath, kind);
    this.setDocKind(kind);
    this.setMode('view');
    this.dom.viewerProse.innerHTML = '';
    this.outline.update([]);
    this.updateStats();
    this.updateDirtyIndicator(false);
    this.updateHeaderFavoritePill();
    this.updateSidebarFileSections();
  }

  async openSheet(name, bytes, handle, filePath) {
    this.openInViewer(name, 'sheet', handle, filePath);
    if (!this.sheetView) {
      this.sheetView = new SheetView(this.dom.sheetContainer, {
        showToast: (msg, type) => this.showToast(msg, type),
        onDirtyChange: (dirty) => {
          this.updateDirtyIndicator(dirty);
          if (dirty && this.sheetView) this.sheetView.toCsv().then((t) => { this.docTextForAI = t; }).catch(() => {});
        }
      });
    }
    const serial = this.docSerial;
    await this.sheetView.load(bytes, name);
    if (serial !== this.docSerial) return;
    this.docTextForAI = await this.sheetView.toCsv();
  }

  async openPdf(name, bytes, handle, filePath) {
    this.openInViewer(name, 'pdf', handle, filePath);
    if (!this.pdfView) {
      this.pdfView = new PdfView(this.dom.pdfContainer, {
        showToast: (msg, type) => this.showToast(msg, type),
        onDirtyChange: (dirty) => this.updateDirtyIndicator(dirty),
        onSaveCopy: async (bytes, name) => {
          const res = await this.fileManager.saveBinaryCopy(bytes, MIME.pdf, name);
          if (res && res.success) this.showToast(`Saved "${res.name}"`, 'success');
          else if (res && res.error) this.showToast(res.error, 'error');
        },
        onEditAsText: (markdown) => {
          const base = this.currentFileName.replace(/\.pdf$/i, '');
          this.loadDocument(`${base}.md`, markdown);
          this.fileManager.lastSavedContent = null;
          this.updateDirtyIndicator(true);
          this.setMode('edit');
          this.showToast('PDF text copied into a new Markdown document. Save it to keep it.', 'info');
        }
      });
    }
    const serial = this.docSerial;
    await this.pdfView.load(bytes, name);
    if (serial !== this.docSerial) return;
    this.pdfView.getPlainText().then((t) => { this.docTextForAI = t; }).catch(() => {});
  }

  openImage(name, bytes, mimeType, handle, filePath) {
    this.openInViewer(name, 'image', handle, filePath);
    const ext = extOf(name);
    const type = mimeType || (ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`);
    // SVG is shown through <img>, so scripts inside it never run
    this.imageUrl = URL.createObjectURL(new Blob([bytes], { type }));
    this.dom.imageContainer.innerHTML = `<div class="image-stage"><img src="${this.imageUrl}" alt="${escapeHtml(name)}" /></div>`;
    const img = this.dom.imageContainer.querySelector('img');
    img.addEventListener('click', () => img.classList.toggle('is-actual-size'));
  }

  closeImage() {
    if (this.imageUrl) {
      URL.revokeObjectURL(this.imageUrl);
      this.imageUrl = null;
    }
    if (this.dom.imageContainer) this.dom.imageContainer.innerHTML = '';
  }

  loadDocument(fileName, content, fileHandle = null, filePath = null, kind = null) {
    let docKind = kind || detectKind(fileName);
    if (!['markdown', 'text', 'docx'].includes(docKind)) docKind = 'markdown';
    this.hasDocument = true;
    this.docSerial = (this.docSerial || 0) + 1;
    this.showDocumentView();
    this.setDocKind(docKind);
    this.docTextForAI = null;
    this.currentFileName = fileName;
    this.currentContent = content;
    this.dom.currentFileName.textContent = fileName;
    if (this.dom.mSheetDocName) {
      this.dom.mSheetDocName.textContent = fileName;
    }
    this.editor.setContent(content);
    this.fileManager.setCurrentFile(fileName, content, fileHandle, filePath, docKind);

    // Default function is VIEW MODE on opening any file!
    this.setMode('view');
    this.renderMarkdown();
    this.updateStats();
    this.updateDirtyIndicator(false);
    this.updateHeaderFavoritePill();
    this.updateSidebarFileSections();
    if (this.assistant) {
      this.assistant.updateContextPill();
    }
  }

  async handleFileLoaded(payload) {
    const { name, kind, content, bytes, handle = null, filePath = null, mimeType } = payload;
    try {
      if (kind === 'docx') {
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const serial = this.docSerial;
        const { markdown } = await docxToMarkdown(buffer);
        // Another file was opened while this one was converting: drop this result
        if (serial !== this.docSerial) return;
        this.loadDocument(name, markdown, handle, filePath, 'docx');
        this.showToast(`Opened "${name}". Word layout details like columns, headers and footers are simplified when you save.`, 'info');
        return;
      }
      if (kind === 'sheet') await this.openSheet(name, bytes, handle, filePath);
      else if (kind === 'pdf') await this.openPdf(name, bytes, handle, filePath);
      else if (kind === 'image') this.openImage(name, bytes, mimeType, handle, filePath);
      else this.loadDocument(name, content ?? '', handle, filePath, kind);
      this.showToast(`Opened "${name}"`, 'success');
    } catch (err) {
      console.error('[Marko] Open failed:', err);
      this.showToast(`Couldn't open "${name}": ${err.message || err}`, 'error');
    }
  }

  handleContentChange(newContent) {
    this.currentContent = newContent;
    const isDirty = this.fileManager.isDirty(newContent);
    this.updateDirtyIndicator(isDirty);
    this.updateStats();

    // If split mode, re-render markdown live (debounced: rendering + Mermaid on
    // every keystroke froze the UI on large documents)
    if (this.currentMode === 'split') {
      clearTimeout(this.splitRenderTimer);
      const delay = newContent.length > 50000 ? 600 : 200;
      this.splitRenderTimer = setTimeout(() => this.renderMarkdown(), delay);
    }
    if (this.assistant) {
      this.assistant.updateContextPill();
    }
  }

  async renderMarkdown() {
    const token = ++this.renderToken;
    clearTimeout(this.splitRenderTimer);
    try {
      if (this.kind === 'sheet' || this.kind === 'pdf' || this.kind === 'image') return;
      if (this.kind === 'text') {
        this.renderTextFile();
        this.outline.update([]);
        return;
      }
      const html = renderMarkdownToHtml(this.currentContent);
      this.dom.viewerProse.innerHTML = html;

      // Attach interactive behaviors inside the rendered markdown
      this.attachViewerInteractions();

      // Update table of contents (before Mermaid so a diagram error can't block it)
      this.outline.update(extractOutline(this.currentContent));

      // Render Mermaid diagrams (skip if a newer render already replaced the DOM)
      if (token === this.renderToken) {
        await renderMermaidDiagrams(this.dom.viewerProse);
      }
    } catch (err) {
      console.error('[Marko] Render failed:', err);
      this.dom.viewerProse.textContent = this.currentContent;
    }
  }

  attachViewerInteractions() {
    // 1. Copy code buttons
    const copyBtns = this.dom.viewerProse.querySelectorAll('.btn-copy-code, .btn-copy-mermaid');
    copyBtns.forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const code = decodeURIComponent(btn.getAttribute('data-code') || '');
        const success = await ExportManager.copyToClipboard(code);
        if (success) {
          const originalText = btn.innerHTML;
          btn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3fb950" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
            <span style="color: #3fb950;">Copied!</span>
          `;
          setTimeout(() => {
            btn.innerHTML = originalText;
          }, 1800);
        }
      });
    });

    // 1b. External links open outside the app (never navigate the app window away)
    this.dom.viewerProse.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (/^(https?:|mailto:)/i.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      } else if (href.startsWith('#')) {
        a.addEventListener('click', (e) => {
          const id = decodeURIComponent(href.slice(1));
          const target = id && this.dom.viewerProse.querySelector(`#${CSS.escape(id)}`);
          if (target) {
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      }
    });

    // 2. Interactive GFM Task List Checkboxes
    const checkboxes = this.dom.viewerProse.querySelectorAll('.task-list-item-checkbox');
    checkboxes.forEach((cb) => {
      cb.addEventListener('change', () => {
        const item = cb.closest('.task-list-item');
        if (item) {
          item.classList.toggle('is-completed', cb.checked);
        }
        this.syncCheckboxesToSource();
      });
    });
  }

  syncCheckboxesToSource() {
    const checkboxes = Array.from(this.dom.viewerProse.querySelectorAll('.task-list-item-checkbox'));
    let cbIndex = 0;

    // Replace task checkbox patterns in the source markdown in order
    const updated = this.currentContent.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/gm, (match, prefix, state, suffix) => {
      if (cbIndex < checkboxes.length) {
        const isChecked = checkboxes[cbIndex++].checked;
        return `${prefix}${isChecked ? 'x' : ' '}${suffix}`;
      }
      return match;
    });

    if (updated !== this.currentContent) {
      this.currentContent = updated;
      this.editor.setContent(updated);
      this.updateDirtyIndicator(this.fileManager.isDirty(updated));
    }
  }

  updateDirtyIndicator(isDirty) {
    this.dom.dirtyIndicator.style.display = isDirty ? 'inline-block' : 'none';
    if (this.dom.mDirtyDot) {
      this.dom.mDirtyDot.style.display = isDirty ? 'block' : 'none';
    }
  }

  updateStats() {
    const stats = calculateDocStats(this.currentContent);
    this.dom.statWords.textContent = stats.words.toLocaleString();
    this.dom.statCharacters.textContent = stats.characters.toLocaleString();
    this.dom.statLines.textContent = stats.lines.toLocaleString();
    this.dom.statReadingTime.textContent = `${stats.readingTimeMin}m`;
  }

  // ------------------------------------------------------------------------
  // Sidebar File Sections: Favorites, Recents, and Most Opened
  // Smoothly rendered with zero clipping or overflow bugs
  // ------------------------------------------------------------------------
  updateSidebarFileSections() {
    const favorites = this.fileManager.getFavoriteFiles();
    const recents = this.fileManager.getRecentFiles(15);
    const mostOpened = this.fileManager.getMostOpenedFiles(8);

    // Update Section Badges
    if (this.dom.sidebarFavBadge) this.dom.sidebarFavBadge.textContent = String(favorites.length);
    if (this.dom.sidebarRecentsBadge) this.dom.sidebarRecentsBadge.textContent = String(recents.length);
    if (this.dom.sidebarMostOpenedBadge) this.dom.sidebarMostOpenedBadge.textContent = String(mostOpened.length);

    // 1. Favorites List in Sidebar
    if (this.dom.sidebarFavoritesContainer) {
      if (favorites.length === 0) {
        this.dom.sidebarFavoritesContainer.innerHTML = `
          <div class="sidebar-empty-msg">Star a file to keep it here.</div>
        `;
      } else {
        this.dom.sidebarFavoritesContainer.innerHTML = `
          <div class="sidebar-files-list">
            ${favorites.map(item => `
              <div class="sidebar-file-item ${item.name === this.currentFileName && !this.isHomepageActive ? 'is-active' : ''}" data-id="${escapeHtml(item.id)}" title="${escapeHtml(item.preview || item.name)}">
                <div class="sidebar-file-info">
                  <svg class="sidebar-star" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                  <span class="sidebar-file-name">${escapeHtml(item.name)}</span>
                </div>
                <button class="sidebar-star-btn is-starred" data-star-id="${escapeHtml(item.id)}" title="Unstar favorite" onclick="event.stopPropagation();">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                  </svg>
                </button>
              </div>
            `).join('')}
          </div>
        `;

        this.dom.sidebarFavoritesContainer.querySelectorAll('.sidebar-file-item').forEach(el => {
          el.addEventListener('click', async (e) => {
            if (e.target.closest('.sidebar-star-btn')) return;
            if (window.innerWidth <= 768) this.closeMobileSidebar();
            const id = el.getAttribute('data-id');
            const target = favorites.find(r => r.id === id);
            if (target) this.reportOpenResult(await this.fileManager.openRecord(target));
          });
        });

        this.dom.sidebarFavoritesContainer.querySelectorAll('.sidebar-star-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-star-id');
            const target = favorites.find(r => r.id === id);
            if (target) {
              this.fileManager.toggleFavorite(target.path || target.name, target.content);
              this.updateHeaderFavoritePill();
              this.updateSidebarFileSections();
              if (this.isHomepageActive && this.homepage) this.homepage.render();
            }
          });
        });
      }
    }

    // 2. Recent Documents in Sidebar
    if (this.dom.recentFilesContainer) {
      if (recents.length === 0) {
        this.dom.recentFilesContainer.innerHTML = `
          <div class="sidebar-empty-msg">Nothing opened yet.</div>
        `;
      } else {
        this.dom.recentFilesContainer.innerHTML = `
          <div class="sidebar-files-list">
            ${recents.map(item => `
              <div class="sidebar-file-item ${item.name === this.currentFileName && !this.isHomepageActive ? 'is-active' : ''}" data-id="${escapeHtml(item.id)}" title="${escapeHtml(item.preview || item.name)}">
                <div class="sidebar-file-info">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  </svg>
                  <span class="sidebar-file-name">${escapeHtml(item.name)}</span>
                </div>
                <button class="sidebar-star-btn ${item.isFavorite ? 'is-starred' : ''}" data-star-id="${escapeHtml(item.id)}" title="${item.isFavorite ? 'Unstar' : 'Star'}" onclick="event.stopPropagation();">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="${item.isFavorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                  </svg>
                </button>
              </div>
            `).join('')}
          </div>
        `;

        this.dom.recentFilesContainer.querySelectorAll('.sidebar-file-item').forEach(el => {
          el.addEventListener('click', async (e) => {
            if (e.target.closest('.sidebar-star-btn')) return;
            if (window.innerWidth <= 768) this.closeMobileSidebar();
            const id = el.getAttribute('data-id');
            const target = recents.find(r => r.id === id);
            if (target) this.reportOpenResult(await this.fileManager.openRecord(target));
          });
        });

        this.dom.recentFilesContainer.querySelectorAll('.sidebar-star-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-star-id');
            const target = recents.find(r => r.id === id);
            if (target) {
              this.fileManager.toggleFavorite(target.path || target.name, target.content);
              this.updateHeaderFavoritePill();
              this.updateSidebarFileSections();
              if (this.isHomepageActive && this.homepage) this.homepage.render();
            }
          });
        });
      }
    }

    // 3. Most Opened in Sidebar
    if (this.dom.sidebarMostOpenedContainer) {
      if (mostOpened.length === 0) {
        this.dom.sidebarMostOpenedContainer.innerHTML = `
          <div class="sidebar-empty-msg">Nothing opened yet.</div>
        `;
      } else {
        this.dom.sidebarMostOpenedContainer.innerHTML = `
          <div class="sidebar-files-list">
            ${mostOpened.map((item, idx) => `
              <div class="sidebar-file-item ${item.name === this.currentFileName && !this.isHomepageActive ? 'is-active' : ''}" data-id="${escapeHtml(item.id)}" title="${escapeHtml(item.preview || item.name)} (${Number(item.openCount) || 1} opens)">
                <div class="sidebar-file-info">
                  <span style="font-size:10px; font-weight:700; color:var(--text-muted);">#${idx + 1}</span>
                  <span class="sidebar-file-name">${escapeHtml(item.name)}</span>
                </div>
                <span class="sidebar-file-meta-badge">${Number(item.openCount) || 1}x</span>
              </div>
            `).join('')}
          </div>
        `;

        this.dom.sidebarMostOpenedContainer.querySelectorAll('.sidebar-file-item').forEach(el => {
          el.addEventListener('click', async () => {
            if (window.innerWidth <= 768) this.closeMobileSidebar();
            const id = el.getAttribute('data-id');
            const target = mostOpened.find(r => r.id === id);
            if (target) this.reportOpenResult(await this.fileManager.openRecord(target));
          });
        });
      }
    }
  }

  // Alias for backward compatibility
  updateRecentFilesList() {
    this.updateSidebarFileSections();
  }

  // ------------------------------------------------------------------------
  // Theme Management
  // ------------------------------------------------------------------------
  applyTheme(theme) {
    this.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('md_view_theme', theme); } catch {}
    updateMermaidTheme(theme === 'dark');

    if (this.dom.mSheetThemeLabel) {
      const names = { dark: 'Appearance: Night', light: 'Appearance: Day', sepia: 'Appearance: Sepia' };
      this.dom.mSheetThemeLabel.textContent = names[theme] || 'Theme';
    }

    // Re-render Mermaid diagrams with appropriate theme if in viewer
    if (this.currentMode === 'view' || this.currentMode === 'split') {
      this.renderMarkdown();
    }
  }

  cycleTheme() {
    const cycle = { dark: 'light', light: 'sepia', sepia: 'dark' };
    const nextTheme = cycle[this.theme] || 'dark';
    this.applyTheme(nextTheme);
    this.showToast(({ dark: 'Night', light: 'Day', sepia: 'Sepia' })[nextTheme], 'info');
  }

  // ------------------------------------------------------------------------
  // Mobile Navigation & Drawer Handlers
  // ------------------------------------------------------------------------
  toggleSidebar() {
    const isMobile = window.innerWidth <= 768;
    if (isMobile) {
      if (this.dom.appSidebar.classList.contains('mobile-open')) {
        this.closeMobileSidebar();
      } else {
        this.openMobileSidebar();
      }
    } else {
      this.dom.appSidebar.classList.toggle('is-collapsed');
    }
  }

  openMobileSidebar() {
    this.dom.appSidebar.classList.remove('is-collapsed');
    this.dom.appSidebar.classList.add('mobile-open');
    if (this.dom.sidebarBackdrop) {
      this.dom.sidebarBackdrop.classList.add('is-active');
    }
  }

  closeMobileSidebar() {
    this.dom.appSidebar.classList.remove('mobile-open');
    this.dom.appSidebar.classList.add('is-collapsed');
    if (this.dom.sidebarBackdrop) {
      this.dom.sidebarBackdrop.classList.remove('is-active');
    }
  }

  openMobileActionsSheet() {
    if (!this.dom.mobileActionsSheet) return;
    if (this.dom.mSheetDocName) {
      this.dom.mSheetDocName.textContent = this.currentFileName;
    }
    if (this.dom.mSheetThemeLabel) {
      const names = { dark: 'Appearance: Night', light: 'Appearance: Day', sepia: 'Appearance: Sepia' };
      this.dom.mSheetThemeLabel.textContent = names[this.theme] || 'Theme';
    }
    this.dom.mobileActionsSheet.style.display = 'flex';
    requestAnimationFrame(() => {
      this.dom.mobileActionsSheet.classList.add('is-active');
    });
  }

  closeMobileActionsSheet() {
    if (!this.dom.mobileActionsSheet) return;
    this.dom.mobileActionsSheet.classList.remove('is-active');
    setTimeout(() => {
      if (!this.dom.mobileActionsSheet.classList.contains('is-active')) {
        this.dom.mobileActionsSheet.style.display = 'none';
      }
    }, 280);
  }

  // ------------------------------------------------------------------------
  // Event Listeners & Shortcuts
  // ------------------------------------------------------------------------
  initEventListeners() {
    // Mode switcher buttons
    this.dom.btnModeView.addEventListener('click', () => {
      if (this.isHomepageActive) this.showDocumentView();
      this.setMode('view');
    });
    this.dom.btnModeEdit.addEventListener('click', () => {
      if (this.isHomepageActive) this.showDocumentView();
      this.setMode('edit');
    });
    this.dom.btnModeSplit.addEventListener('click', () => {
      if (this.isHomepageActive) this.showDocumentView();
      this.setMode('split');
    });

    // Home Navigation Button
    if (this.dom.btnNavHome) {
      this.dom.btnNavHome.addEventListener('click', () => {
        this.showHomepage();
      });
    }

    // Header Favorite Star Button
    if (this.dom.btnHeaderFavorite) {
      this.dom.btnHeaderFavorite.addEventListener('click', () => {
        this.toggleCurrentFavorite();
      });
    }

    // Header Manual Button
    if (this.dom.btnNavManual) {
      this.dom.btnNavManual.addEventListener('click', () => {
        this.openUserManual();
      });
    }

    // Sidebar Quick Navigation Buttons
    if (this.dom.sidebarBtnHome) {
      this.dom.sidebarBtnHome.addEventListener('click', () => {
        this.showHomepage();
        if (window.innerWidth <= 768) this.closeMobileSidebar();
      });
    }
    if (this.dom.sidebarBtnOpen) {
      this.dom.sidebarBtnOpen.addEventListener('click', () => {
        this.dom.btnOpenFile.click();
      });
    }
    if (this.dom.sidebarBtnManual) {
      this.dom.sidebarBtnManual.addEventListener('click', () => {
        this.openUserManual();
        if (window.innerWidth <= 768) this.closeMobileSidebar();
      });
    }

    // Sidebar Collapsible Section Toggles
    if (this.dom.btnToggleTOC && this.dom.sidebarSectionTOC) {
      this.dom.btnToggleTOC.addEventListener('click', () => {
        this.dom.sidebarSectionTOC.classList.toggle('is-collapsed');
      });
    }
    if (this.dom.btnToggleFavorites && this.dom.sidebarSectionFavorites) {
      this.dom.btnToggleFavorites.addEventListener('click', () => {
        this.dom.sidebarSectionFavorites.classList.toggle('is-collapsed');
      });
    }
    if (this.dom.btnToggleRecents && this.dom.sidebarSectionRecents) {
      this.dom.btnToggleRecents.addEventListener('click', () => {
        this.dom.sidebarSectionRecents.classList.toggle('is-collapsed');
      });
    }
    if (this.dom.btnToggleMostOpened && this.dom.sidebarSectionMostOpened) {
      this.dom.btnToggleMostOpened.addEventListener('click', () => {
        this.dom.sidebarSectionMostOpened.classList.toggle('is-collapsed');
      });
    }

    // Sidebar Toggle
    this.dom.btnSidebarToggle.addEventListener('click', () => {
      this.toggleSidebar();
    });

    // Assistant toggle button
    if (this.dom.btnAssistantToggle) {
      this.dom.btnAssistantToggle.addEventListener('click', () => {
        this.assistant.toggle();
      });
    }

    // Selection changes update the assistant context label
    document.addEventListener('selectionchange', () => {
      if (this.assistant && this.assistant.isOpen) {
        this.assistant.updateContextPill();
      }
    });

    // File Action Buttons
    this.dom.btnNewFile.addEventListener('click', () => {
      this.dom.newFileModal.classList.add('is-active');
    });

    this.dom.btnOpenFile.addEventListener('click', async () => {
      this.reportOpenResult(await this.fileManager.openFile());
    });

    this.dom.btnSaveFile.addEventListener('click', () => this.saveCurrentDocument());

    // Rename file on pill click
    this.dom.currentFilePill.addEventListener('click', () => {
      if (this.isHomepageActive) return;
      const newName = prompt('Rename document:', this.currentFileName);
      if (newName && newName.trim()) {
        const trimmed = newName.trim().replace(/[\\/:*?"<>|]+/g, '_');
        const cleanName = /\.(md|markdown|txt)$/i.test(trimmed) ? trimmed : `${trimmed}.md`;
        this.currentFileName = cleanName;
        this.dom.currentFileName.textContent = cleanName;
        // Renaming means "save under a new name": the old disk location/handle must
        // not be overwritten silently and the file manager must know the new name.
        this.fileManager.currentFileName = cleanName;
        this.fileManager.currentFilePath = null;
        this.fileManager.currentFileHandle = null;
        this.fileManager.lastSavedContent = null;
        this.updateDirtyIndicator(true);
      }
    });

    // Export Dropdown
    this.dom.btnExportDropdown.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dom.exportDropdownContainer.classList.toggle('is-open');
    });

    document.addEventListener('click', () => {
      this.dom.exportDropdownContainer.classList.remove('is-open');
      this.dom.themeDropdownContainer.classList.remove('is-open');
    });

    this.dom.btnExportPdf.addEventListener('click', () => {
      ExportManager.exportToPdf();
    });

    this.dom.btnExportHtml.addEventListener('click', () => {
      ExportManager.exportToHtml(this.currentFileName, this.dom.viewerProse.innerHTML);
      this.showToast('Saved as a web page', 'success');
    });

    this.dom.btnExportMarkdown.addEventListener('click', () => {
      ExportManager.exportMarkdown(this.currentFileName, this.currentContent);
      this.showToast('Saved as Markdown', 'success');
    });

    this.dom.btnCopyHtml.addEventListener('click', async () => {
      await ExportManager.copyToClipboard(this.dom.viewerProse.innerHTML);
      this.showToast('Copied', 'success');
    });

    this.dom.btnCopyMarkdown.addEventListener('click', async () => {
      await ExportManager.copyToClipboard(this.currentContent);
      this.showToast('Copied', 'success');
    });

    // Theme Dropdown
    this.dom.btnThemeDropdown.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dom.themeDropdownContainer.classList.toggle('is-open');
    });

    document.querySelectorAll('[data-set-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTheme = btn.getAttribute('data-set-theme');
        this.applyTheme(targetTheme);
      });
    });

    // Search Toggle
    this.dom.btnSearchToggle.addEventListener('click', () => {
      this.toggleSearchBar();
    });

    this.dom.searchInput.addEventListener('input', (e) => {
      if (this.replaceMode) this.sourceFind(e.target.value);
      else this.search.search(e.target.value);
    });

    this.dom.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (this.replaceMode) this.sourceStep(e.shiftKey ? -1 : 1);
        else if (e.shiftKey) this.search.prev();
        else this.search.next();
      } else if (e.key === 'Escape') {
        this.closeSearchBar();
      }
    });

    // In replace mode a click also focuses the editor, so the selected match is visibly highlighted
    const showInEditor = () => { if ((this.sourceMatches || []).length) this.dom.editorTextarea.focus({ preventScroll: true }); };
    this.dom.btnSearchNext.addEventListener('click', () => {
      if (this.replaceMode) { this.sourceStep(1); showInEditor(); } else this.search.next();
    });
    this.dom.btnSearchPrev.addEventListener('click', () => {
      if (this.replaceMode) { this.sourceStep(-1); showInEditor(); } else this.search.prev();
    });
    this.dom.btnSearchClose.addEventListener('click', () => this.closeSearchBar());

    // Find and replace (works on the text you edit: Markdown, text files and Word documents)
    this.dom.btnReplaceToggle = document.getElementById('btnReplaceToggle');
    this.dom.replaceRow = document.getElementById('replaceRow');
    this.dom.replaceInput = document.getElementById('replaceInput');
    this.dom.btnReplaceToggle.addEventListener('click', () => this.setReplaceMode(!this.replaceMode));
    document.getElementById('btnReplaceOne').addEventListener('click', () => { this.replaceCurrent(); showInEditor(); });
    document.getElementById('btnReplaceAll').addEventListener('click', () => this.replaceAll());
    this.dom.replaceInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.replaceCurrent(); }
      else if (e.key === 'Escape') this.closeSearchBar();
    });

    // Modals
    this.dom.btnCloseNewModal.addEventListener('click', () => {
      this.dom.newFileModal.classList.remove('is-active');
    });

    this.dom.btnShortcutsToggle.addEventListener('click', () => {
      this.openHubModal('updates');
    });

    this.dom.btnCloseShortcutsModal.addEventListener('click', () => {
      this.dom.shortcutsModal.classList.remove('is-active');
    });

    if (this.dom.btnModalOpenManual) {
      this.dom.btnModalOpenManual.addEventListener('click', () => {
        this.dom.shortcutsModal.classList.remove('is-active');
        this.openUserManual();
      });
    }

    // Default App Banner & Setting Buttons
    if (this.dom.btnSetAsDefault) {
      this.dom.btnSetAsDefault.addEventListener('click', () => this.triggerSetDefaultApp());
    }
    if (this.dom.btnModalSetDefault) {
      this.dom.btnModalSetDefault.addEventListener('click', () => this.triggerSetDefaultApp());
    }
    if (this.dom.btnDismissDefaultBanner) {
      this.dom.btnDismissDefaultBanner.addEventListener('click', () => {
        if (this.dom.defaultAppBanner) this.dom.defaultAppBanner.style.display = 'none';
      });
    }
    if (this.dom.btnNeverAskDefault) {
      this.dom.btnNeverAskDefault.addEventListener('click', () => {
        localStorage.setItem('marko_never_ask_default', 'true');
        if (this.dom.defaultAppBanner) this.dom.defaultAppBanner.style.display = 'none';
        this.showToast('You can change this later under Help, About.', 'info');
      });
    }

    // Template Cards Selection
    document.querySelectorAll('.template-card').forEach(card => {
      card.addEventListener('click', () => {
        this.openTemplate(card.getAttribute('data-template'));
      });
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;

      if (e.key === 'F11' || (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'f')) {
        e.preventDefault();
        this.toggleFullscreen();
      } else if (e.key === 'F1') {
        e.preventDefault();
        this.openHubModal('updates');
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.dom.btnSaveFile.click();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        this.dom.btnOpenFile.click();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        this.dom.btnNewFile.click();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        this.toggleViewEditMode();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        this.toggleSearchBar();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this.openReplace();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'u' && document.activeElement === this.dom.editorTextarea) {
        e.preventDefault();
        this.editor.underline();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        this.toggleSidebar();
      } else if ((isCmdOrCtrl && e.key.toLowerCase() === 'j') || (e.altKey && e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        this.assistant.toggle();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        ExportManager.exportToPdf();
      } else if (e.key === 'Escape') {
        if (this.kind === 'pdf' && this.pdfView && this.pdfView.handleKey(e)) return;
        if (this.isFullscreen) {
          this.toggleFullscreen(false);
          return;
        }
        this.dom.newFileModal.classList.remove('is-active');
        this.dom.shortcutsModal.classList.remove('is-active');
        this.closeMobileActionsSheet();
        // Only close the drawer on mobile; on desktop this used to collapse the sidebar
        if (this.dom.appSidebar.classList.contains('mobile-open')) {
          this.closeMobileSidebar();
        }
        this.closeSearchBar();
        if (this.assistant && this.assistant.isOpen) {
          this.assistant.toggle(false);
        }
      }
    });

    // Mobile Drawer Close & Backdrop
    if (this.dom.btnSidebarCloseMobile) {
      this.dom.btnSidebarCloseMobile.addEventListener('click', () => {
        this.closeMobileSidebar();
      });
    }
    if (this.dom.sidebarBackdrop) {
      this.dom.sidebarBackdrop.addEventListener('click', () => {
        this.closeMobileSidebar();
      });
    }

    // Mobile Header More Button
    if (this.dom.btnMobileMore) {
      this.dom.btnMobileMore.addEventListener('click', () => {
        this.openMobileActionsSheet();
      });
    }

    // Mobile Bottom Navigation Bar Tabs
    if (this.dom.mNavView) {
      this.dom.mNavView.addEventListener('click', () => {
        this.setMode('view');
      });
    }
    if (this.dom.mNavEdit) {
      this.dom.mNavEdit.addEventListener('click', () => {
        this.setMode('edit');
      });
    }
    if (this.dom.mNavSave) {
      this.dom.mNavSave.addEventListener('click', () => this.saveCurrentDocument());
    }
    if (this.dom.mNavAssistant) {
      this.dom.mNavAssistant.addEventListener('click', () => {
        this.assistant.toggle();
      });
    }
    if (this.dom.mNavMore) {
      this.dom.mNavMore.addEventListener('click', () => {
        this.openMobileActionsSheet();
      });
    }

    // Mobile Bottom Actions Sheet
    if (this.dom.mobileSheetBackdrop) {
      this.dom.mobileSheetBackdrop.addEventListener('click', () => {
        this.closeMobileActionsSheet();
      });
    }
    if (this.dom.btnCloseMobileSheet) {
      this.dom.btnCloseMobileSheet.addEventListener('click', () => {
        this.closeMobileActionsSheet();
      });
    }
    if (this.dom.mSheetHome) {
      this.dom.mSheetHome.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.showHomepage();
      });
    }
    if (this.dom.mSheetManual) {
      this.dom.mSheetManual.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.openUserManual();
      });
    }
    if (this.dom.mSheetFavorite) {
      this.dom.mSheetFavorite.addEventListener('click', () => {
        this.toggleCurrentFavorite();
      });
    }
    if (this.dom.mSheetNew) {
      this.dom.mSheetNew.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.dom.newFileModal.classList.add('is-active');
      });
    }
    if (this.dom.mSheetOpen) {
      this.dom.mSheetOpen.addEventListener('click', async () => {
        this.closeMobileActionsSheet();
        this.reportOpenResult(await this.fileManager.openFile());
      });
    }
    if (this.dom.mSheetSearch) {
      this.dom.mSheetSearch.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.toggleSearchBar();
      });
    }
    if (this.dom.mSheetTOC) {
      this.dom.mSheetTOC.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.openMobileSidebar();
      });
    }
    if (this.dom.mSheetExportPdf) {
      this.dom.mSheetExportPdf.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        ExportManager.exportToPdf();
      });
    }
    if (this.dom.mSheetExportHtml) {
      this.dom.mSheetExportHtml.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        ExportManager.exportToHtml(this.currentFileName, this.dom.viewerProse.innerHTML);
        this.showToast('Saved as a web page', 'success');
      });
    }
    if (this.dom.mSheetExportMd) {
      this.dom.mSheetExportMd.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        ExportManager.exportMarkdown(this.currentFileName, this.currentContent);
        this.showToast('Saved as Markdown', 'success');
      });
    }
    if (this.dom.mSheetFullscreen) {
      this.dom.mSheetFullscreen.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.toggleFullscreen(true);
      });
    }
    if (this.dom.mSheetTypography) {
      this.dom.mSheetTypography.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.openHubModal('typography');
      });
    }
    if (this.dom.mSheetTheme) {
      this.dom.mSheetTheme.addEventListener('click', () => {
        this.cycleTheme();
      });
    }
    if (this.dom.mSheetAbout) {
      this.dom.mSheetAbout.addEventListener('click', () => {
        this.closeMobileActionsSheet();
        this.openHubModal('about');
      });
    }

    // Responsive screen resize handler
    // Previously every desktop resize collapsed the sidebar. Now we only react when
    // crossing the mobile breakpoint.
    let wasMobile = window.innerWidth <= 768;
    window.addEventListener('resize', () => {
      const isMobile = window.innerWidth <= 768;
      if (isMobile === wasMobile) return;
      wasMobile = isMobile;
      if (isMobile) {
        if (!this.dom.appSidebar.classList.contains('mobile-open')) {
          this.dom.appSidebar.classList.add('is-collapsed');
        }
      } else {
        this.dom.appSidebar.classList.remove('mobile-open', 'is-collapsed');
        if (this.dom.sidebarBackdrop) this.dom.sidebarBackdrop.classList.remove('is-active');
        this.closeMobileActionsSheet();
      }
    });
  }

  // ------------------------------------------------------------------------
  // Reading Progress Indicator
  // ------------------------------------------------------------------------
  initReadingProgress() {
    const updateProgress = () => {
      const container = this.dom.viewerContainer;
      if (!container || !this.dom.readingProgressBar) return;
      const scrollTop = container.scrollTop;
      const scrollHeight = container.scrollHeight - container.clientHeight;
      const progress = scrollHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / scrollHeight) * 100)) : 0;
      this.dom.readingProgressBar.style.width = `${progress}%`;
    };

    if (this.dom.viewerContainer) {
      this.dom.viewerContainer.addEventListener('scroll', updateProgress, { passive: true });
    }
  }

  // ------------------------------------------------------------------------
  // Zen Fullscreen Mode (Single Tap & HUD)
  // ------------------------------------------------------------------------
  initZenFullscreen() {
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;

    // Track touch interactions to distinguish tap from scroll
    this.dom.viewerContainer.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
      }
    }, { passive: true });

    // Single Tap / Click detection on Reading View
    this.dom.viewerContainer.addEventListener('click', (e) => {
      // Only trigger in view mode (or when already in fullscreen mode)
      if (this.currentMode !== 'view' && !this.isFullscreen) return;

      // Check if user disabled single-tap fullscreen
      if (!this.singleTapFullscreenEnabled) return;

      // If user clicked inside an interactive element, ignore
      const interactiveTarget = e.target.closest(
        'a, button, input, select, textarea, .mermaid-actions, .btn-copy-code, .task-list-item-checkbox, .zen-floating-hud, pre, code'
      );
      if (interactiveTarget) return;

      // Check if user selected text
      const selection = window.getSelection();
      if (selection && selection.toString().trim().length > 0) return;

      // If mobile touch, verify it wasn't a swipe or long-press
      if (touchStartTime > 0) {
        const elapsed = Date.now() - touchStartTime;
        if (elapsed > 450) return; // likely a long press
      }

      this.toggleFullscreen();
    });

    // Exit Zen HUD button
    if (this.dom.btnExitZen) {
      this.dom.btnExitZen.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFullscreen(false);
      });
    }

    // Header Fullscreen button
    if (this.dom.btnFullscreenToggle) {
      this.dom.btnFullscreenToggle.addEventListener('click', () => {
        this.toggleFullscreen();
      });
    }

    // HTML5 fullscreen change event listener
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.isFullscreen) {
        this.toggleFullscreen(false);
      }
    });
  }

  toggleFullscreen(forceState = null) {
    const willBeFullscreen = forceState !== null ? forceState : !this.isFullscreen;
    this.isFullscreen = willBeFullscreen;
    document.body.classList.toggle('is-fullscreen', this.isFullscreen);

    // Update icons
    if (this.dom.btnFullscreenToggle) {
      const expIcon = this.dom.btnFullscreenToggle.querySelector('.icon-expand');
      const compIcon = this.dom.btnFullscreenToggle.querySelector('.icon-compress');
      if (expIcon && compIcon) {
        expIcon.style.display = this.isFullscreen ? 'none' : 'block';
        compIcon.style.display = this.isFullscreen ? 'block' : 'none';
      }
    }

    // Show/hide floating Zen HUD
    if (this.dom.zenFloatingHud) {
      this.dom.zenFloatingHud.style.display = this.isFullscreen ? 'inline-block' : 'none';
    }

    // Request/Exit HTML5 Fullscreen API safely
    if (this.isFullscreen) {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      this.showToast('Focus mode. Press Esc to leave.', 'info');
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  }

  // ------------------------------------------------------------------------
  // Marko Hub Modal (About, Updates, Typography & Shortcuts)
  // ------------------------------------------------------------------------
  initMarkoHubModal() {
    // Populate Version Badge
    if (this.dom.modalVersionBadge) {
      this.dom.modalVersionBadge.textContent = APP_INFO.version;
    }
    if (this.dom.headerVersionBadge) {
      this.dom.headerVersionBadge.textContent = `v${APP_INFO.version}`;
    }
    if (this.dom.updateStatusText) {
      this.dom.updateStatusText.textContent = `You're running Marko ${APP_INFO.version}`;
    }

    // Render Changelog
    if (this.dom.changelogTimelineContainer) {
      this.dom.changelogTimelineContainer.innerHTML = APP_INFO.changelog.map(item => `
        <section class="changelog-entry">
          <h4 class="changelog-title">${escapeHtml(item.version)} <span class="changelog-date">${escapeHtml(item.date)}</span></h4>
          <p class="changelog-summary">${escapeHtml(item.title)}</p>
          <ul class="changelog-list">${item.highlights.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
        </section>
      `).join('');
    }

    // Render Tech Specs Grid
    if (this.dom.techSpecsGrid) {
      this.dom.techSpecsGrid.innerHTML = APP_INFO.techStack.map(tech => `
        <div class="tech-spec-chip">
          <strong>${tech.name}</strong>
          <span>v${tech.version}</span>
        </div>
      `).join('');
    }

    // Wire Modal Tab Buttons
    if (this.dom.shortcutsModal) {
      const tabButtons = this.dom.shortcutsModal.querySelectorAll('.modal-tab-btn');
      const tabPanes = this.dom.shortcutsModal.querySelectorAll('.modal-tab-pane');

      tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          const targetTab = btn.getAttribute('data-tab');
          tabButtons.forEach(b => b.classList.toggle('is-active', b === btn));
          tabPanes.forEach(pane => {
            const isTarget = pane.id.toLowerCase() === `tab${targetTab}`;
            pane.style.display = isTarget ? 'block' : 'none';
            pane.classList.toggle('is-active', isTarget);
          });
        });
      });
    }

    // Brand badge click opens About Marko Hub
    if (this.dom.brandBadge) {
      this.dom.brandBadge.addEventListener('click', () => {
        this.openHubModal('updates');
      });
    }

    // Typography button opens Typography Tab
    if (this.dom.btnTypographyToggle) {
      this.dom.btnTypographyToggle.addEventListener('click', () => {
        this.openHubModal('typography');
      });
    }

    // Check for updates button
    if (this.dom.btnCheckForUpdates) {
      this.dom.btnCheckForUpdates.addEventListener('click', async () => {
        const spinIcon = this.dom.btnCheckForUpdates.querySelector('.spin-icon');
        if (spinIcon) spinIcon.classList.add('is-spinning');
        this.dom.btnCheckForUpdates.disabled = true;

        if (this.dom.updateCheckResult) {
          this.dom.updateCheckResult.style.display = 'block';
          this.dom.updateCheckResult.className = 'update-check-result';
          this.dom.updateCheckResult.textContent = 'Checking...';
        }

        const res = await checkForAppUpdates();
        if (spinIcon) spinIcon.classList.remove('is-spinning');
        this.dom.btnCheckForUpdates.disabled = false;

        if (!this.dom.updateCheckResult) return;

        if (res.hasUpdate) {
          this.dom.updateCheckResult.className = 'update-check-result result-update';
          this.dom.updateCheckResult.innerHTML = `
            <span>Marko ${escapeHtml(String(res.latestVersion).replace(/^v/, ''))} is available (published ${escapeHtml(String(res.publishedAt))}).</span>
            <a href="${escapeHtml(res.releaseUrl)}" target="_blank" rel="noopener" class="btn-action btn-primary">Download</a>`;
        } else if (res.error) {
          this.dom.updateCheckResult.className = 'update-check-result result-error';
          this.dom.updateCheckResult.innerHTML = `
            <span>Couldn't check for updates (${escapeHtml(res.error)}).</span>
            <a href="${escapeHtml(res.releaseUrl)}" target="_blank" rel="noopener">See all releases</a>`;
        } else {
          this.dom.updateCheckResult.className = 'update-check-result result-latest';
          this.dom.updateCheckResult.textContent = 'You have the latest version.';
        }
      });
    }
  }

  openHubModal(tabName = 'updates') {
    if (!this.dom.shortcutsModal) return;
    this.dom.shortcutsModal.classList.add('is-active');

    const tabButtons = this.dom.shortcutsModal.querySelectorAll('.modal-tab-btn');
    const tabPanes = this.dom.shortcutsModal.querySelectorAll('.modal-tab-pane');

    tabButtons.forEach(b => {
      const isMatch = b.getAttribute('data-tab') === tabName;
      b.classList.toggle('is-active', isMatch);
    });

    tabPanes.forEach(pane => {
      const isTarget = pane.id.toLowerCase() === `tab${tabName}`;
      pane.style.display = isTarget ? 'block' : 'none';
      pane.classList.toggle('is-active', isTarget);
    });
  }

  // ------------------------------------------------------------------------
  // Reading Typography & Appearance Settings
  // ------------------------------------------------------------------------
  applyTypographySettings() {
    // Font Family
    document.body.classList.remove('font-sans', 'font-serif', 'font-mono');
    if (this.readingFont !== 'sans') {
      document.body.classList.add(`font-${this.readingFont}`);
    }

    // Font Size
    document.body.classList.remove('font-size-14', 'font-size-16', 'font-size-18', 'font-size-20');
    document.body.classList.add(`font-size-${this.readingFontSize}`);

    // Column Width
    if (this.dom.viewerProse) {
      this.dom.viewerProse.classList.remove('width-680', 'width-860', 'width-1080', 'width-full');
      const widthClass = this.readingWidth === '100%' ? 'width-full' : `width-${this.readingWidth}`;
      this.dom.viewerProse.classList.add(widthClass);
    }
  }

  initTypographyControls() {
    // Font Family Choice Buttons
    if (this.dom.fontFamilyChoices) {
      const btns = this.dom.fontFamilyChoices.querySelectorAll('.choice-btn');
      btns.forEach(btn => {
        const font = btn.getAttribute('data-font');
        btn.classList.toggle('is-active', font === this.readingFont);
        btn.addEventListener('click', () => {
          this.readingFont = font;
          localStorage.setItem('marko_font_family', font);
          btns.forEach(b => b.classList.toggle('is-active', b === btn));
          this.applyTypographySettings();
        });
      });
    }

    // Font Size Choice Buttons
    if (this.dom.fontSizeChoices) {
      const btns = this.dom.fontSizeChoices.querySelectorAll('.choice-btn');
      btns.forEach(btn => {
        const size = btn.getAttribute('data-size');
        btn.classList.toggle('is-active', size === this.readingFontSize);
        btn.addEventListener('click', () => {
          this.readingFontSize = size;
          localStorage.setItem('marko_font_size', size);
          btns.forEach(b => b.classList.toggle('is-active', b === btn));
          this.applyTypographySettings();
        });
      });
    }

    // Reading Width Choice Buttons
    if (this.dom.readingWidthChoices) {
      const btns = this.dom.readingWidthChoices.querySelectorAll('.choice-btn');
      btns.forEach(btn => {
        const width = btn.getAttribute('data-width');
        btn.classList.toggle('is-active', width === this.readingWidth);
        btn.addEventListener('click', () => {
          this.readingWidth = width;
          localStorage.setItem('marko_reading_width', width);
          btns.forEach(b => b.classList.toggle('is-active', b === btn));
          this.applyTypographySettings();
        });
      });
    }

    // Single Tap Fullscreen Toggle
    if (this.dom.chkSingleTapFullscreen) {
      this.dom.chkSingleTapFullscreen.checked = this.singleTapFullscreenEnabled;
      this.dom.chkSingleTapFullscreen.addEventListener('change', (e) => {
        this.singleTapFullscreenEnabled = e.target.checked;
        localStorage.setItem('marko_single_tap_fullscreen', e.target.checked ? 'true' : 'false');
        this.showToast(
          e.target.checked ? 'Tap the page to enter focus mode' : 'Tapping the page no longer enters focus mode',
          'info'
        );
      });
    }
  }

  // ------------------------------------------------------------------------
  // Auto-Save Draft Protection
  // ------------------------------------------------------------------------
  initAutoSave() {
    // Offer to recover an unsaved draft from a previous session (crash / closed window).
    // Previously the draft was only logged to the console and could never be restored.
    try {
      const backupStr = localStorage.getItem('marko_draft_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        const ageHours = (Date.now() - ((backup && backup.timestamp) || 0)) / (1000 * 60 * 60);
        if (backup && typeof backup.content === 'string' && backup.content && ageHours < 72) {
          setTimeout(() => {
            const ok = window.confirm(`Marko found unsaved changes to "${backup.name || 'Untitled.md'}" from your last session.\n\nRestore them?`);
            if (ok) {
              this.loadDocument(backup.name || 'Recovered.md', backup.content, null, backup.filePath || null);
              this.fileManager.lastSavedContent = null;
              this.updateDirtyIndicator(true);
              this.showToast('Draft restored. Save it to keep the changes.', 'success');
            } else {
              this.clearDraftBackup();
            }
          }, 400);
        } else {
          this.clearDraftBackup();
        }
      }
    } catch (e) {
      this.clearDraftBackup();
    }

    // Auto-save draft every 3 seconds (only when something changed)
    let lastBackup = null;
    setInterval(() => {
      if (!this.fileManager) return;
      if (['markdown', 'text', 'docx'].includes(this.kind) && this.fileManager.isDirty(this.currentContent)) {
        if (lastBackup === this.currentContent) return;
        try {
          localStorage.setItem('marko_draft_backup', JSON.stringify({
            name: this.currentFileName,
            filePath: this.fileManager.currentFilePath || null,
            content: this.currentContent,
            timestamp: Date.now()
          }));
          lastBackup = this.currentContent;
        } catch (e) {}
      } else if (lastBackup !== null) {
        this.clearDraftBackup();
        lastBackup = null;
      }
    }, 3000);

    // Warn before closing the window/tab with unsaved changes
    window.addEventListener('beforeunload', (e) => {
      if (this.fileManager && this.isDocumentDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  clearDraftBackup() {
    try { localStorage.removeItem('marko_draft_backup'); } catch {}
  }

  async saveCurrentDocument() {
    if (this.isHomepageActive) {
      this.showToast('Open a document to save it', 'info');
      return;
    }
    try {
      const fm = this.fileManager;
      let res;
      if (this.kind === 'image') {
        this.showToast('Images can\'t be changed here.', 'info');
        return;
      }
      if (this.kind === 'pdf') {
        if (!this.pdfView || !this.pdfView.bytes) return;
        res = await fm.saveBinary(this.pdfView.bytes, MIME.pdf);
        if (res && res.success) {
          this.pdfView.setDirty(false);
          if (res.name) {
            this.currentFileName = res.name;
            this.dom.currentFileName.textContent = res.name;
          }
          this.showToast(res.downloaded ? `Downloaded "${res.name}"` : `Saved "${res.name}"`, 'success');
        } else if (res && res.error) {
          this.showToast(`Could not save the file: ${res.error}`, 'error');
        }
        return;
      }
      if (this.kind === 'docx' || this.kind === 'sheet') {
        const ext = extOf(this.currentFileName);
        const lossy = this.kind === 'docx' || !['csv', 'tsv'].includes(ext);
        let suggested = this.currentFileName;
        if (lossy && !this.docxConfirmed && (fm.currentFilePath || fm.currentFileHandle)) {
          const overwrite = window.confirm(`Replace "${this.currentFileName}"?\n\nMarko keeps the content but simplifies some formatting (${this.kind === 'docx' ? 'page layout, headers, footers, comments' : 'cell colors, fonts, charts'}).\n\nOK = replace the original    Cancel = save a copy`);
          if (!overwrite) {
            fm.currentFilePath = null;
            fm.currentFileHandle = null;
            suggested = this.currentFileName.replace(/(\.[^.]+)$/, ' (edited)$1');
          }
          this.docxConfirmed = true;
        }
        if (this.kind === 'docx') {
          const bytes = await markdownToDocx(this.currentContent, this.currentFileName.replace(/\.docx$/i, ''));
          res = await fm.saveBinary(bytes, MIME.docx, suggested);
          if (res && res.success) {
            fm.lastSavedContent = this.currentContent;
            this.updateDirtyIndicator(false);
          }
        } else {
          const bytes = await this.sheetView.export(this.currentFileName);
          res = await fm.saveBinary(bytes, MIME[ext] || MIME.xlsx, suggested);
          if (res && res.success) this.sheetView.setDirty(false);
        }
        if (res && res.success && res.name) {
          this.currentFileName = res.name;
          this.dom.currentFileName.textContent = res.name;
        }
      } else {
        res = await fm.saveFile(this.currentContent);
      }
      if (res && res.success) {
        this.clearDraftBackup();
        this.updateHeaderFavoritePill();
        this.showToast(res.downloaded ? `Downloaded "${res.name}"` : `Saved "${res.name}"`, 'success');
      } else if (res && !res.cancelled) {
        this.showToast('Could not save the file' + (res.error ? `: ${res.error}` : ''), 'error');
      }
    } catch (err) {
      console.error('[Marko] Save failed:', err);
      this.showToast('Could not save the file', 'error');
    }
  }

  canReplace() {
    return ['markdown', 'text', 'docx'].includes(this.kind);
  }

  toggleSearchBar() {
    const isNowActive = this.dom.searchBarContainer.classList.toggle('is-active');
    if (isNowActive) {
      this.dom.btnReplaceToggle.hidden = !this.canReplace();
      this.setReplaceMode(false, { focus: false });
      if (this.currentMode === 'edit') {
        this.setMode('view');
      }
      this.dom.searchInput.focus();
      this.dom.searchInput.select();
      if (this.dom.searchInput.value) {
        this.search.search(this.dom.searchInput.value);
      }
    } else {
      this.closeSearchBar();
    }
  }

  closeSearchBar() {
    this.dom.searchBarContainer.classList.remove('is-active');
    this.search.clearHighlights();
    this.replaceMode = false;
    this.sourceMatches = [];
  }

  /** Ctrl+H: open the find bar straight in replace mode */
  openReplace() {
    if (!this.canReplace()) {
      this.showToast('Find and replace works in Markdown, text and Word documents.', 'info');
      return;
    }
    this.dom.searchBarContainer.classList.add('is-active');
    this.dom.btnReplaceToggle.hidden = false;
    this.setReplaceMode(true);
  }

  setReplaceMode(on, { focus = true } = {}) {
    this.replaceMode = Boolean(on) && this.canReplace();
    this.dom.replaceRow.hidden = !this.replaceMode;
    this.dom.searchBarContainer.classList.toggle('has-replace', this.replaceMode);
    this.dom.btnReplaceToggle.classList.toggle('is-active', this.replaceMode);
    this.dom.btnReplaceToggle.setAttribute('aria-expanded', String(this.replaceMode));
    this.sourceMatches = [];
    this.sourceIndex = -1;
    if (this.replaceMode) {
      // Replacing changes the text itself, so work in the editor
      this.search.clearHighlights();
      if (this.currentMode === 'view') this.setMode('edit');
      this.sourceFind(this.dom.searchInput.value);
    } else if (this.dom.searchInput.value && this.currentMode !== 'edit') {
      this.search.search(this.dom.searchInput.value);
    } else {
      this.dom.searchMatchCount.textContent = '0 of 0';
    }
    if (focus) {
      this.dom.searchInput.focus();
      this.dom.searchInput.select();
    }
  }

  /** Find every match of the query in the editor text (case-insensitive) */
  sourceFind(query, keepIndex = null) {
    const text = this.editor.getContent();
    const q = String(query || '');
    this.sourceMatches = [];
    if (q) {
      const hay = text.toLowerCase();
      const needle = q.toLowerCase();
      let at = hay.indexOf(needle);
      while (at !== -1 && this.sourceMatches.length < 100000) {
        this.sourceMatches.push(at);
        at = hay.indexOf(needle, at + needle.length);
      }
    }
    const total = this.sourceMatches.length;
    if (!total) {
      this.sourceIndex = -1;
      this.dom.searchMatchCount.textContent = '0 of 0';
      return;
    }
    if (keepIndex !== null) {
      this.sourceIndex = Math.min(keepIndex, total - 1);
    } else {
      // Start from the first match at or after the cursor
      const caret = this.dom.editorTextarea.selectionStart || 0;
      const next = this.sourceMatches.findIndex((p) => p >= caret);
      this.sourceIndex = next === -1 ? 0 : next;
    }
    this.showSourceMatch();
  }

  sourceStep(delta) {
    const total = (this.sourceMatches || []).length;
    if (!total) return;
    this.sourceIndex = (this.sourceIndex + delta + total) % total;
    this.showSourceMatch();
  }

  /** Select the current match in the editor and bring it into view */
  showSourceMatch() {
    const ta = this.dom.editorTextarea;
    const start = this.sourceMatches[this.sourceIndex];
    const len = this.dom.searchInput.value.length;
    this.dom.searchMatchCount.textContent = `${this.sourceIndex + 1} of ${this.sourceMatches.length}`;
    ta.setSelectionRange(start, start + len);
    const before = ta.value.slice(0, start);
    const line = before.split('\n').length - 1;
    const totalLines = Math.max(1, ta.value.split('\n').length);
    const target = (line / totalLines) * ta.scrollHeight - ta.clientHeight / 2;
    ta.scrollTop = Math.max(0, target);
  }

  replaceCurrent() {
    if (!this.replaceMode || !(this.sourceMatches || []).length) return;
    const ta = this.dom.editorTextarea;
    const query = this.dom.searchInput.value;
    const start = this.sourceMatches[this.sourceIndex];
    const replacement = this.dom.replaceInput.value;
    ta.setRangeText(replacement, start, start + query.length, 'end');
    this.editor.onChange(ta.value);
    // Continue after the inserted text so a replacement that contains the query isn't matched again
    const total = this.sourceMatches.length;
    const wasLast = this.sourceIndex >= total - 1;
    ta.setSelectionRange(start + replacement.length, start + replacement.length);
    this.sourceFind(query);
    if (wasLast && !this.sourceMatches.length) this.showToast('No more matches', 'info');
  }

  replaceAll() {
    if (!this.replaceMode) return;
    const query = this.dom.searchInput.value;
    const count = (this.sourceMatches || []).length;
    if (!query || !count) {
      this.showToast('Nothing to replace', 'info');
      return;
    }
    const replacement = this.dom.replaceInput.value;
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    // A function keeps "$" in the replacement literal
    this.editor.setContent(this.editor.getContent().replace(pattern, () => replacement));
    this.sourceFind(query);
    this.showToast(`Replaced ${count} match${count === 1 ? '' : 'es'}`, 'success');
  }

  initEditorToolbar() {
    const tb = {
      tbHeading1: () => this.editor.heading(1),
      tbHeading: () => this.editor.heading(2),
      tbHeading3: () => this.editor.heading(3),
      tbBold: () => this.editor.bold(),
      tbItalic: () => this.editor.italic(),
      tbUnderline: () => this.editor.underline(),
      tbHighlight: () => this.editor.highlight(),
      tbStrikethrough: () => this.editor.strikethrough(),
      tbBulletList: () => this.editor.bulletList(),
      tbOrderedList: () => this.editor.orderedList(),
      tbTaskList: () => this.editor.taskList(),
      tbQuote: () => this.editor.quote(),
      tbCodeInline: () => this.editor.codeInline(),
      tbCodeBlock: () => this.editor.codeBlock('javascript'),
      tbTable: () => this.editor.table(),
      tbLink: () => this.editor.link(),
      tbImage: () => this.editor.image(),
      tbMath: () => this.editor.mathBlock(),
      tbMermaid: () => this.editor.mermaidBlock(),
      tbHr: () => this.editor.horizontalRule()
    };

    Object.keys(tb).forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('click', () => tb[id]());
      }
    });
  }

  // ------------------------------------------------------------------------
  // Drag and Drop File Support
  // ------------------------------------------------------------------------
  initDragAndDrop() {
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      this.dom.dropzoneOverlay.classList.add('is-active');
    });

    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        this.dom.dropzoneOverlay.classList.remove('is-active');
      }
    });

    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragCounter = 0;
      this.dom.dropzoneOverlay.classList.remove('is-active');

      if (e.dataTransfer && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        try {
          const res = await this.fileManager.handleDroppedFile(file);
          if (res && res.rejected) {
            this.showToast(res.error || `Couldn't open "${res.name}"`, 'error');
          } else if (res) {
            
          }
        } catch (err) {
          console.error('[Marko] Drop failed:', err);
          this.showToast('Could not open the dropped file', 'error');
        }
      }
    });
  }

  // ------------------------------------------------------------------------
  // PWA Support
  // ------------------------------------------------------------------------
  initPwa() {
    // Service worker only for the hosted web version. In Electron (file://) and the
    // Android app it is useless and can serve stale assets after an update.
    const isNativeShell = Boolean(window.electronAPI || window.Capacitor?.isNativePlatform?.());
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !isNativeShell) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    } else if ('serviceWorker' in navigator && isNativeShell) {
      navigator.serviceWorker.getRegistrations?.()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
    }

    if (!this.dom.btnPwaInstall) return;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      this.dom.btnPwaInstall.style.display = 'inline-flex';
    });

    this.dom.btnPwaInstall.addEventListener('click', async () => {
      if (this.deferredPrompt) {
        this.deferredPrompt.prompt();
        const { outcome } = await this.deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          this.dom.btnPwaInstall.style.display = 'none';
        }
        this.deferredPrompt = null;
      }
    });
  }

  async checkDefaultAppStatus() {
    if (!window.electronAPI || !window.electronAPI.checkDefaultApp) {
      return;
    }

    try {
      const res = await window.electronAPI.checkDefaultApp();
      if (!res || !res.isWindows) return;

      const neverAsk = localStorage.getItem('marko_never_ask_default') === 'true';

      if (this.dom.btnModalSetDefault) {
        if (res.isDefault) {
          this.dom.btnModalSetDefault.textContent = 'Marko is the default';
          this.dom.btnModalSetDefault.disabled = true;
          this.dom.btnModalSetDefault.style.opacity = '0.7';
        } else {
          this.dom.btnModalSetDefault.textContent = 'Set as Default';
          this.dom.btnModalSetDefault.disabled = false;
          this.dom.btnModalSetDefault.style.opacity = '1';
        }
      }

      if (this.dom.defaultAppBanner) {
        if (!res.isDefault && !neverAsk) {
          this.dom.defaultAppBanner.style.display = 'block';
        } else {
          this.dom.defaultAppBanner.style.display = 'none';
        }
      }
    } catch (err) {
      console.error('[Marko] Error checking default app status:', err);
    }
  }

  async triggerSetDefaultApp() {
    if (!window.electronAPI || !window.electronAPI.setDefaultApp) {
      this.showToast('Choose Marko in your system settings', 'info');
      return;
    }

    try {
      
      await window.electronAPI.setDefaultApp();

      if (this.dom.defaultAppBanner) {
        this.dom.defaultAppBanner.style.display = 'none';
      }

      setTimeout(() => this.checkDefaultAppStatus(), 2500);
    } catch (err) {
      console.error('[Marko] Failed to trigger set default app:', err);
      this.showToast("Couldn't open Windows settings", 'error');
    }
  }

  getSelectedText() {
    if (this.currentMode === 'edit' || this.currentMode === 'split') {
      const start = this.dom.editorTextarea.selectionStart;
      const end = this.dom.editorTextarea.selectionEnd;
      if (start !== end) {
        return this.dom.editorTextarea.value.substring(start, end);
      }
    }
    const winSel = window.getSelection();
    return winSel ? winSel.toString() : '';
  }

  applyAiContent(newContent) {
    if (!['markdown', 'text', 'docx'].includes(this.kind)) {
      // Sheets, PDFs and images can't take Markdown: open the result as a new document
      this.loadDocument('Assistant draft.md', newContent);
      this.fileManager.lastSavedContent = null;
      this.updateDirtyIndicator(true);
      return;
    }
    this.previousAiContent = this.currentContent;
    this.currentContent = newContent;
    this.editor.setContent(newContent);
    this.renderMarkdown();
    this.updateStats();
    this.updateDirtyIndicator(true);
    if (this.assistant) {
      this.assistant.updateContextPill();
    }
  }

  insertSnippetAtCursor(snippet) {
    if (!['markdown', 'text', 'docx'].includes(this.kind)) {
      this.applyAiContent(snippet);
      return;
    }
    if (this.currentMode === 'view') {
      this.setMode('edit');
    }
    this.editor.insertBlock(snippet);
    this.renderMarkdown();
    this.updateStats();
    this.updateDirtyIndicator(true);
    if (this.assistant) {
      this.assistant.updateContextPill();
    }
  }

  /** Plain text & code files: syntax-highlighted read view */
  renderTextFile() {
    const text = this.currentContent || '';
    if (text.length > 400000) {
      this.dom.viewerProse.innerHTML = `<pre class="plain-text">${escapeHtml(text)}</pre>`;
      return;
    }
    const lang = languageFor(this.currentFileName);
    const longest = Math.max(2, ...(text.match(/`+/g) || ['']).map((m) => m.length));
    const fence = '`'.repeat(longest + 1);
    this.dom.viewerProse.innerHTML = renderMarkdownToHtml(`${fence}${lang || 'plaintext'}\n${text}\n${fence}`);
    this.attachViewerInteractions();
  }

  reportOpenResult(res) {
    if (res && res.error) this.showToast(res.error, 'error');
    return res;
  }

  showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    this.dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 2800);
  }
}

// Instantiate on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  new AppController();
});
