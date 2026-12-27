/**
 * Writing assistant service for Marko.
 *
 * Talks to OpenAI-compatible chat endpoints:
 *  - "free":   OpenRouter free models with the user's own free key. Default: the openrouter/free router.
 *  - "ollama": Ollama running on the user's own computer (offline, private). e.g. qwen3:8b
 *  - "custom": any OpenAI-compatible server (LM Studio, llama.cpp, OpenRouter, Groq...) with the
 *              user's own key.
 * No developer API key is shipped with the app.
 */

export const AI_PROVIDERS = {
  free: {
    id: 'free',
    name: 'Free online (OpenRouter)',
    description: 'Free models through OpenRouter. Needs your own free key from openrouter.ai/keys (no card). About 50 questions a day.',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    needsKey: true
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama on this computer',
    description: 'Private and offline. Install Ollama from ollama.com, then run: ollama pull qwen3:8b',
    baseUrl: 'http://localhost:11434',
    defaultModel: 'qwen3:8b',
    needsKey: false
  },
  custom: {
    id: 'custom',
    name: 'Other server',
    description: 'Any OpenAI-compatible server, such as LM Studio, llama.cpp, OpenRouter or Groq. Uses your own key.',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: '',
    needsKey: true
  }
};

const FREE_DEFAULT = { id: 'openrouter/free', label: 'Automatic free model' };

// Free models: keep requests small so the smaller ones can handle them
const FREE_CONTEXT_CHAR_LIMIT = 24000;
const LOCAL_CONTEXT_CHAR_LIMIT = 120000;

