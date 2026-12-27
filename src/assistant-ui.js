/**
 * Writing assistant side panel.
 * Chat with an open model about the open document, then apply, insert or
 * review the proposed Markdown.
 */
import { AI_PROVIDERS } from './ai-service.js';
import { DiffViewer } from './diff-viewer.js';
import { renderMarkdownToHtml, escapeHtml } from './markdown-parser.js';

const ICON = {
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  newChat: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  send: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
  stop: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>'
};

const QUICK_PROMPTS = [
  { label: 'Proofread', prompt: 'Fix spelling, grammar and Markdown formatting mistakes in this document. Keep my wording otherwise.' },
  { label: 'Summarize', prompt: 'Summarize this document in a few short bullet points.' },
  { label: 'Tighten', prompt: 'Make this document shorter and clearer without losing any information.' },
  { label: 'Outline', prompt: 'Suggest a clearer heading structure for this document.' },
  { label: 'Translate to Hindi', prompt: 'Translate this document to Hindi. Keep code blocks and Markdown formatting unchanged.' },
  { label: 'Translate to English', prompt: 'Translate this document to English. Keep code blocks and Markdown formatting unchanged.' }
];

export class AssistantUI {
  constructor({ aiService, getDocContext, onApplyContent, onInsertAtCursor, showToast }) {
    this.ai = aiService;
    this.getDocContext = getDocContext;
    this.onApplyContent = onApplyContent;
    this.onInsertAtCursor = onInsertAtCursor;
    this.showToast = showToast || console.log;
    this.isOpen = false;
    this.includeDocContext = true;
    this.isBusy = false;

    this.diffViewer = new DiffViewer({
      onApply: (newContent) => {
        this.onApplyContent(newContent);
        this.showToast('Changes applied to the document', 'success');
      }
    });

    this.buildPanel();
    this.buildSettings();
    this.bindEvents();
    this.renderHistory();
    this.updateHeader();
    this.updateContextPill();
  }

  // ----------------------------------------------------------------- markup
  buildPanel() {
    const panel = document.createElement('aside');
    panel.id = 'assistantPanel';
    panel.className = 'assistant-panel is-closed';
    panel.setAttribute('aria-label', 'Writing assistant');
    panel.innerHTML = `
      <header class="assistant-head">
        <div class="assistant-head-text">
          <h2 class="assistant-title">Assistant</h2>
          <button class="assistant-model" id="btnAssistantModel" title="Change model"></button>
        </div>
        <div class="assistant-head-actions">
          <button class="icon-btn" id="btnAssistantNew" title="New conversation" aria-label="New conversation">${ICON.newChat}</button>
          <button class="icon-btn" id="btnAssistantSettings" title="Assistant settings" aria-label="Assistant settings">${ICON.settings}</button>
          <button class="icon-btn" id="btnAssistantClose" title="Close (Ctrl+J)" aria-label="Close assistant">${ICON.close}</button>
        </div>
      </header>

      <div class="assistant-context">
        <label class="assistant-context-toggle">
          <input type="checkbox" id="chkAssistantContext" checked />
          <span id="assistantContextText">Using the open document</span>
        </label>
      </div>

      <div class="assistant-thread" id="assistantThread" aria-live="polite"></div>

      <div class="assistant-quick" id="assistantQuick">
        ${QUICK_PROMPTS.map((q, i) => `<button class="assistant-quick-btn" data-index="${i}">${q.label}</button>`).join('')}
      </div>

      <form class="assistant-compose" id="assistantCompose">
        <textarea id="assistantInput" rows="1" placeholder="Ask about this document, or describe a change" aria-label="Message"></textarea>
        <button type="submit" class="assistant-send" id="btnAssistantSend" title="Send (Enter)" aria-label="Send">${ICON.send}</button>
        <button type="button" class="assistant-stop" id="btnAssistantStop" title="Stop" aria-label="Stop" hidden>${ICON.stop}</button>
      </form>
      <p class="assistant-hint" id="assistantHint">Enter to send, Shift+Enter for a new line</p>
    `;
    (document.querySelector('.app-workspace') || document.body).appendChild(panel);
    this.panel = panel;
    this.$ = (sel) => panel.querySelector(sel);
  }

