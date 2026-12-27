/**
 * File format registry for Marko 2.
 * Decides how a file is opened (kind), whether it is read as text or bytes,
 * and converts Word documents to/from Markdown.
 * Heavy libraries are loaded on demand so start-up stays fast.
 */

const EXT_KIND = {};
const add = (kind, exts) => exts.forEach((e) => { EXT_KIND[e] = kind; });

add('markdown', ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdx']);
add('docx', ['docx']);
add('sheet', ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv']);
add('pdf', ['pdf']);
add('image', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'ico', 'svg']);
add('text', [
  'txt', 'text', 'log', 'rtf0', 'json', 'jsonc', 'json5', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env',
  'html', 'htm', 'css', 'scss', 'less', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'vue', 'svelte',
  'py', 'rb', 'php', 'java', 'kt', 'kts', 'swift', 'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'm', 'dart', 'lua',
  'r', 'pl', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'sql', 'graphql', 'gql', 'gradle', 'properties',
  'srt', 'vtt', 'tex', 'bib', 'rst', 'adoc', 'org', 'gitignore', 'dockerfile', 'makefile', 'csproj'
]);

// highlight.js language names for text files
const EXT_LANG = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', rb: 'ruby', kt: 'kotlin', kts: 'kotlin', rs: 'rust', cs: 'csharp', cpp: 'cpp', hpp: 'cpp', cc: 'cpp',
  h: 'c', c: 'c', go: 'go', java: 'java', php: 'php', swift: 'swift', dart: 'dart', lua: 'lua', r: 'r', pl: 'perl',
  sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', bat: 'dos', cmd: 'dos', sql: 'sql', json: 'json',
  jsonc: 'json', json5: 'json', xml: 'xml', html: 'xml', htm: 'xml', svg: 'xml', vue: 'xml', css: 'css', scss: 'scss',
  less: 'less', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', properties: 'properties',
  graphql: 'graphql', gql: 'graphql', gradle: 'gradle', tex: 'latex', dockerfile: 'dockerfile', makefile: 'makefile',
  m: 'objectivec'
};

export const KIND_LABEL = {
  markdown: 'Markdown',
  text: 'Text',
  docx: 'Word document',
  sheet: 'Spreadsheet',
  pdf: 'PDF',
  image: 'Image',
  unsupported: 'File'
};

export const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  pdf: 'application/pdf',
  md: 'text/markdown'
};

/** Everything the open dialogs accept */
export const OPEN_ACCEPT = [
  ...Object.keys(EXT_KIND).map((e) => `.${e}`),
  'text/*', 'image/*', 'application/pdf', MIME.docx, MIME.xlsx, MIME.xls, MIME.ods
].join(',');

export function extOf(name) {
  const base = String(name || '').toLowerCase().split(/[\\/]/).pop();
  if (['dockerfile', 'makefile'].includes(base)) return base;
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1) : (i === 0 ? base.slice(1) : '');
}

export function detectKind(name, mimeType = '') {
  const kind = EXT_KIND[extOf(name)];
  if (kind) return kind;
  const mime = String(mimeType || '').toLowerCase();
  if (mime === 'text/markdown' || mime === 'text/x-markdown') return 'markdown';
  if (mime.startsWith('text/')) return 'text';
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === MIME.docx) return 'docx';
  if ([MIME.xlsx, MIME.xls, MIME.ods].includes(mime)) return 'sheet';
  return 'unsupported';
}

/** Kinds whose file contents are read as text (others are read as bytes) */
export function isTextKind(kind, name = '') {
  if (kind === 'markdown' || kind === 'text') return true;
  if (kind === 'image' && extOf(name) === 'svg') return false;
  return false;
}

export function languageFor(name) {
  return EXT_LANG[extOf(name)] || '';
}

/** Kinds Marko can write back in their own format */
export function canSaveKind(kind) {
  return ['markdown', 'text', 'docx', 'sheet', 'pdf'].includes(kind);
}

/**
 * Heuristic: does this byte buffer look like text? (used for unknown extensions)
 */