const STORAGE = {
  provider: 'marko_ai_provider',
  settings: 'marko_ai_settings',
  history: 'marko_ai_chat_history'
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export class AIService {
  constructor() {
    // Remove data left behind by the old Claude integration (including any stored key)
    try {
      ['marko_claude_api_key', 'marko_claude_model', 'marko_claude_thinking', 'marko_claude_thinking_budget',
        'marko_claude_demo_mode', 'marko_claude_chat_history'].forEach((k) => localStorage.removeItem(k));
    } catch {}

    const savedProvider = (() => {
      try { return localStorage.getItem(STORAGE.provider); } catch { return null; }
    })();
    this.provider = AI_PROVIDERS[savedProvider] ? savedProvider : 'free';
    this.settings = readJson(STORAGE.settings, {});
    for (const id of Object.keys(AI_PROVIDERS)) {
      const p = AI_PROVIDERS[id];
      this.settings[id] = {
        baseUrl: p.baseUrl,
        model: p.defaultModel,
        apiKey: '',
        ...(this.settings[id] || {})
      };
    }
    // The free option always points at OpenRouter; drop values saved for the earlier free service
    this.settings.free.baseUrl = AI_PROVIDERS.free.baseUrl;
    if (!/(:free|^openrouter\/free)$/.test(this.settings.free.model)) this.settings.free.model = AI_PROVIDERS.free.defaultModel;
    this.showReasoning = Boolean(this.settings.showReasoning);
    this.history = readJson(STORAGE.history, []);
    if (!Array.isArray(this.history)) this.history = [];
    this.activeController = null;
  }

  // ---------------------------------------------------------------- settings
  getProvider() { return this.provider; }

  getProviderInfo(id = this.provider) { return AI_PROVIDERS[id]; }

  getConfig(id = this.provider) { return { ...this.settings[id] }; }

  getModelLabel() {
    const cfg = this.settings[this.provider];
    if (this.provider === 'free' && cfg.model === FREE_DEFAULT.id) return FREE_DEFAULT.label;
    return cfg.model || 'No model chosen';
  }

  updateSettings({ provider, baseUrl, model, apiKey, showReasoning }) {
    if (provider && AI_PROVIDERS[provider]) this.provider = provider;
    const cfg = this.settings[this.provider];
    if (typeof baseUrl === 'string' && baseUrl.trim()) cfg.baseUrl = baseUrl.trim().replace(/\/+$/, '');
    if (typeof model === 'string') cfg.model = model.trim() || AI_PROVIDERS[this.provider].defaultModel;
    if (typeof apiKey === 'string') cfg.apiKey = apiKey.trim();
    if (typeof showReasoning === 'boolean') {
      this.showReasoning = showReasoning;
      this.settings.showReasoning = showReasoning;
    }
    try { localStorage.setItem(STORAGE.provider, this.provider); } catch {}
    writeJson(STORAGE.settings, this.settings);
  }

  /**
   * Models the user can pick for a provider. Never throws.
   */
  async listModels(id = this.provider, override = {}) {
    const cfg = { ...this.settings[id], ...override };
    try {
      if (id === 'free') {
        const data = await (await fetch(`${AI_PROVIDERS.free.baseUrl}/models`, { signal: AbortSignal.timeout(10000) })).json();
        const list = (data.data || [])
          .filter((m) => m.id.endsWith(':free'))
          .map((m) => ({ id: m.id, label: m.name || m.id }));
        return [FREE_DEFAULT, ...list];
      }
      if (id === 'ollama') {
        const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/api/tags`, { signal: AbortSignal.timeout(5000) });
        const data = await res.json();
        return (data.models || []).map((m) => ({ id: m.name, label: m.name }));
      }
      const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/models`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {},
        signal: AbortSignal.timeout(8000)
      });
      const data = await res.json();
      return (data.data || []).map((m) => ({ id: m.id, label: m.id }));
    } catch {
      return id === 'free' ? [FREE_DEFAULT] : [];
    }
  }

  // ----------------------------------------------------------------- history
  saveHistory() {
    writeJson(STORAGE.history, this.history.slice(-60));
  }

  clearHistory() {
    this.history = [];
    try { localStorage.removeItem(STORAGE.history); } catch {}
  }

  abortCurrentRequest() {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  // ------------------------------------------------------------------ prompt
  buildSystemPrompt(docContext) {
    let prompt = `You are the writing assistant inside Marko, a Markdown reader and editor.
Help the user read, edit, restructure and improve Markdown documents.

Rules:
- Write clean GitHub Flavored Markdown.
- Diagrams use Mermaid in \`\`\`mermaid fences. Math uses $inline$ or $$block$$ KaTeX.
- Callouts use GitHub alerts: > [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION].
- When you propose changes to the document, put the proposed Markdown in a single \`\`\`markdown block,
  so the user can apply it, insert it, or review the differences. For a full rewrite, include the whole document.
- Keep explanations short. Reply in the language the user writes in.`;

    if (docContext && docContext.content) {
      const limit = this.provider === 'free' ? FREE_CONTEXT_CHAR_LIMIT : LOCAL_CONTEXT_CHAR_LIMIT;
      let content = docContext.content;
      let note = '';
      if (content.length > limit) {
        content = content.slice(0, limit);
        note = `\n(Document truncated to the first ${limit} characters.)`;
      }
      prompt += `\n\nOpen document: ${docContext.fileName || 'Untitled.md'}\n<document>\n${content}\n</document>${note}`;
      if (docContext.selection) {
        prompt += `\n\nThe user selected this part of the document:\n<selection>\n${docContext.selection.slice(0, 8000)}\n</selection>`;
      }
    }
    return prompt;
  }

  endpointFor(cfg) {
    const base = (cfg.baseUrl || '').replace(/\/+$/, '');
    if (this.provider === 'ollama') return `${base}/v1/chat/completions`;
    return /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
  }

  friendlyError(status, body) {
    const detail = (body && (body.error?.message || body.error || body.message)) || '';
    const provider = this.provider;
    if (status === 429) {
      return provider === 'free'
        ? 'The free limit is reached (20 a minute, about 50 a day) or this model is busy. Wait a little and send again.'
        : 'Too many requests. Wait a moment and try again.';
    }
    if (status === 402 && provider === 'free') {
      return 'OpenRouter refused the request because of the account balance. Check your account on openrouter.ai.';
    }
    if (status === 401 || status === 403) {
      return provider === 'free' || provider === 'custom'
        ? 'The server rejected your key. Check it in Assistant settings.'
        : 'The service refused the request. Try again later or pick another option in Assistant settings.';
    }
    if (status === 404 && provider === 'free') {
      return `This free model is not available right now. Pick another in Assistant settings, or check the privacy settings on openrouter.ai.${detail ? ` (${detail})` : ''}`;
    }
    if (status === 404 && provider === 'ollama') {
      return `Ollama doesn't have the model "${this.settings.ollama.model}". Run: ollama pull ${this.settings.ollama.model}`;
    }
    if (status === 0) {
      if (provider === 'ollama') return 'Can\'t reach Ollama. Make sure the Ollama app is running on this computer.';
      if (provider === 'custom') return 'Can\'t reach the server. Check the address in Assistant settings.';
      return 'You seem to be offline. Check your internet connection and try again.';
    }
    return `The assistant returned an error (${status})${detail ? `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}.`;
  }

  /**
   * Send a prompt with conversation memory and streaming.
   */
  async sendMessage({
    prompt,
    docContext = null,
    onStart = () => {},
    onDelta = () => {},
    onThinkingDelta = () => {},
    onComplete = () => {},
    onError = () => {}
  }) {
    this.abortCurrentRequest();
    const controller = new AbortController();
    this.activeController = controller;

    const cfg = this.settings[this.provider];
    if (this.provider === 'custom' && !cfg.model) {
      onError(new Error('Choose a model for your server in Assistant settings.'));
      return;
    }
    if (this.provider === 'free' && !cfg.apiKey) {
      onError(new Error('Add your free OpenRouter key in Assistant settings. Create one at openrouter.ai/keys, no card needed.'));
      return;
    }

    this.history.push({ id: `msg-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() });
    this.saveHistory();
    onStart();

    const messages = [{ role: 'system', content: this.buildSystemPrompt(docContext) }];
    const past = this.history
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));
    while (past.length && past[0].role !== 'user') past.shift();
    messages.push(...past);

    const body = { model: cfg.model, messages, stream: true };

    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    if (this.provider === 'free') headers['X-Title'] = 'Marko';

    let fullText = '';
    let fullThinking = '';
    const assistantId = `msg-${Date.now() + 1}`;

    try {
      const timeout = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), 180000);
      let response;
      try {
        response = await fetch(this.endpointFor(cfg), {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal
        });
      } catch (err) {
        clearTimeout(timeout);
        if (err && err.name === 'TimeoutError') throw new Error('The assistant took too long to answer. Try again.');
        if (err && err.name === 'AbortError') throw err;
        throw new Error(this.friendlyError(0));
      }

      if (!response.ok) {
        clearTimeout(timeout);
        let errBody = null;
        try { errBody = await response.json(); } catch {}
        throw new Error(this.friendlyError(response.status, errBody));
      }

      const contentType = response.headers.get('content-type') || '';
      if (!response.body || !contentType.includes('text/event-stream')) {
        // Server ignored stream:true -> plain JSON reply
        const data = await response.json();
        const msg = data.choices?.[0]?.message || {};
        fullThinking = msg.reasoning_content || msg.reasoning || '';
        fullText = msg.content || '';
        if (fullThinking) onThinkingDelta(fullThinking, fullThinking);
        onDelta(fullText, fullText);
      } else {
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let done = false;
        while (!done) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') { done = true; break; }
            let json;
            try { json = JSON.parse(payload); } catch { continue; }
            if (json.error) throw new Error(`The assistant stopped with an error: ${json.error.message || 'unknown'}`);
            const delta = json.choices?.[0]?.delta || {};
            const reasoning = delta.reasoning_content || delta.reasoning || '';
            if (reasoning) {
              fullThinking += reasoning;
              onThinkingDelta(reasoning, fullThinking);
            }
            if (delta.content) {
              fullText += delta.content;
              onDelta(delta.content, fullText);
            }
          }
        }
      }
      clearTimeout(timeout);

      // Some open models wrap their reasoning in <think> tags inside the text
      const thinkMatch = fullText.match(/^\s*<think>([\s\S]*?)<\/think>\s*/);
      if (thinkMatch) {
        fullThinking = (fullThinking + thinkMatch[1]).trim();
        fullText = fullText.slice(thinkMatch[0].length);
        onDelta('', fullText);
      }

      if (!fullText.trim()) throw new Error('The assistant sent an empty reply. Try again.');

      this.history.push({
        id: assistantId,
        role: 'assistant',
        content: fullText,
        thinking: fullThinking,
        model: cfg.model,
        timestamp: Date.now()
      });
      this.saveHistory();
      onComplete({ id: assistantId, text: fullText, thinking: fullThinking });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (fullText.trim()) {
          this.history.push({ id: assistantId, role: 'assistant', content: fullText, timestamp: Date.now() });
          this.saveHistory();
        }
        onComplete({ id: assistantId, text: fullText, thinking: fullThinking, stopped: true });
      } else {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      if (this.activeController === controller) this.activeController = null;
    }
  }
}
