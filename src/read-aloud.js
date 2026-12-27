/**
 * Read Aloud for Marko - everything runs on the device, nothing is sent to the cloud.
 * Engine 1: system voices (Web Speech API) - the voices installed on Windows / macOS / Android / iOS.
 * Engine 2: downloadable neural voices (Piper, open source) - download once inside Marko, then offline.
 */
import { listCatalog, storedVoices, downloadVoice, removeVoice, speakToBlob, formatSize, HD_VOICES, kokoroReady, downloadKokoro, removeKokoro } from './neural-voices.js';

const LS = { voice: 'marko_tts_voice', rate: 'marko_tts_rate' };
const NEURAL = 'piper:';

function cleanText(raw) {
  return String(raw || '')
    .replace(/\r/g, '')
    .replace(/```[\s\S]*?```/g, ' code block. ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`~>|]/g, '')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n\n')
    .trim();
}

function splitChunks(text, max = 220) {
  const out = [];
  text.split(/\n{1,}/).forEach((para) => {
    const sentences = para.match(/[^.!?।]+[.!?।]*\s*/g) || [para];
    let buf = '';
    sentences.forEach((s) => {
      if ((buf + s).length > max && buf) { out.push(buf.trim()); buf = ''; }
      if (s.length > max) {
        s.match(new RegExp(`.{1,${max}}(\\s|$)`, 'g'))?.forEach((p) => out.push(p.trim()));
      } else { buf += s; }
    });
    if (buf.trim()) out.push(buf.trim());
  });
  return out.filter(Boolean);
}

export class ReadAloud {
  constructor(app) {
    this.app = app;
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    this.neuralIds = [];
    this.chunks = [];
    this.index = 0;
    this.state = 'idle'; // idle | playing | paused
    this.token = 0;
    this.audio = null;
    this.prefetch = null;
    this.rate = parseFloat(localStorage.getItem(LS.rate)) || 1;
    this.voiceURI = localStorage.getItem(LS.voice) || '';
    this.build();
    if (this.synth) this.synth.addEventListener?.('voiceschanged', () => this.refreshVoices());
    this.refreshVoices();
    window.addEventListener('beforeunload', () => this.stop());
  }