export function looksLikeText(bytes) {
  const n = Math.min(bytes.length, 4096);
  let suspicious = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 7 || (b > 14 && b < 32 && b !== 27)) suspicious++;
  }
  return suspicious / Math.max(1, n) < 0.02;
}

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function decodeText(bytes) {
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

// ---------------------------------------------------------------------------
// Word (.docx) <-> Markdown
// ---------------------------------------------------------------------------

export async function docxToMarkdown(arrayBuffer) {
  const [{ default: mammoth }, { default: TurndownService }, gfm] = await Promise.all([
    import('mammoth/mammoth.browser.js'),
    import('turndown'),
    import('turndown-plugin-gfm')
  ]);
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      // Keep underline and highlighter marks (mammoth drops both by default)
      styleMap: ['p[style-name=\'Title\'] => h1:fresh', 'p[style-name=\'Subtitle\'] => h2:fresh', 'u => u', 'highlight => mark'],
      convertImage: mammoth.images.imgElement((image) =>
        image.read('base64').then((data) => ({ src: `data:${image.contentType};base64,${data}` })))
    }
  );
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  const plugin = gfm.gfm || gfm.default?.gfm;
  if (plugin) td.use(plugin);
  // Markdown has no syntax for these, so they stay as small inline HTML tags
  td.keep(['u', 'mark', 'sub', 'sup']);
  // Word tables have no header row; Markdown tables need one. Promote the first row
  // and flatten cell paragraphs so the tables stay editable Markdown.
  const dom = new DOMParser().parseFromString(`<body>${result.value || ''}</body>`, 'text/html');
  dom.querySelectorAll('table').forEach((table) => {
    table.querySelectorAll('td p, th p').forEach((p) => {
      const span = dom.createElement('span');
      span.innerHTML = p.innerHTML;
      p.replaceWith(span, ' ');
    });
    if (!table.querySelector('thead')) {
      const first = table.querySelector('tr');
      if (first) {
        const thead = dom.createElement('thead');
        first.querySelectorAll('td').forEach((cell) => {
          const th = dom.createElement('th');
          th.innerHTML = cell.innerHTML;
          // Header cells are bold already: drop the extra bold Marko's own export adds
          th.querySelectorAll('strong, b').forEach((el) => el.replaceWith(...el.childNodes));
          cell.replaceWith(th);
        });
        thead.appendChild(first);
        table.insertBefore(thead, table.firstChild);
      }
    }
  });
  const markdown = td.turndown(dom.body.innerHTML).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { markdown, warnings: (result.messages || []).filter((m) => m.type === 'warning').length };
}

/**
 * Build a .docx from Markdown (headings, paragraphs, emphasis, links, lists,
 * task lists, quotes, code, tables, rules). Returns Uint8Array.
 */
