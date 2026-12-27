import { Marked } from 'marked';
import hljs from 'highlight.js';
import katex from 'katex';
import mermaid from 'mermaid';
import DOMPurify from 'dompurify';

// Initialize Mermaid with clean modern dark/light aware theme.
// securityLevel 'strict' prevents diagrams from injecting scripts / click handlers
// (Mermaid renders AFTER DOMPurify, so 'loose' was an XSS hole).
mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  securityLevel: 'strict',
  fontFamily: 'Inter, system-ui, sans-serif'
});

export function updateMermaidTheme(isDark) {
  mermaid.initialize({
    startOnLoad: false,
    theme: isDark ? 'dark' : 'default',
    securityLevel: 'strict',
    fontFamily: 'Inter, system-ui, sans-serif'
  });
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

/**
 * Strip inline markdown (links, images, emphasis, code ticks, html) from heading text
 * so that rendered heading IDs and outline IDs are always identical.
 */
function headingPlainText(raw) {
  return String(raw || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+#+\s*$/, '')
    .trim();
}

/**
 * Generates unique slugs (GitHub style: "intro", "intro-1", "intro-2")
 */
function createSlugger() {
  const seen = new Map();
  return (raw) => {
    const base = slugify(headingPlainText(raw));
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

let activeSlugger = createSlugger();

const MATH_KEY = (i) => `MARKOMATHTOKEN${i}X`;

/**
 * Replace $$..$$ and $..$ math with placeholders, but never inside code
 * (fenced blocks or inline `code` spans). Previously `$HOME` in code was
 * turned into KaTeX and prices like "$5 and $10" became math.
 */
function protectMath(markdownText, mathTokens) {
  const replaceInText = (text) => {
    const codeStash = [];
    let t = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m) => {
      codeStash.push(m);
      return `\u0000CODE${codeStash.length - 1}\u0000`;
    });

    t = t.replace(/\$\$([\s\S]+?)\$\$/g, (match, formula) => {
      const key = MATH_KEY(mathTokens.length);
      mathTokens.push({ key, formula: formula.trim(), displayMode: true });
      return key;
    });

    // Inline: opening $ not followed by space, closing $ not preceded by space
    // and not followed by a digit (pandoc rules) -> "$5 and $10" stays text.
    t = t.replace(/(^|[^\\$])\$(?=\S)([^$\n]*?[^\s\\])\$(?!\d)/g, (match, prefix, formula) => {
      const key = MATH_KEY(mathTokens.length);
      mathTokens.push({ key, formula: formula.trim(), displayMode: false });
      return `${prefix}${key}`;
    });

    return t.replace(/\u0000CODE(\d+)\u0000/g, (m, i) => codeStash[Number(i)]);
  };

  const lines = markdownText.split('\n');
  const out = [];
  let buffer = [];
  let fence = null;
  const flush = () => {
    if (buffer.length) {
      out.push(replaceInText(buffer.join('\n')));
      buffer = [];
    }
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      out.push(line);
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length &&
          line.trim().replace(/[`~]/g, '') === '') {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      flush();
      fence = fenceMatch[1];
      out.push(line);
      continue;
    }
    buffer.push(line);
  }
  flush();
  return out.join('\n');
}

/**
 * Custom Marked instance with customized renderer
 */
const markedInstance = new Marked({
  gfm: true,
  breaks: true
});

// Configure custom renderer
markedInstance.use({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const rawText = tokens.map(t => t.raw || t.text || '').join('');
      const id = activeSlugger(rawText);
      return `
        <h${depth} id="${id}" class="heading-level-${depth}">
          <a href="#${id}" class="heading-anchor" aria-hidden="true" title="Direct link">#</a>
          <span>${text}</span>
        </h${depth}>
      `;
    },

    code({ text, lang }) {
      const language = (lang || '').trim().toLowerCase();

      // Mermaid diagrams
      if (language === 'mermaid') {
        const diagramId = 'mermaid-' + Math.random().toString(36).substring(2, 9);
        return `
          <div class="mermaid-container" id="${diagramId}">
            <div class="mermaid-diagram" data-mermaid-code="${encodeURIComponent(text)}">
              <pre class="mermaid">${escapeHtml(text)}</pre>
            </div>
            <div class="mermaid-actions">
              <button class="btn-copy-mermaid" data-code="${encodeURIComponent(text)}" title="Copy diagram code">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                Copy
              </button>
            </div>
          </div>
        `;
      }

      // Syntax highlighting with highlight.js
      let highlightedCode = '';
      let detectedLang = language || 'text';

      if (language && hljs.getLanguage(language)) {
        try {
          highlightedCode = hljs.highlight(text, { language, ignoreIllegals: true }).value;
        } catch {
          highlightedCode = escapeHtml(text);
        }
      } else {
        try {
          const auto = hljs.highlightAuto(text);
          highlightedCode = auto.value;
          detectedLang = auto.language || 'text';
        } catch {
          highlightedCode = escapeHtml(text);
        }
      }

      const encodedCode = encodeURIComponent(text);

      return `
        <div class="code-block-wrapper">
          <div class="code-block-header">
            <span class="code-lang-badge">${escapeHtml(detectedLang)}</span>
            <button class="btn-copy-code" data-code="${encodedCode}" title="Copy code snippet">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              <span>Copy</span>
            </button>
          </div>
          <pre><code class="hljs language-${escapeHtml(detectedLang.replace(/[^\w+-]/g, ''))}">${highlightedCode}</code></pre>
        </div>
      `;
    },

    blockquote({ tokens }) {
      const body = this.parser.parse(tokens);
      
      // Check for GitHub callout alert syntax: > [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]
      const alertMatch = body.match(/^\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*<br\s*\/?>)?([\s\S]*?)<\/p>([\s\S]*)$/i);
      
      if (alertMatch) {
        const type = alertMatch[1].toUpperCase();
        const firstLineRest = alertMatch[2];
        const restOfBody = alertMatch[3];
        
        const alertConfig = {
          NOTE: { icon: 'ℹ️', title: 'Note', class: 'alert-note' },
          TIP: { icon: '💡', title: 'Tip', class: 'alert-tip' },
          IMPORTANT: { icon: '❗', title: 'Important', class: 'alert-important' },
          WARNING: { icon: '⚠️', title: 'Warning', class: 'alert-warning' },
          CAUTION: { icon: '🛑', title: 'Caution', class: 'alert-caution' }
        }[type] || { icon: 'ℹ️', title: type, class: 'alert-note' };

        return `
          <div class="markdown-alert ${alertConfig.class}">
            <div class="markdown-alert-header">
              <span class="markdown-alert-icon">${alertConfig.icon}</span>
              <span class="markdown-alert-title">${alertConfig.title}</span>
            </div>
            <div class="markdown-alert-content">
              ${firstLineRest ? `<p>${firstLineRest}</p>` : ''}
              ${restOfBody}
            </div>
          </div>
        `;
      }

      return `<blockquote>${body}</blockquote>`;
    },

    listitem(item) {
      // Interactive GFM task list items
      if (item.task) {
        const checked = item.checked ? 'checked' : '';
        const text = this.parser.parse(item.tokens);
        return `
          <li class="task-list-item ${checked ? 'is-completed' : ''}">
            <input type="checkbox" class="task-list-item-checkbox" ${checked} />
            <div class="task-list-item-content">${text}</div>
          </li>
        `;
      }
      return `<li>${this.parser.parse(item.tokens)}</li>`;
    }
  }
});

/**
 * Main Markdown renderer that extracts Math formulas safely,
 * converts markdown to HTML, renders math with KaTeX,
 * and sanitizes the output.
 */
export function renderMarkdownToHtml(markdownText) {
  if (!markdownText) return '';

  const mathTokens = [];

  // 1-2. Protect display & inline math (outside code only)
  const processed = protectMath(String(markdownText).replace(/\r\n?/g, '\n'), mathTokens);

  // 3. Render Markdown (fresh slugger so duplicate headings get unique IDs)
  activeSlugger = createSlugger();
  let html;
  try {
    html = markedInstance.parse(processed);
  } catch (err) {
    console.error('[Marko] Markdown parse error:', err);
    html = `<pre>${escapeHtml(markdownText)}</pre>`;
  }

  // 4. Substitute rendered KaTeX formulas
  for (const token of mathTokens) {
    let renderedMath = '';
    try {
      renderedMath = katex.renderToString(token.formula, {
        displayMode: token.displayMode,
        throwOnError: false
      });
      if (token.displayMode) {
        renderedMath = `<div class="katex-display-wrapper">${renderedMath}</div>`;
      }
    } catch {
      renderedMath = `<span class="katex-error" title="Math rendering error">${escapeHtml(token.formula)}</span>`;
    }
    // Display math alone in a paragraph should not end up as <div> inside <p>
    if (token.displayMode) {
      html = html.replace(`<p>${token.key}</p>`, () => renderedMath);
    }
    // Function replacer: "$" sequences in KaTeX output must not be treated as patterns
    html = html.replace(token.key, () => renderedMath);
  }

  // 5. Sanitize with DOMPurify while keeping SVG and math
  const cleanHtml = DOMPurify.sanitize(html, {
    ADD_TAGS: ['use', 'svg', 'path', 'rect', 'circle', 'line', 'polygon', 'foreignObject', 'math', 'annotation', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'mroot', 'munder', 'mover', 'munderover', 'mtable', 'mtr', 'mtd', 'mtext'],
    ADD_ATTR: ['aria-hidden', 'viewBox', 'd', 'fill', 'stroke', 'stroke-width', 'rx', 'ry', 'data-code', 'data-mermaid-code', 'checked', 'target', 'rel']
  });

  // 6. Wrap tables in responsive container
  const finalHtml = cleanHtml
    .replace(/<table(\s[^>]*)?>/gi, '<div class="table-responsive-wrapper"><table class="markdown-table"$1>')
    .replace(/<\/table>/gi, '</table></div>');

  return finalHtml;
}

/**
 * Render any mermaid diagrams inside the container
 */
export async function renderMermaidDiagrams(containerElement) {
  if (!containerElement) return;

  const diagramNodes = containerElement.querySelectorAll('.mermaid');
  if (diagramNodes.length === 0) return;

  try {
    await mermaid.run({
      nodes: Array.from(diagramNodes)
    });
  } catch (err) {
    console.warn('Mermaid rendering issue:', err);
  }
}

/**
 * Extract document outline (Table of Contents) from Markdown
 */
export function extractOutline(markdownText) {
  if (!markdownText) return [];

  const lines = String(markdownText).replace(/\r\n?/g, '\n').split('\n');
  const outline = [];
  let fence = null;
  const slugger = createSlugger();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) fence = null;
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      continue;
    }

    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2];
      const id = slugger(rawTitle);

      outline.push({
        level,
        title: headingPlainText(rawTitle),
        id,
        lineNumber: i + 1
      });
    }
  }

  return outline;
}

/**
 * Calculate document reading statistics
 */
export function calculateDocStats(markdownText) {
  if (!markdownText) {
    return { words: 0, characters: 0, lines: 0, readingTimeMin: 1 };
  }

  const cleanText = markdownText.replace(/```[\s\S]*?```/g, '').replace(/[#*_~`]/g, '');
  const words = (cleanText.match(/\b\w+\b/g) || []).length;
  const characters = markdownText.length;
  const lines = markdownText.split('\n').length;
  const readingTimeMin = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    characters,
    lines,
    readingTimeMin
  };
}