  async refreshVoices() {
    this.voices = this.synth ? (this.synth.getVoices() || []).slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)) : [];
    this.neuralIds = await storedVoices();
    const sel = this.el.voice;
    sel.innerHTML = '';
    if (kokoroReady()) {
      const g = document.createElement('optgroup');
      g.label = 'HD voices (offline)';
      HD_VOICES.forEach((v) => {
        const o = document.createElement('option');
        o.value = v.id;
        o.textContent = `${v.name} - ${v.lang}, ${v.gender}`;
        g.appendChild(o);
      });
      sel.appendChild(g);
    }
    if (this.neuralIds.length) {
      const g = document.createElement('optgroup');
      g.label = 'Downloaded voices (offline)';
      this.neuralIds.forEach((id) => {
        const o = document.createElement('option');
        o.value = NEURAL + id;
        o.textContent = id.replace(/[-_]/g, ' ');
        g.appendChild(o);
      });
      sel.appendChild(g);
    }
    if (this.voices.length) {
      const g = document.createElement('optgroup');
      g.label = 'This device';
      this.voices.forEach((v) => {
        const o = document.createElement('option');
        o.value = v.voiceURI;
        o.textContent = `${v.name} (${v.lang})${v.localService ? '' : ' - online'}`;
        g.appendChild(o);
      });
      sel.appendChild(g);
    }
    if (!sel.options.length) {
      const o = document.createElement('option');
      o.textContent = 'No voices yet. Use "Download voices".';
      sel.appendChild(o);
    }
    const ok = Array.from(sel.options).some((o) => o.value === this.voiceURI);
    if (ok) sel.value = this.voiceURI; else this.voiceURI = sel.value || '';
    this.el.play.disabled = !(sel.options.length && sel.options[0].value);
  }

  build() {
    const panel = document.createElement('div');
    panel.id = 'readAloudPanel';
    panel.className = 'read-aloud-panel';
    panel.hidden = true;
    panel.innerHTML = `
      <div class="ra-head"><strong>Read aloud</strong><button class="ra-x" aria-label="Close" title="Close">&times;</button></div>
      <div class="ra-row">
        <button class="btn-action btn-primary ra-play">Play</button>
        <button class="btn-action btn-text ra-stop">Stop</button>
      </div>
      <label class="ra-label">Voice<select class="ra-voice"></select></label>
      <label class="ra-label">Speed <span class="ra-rate-val"></span><input class="ra-rate" type="range" min="0.5" max="2" step="0.1"></label>
      <div class="ra-status" aria-live="polite"></div>
      <div class="ra-export">
        <select class="ra-fmt" aria-label="Audio format"><option value="mp3">MP3</option><option value="wav">WAV</option></select>
        <button class="btn-action ra-save">Save as audio</button>
      </div>
      <div class="ra-actions">
        <button class="btn-action btn-text ra-dl">Download voices</button>
        <button class="btn-action btn-text ra-more">System voices</button>
      </div>
      <div class="ra-manager" hidden>
        <div class="ra-hd"></div>
        <label class="ra-label">Language<select class="ra-lang"></select></label>
        <div class="ra-list"></div>
      </div>
      <p class="ra-note">Runs on this device. Nothing is sent online. Voices are downloaded once.</p>`;
    document.body.appendChild(panel);
    const q = (s) => panel.querySelector(s);
    this.el = {
      panel, play: q('.ra-play'), stop: q('.ra-stop'), voice: q('.ra-voice'), rate: q('.ra-rate'), rateVal: q('.ra-rate-val'),
      more: q('.ra-more'), dl: q('.ra-dl'), manager: q('.ra-manager'), lang: q('.ra-lang'), list: q('.ra-list'), status: q('.ra-status')
    };
    this.el.save = q('.ra-save');
    this.el.fmt = q('.ra-fmt');
    this.el.save.addEventListener('click', () => this.exportAudio());
    this.el.rate.value = String(this.rate);
    this.el.rateVal.textContent = `${this.rate.toFixed(1)}x`;
    q('.ra-x').addEventListener('click', () => this.toggle(false));
    this.el.play.addEventListener('click', () => this.playPause());
    this.el.stop.addEventListener('click', () => this.stop());
    this.el.voice.addEventListener('change', () => {
      this.voiceURI = this.el.voice.value;
      localStorage.setItem(LS.voice, this.voiceURI);
      if (this.state !== 'idle') this.restartFromCurrent();
    });
    this.el.rate.addEventListener('input', () => {
      this.rate = parseFloat(this.el.rate.value) || 1;
      this.el.rateVal.textContent = `${this.rate.toFixed(1)}x`;
      localStorage.setItem(LS.rate, String(this.rate));
      if (this.audio) this.audio.playbackRate = this.rate;
    });
    this.el.rate.addEventListener('change', () => { if (this.state === 'playing' && !this.isNeural()) this.restartFromCurrent(); });
    this.el.more.addEventListener('click', () => this.getMoreVoices());
    this.el.dl.addEventListener('click', () => this.toggleManager());
    this.el.lang.addEventListener('change', () => this.renderList());
    this.el.hd = q('.ra-hd');

    const btn = document.getElementById('btnReadAloud');
    if (btn) btn.addEventListener('click', () => this.toggle());
  }

  isNeural() { return this.voiceURI.startsWith(NEURAL) || this.voiceURI.startsWith('kokoro:'); }
  neuralId() { return this.voiceURI.startsWith(NEURAL) ? this.voiceURI.slice(NEURAL.length) : this.voiceURI; }
  setStatus(t) { this.el.status.textContent = t || ''; }

  toggle(force) {
    const show = typeof force === 'boolean' ? force : this.el.panel.hidden;
    this.el.panel.hidden = !show;
    if (show) this.refreshVoices();
  }

  /* ------------------------------ voice manager ------------------------------ */
  async toggleManager() {
    const m = this.el.manager;
    m.hidden = !m.hidden;
    if (m.hidden) return;
    this.renderHd();
    if (!this.catalog) {
      this.el.list.textContent = 'Loading voice list...';
      try {
        this.catalog = await listCatalog();
      } catch {
        this.el.list.textContent = 'Could not load the voice list. Connect to the internet once to see it.';
        return;
      }
      const langs = Array.from(new Map(this.catalog.map((v) => [v.lang, v])).values());
      this.el.lang.innerHTML = '';
      langs.forEach((v) => {
        const o = document.createElement('option');
        o.value = v.lang;
        o.textContent = `${v.langName}${v.native && v.native !== v.langName ? ` - ${v.native}` : ''} (${v.lang})`;
        this.el.lang.appendChild(o);
      });
      const pref = (navigator.language || 'en-US').replace('-', '_');
      const opts = Array.from(this.el.lang.options);
      const hit = opts.find((o) => o.value === pref) || opts.find((o) => o.value.startsWith(pref.slice(0, 2))) || opts.find((o) => o.value === 'en_US');
      if (hit) this.el.lang.value = hit.value;
    }
    this.renderList();
  }

  renderHd() {
    const box = this.el.hd;
    const ready = kokoroReady();
    box.innerHTML = '<div class="ra-vname"><b>HD voices (recommended)</b><small>Natural, expressive voices in English (US and UK) and Hindi. One download of about 120 MB, then works offline.</small></div><div class="ra-vbtns"></div>';
    const btns = box.querySelector('.ra-vbtns');
    const act = document.createElement('button');
    act.className = 'btn-action btn-text';
    act.textContent = ready ? 'Remove' : 'Download HD voices';
    act.addEventListener('click', async () => {
      act.disabled = true;
      try {
        if (ready) {
          await removeKokoro();
          if (this.voiceURI.startsWith('kokoro:')) { this.stop(); this.voiceURI = ''; }
        } else {
          this.setStatus('Downloading HD voices (about 120 MB). This can take a few minutes...');
          await downloadKokoro((p, voices) => {
            act.textContent = voices ? `Voices ${Math.round(voices * 100)}%` : `${Math.round(p * 100)}%`;
          });
          this.voiceURI = 'kokoro:af_heart';
          localStorage.setItem(LS.voice, this.voiceURI);
          this.setStatus('HD voices ready.');
        }
      } catch (e) {
        this.setStatus('HD download failed. Check your internet connection and try again.');
      }
      await this.refreshVoices();
      this.renderHd();
    });
    btns.appendChild(act);
  }

  renderList() {
    this.renderHd();
    const list = this.el.list;
    list.innerHTML = '';
    const rows = (this.catalog || []).filter((v) => v.lang === this.el.lang.value);
    rows.forEach((v) => {
      const have = this.neuralIds.includes(v.id);
      const row = document.createElement('div');
      row.className = 'ra-voice-row';
      row.innerHTML = '<div class="ra-vname"><b></b><small></small></div><div class="ra-vbtns"></div>';
      row.querySelector('b').textContent = v.name.replace(/_/g, ' ');
      row.querySelector('small').textContent = `${v.quality} quality - ${formatSize(v.size)}`;
      const btns = row.querySelector('.ra-vbtns');
      const act = document.createElement('button');
      act.className = 'btn-action btn-text';
      act.textContent = have ? 'Remove' : 'Download';
      act.addEventListener('click', async () => {
        act.disabled = true;
        try {
          if (have) {
            await removeVoice(v.id);
            if (this.voiceURI === NEURAL + v.id) { this.stop(); this.voiceURI = ''; }
          } else {
            act.textContent = 'Downloading...';
            this.setStatus(`Downloading ${v.name.replace(/_/g, ' ')} (${formatSize(v.size)})...`);
            await downloadVoice(v.id, (p) => { act.textContent = `${Math.round(p * 100)}%`; });
            this.setStatus('Voice downloaded.');
          }
        } catch (e) {
          this.setStatus('Download failed. Check your internet connection and try again.');
        }
        await this.refreshVoices();
        this.renderList();
      });
      btns.appendChild(act);
      if (have) {
        const use = document.createElement('button');
        use.className = 'btn-action btn-primary';
        use.textContent = 'Use';
        use.addEventListener('click', () => {
          this.voiceURI = NEURAL + v.id;
          localStorage.setItem(LS.voice, this.voiceURI);
          this.el.voice.value = this.voiceURI;
          this.setStatus(`Voice selected: ${v.name.replace(/_/g, ' ')}`);
        });
        btns.prepend(use);
      }
      list.appendChild(row);
    });
    if (!rows.length) list.textContent = 'No voices for this language.';
  }

  /* -------------------------------- playback -------------------------------- */
  documentText() {
    const app = this.app;
    const sel = app.getSelectedText ? app.getSelectedText() : '';
    if (sel && sel.trim().length > 1) return cleanText(sel);
    if (['markdown', 'text', 'docx'].includes(app.kind)) {
      const prose = document.getElementById('viewerProse');
      const rendered = prose ? prose.innerText : '';
      return cleanText(rendered && rendered.trim() ? rendered : app.currentContent);
    }
    return cleanText(app.docTextForAI || '');
  }

  playPause() {
    if (this.state === 'playing') {
      if (this.isNeural() && this.audio) this.audio.pause(); else this.synth?.pause();
      this.state = 'paused'; this.ui(); return;
    }
    if (this.state === 'paused') {
      if (this.isNeural() && this.audio) this.audio.play(); else this.synth?.resume();
      this.state = 'playing'; this.ui(); return;
    }
    const text = this.documentText();
    if (!text) { this.app.showToast?.('Nothing to read in this document.', 'info'); return; }
    this.chunks = splitChunks(text);
    this.index = 0;
    this.state = 'playing';
    this.speakCurrent();
    this.ui();
  }

  speakCurrent() {
    if (this.index >= this.chunks.length) { this.stop(); return; }
    if (this.isNeural()) { this.speakNeural(); return; }
    if (!this.synth) return;
    const u = new SpeechSynthesisUtterance(this.chunks[this.index]);
    const v = this.voices.find((x) => x.voiceURI === this.voiceURI);
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = this.rate;
    const mine = ++this.token;
    u.onend = () => { if (mine === this.token && this.state === 'playing') { this.index += 1; this.speakCurrent(); } };
    u.onerror = (e) => { if (mine === this.token && e.error !== 'canceled' && e.error !== 'interrupted') this.stop(); };
    this.synth.speak(u);
  }

  synthChunk(i) {
    const id = this.neuralId();
    return speakToBlob(id, this.chunks[i]).then((b) => URL.createObjectURL(b));
  }

  async speakNeural() {
    const mine = ++this.token;
    const i = this.index;
    try {
      this.setStatus('Preparing voice...');
      const pf = this.prefetch && this.prefetch.i === i && this.prefetch.voice === this.voiceURI ? this.prefetch.p : null;
      const url = (pf && await pf) || await this.synthChunk(i);
      this.prefetch = null;
      if (mine !== this.token || this.state === 'idle') { URL.revokeObjectURL(url); return; }
      this.setStatus('');
      const a = new Audio(url);
      a.playbackRate = this.rate;
      this.audio = a;
      if (i + 1 < this.chunks.length) {
        this.prefetch = { i: i + 1, voice: this.voiceURI, p: this.synthChunk(i + 1).catch(() => null) };
      }
      a.onended = () => {
        URL.revokeObjectURL(url);
        if (mine === this.token && this.state !== 'idle') { this.index += 1; this.speakCurrent(); }
      };
      a.onerror = () => { if (mine === this.token) { this.setStatus('Could not play this voice.'); this.stop(); } };
      if (this.state === 'playing') await a.play();
    } catch (e) {
      if (mine === this.token) { this.setStatus('This voice could not start. Try another voice.'); this.stop(); }
    }
  }

  restartFromCurrent() {
    this.token += 1;
    this.synth?.cancel();
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.prefetch = null;
    this.state = 'playing';
    this.speakCurrent();
    this.ui();
  }

  stop() {
    this.token += 1;
    this.synth?.cancel();
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.prefetch = null;
    this.state = 'idle';
    this.chunks = [];
    this.index = 0;
    if (this.el) this.ui();
  }

  ui() {
    this.el.play.textContent = this.state === 'playing' ? 'Pause' : this.state === 'paused' ? 'Resume' : 'Play';
  }

  /** Turn the document (or selection) into an MP3 / WAV file with the chosen downloaded voice. */
  async exportAudio() {
    if (this.exporting) { this.exportCancel = true; return; }
    if (!this.isNeural()) {
      this.setStatus('To save audio, pick a downloaded voice (use "Download voices").');
      return;
    }
    const text = this.documentText();
    if (!text) { this.setStatus('Nothing to convert in this document.'); return; }
    const id = this.neuralId();
    const chunks = splitChunks(text);
    const fmt = this.el.fmt.value;
    this.stop();
    this.exporting = true; this.exportCancel = false;
    this.el.save.textContent = 'Cancel';
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const parts = []; let sr = 22050;
      for (let i = 0; i < chunks.length; i++) {
        if (this.exportCancel) throw new Error('cancel');
        this.setStatus(`Converting ${i + 1} of ${chunks.length}...`);
        const blob = await speakToBlob(id, chunks[i]);
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        sr = buf.sampleRate;
        parts.push(buf.getChannelData(0).slice());
        parts.push(new Float32Array(Math.round(sr * 0.18)));
      }
      ctx.close?.();
      const total = parts.reduce((n, p) => n + p.length, 0);
      const pcm = new Int16Array(total);
      let o = 0;
      parts.forEach((p) => { for (let i = 0; i < p.length; i++) { const v = Math.max(-1, Math.min(1, p[i])); pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff; } });
      let out;
      if (fmt === 'mp3') {
        this.setStatus('Making MP3...');
        const { Mp3Encoder } = await import('@breezystack/lamejs');
        const enc = new Mp3Encoder(1, sr, 128);
        const data = [];
        for (let i = 0; i < pcm.length; i += 1152) {
          const b = enc.encodeBuffer(pcm.subarray(i, i + 1152));
          if (b.length) data.push(new Uint8Array(b));
        }
        const end = enc.flush();
        if (end.length) data.push(new Uint8Array(end));
        out = new Blob(data, { type: 'audio/mpeg' });
      } else {
        const wav = new ArrayBuffer(44 + pcm.length * 2);
        const dv = new DataView(wav);
        const w = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
        w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
        dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
        dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
        w(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
        new Int16Array(wav, 44).set(pcm);
        out = new Blob([wav], { type: 'audio/wav' });
      }
      const name = String(this.app.currentFileName || this.app.fileName || 'marko-audio').replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim() || 'marko-audio';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(out);
      a.download = `${name}.${fmt}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      this.setStatus(`Saved ${name}.${fmt}`);
    } catch (e) {
      this.setStatus(e.message === 'cancel' ? 'Cancelled.' : 'Could not make the audio file. Try another voice.');
    } finally {
      this.exporting = false;
      this.el.save.textContent = 'Save as audio';
    }
  }

  getMoreVoices() {
    const ua = navigator.userAgent || '';
    try {
      if (window.electronAPI?.openSpeechSettings && /Windows/i.test(ua)) {
        window.electronAPI.openSpeechSettings();
        return;
      }
    } catch { /* ignore */ }
    this.app.showToast?.('Add system voices in your device settings: Speech (Windows) or Text-to-speech (Android).', 'info');
  }
}