export async function markdownToDocx(markdown, title = 'Document') {
  const [{ Marked }, docx] = await Promise.all([import('marked'), import('docx')]);
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, ExternalHyperlink, Table, TableRow, TableCell,
    WidthType, BorderStyle, AlignmentType, ShadingType
  } = docx;

  const tokens = new Marked({ gfm: true }).lexer(markdown || '');
  const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

  const decode = (s) => String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

  // Inline HTML tags Marko writes for formatting Markdown can't express
  const HTML_STYLES = {
    u: { underline: {} },
    mark: { highlight: 'yellow' },
    sub: { subScript: true },
    sup: { superScript: true }
  };

  const inline = (toks, baseStyle = {}) => {
    const runs = [];
    const open = []; // currently open formatting tags, in order
    let style = baseStyle;
    const restyle = () => { style = open.reduce((acc, tag) => ({ ...acc, ...HTML_STYLES[tag] }), { ...baseStyle }); };
    for (const t of toks || []) {
      if (t.type === 'html') {
        // marked gives "<u>", "</u>" as separate tokens, or several tags in one token
        for (const m of String(t.raw || t.text || '').matchAll(/<(\/?)(u|mark|sub|sup)\s*>|<br\s*\/?>/gi)) {
          if (!m[2]) { runs.push(new TextRun({ text: '', break: 1 })); continue; }
          const tag = m[2].toLowerCase();
          if (m[1]) {
            const at = open.lastIndexOf(tag);
            if (at !== -1) open.splice(at, 1);
          } else {
            open.push(tag);
          }
        }
        restyle();
        continue;
      }
      switch (t.type) {
        case 'strong': runs.push(...inline(t.tokens, { ...style, bold: true })); break;
        case 'em': runs.push(...inline(t.tokens, { ...style, italics: true })); break;
        case 'del': runs.push(...inline(t.tokens, { ...style, strike: true })); break;
        case 'codespan': runs.push(new TextRun({ text: decode(t.text), font: 'Consolas', ...style })); break;
        case 'br': runs.push(new TextRun({ text: '', break: 1 })); break;
        case 'link':
          runs.push(new ExternalHyperlink({
            link: t.href,
            children: inline(t.tokens, { ...style, style: 'Hyperlink' })
          }));
          break;
        case 'image': runs.push(new TextRun({ text: `[${t.text || 'image'}]`, italics: true, ...style })); break;
        case 'text':
          if (t.tokens && t.tokens.length) runs.push(...inline(t.tokens, style));
          else runs.push(new TextRun({ text: decode(t.text), ...style }));
          break;
        case 'escape': runs.push(new TextRun({ text: decode(t.text), ...style })); break;
        case 'html': break;
        default:
          if (t.text) runs.push(new TextRun({ text: decode(t.text), ...style }));
      }
    }
    return runs;
  };

  const blocks = [];
  const walk = (toks, ctx = {}) => {
    for (const t of toks) {
      switch (t.type) {
        case 'heading':
          blocks.push(new Paragraph({ heading: HEADINGS[t.depth - 1], children: inline(t.tokens) }));
          break;
        case 'paragraph':
          blocks.push(new Paragraph({
            children: inline(t.tokens),
            indent: ctx.quote ? { left: 480 } : undefined,
            border: ctx.quote ? { left: { style: BorderStyle.SINGLE, size: 12, color: '999999', space: 8 } } : undefined
          }));
          break;
        case 'text':
          blocks.push(new Paragraph({ children: inline(t.tokens || [{ type: 'text', text: t.text }]) }));
          break;
        case 'blockquote':
          walk(t.tokens, { ...ctx, quote: true });
          break;
        case 'code':
          String(t.text || '').split('\n').forEach((line) => blocks.push(new Paragraph({
            children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 20 })],
            shading: { type: ShadingType.CLEAR, fill: 'F2F2F2', color: 'auto' },
            spacing: { after: 0 }
          })));
          blocks.push(new Paragraph({ children: [] }));
          break;
        case 'list': {
          const level = ctx.listLevel || 0;
          t.items.forEach((item, idx) => {
            const first = item.tokens.find((x) => x.type === 'text' || x.type === 'paragraph');
            const rest = item.tokens.filter((x) => x !== first);
            const prefix = item.task ? (item.checked ? '☑ ' : '☐ ') : '';
            const children = [
              ...(prefix ? [new TextRun(prefix)] : []),
              ...(first ? inline(first.tokens || [{ type: 'text', text: first.text }]) : [])
            ];
            blocks.push(new Paragraph(t.ordered
              ? { children: [new TextRun(`${(Number(t.start) || 1) + idx}. `), ...children], indent: { left: 360 * (level + 1) } }
              : { children, bullet: { level: Math.min(level, 8) } }));
            walk(rest, { ...ctx, listLevel: level + 1 });
          });
          break;
        }
        case 'table': {
          const cell = (c, header) => new TableCell({
            children: [new Paragraph({ children: inline(c.tokens, header ? { bold: true } : {}) })],
            shading: header ? { type: ShadingType.CLEAR, fill: 'EDEDED', color: 'auto' } : undefined
          });
          blocks.push(new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: t.header.map((c) => cell(c, true)) }),
              ...t.rows.map((r) => new TableRow({ children: r.map((c) => cell(c, false)) }))
            ]
          }));
          blocks.push(new Paragraph({ children: [] }));
          break;
        }
        case 'hr':
          blocks.push(new Paragraph({
            children: [],
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BBBBBB', space: 4 } }
          }));
          break;
        case 'space':
          break;
        default:
          if (t.text) blocks.push(new Paragraph({ children: [new TextRun(decode(t.text))] }));
      }
    }
  };
  walk(tokens);

  const doc = new Document({
    title,
    creator: 'Marko',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ properties: {}, children: blocks.length ? blocks : [new Paragraph({ children: [] })] }]
  });
  void AlignmentType;
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}