  buildSettings() {
    const modal = document.createElement('div');
    modal.id = 'assistantSettingsModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-box assistant-settings" role="dialog" aria-labelledby="assistantSettingsTitle">
        <div class="modal-header">
          <h3 class="modal-title" id="assistantSettingsTitle">Assistant settings</h3>
          <button class="btn-icon-only" id="btnAssistantSettingsClose" aria-label="Close">${ICON.close}</button>
        </div>
        <div class="modal-body">
          <fieldset class="field">
            <legend>Where the assistant runs</legend>
            ${Object.values(AI_PROVIDERS).map((p) => `
              <label class="radio-row">
                <input type="radio" name="aiProvider" value="${p.id}" />
                <span>
                  <strong>${p.name}</strong>
                  <small>${p.description}</small>
                </span>
              </label>`).join('')}
          </fieldset>

          <div class="field" id="fieldBaseUrl">
            <label for="aiBaseUrl">Server address</label>
            <input type="url" id="aiBaseUrl" spellcheck="false" />
          </div>

          <div class="field">
            <label for="aiModel">Model</label>
            <div class="field-row">
              <input type="text" id="aiModel" list="aiModelList" spellcheck="false" placeholder="e.g. qwen3:8b" />
              <button type="button" class="btn-action" id="btnAiLoadModels">Find models</button>
            </div>
            <datalist id="aiModelList"></datalist>
            <small class="field-help" id="aiModelHelp"></small>
            <div class="ai-links" id="aiLinks"></div>
          </div>

          <div class="field" id="fieldApiKey">
            <label for="aiApiKey">Key <span class="field-optional" id="aiKeyOptional">(optional)</span></label>
            <input type="password" id="aiApiKey" autocomplete="off" spellcheck="false" />
            <small class="field-help">Saved only on this device.</small>
          </div>

          <label class="check-row">
            <input type="checkbox" id="aiShowReasoning" />
            <span>Show the model's reasoning when it shares it</span>
          </label>

          <p class="field-help privacy-note">Your messages and the open document are sent to the service you choose here.
          Pick "Ollama on this computer" to keep everything on your machine.</p>
        </div>
        <div class="modal-footer">
          <button class="btn-action" id="btnAssistantSettingsCancel">Cancel</button>
          <button class="btn-action btn-primary" id="btnAssistantSettingsSave">Save</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.settingsModal = modal;
    this.s$ = (sel) => modal.querySelector(sel);
  }

