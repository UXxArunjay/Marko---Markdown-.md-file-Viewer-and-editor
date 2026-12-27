/**
 * Spreadsheet viewer & editor (xlsx, xlsm, xls, ods, csv, tsv).
 * - SheetJS reads and writes the files.
 * - fast-formula-parser recalculates formulas (SUM, AVERAGE, IF, VLOOKUP, ...).
 * Click to select, Shift+click to select a range, double-click (or the bar) to edit.
 */
import { escapeHtml } from './markdown-parser.js';

const MAX_RENDER_ROWS = 2000;
const MAX_RENDER_COLS = 200;

let XLSXLib = null;
async function loadXLSX() {
  if (!XLSXLib) XLSXLib = await import('xlsx');
  return XLSXLib;
}

let FormulaParserLib = null;
async function loadFormulaParser() {
  if (!FormulaParserLib) {
    const mod = await import('fast-formula-parser');
    FormulaParserLib = mod.default || mod;
  }
  return FormulaParserLib;
}

function displayValue(cell) {
  if (!cell) return '';
  if (cell.w !== undefined && !cell.f) return cell.w;
  const v = cell.v;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toLocaleDateString();
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

export class SheetView {
  constructor(container, { onDirtyChange, showToast } = {}) {
    this.container = container;
    this.onDirtyChange = onDirtyChange || (() => {});
    this.toast = showToast || ((m) => console.log(m));
    this.workbook = null;
    this.activeSheet = null;
    this.dirty = false;
    this.loadToken = 0;
    this.selection = null; // { r1, c1, r2, c2 } 0-based, inclusive
  }

  async load(bytes, fileName) {
    const token = ++this.loadToken;
    const XLSX = await loadXLSX();
    if (token !== this.loadToken) return;
    const ext = String(fileName || '').toLowerCase().split('.').pop();
    if (ext === 'csv' || ext === 'tsv') {
      const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
      this.workbook = XLSX.read(text, { type: 'string', FS: ext === 'tsv' ? '\t' : undefined, raw: false });
    } else {
      this.workbook = XLSX.read(bytes, { type: 'array', cellFormula: true, cellStyles: true, cellDates: true });
    }
    this.activeSheet = this.workbook.SheetNames[0];
    this.selection = null;
    this.setDirty(false);
    if (this.hasFormulas()) {
      try { await this.recalculate(); } catch (err) { console.warn('[Marko] Recalculation failed:', err); }
    }
    if (token !== this.loadToken) return;
    this.render();
  }

  setDirty(value) {
    this.dirty = value;
    this.onDirtyChange(value);
  }

  get sheet() {
    return this.workbook ? this.workbook.Sheets[this.activeSheet] : null;
  }

  hasFormulas(sheet = null) {
    const sheets = sheet ? [sheet] : Object.values(this.workbook?.Sheets || {});
    return sheets.some((sh) => Object.keys(sh).some((k) => k[0] !== '!' && sh[k] && sh[k].f));
  }

  /** Text representation used as context for the assistant */
  async toCsv() {
    if (!this.sheet) return '';
    const XLSX = await loadXLSX();
    return XLSX.utils.sheet_to_csv(this.sheet);
  }

  // ------------------------------------------------------------ formulas
  async recalculate() {
    const XLSX = await loadXLSX();
    const FormulaParser = await loadFormulaParser();
    const wb = this.workbook;
    const cache = new Map();
    const visiting = new Set();
    let circular = false;

    const rangeOf = (sh) => XLSX.utils.decode_range(sh['!ref'] || 'A1:A1');
    const evalCell = (sheetName, addr, cell) => {
      const key = `${sheetName}!${addr}`;
      if (cache.has(key)) return cache.get(key);
      if (visiting.has(key)) { circular = true; return 0; }
      visiting.add(key);
      const pos = XLSX.utils.decode_cell(addr);
      let value;
      const wasCircular = circular;
      circular = false;
      try {
        value = parser.parse(cell.f, { sheet: sheetName, row: pos.r + 1, col: pos.c + 1 });
      } catch (err) {
        // fast-formula-parser throws FormulaError-like objects (#NAME?, #DIV/0!, ...)
        const code = err && (err.error || err.name || '');
        value = typeof code === 'string' && code.startsWith('#') ? code : '#ERROR!';
      }
      if (circular) value = '#CIRC!';
      circular = circular || wasCircular;
      if (value && typeof value === 'object' && !Array.isArray(value)) value = String(value.error || value);
      if (Array.isArray(value)) value = Array.isArray(value[0]) ? value[0][0] : value[0];
      visiting.delete(key);
      cache.set(key, value);
      cell.v = value;
      cell.t = typeof value === 'number' ? 'n' : typeof value === 'boolean' ? 'b' : (typeof value === 'string' && value.startsWith('#') ? 'e' : 's');
      if (cell.t === 'e') { cell.t = 's'; }
      delete cell.w;
      return value;
    };
    const valueAt = (sheetName, r, c) => {
      const sh = wb.Sheets[sheetName];
      if (!sh) return null;
      const addr = XLSX.utils.encode_cell({ r: r - 1, c: c - 1 });
      const cell = sh[addr];
      if (!cell) return null;
      if (cell.f) return evalCell(sheetName, addr, cell);
      return cell.v instanceof Date ? cell.v.getTime() / 86400000 + 25569 : (cell.v ?? null);
    };
    const parser = new FormulaParser({
      onCell: ({ sheet, row, col }) => valueAt(sheet, row, col),
      onRange: (ref) => {
        const sh = wb.Sheets[ref.sheet];
        if (!sh) return [[]];
        const max = rangeOf(sh).e;
        const r2 = Math.min(ref.to.row, max.r + 1);
        const c2 = Math.min(ref.to.col, max.c + 1);
        const rows = [];
        for (let r = ref.from.row; r <= r2; r++) {
          const row = [];
          for (let c = ref.from.col; c <= c2; c++) row.push(valueAt(ref.sheet, r, c));
          rows.push(row);
        }
        return rows.length ? rows : [[]];
      }
    });

    for (const name of wb.SheetNames) {
      const sh = wb.Sheets[name];
      for (const addr of Object.keys(sh)) {
        if (addr[0] === '!') continue;
        const cell = sh[addr];
        if (cell && cell.f) evalCell(name, addr, cell);
      }
    }
  }

  refreshFormulaCells() {
    this.container.querySelectorAll('td.has-formula').forEach((td) => {
      td.textContent = displayValue(this.sheet[td.dataset.addr]);
    });
  }

  // -------------------------------------------------------------- render
  render() {
    const XLSX = XLSXLib;
    if (!XLSX || !this.workbook) return;
    const sheet = this.sheet;
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
    const lastRow = Math.max(range.e.r + 2, 30);
    const lastCol = Math.max(range.e.c + 2, 8);
    const rows = Math.min(lastRow, MAX_RENDER_ROWS);
    const cols = Math.min(lastCol, MAX_RENDER_COLS);
    const truncated = range.e.r + 1 > MAX_RENDER_ROWS || range.e.c + 1 > MAX_RENDER_COLS;

    let head = '<tr><th class="sheet-corner"></th>';
    for (let c = 0; c < cols; c++) head += `<th scope="col" data-col="${c}">${XLSX.utils.encode_col(c)}</th>`;
    head += '</tr>';

    let body = '';
    for (let r = 0; r < rows; r++) {
      body += `<tr><th scope="row" data-row="${r}">${r + 1}</th>`;
      for (let c = 0; c < cols; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        const cls = [cell && cell.t === 'n' ? 'is-num' : '', cell && cell.f ? 'has-formula' : ''].filter(Boolean).join(' ');
        body += `<td data-addr="${addr}" data-r="${r}" data-c="${c}"${cls ? ` class="${cls}"` : ''} tabindex="-1">${escapeHtml(displayValue(cell))}</td>`;
      }
      body += '</tr>';
    }

    this.container.innerHTML = `
      <div class="sheet-toolbar">
        <div class="sheet-tabs" role="tablist">
          ${this.workbook.SheetNames.map((n) => `<button role="tab" class="sheet-tab ${n === this.activeSheet ? 'is-active' : ''}" data-sheet="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join('')}
          <button class="sheet-tab sheet-tab-add" data-act="add-sheet" title="Add a sheet" aria-label="Add a sheet">+</button>
        </div>
        <div class="sheet-actions">
          <div class="dropdown-container sheet-menu">
            <button class="btn-action btn-text" data-act="menu-rows">Rows and columns</button>
            <div class="dropdown-menu">
              <button class="dropdown-item" data-act="row-above">Insert row above</button>
              <button class="dropdown-item" data-act="row-below">Insert row below</button>
              <button class="dropdown-item" data-act="row-delete">Delete row</button>
              <div class="dropdown-divider"></div>
              <button class="dropdown-item" data-act="col-left">Insert column left</button>
              <button class="dropdown-item" data-act="col-right">Insert column right</button>
              <button class="dropdown-item" data-act="col-delete">Delete column</button>
            </div>
          </div>
          <button class="btn-action btn-text" data-act="sort-asc" title="Sort rows by the selected column, A to Z (keeps row 1 as the header)">Sort A–Z</button>
          <button class="btn-action btn-text" data-act="sort-desc" title="Sort rows by the selected column, Z to A">Sort Z–A</button>
        </div>
      </div>
      <div class="sheet-formula-row">
        <span class="sheet-cellref" id="sheetCellRef"></span>
        <span class="sheet-fx" aria-hidden="true">fx</span>
        <input class="sheet-formula" id="sheetFormula" placeholder="Select a cell, then type a value or a formula like =SUM(B2:B10)" spellcheck="false" aria-label="Cell value or formula" />
      </div>
      ${truncated ? `<p class="sheet-note">Showing the first ${rows} rows and ${cols} columns. Everything else is kept when you save.</p>` : ''}
      <div class="sheet-scroll">
        <table class="sheet-grid"><thead>${head}</thead><tbody>${body}</tbody></table>
      </div>
      <div class="sheet-status" id="sheetStatus" aria-live="polite"></div>`;

    this.bind();
    if (this.selection) this.paintSelection();
  }

  // -------------------------------------------------------------- events
  bind() {
    const grid = this.container.querySelector('.sheet-grid');
    const formula = this.container.querySelector('#sheetFormula');

    grid.addEventListener('click', (e) => {
      const td = e.target.closest('td[data-addr]');
      if (td && td.contentEditable !== 'true') {
        this.select(Number(td.dataset.r), Number(td.dataset.c), e.shiftKey);
        return;
      }
      const colHead = e.target.closest('thead th[data-col]');
      if (colHead) this.selectWhole('col', Number(colHead.dataset.col));
      const rowHead = e.target.closest('tbody th[data-row]');
      if (rowHead) this.selectWhole('row', Number(rowHead.dataset.row));
    });
    grid.addEventListener('dblclick', (e) => {
      const td = e.target.closest('td[data-addr]');
      if (td) this.startEdit(td);
    });
    grid.addEventListener('focusout', (e) => {
      const td = e.target.closest('td[data-addr]');
      if (td && td.contentEditable === 'true') this.endEdit(td, true);
    });
    grid.addEventListener('keydown', (e) => {
      const td = e.target.closest('td[data-addr]');
      if (!td) return;
      if (td.contentEditable === 'true') {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.endEdit(td, true); this.moveBy(1, 0); }
        else if (e.key === 'Tab') { e.preventDefault(); this.endEdit(td, true); this.moveBy(0, e.shiftKey ? -1 : 1); }
        else if (e.key === 'Escape') { e.preventDefault(); this.endEdit(td, false); }
        return;
      }
      const moves = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] };
      if (moves[e.key]) { e.preventDefault(); this.moveBy(...moves[e.key]); }
      else if (e.key === 'F2') { e.preventDefault(); this.startEdit(td); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.clearSelection(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { this.startEdit(td, ''); }
    });

    formula.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.selection) {
        e.preventDefault();
        this.commit(this.cellEl(this.selection.r1, this.selection.c1), formula.value);
        this.moveBy(1, 0);
      }
    });

    this.container.querySelectorAll('.sheet-tab[data-sheet]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.activeSheet = tab.dataset.sheet;
        this.selection = null;
        this.render();
      });
    });

    this.container.querySelector('.sheet-toolbar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'menu-rows') {
        e.stopPropagation();
        btn.parentElement.classList.toggle('is-open');
        return;
      }
      btn.closest('.sheet-menu')?.classList.remove('is-open');
      this.runAction(act);
    });
    if (!this.docClickBound) {
      this.docClickBound = true;
      document.addEventListener('click', () => this.container.querySelector('.sheet-menu')?.classList.remove('is-open'));
    }
  }

  cellEl(r, c) {
    return this.container.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
  }

  select(r, c, extend = false) {
    if (extend && this.selection) {
      this.selection = { ...this.selection, r2: r, c2: c };
    } else {
      this.selection = { r1: r, c1: c, r2: r, c2: c };
    }
    this.paintSelection();
    const td = this.cellEl(r, c);
    if (td) td.focus({ preventScroll: false });
  }

  selectWhole(kind, index) {
    const XLSX = XLSXLib;
    const range = XLSX.utils.decode_range(this.sheet['!ref'] || 'A1:A1');
    this.selection = kind === 'col'
      ? { r1: 0, c1: index, r2: range.e.r, c2: index }
      : { r1: index, c1: 0, r2: index, c2: range.e.c };
    this.paintSelection();
  }

  paintSelection() {
    const XLSX = XLSXLib;
    this.container.querySelectorAll('td.is-selected, td.in-range').forEach((el) => el.classList.remove('is-selected', 'in-range'));
    if (!this.selection) return;
    const { r1, c1, r2, c2 } = this.selection;
    const [ra, rb] = [Math.min(r1, r2), Math.max(r1, r2)];
    const [ca, cb] = [Math.min(c1, c2), Math.max(c1, c2)];
    let sum = 0;
    let count = 0;
    let numbers = 0;
    for (let r = ra; r <= rb; r++) {
      for (let c = ca; c <= cb; c++) {
        const el = this.cellEl(r, c);
        if (el) el.classList.add(r === r1 && c === c1 ? 'is-selected' : 'in-range');
        const cell = this.sheet[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.v !== undefined && cell.v !== '') {
          count++;
          if (typeof cell.v === 'number') { sum += cell.v; numbers++; }
        }
      }
    }
    const ref = this.container.querySelector('#sheetCellRef');
    const addr = XLSX.utils.encode_cell({ r: r1, c: c1 });
    ref.textContent = (ra !== rb || ca !== cb)
      ? `${XLSX.utils.encode_cell({ r: ra, c: ca })}:${XLSX.utils.encode_cell({ r: rb, c: cb })}`
      : addr;
    const cell = this.sheet[addr];
    this.container.querySelector('#sheetFormula').value = cell ? (cell.f ? `=${cell.f}` : (cell.v instanceof Date ? cell.v.toISOString().slice(0, 10) : String(cell.v ?? ''))) : '';

    const status = this.container.querySelector('#sheetStatus');
    const fmt = (n) => (Math.round(n * 1e6) / 1e6).toLocaleString();
    status.textContent = numbers > 1
      ? `Sum ${fmt(sum)}    Average ${fmt(sum / numbers)}    Count ${count}`
      : (count > 1 ? `Count ${count}` : '');
  }

  moveBy(dr, dc) {
    if (!this.selection) return;
    const r = Math.max(0, this.selection.r1 + dr);
    const c = Math.max(0, this.selection.c1 + dc);
    if (this.cellEl(r, c)) this.select(r, c);
  }

  startEdit(td, initial = null) {
    this.select(Number(td.dataset.r), Number(td.dataset.c));
    td.contentEditable = 'true';
    const cell = this.sheet[td.dataset.addr];
    td.textContent = initial !== null ? initial : (cell ? (cell.f ? `=${cell.f}` : String(cell.v ?? '')) : '');
    td.focus();
    const range = document.createRange();
    range.selectNodeContents(td);
    if (initial !== null) range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  endEdit(td, save = true) {
    if (td.contentEditable !== 'true') return;
    td.contentEditable = 'false';
    if (save) this.commit(td, td.textContent);
    else td.textContent = displayValue(this.sheet[td.dataset.addr]);
  }

  commit(td, raw) {
    if (!td) return;
    const XLSX = XLSXLib;
    const addr = td.dataset.addr;
    const before = this.sheet[addr];
    const value = String(raw ?? '');
    if (value === '') {
      if (!before) return;
      delete this.sheet[addr];
    } else if (value.startsWith('=')) {
      this.sheet[addr] = { t: 'n', f: value.slice(1), v: 0 };
    } else if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(value.trim())) {
      this.sheet[addr] = { t: 'n', v: Number(value) };
    } else if (/^(true|false)$/i.test(value.trim())) {
      this.sheet[addr] = { t: 'b', v: value.trim().toLowerCase() === 'true' };
    } else {
      this.sheet[addr] = { t: 's', v: value };
    }
    const range = XLSX.utils.decode_range(this.sheet['!ref'] || 'A1:A1');
    const pos = XLSX.utils.decode_cell(addr);
    range.e.r = Math.max(range.e.r, pos.r);
    range.e.c = Math.max(range.e.c, pos.c);
    this.sheet['!ref'] = XLSX.utils.encode_range(range);
    const cell = this.sheet[addr];
    td.classList.toggle('has-formula', Boolean(cell && cell.f));
    this.setDirty(true);
    this.afterChange(td);
  }

  async afterChange(td = null) {
    if (this.hasFormulas()) {
      try { await this.recalculate(); } catch (err) { console.warn(err); }
      this.refreshFormulaCells();
    }
    if (td) {
      const cell = this.sheet[td.dataset.addr];
      td.textContent = displayValue(cell);
      td.classList.toggle('is-num', Boolean(cell && cell.t === 'n'));
    }
    if (this.selection) this.paintSelection();
  }

  clearSelection() {
    if (!this.selection) return;
    const XLSX = XLSXLib;
    const { r1, c1, r2, c2 } = this.selection;
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
        delete this.sheet[XLSX.utils.encode_cell({ r, c })];
      }
    }
    this.setDirty(true);
    this.render();
    this.afterChange();
  }

  // ---------------------------------------------------- structure editing
  /** Moves cells; refuses when formulas would be broken by the move */
  shift(kind, at, delta) {
    const XLSX = XLSXLib;
    const sheet = this.sheet;
    if (this.hasFormulas(sheet)) {
      this.toast('This sheet has formulas. Inserting, deleting and sorting rows or columns isn\'t available for it yet, so the formulas stay correct.', 'info');
      return false;
    }
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
    const cells = {};
    for (const key of Object.keys(sheet)) {
      if (key[0] === '!') continue;
      const p = XLSX.utils.decode_cell(key);
      const idx = kind === 'row' ? p.r : p.c;
      if (delta < 0 && idx === at) continue; // deleted line
      const moved = idx >= at + (delta < 0 ? 1 : 0) ? idx + delta : idx;
      const np = kind === 'row' ? { r: moved, c: p.c } : { r: p.r, c: moved };
      cells[XLSX.utils.encode_cell(np)] = sheet[key];
      delete sheet[key];
    }
    Object.assign(sheet, cells);
    if (kind === 'row') range.e.r = Math.max(0, range.e.r + delta);
    else range.e.c = Math.max(0, range.e.c + delta);
    sheet['!ref'] = XLSX.utils.encode_range(range);
    this.setDirty(true);
    return true;
  }

  sortBy(col, ascending) {
    const XLSX = XLSXLib;
    const sheet = this.sheet;
    if (this.hasFormulas(sheet)) {
      this.toast('This sheet has formulas. Sorting isn\'t available for it yet, so the formulas stay correct.', 'info');
      return;
    }
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
    if (range.e.r < 2) return;
    const rows = [];
    for (let r = 1; r <= range.e.r; r++) {
      const row = [];
      for (let c = 0; c <= range.e.c; c++) row.push(sheet[XLSX.utils.encode_cell({ r, c })]);
      rows.push(row);
    }
    const key = (row) => (row[col] ? row[col].v : null);
    rows.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      if (x === null || x === undefined || x === '') return 1;
      if (y === null || y === undefined || y === '') return -1;
      const res = typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
      return ascending ? res : -res;
    });
    rows.forEach((row, i) => row.forEach((cell, c) => {
      const addr = XLSX.utils.encode_cell({ r: i + 1, c });
      if (cell) sheet[addr] = cell; else delete sheet[addr];
    }));
    this.setDirty(true);
    this.render();
  }

  runAction(act) {
    const XLSX = XLSXLib;
    if (act === 'add-sheet') {
      let i = this.workbook.SheetNames.length + 1;
      while (this.workbook.SheetNames.includes(`Sheet${i}`)) i++;
      XLSX.utils.book_append_sheet(this.workbook, XLSX.utils.aoa_to_sheet([[]]), `Sheet${i}`);
      this.activeSheet = `Sheet${i}`;
      this.selection = null;
      this.setDirty(true);
      this.render();
      return;
    }
    if (!this.selection) {
      this.toast('Select a cell first', 'info');
      return;
    }
    const { r1, c1 } = this.selection;
    let changed = false;
    if (act === 'row-above') changed = this.shift('row', r1, 1);
    if (act === 'row-below') changed = this.shift('row', r1 + 1, 1);
    if (act === 'row-delete') changed = this.shift('row', r1, -1);
    if (act === 'col-left') changed = this.shift('col', c1, 1);
    if (act === 'col-right') changed = this.shift('col', c1 + 1, 1);
    if (act === 'col-delete') changed = this.shift('col', c1, -1);
    if (act === 'sort-asc') return this.sortBy(c1, true);
    if (act === 'sort-desc') return this.sortBy(c1, false);
    if (changed) this.render();
  }

  /** Serialize back to the original format. Returns Uint8Array. */
  async export(fileName) {
    const XLSX = await loadXLSX();
    const ext = String(fileName || '').toLowerCase().split('.').pop();
    if (ext === 'csv' || ext === 'tsv') {
      const text = XLSX.utils.sheet_to_csv(this.sheet, { FS: ext === 'tsv' ? '\t' : ',' });
      return new TextEncoder().encode(text);
    }
    const bookType = ['xlsx', 'xlsm', 'xls', 'ods'].includes(ext) ? ext : 'xlsx';
    const out = XLSX.write(this.workbook, { type: 'array', bookType, compression: true });
    return new Uint8Array(out);
  }

  clear() {
    this.loadToken++;
    this.workbook = null;
    this.selection = null;
    this.container.innerHTML = '';
    this.dirty = false;
  }
}
