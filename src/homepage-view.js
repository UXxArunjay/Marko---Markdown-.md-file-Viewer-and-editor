/**
 * Home screen: open or start a document, then pick up recent and starred files.
 */
import { extOf } from './formats.js';

// File names / previews are untrusted: always escape before innerHTML
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const STAR = '<svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
const CROSS = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

const TEMPLATES = [
  { key: 'blank', name: 'Blank page' },
  { key: 'meetingNotes', name: 'Meeting notes' },
  { key: 'techDoc', name: 'Technical spec' },
  { key: 'welcome', name: 'Markdown cheat sheet' }
];

export class HomepageView {
  constructor(app, container) {
    this.app = app;
    this.container = container;
    this.searchQuery = '';
  }

  greeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Working late';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  formatTimeAgo(timestamp) {
    if (!timestamp) return '';
    const diffMin = Math.floor((Date.now() - timestamp) / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin} min ago`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} h ago`;
    const diffDays = Math.floor(diffHour / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: diffDays > 300 ? 'numeric' : undefined });
  }

  formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  folderOf(path) {
    if (!path) return '';
    const parts = String(path).split(/[\\/]/);
    parts.pop();
    return parts.slice(-2).join('/');
  }

  renderRow(item) {
    const ext = (extOf(item.name) || 'md').slice(0, 4);
    const where = this.folderOf(item.path) || item.preview || '';
    return `
      <li class="hp-row" data-id="${esc(item.id)}" tabindex="0" role="button" aria-label="Open ${esc(item.name)}">
        <span class="hp-type" data-ext="${esc(ext)}">${esc(ext)}</span>
        <span class="hp-name">
          <span class="hp-file">${esc(item.name)}</span>
          ${where ? `<span class="hp-where">${esc(where)}</span>` : ''}
        </span>
        <span class="hp-when">${esc(this.formatTimeAgo(item.timestamp))}</span>
        <span class="hp-row-actions">
          <button class="hp-icon hp-star-btn ${item.isFavorite ? 'is-starred' : ''}" data-star-id="${esc(item.id)}" title="${item.isFavorite ? 'Unstar' : 'Star'}" aria-label="${item.isFavorite ? 'Unstar' : 'Star'}">${STAR}</button>
          <button class="hp-icon hp-remove-btn" data-remove-id="${esc(item.id)}" title="Remove from this list" aria-label="Remove from this list">${CROSS}</button>
        </span>
      </li>`;
  }

  render() {
    if (!this.container) return;
    const fm = this.app.fileManager;
    let favorites = fm.getFavoriteFiles();
    let recents = fm.getRecentFiles(14);

    const q = this.searchQuery.toLowerCase().trim();
    if (q) {
      const match = (item) => [item.name, item.preview, item.path].some((v) => v && v.toLowerCase().includes(q));
      favorites = favorites.filter(match);
      recents = recents.filter(match);
    }
    const hasHistory = fm.getAllFileRecords().length > 0;

    this.container.innerHTML = `
      <div class="homepage-wrapper">
        <header class="hp-intro">
          <h1 class="hp-greeting">${this.greeting()}</h1>
          <p class="hp-lede">Open a Markdown, Word, Excel, PDF or text file, or start a new page.</p>
          <div class="hp-actions">
            <button class="btn-action btn-primary btn-large" id="hpBtnOpenFile">Open a file</button>
            <button class="btn-action btn-large" id="hpBtnNewDoc">New document</button>
          </div>
        </header>

        ${hasHistory ? `
        <div class="hp-search">
          <input type="search" id="hpSearchInput" placeholder="Filter your files" value="${esc(this.searchQuery)}" aria-label="Filter your files" />
          ${this.searchQuery ? '<button id="hpSearchClear" class="hp-search-clear" aria-label="Clear filter">Clear</button>' : ''}
        </div>` : ''}

        ${favorites.length ? `
        <section class="hp-section">
          <h2 class="hp-heading">Starred</h2>
          <ul class="hp-list">${favorites.map((i) => this.renderRow(i)).join('')}</ul>
        </section>` : ''}

        <section class="hp-section">
          <div class="hp-heading-row">
            <h2 class="hp-heading">Recent</h2>
            ${recents.length ? '<button id="hpBtnClearRecents" class="hp-link">Clear list</button>' : ''}
          </div>
          ${recents.length
            ? `<ul class="hp-list">${recents.map((i) => this.renderRow(i)).join('')}</ul>`
            : `<p class="hp-empty">${q ? 'No files match that filter.' : 'Files you open will be listed here.'}</p>`}
        </section>

        <section class="hp-section hp-start">
          <h2 class="hp-heading">Start from</h2>
          <p class="hp-templates">
            ${TEMPLATES.map((t) => `<button class="hp-template-card hp-link" data-template="${t.key}">${t.name}</button>`).join('')}
            <button class="hp-link" id="hpBtnUserManual">Read the guide</button>
          </p>
        </section>
      </div>
    `;

    this.attachEventListeners();
  }

  async openRecordById(id) {
    const target = this.app.fileManager.getAllFileRecords().find((r) => r.id === id);
    if (!target) return;
    const res = await this.app.fileManager.openRecord(target);
    if (res && res.error) this.app.showToast(res.error, 'error');
  }

  attachEventListeners() {
    const $ = (sel) => this.container.querySelector(sel);

    $('#hpBtnNewDoc')?.addEventListener('click', () => this.app.dom.newFileModal?.classList.add('is-active'));
    $('#hpBtnOpenFile')?.addEventListener('click', async () => {
      const res = await this.app.fileManager.openFile();
      if (res && res.error) this.app.showToast(res.error, 'error');
    });
    $('#hpBtnUserManual')?.addEventListener('click', () => this.app.openUserManual());

    const searchInput = $('#hpSearchInput');
    searchInput?.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this.render();
      const again = $('#hpSearchInput');
      if (again) {
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      }
    });
    $('#hpSearchClear')?.addEventListener('click', () => {
      this.searchQuery = '';
      this.render();
    });

    $('#hpBtnClearRecents')?.addEventListener('click', () => {
      if (confirm('Clear the list of recent files? Starred files stay.')) {
        const fm = this.app.fileManager;
        fm.saveAllFileRecords(fm.getAllFileRecords().filter((r) => r.isFavorite));
        this.render();
        this.app.updateSidebarFileSections();
      }
    });

    this.container.querySelectorAll('.hp-template-card').forEach((btn) => {
      btn.addEventListener('click', () => this.app.openTemplate(btn.getAttribute('data-template')));
    });

    this.container.querySelectorAll('.hp-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.hp-row-actions')) return;
        this.openRecordById(row.getAttribute('data-id'));
      });
      row.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === row) {
          e.preventDefault();
          this.openRecordById(row.getAttribute('data-id'));
        }
      });
    });

    this.container.querySelectorAll('.hp-star-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const fm = this.app.fileManager;
        const target = fm.getAllFileRecords().find((r) => r.id === btn.getAttribute('data-star-id'));
        if (!target) return;
        fm.toggleFavorite(target.path || target.name, target.content);
        this.render();
        this.app.updateSidebarFileSections();
        this.app.updateHeaderFavoritePill();
      });
    });

    this.container.querySelectorAll('.hp-remove-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.app.fileManager.removeFromHistory(btn.getAttribute('data-remove-id'));
        this.render();
        this.app.updateSidebarFileSections();
      });
    });
  }
}