  // ----------------------------------------------------------------- events
  bindEvents() {
    this.$('#btnAssistantClose').addEventListener('click', () => this.toggle(false));
    this.$('#btnAssistantSettings').addEventListener('click', () => this.openSettings());
    this.$('#btnAssistantModel').addEventListener('click', () => this.openSettings());
    this.$('#btnAssistantNew').addEventListener('click', () => {
      if (!this.ai.history.length || confirm('Start a new conversation? The current one will be cleared.')) {
        this.ai.abortCurrentRequest();
        this.ai.clearHistory();
        this.renderHistory();
      }
    });

    this.$('#chkAssistantContext').addEventListener('change', (e) => {
      this.includeDocContext = e.target.checked;
      this.updateContextPill();
    });

    this.$('#assistantQuick').addEventListener('click', (e) => {
      const btn = e.target.closest('.assistant-quick-btn');
      if (!btn) return;
      const q = QUICK_PROMPTS[Number(btn.dataset.index)];
      if (q) this.sendPrompt(q.prompt, q.label);
    });

    const input = this.$('#assistantInput');
    const autosize = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    };
    input.addEventListener('input', autosize);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.$('#assistantCompose').requestSubmit();
      }
    });
    this.$('#assistantCompose').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || this.isBusy) return;
      input.value = '';
      autosize();
      this.sendPrompt(text);
    });
    this.$('#btnAssistantStop').addEventListener('click', () => this.ai.abortCurrentRequest());

    // Settings modal
    const close = () => this.settingsModal.classList.remove('is-active');
    this.s$('#btnAssistantSettingsClose').addEventListener('click', close);
    this.s$('#btnAssistantSettingsCancel').addEventListener('click', close);
    this.settingsModal.addEventListener('click', (e) => { if (e.target === this.settingsModal) close(); });
    this.s$('#btnAssistantSettingsSave').addEventListener('click', () => this.saveSettings());
    this.settingsModal.querySelectorAll('input[name="aiProvider"]').forEach((r) => {
      r.addEventListener('change', () => this.fillSettingsFor(r.value));
    });
    this.s$('#btnAiLoadModels').addEventListener('click', () => this.loadModelSuggestions());
  }

  // ------------------------------------------------------------------ state
  toggle(forceState = null) {
    this.isOpen = forceState !== null ? Boolean(forceState) : !this.isOpen;
    this.panel.classList.toggle('is-closed', !this.isOpen);
    document.body.classList.toggle('assistant-open', this.isOpen);
    ['btnAssistantToggle', 'mNavAssistant'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('is-active', this.isOpen);
    });
    if (this.isOpen) {
      this.updateContextPill();
      setTimeout(() => this.$('#assistantInput').focus(), 150);
    }
  }

  updateHeader() {
    const provider = this.ai.getProviderInfo();
    this.$('#btnAssistantModel').textContent = `${this.ai.getModelLabel()} · ${provider.name}`;
  }

  updateContextPill() {
    const label = this.$('#assistantContextText');
    if (!label) return;
    const doc = this.getDocContext ? this.getDocContext() : null;
    if (!this.includeDocContext) {
      label.textContent = 'Not using the document';
    } else if (doc && doc.selection) {
      label.textContent = `Using your selection in ${doc.fileName}`;
    } else if (doc && doc.content) {
      label.textContent = `Using ${doc.fileName}`;
    } else {
      label.textContent = 'No document open';
    }
  }

  setBusy(busy, hint) {
    this.isBusy = busy;
    this.$('#btnAssistantSend').hidden = busy;
    this.$('#btnAssistantStop').hidden = !busy;
    this.panel.classList.toggle('is-busy', busy);
    if (hint) this.$('#assistantHint').textContent = hint;
  }

  // ----------------------------------------------------------------- thread
  renderHistory() {
    const thread = this.$('#assistantThread');
    thread.innerHTML = '';
    if (!this.ai.history.length) {
      thread.innerHTML = `
        <div class="assistant-empty">
          <p>Ask a question about the open document, or tell the assistant what to change.</p>
          <p class="assistant-empty-sub">Suggested edits can be applied to the document after you review them.</p>
        </div>`;
      return;
    }
    this.ai.history.forEach((m) => this.appendMessage(m, false));
    this.scrollToBottom();
  }

  appendMessage(msg, scroll = true) {
    const thread = this.$('#assistantThread');
    thread.querySelector('.assistant-empty')?.remove();
    const el = document.createElement('div');
    el.className = `assistant-msg ${msg.role === 'user' ? 'from-user' : 'from-assistant'}`;
    if (msg.role === 'user') {
      el.innerHTML = `<div class="assistant-msg-body">${escapeHtml(msg.label || msg.content)}</div>`;
    } else {
      el.innerHTML = `
        ${msg.thinking && this.ai.showReasoning ? `<details class="assistant-reasoning"><summary>Reasoning</summary><div>${escapeHtml(msg.thinking)}</div></details>` : ''}
        <div class="assistant-msg-body markdown-body">${renderMarkdownToHtml(msg.content)}</div>
        <div class="assistant-msg-actions"></div>`;
      this.attachActions(el, msg.content);
    }
    thread.appendChild(el);
    if (scroll) this.scrollToBottom();
    return el;
  }

  extractMarkdownBlocks(text) {
    const blocks = [];
    const re = /```(?:markdown|md)[^\n]*\n([\s\S]*?)```/g;
    let m;
    while ((m = re.exec(text || '')) !== null) blocks.push(m[1].replace(/\n$/, ''));
    return blocks;
  }

  attachActions(el, text) {
    const blocks = this.extractMarkdownBlocks(text);
    const bar = el.querySelector('.assistant-msg-actions');
    if (!bar || blocks.length === 0) return;
    const proposal = blocks[0];
    bar.innerHTML = `
      <button class="btn-action btn-primary" data-act="review">Review changes</button>
      <button class="btn-action" data-act="apply">Replace document</button>
      <button class="btn-action" data-act="insert">Insert at cursor</button>`;
    bar.addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act;
      const doc = this.getDocContext ? this.getDocContext() : {};
      if (act === 'review') {
        this.diffViewer.show({ oldContent: doc.content || '', newContent: proposal, fileName: doc.fileName || 'Document' });
      } else if (act === 'apply') {
        if (confirm('Replace the whole document with this version? You can undo by not saving.')) {
          this.onApplyContent(proposal);
          this.showToast('Document replaced', 'success');
        }
      } else if (act === 'insert') {
        this.onInsertAtCursor(proposal);
        this.showToast('Inserted at cursor', 'success');
      }
    });
  }

  async sendPrompt(promptText, label = null) {
    if (this.isBusy) return;
    const doc = this.includeDocContext && this.getDocContext ? this.getDocContext() : null;

    this.appendMessage({ role: 'user', content: promptText, label });
    const reply = document.createElement('div');
    reply.className = 'assistant-msg from-assistant is-streaming';
    reply.innerHTML = `
      <div class="assistant-reasoning-slot"></div>
      <div class="assistant-msg-body markdown-body"><span class="assistant-typing" aria-label="Writing">Writing</span></div>
      <div class="assistant-msg-actions"></div>`;
    this.$('#assistantThread').appendChild(reply);
    this.scrollToBottom();
    this.setBusy(true, `Asking ${this.ai.getModelLabel()}`);

    const body = reply.querySelector('.assistant-msg-body');
    let frame = 0;
    const paint = (text) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        body.innerHTML = renderMarkdownToHtml(text);
        this.scrollToBottom(true);
      });
    };

    await this.ai.sendMessage({
      prompt: promptText,
      docContext: doc,
      onThinkingDelta: (_d, full) => {
        if (!this.ai.showReasoning) return;
        reply.querySelector('.assistant-reasoning-slot').innerHTML =
          `<details class="assistant-reasoning" open><summary>Reasoning</summary><div>${escapeHtml(full)}</div></details>`;
      },
      onDelta: (_d, full) => paint(full),
      onComplete: ({ text, stopped }) => {
        cancelAnimationFrame(frame);
        reply.classList.remove('is-streaming');
        body.innerHTML = text ? renderMarkdownToHtml(text) : '<p class="assistant-muted">Stopped.</p>';
        this.attachActions(reply, text);
        this.setBusy(false, stopped ? 'Stopped' : 'Enter to send, Shift+Enter for a new line');
        this.scrollToBottom();
      },
      onError: (err) => {
        cancelAnimationFrame(frame);
        reply.classList.remove('is-streaming');
        reply.classList.add('is-error');
        body.innerHTML = `<p>${escapeHtml(err.message)}</p><button class="btn-action" data-act="settings">Assistant settings</button>`;
        body.querySelector('[data-act="settings"]').addEventListener('click', () => this.openSettings());
        this.setBusy(false, 'Enter to send, Shift+Enter for a new line');
      }
    });
  }

  scrollToBottom(onlyIfNear = false) {
    const t = this.$('#assistantThread');
    if (!t) return;
    if (onlyIfNear && t.scrollHeight - t.scrollTop - t.clientHeight > 160) return;
    t.scrollTop = t.scrollHeight;
  }

  // --------------------------------------------------------------- settings
  openSettings() {
    const current = this.ai.getProvider();
    this.settingsModal.querySelectorAll('input[name="aiProvider"]').forEach((r) => { r.checked = r.value === current; });
    this.s$('#aiShowReasoning').checked = this.ai.showReasoning;
    this.fillSettingsFor(current);
    this.settingsModal.classList.add('is-active');
  }

  fillSettingsFor(providerId) {
    const info = AI_PROVIDERS[providerId];
    const cfg = this.ai.getConfig(providerId);
    this.s$('#fieldBaseUrl').hidden = providerId === 'free';
    this.s$('#aiBaseUrl').value = cfg.baseUrl || info.baseUrl;
    this.s$('#aiModel').value = cfg.model || '';
    this.s$('#aiApiKey').value = cfg.apiKey || '';
    this.s$('#fieldApiKey').hidden = providerId === 'ollama';
    this.s$('#aiKeyOptional').textContent = providerId === 'free' ? '(your free OpenRouter key)' : '(if your server needs one)';
    this.s$('#aiModelHelp').textContent = providerId === 'free'
      ? 'Get a key at openrouter.ai/keys. Free models may log what you send, so avoid private documents.'
      : providerId === 'ollama'
        ? 'Good choices: qwen3:8b (balanced), qwen3:4b (lighter), gemma3:4b. Run "ollama pull <name>" first.'
        : 'Use "Find models" to list what your server offers.';
    this.s$('#aiModelList').innerHTML = '';
    this.renderModelLinks(providerId, []);
  }

  /** Links to get an API key, and (after "Find models") a page for every model found. */
  renderModelLinks(providerId, models) {
    const box = this.s$('#aiLinks');
    if (!box) return;
    const base = (this.s$('#aiBaseUrl')?.value || '').toLowerCase();
    const keyLinks = [];
    if (providerId === 'free' || base.includes('openrouter')) keyLinks.push(['Get a free OpenRouter key', 'https://openrouter.ai/keys']);
    if (providerId === 'custom') {
      if (base.includes('groq')) keyLinks.push(['Get a Groq key', 'https://console.groq.com/keys']);
      if (base.includes('openai.com')) keyLinks.push(['Get an OpenAI key', 'https://platform.openai.com/api-keys']);
      if (!keyLinks.length) {
        keyLinks.push(['OpenRouter keys', 'https://openrouter.ai/keys'], ['Groq keys', 'https://console.groq.com/keys'], ['Together AI keys', 'https://api.together.ai/settings/api-keys']);
      }
    }
    if (providerId === 'ollama') keyLinks.push(['Browse Ollama models', 'https://ollama.com/library']);

    const modelPage = (id) => {
      if (providerId === 'free' || base.includes('openrouter')) return `https://openrouter.ai/${id}`;
      if (providerId === 'ollama') return `https://ollama.com/library/${id.split(':')[0]}`;
      if (base.includes('groq')) return 'https://console.groq.com/docs/models';
      return '';
    };

    const a = (text, url) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)} &#8599;</a>`;
    let html = keyLinks.length ? `<div class="ai-links-keys">${keyLinks.map(([t, u]) => a(t, u)).join(' &nbsp;|&nbsp; ')}</div>` : '';
    if (models.length) {
      html += `<div class="ai-links-models">${models.map((m) => {
        const page = modelPage(m.id);
        return `<div class="ai-model-row"><button type="button" class="ai-model-pick" data-model="${escapeHtml(m.id)}" title="Use this model">${escapeHtml(m.id)}</button>${page ? a('Model page', page) : ''}</div>`;
      }).join('')}</div>`;
    }
    box.innerHTML = html;
    box.querySelectorAll('.ai-model-pick').forEach((b) => b.addEventListener('click', () => {
      this.s$('#aiModel').value = b.dataset.model;
    }));
  }

  async loadModelSuggestions() {
    const providerId = this.settingsModal.querySelector('input[name="aiProvider"]:checked')?.value || 'free';
    const btn = this.s$('#btnAiLoadModels');
    btn.disabled = true;
    btn.textContent = 'Looking...';
    const models = await this.ai.listModels(providerId, {
      baseUrl: this.s$('#aiBaseUrl').value.trim() || AI_PROVIDERS[providerId].baseUrl,
      apiKey: this.s$('#aiApiKey').value.trim()
    });
    btn.disabled = false;
    btn.textContent = 'Find models';
    this.s$('#aiModelList').innerHTML = models.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join('');
    if (models.length === 0) {
      this.s$('#aiModelHelp').textContent = providerId === 'ollama'
        ? 'No models found. Is Ollama running? Install one with: ollama pull qwen3:8b'
        : 'No models found at that address.';
    } else {
      this.s$('#aiModelHelp').textContent = `Found ${models.length} model${models.length === 1 ? '' : 's'}: ${models.slice(0, 6).map((m) => m.id).join(', ')}${models.length > 6 ? ', …' : ''}`;
      if (!this.s$('#aiModel').value) this.s$('#aiModel').value = models[0].id;
    }
    this.renderModelLinks(providerId, models);
  }

  saveSettings() {
    const provider = this.settingsModal.querySelector('input[name="aiProvider"]:checked')?.value || 'free';
    this.ai.updateSettings({
      provider,
      baseUrl: provider === 'free' ? AI_PROVIDERS.free.baseUrl : this.s$('#aiBaseUrl').value,
      model: this.s$('#aiModel').value,
      apiKey: provider === 'ollama' ? '' : this.s$('#aiApiKey').value,
      showReasoning: this.s$('#aiShowReasoning').checked
    });
    this.updateHeader();
    this.settingsModal.classList.remove('is-active');
    this.showToast('Assistant settings saved', 'success');
  }
}
