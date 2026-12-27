/**
 * Read Aloud for Marko - everything runs on the device, nothing is sent to the cloud.
 *  - HD voices (Kokoro, open source): natural voices, run on CPU workers and/or the GPU. Recommended on computers.
 *  - Light voices (Piper, open source): small voices that also work on phones.
 *  - System voices: the voices already installed on the device.
 * The same voices can turn a document into an MP3 / WAV file ("Save as audio").
 */
import {
  listCatalog, storedVoices, downloadVoice, removeVoice, speakToBlob, formatSize, isMobileDevice,
  HD_VOICES, kokoroReady, downloadKokoro, removeKokoro, hdSettings, setHdSettings, hdLaneCount, hdNotes,
  gpuAvailable, gpuName, prepareHd, maxCpuLanes, cpuCores
} from './neural-voices.js';

const LS = { voice: 'marko_tts_voice', rate: 'marko_tts_rate' };
const PIPER = 'piper:';
const HD = 'kokoro:';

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
    const sentences = para.match(/[^.!?\u0964]+[.!?\u0964]*\s*/g) || [para];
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

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class ReadAloud {
  constructor(app) {
    this.app = app;
    this.mobile = isMobileDevice();
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    this.neuralIds = [];
    this.chunks = [];
    this.index = 0;
    this.state = 'idle'; // idle | playing | paused
    this.token = 0;
    this.audio = null;
    this.pre = new Map();
    this.rate = parseFloat(localStorage.getItem(LS.rate)) || 1;
    this.voiceURI = localStorage.getItem(LS.voice) || '';
    this.build();
    if (this.synth) this.synth.addEventListener?.('voiceschanged', () => this.refreshVoices());
    this.refreshVoices();
    window.addEventListener('beforeunload', () => this.stop());
  }

  /* ----------------------------------- panel ----------------------------------- */
  build() {
    const panel = document.createElement('div');
    panel.id = 'readAloudPanel';
    panel.className = 'read-aloud-panel';
    panel.hidden = true;
    const hdSec = `
      <details class="ra-sec ra-hdsec"${this.mobile ? '' : ' open'}>
        <summary><span>HD voices</span><em class="ra-badge">${this.mobile ? 'needs a powerful phone' : 'recommended'}</em></summary>
        <div class="ra-body ra-hdbody"></div>
      </details>`;
    const lightSec = `
      <details class="ra-sec ra-lightsec"${this.mobile ? ' open' : ''}>
        <summary><span>Light voices</span><em class="ra-badge">small, work on any device</em></summary>
        <div class="ra-body">
          <label class="ra-label">Language<select class="ra-lang"></select></label>
          <div class="ra-list"></div>
          <button class="btn-action btn-text ra-more">Add system voices</button>
        </div>
      </details>`;
    panel.innerHTML = `
      <div class="ra-head"><strong>Read aloud</strong><button class="ra-x" aria-label="Close" title="Close">&times;</button></div>
      <label class="ra-label">Voice<select class="ra-voice"></select></label>
      <div class="ra-row">
        <button class="btn-action btn-primary ra-play">Play</button>
        <button class="btn-action btn-text ra-stop">Stop</button>
      </div>
      <label class="ra-label">Speed <span class="ra-rate-val"></span><input class="ra-rate" type="range" min="0.5" max="2" step="0.1"></label>
      <label class="ra-label">Preview<select class="ra-mode" aria-label="Preview mode"><option value="realtime">Real-time preview (converts a little, plays, repeats)</option><option value="full">Convert everything first, then play</option></select></label>
      <div class="ra-progwrap" hidden><progress class="ra-prog" max="1" value="0"></progress><span class="ra-pct">0%</span></div>
      <div class="ra-status" aria-live="polite"></div>
      <div class="ra-export">
        <select class="ra-fmt" aria-label="Audio format"><option value="mp3">MP3</option><option value="wav">WAV</option></select>
        <button class="btn-action ra-save">Save as audio</button>
      </div>
      <div class="ra-sections">${this.mobile ? lightSec + hdSec : hdSec + lightSec}</div>
      <p class="ra-note">Runs on this device. Nothing is sent online. Voices are downloaded once.</p>`;
    document.body.appendChild(panel);
    const q = (s) => panel.querySelector(s);
    this.el = {
      panel, play: q('.ra-play'), stop: q('.ra-stop'), voice: q('.ra-voice'), rate: q('.ra-rate'), rateVal: q('.ra-rate-val'),
      more: q('.ra-more'), lang: q('.ra-lang'), list: q('.ra-list'), status: q('.ra-status'), prog: q('.ra-prog'), progwrap: q('.ra-progwrap'), pct: q('.ra-pct'),
      save: q('.ra-save'), fmt: q('.ra-fmt'), hd: q('.ra-hdbody'), light: q('.ra-lightsec')
    };
    this.mode = localStorage.getItem('marko-ra-mode') === 'full' ? 'full' : 'realtime';
    this.el.mode = q('.ra-mode');
    this.el.mode.value = this.mode;
    this.el.mode.addEventListener('change', () => {
      this.mode = this.el.mode.value === 'full' ? 'full' : 'realtime';
      localStorage.setItem('marko-ra-mode', this.mode);
      if (this.state !== 'idle' && this.isNeural()) this.restartFromCurrent();
    });
    this.el.rate.value = String(this.rate);
    this.el.rateVal.textContent = `${this.rate.toFixed(1)}x`;
    q('.ra-x').addEventListener('click', () => this.toggle(false));
    this.el.play.addEventListener('click', () => this.playPause());
    this.el.stop.addEventListener('click', () => this.stop());
    this.el.save.addEventListener('click', () => this.exportAudio());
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
    this.el.lang.addEventListener('change', () => this.renderList());
    this.el.light.addEventListener('toggle', () => { if (this.el.light.open) this.loadManager(); });
    this.renderHd();
    if (this.mobile) this.loadManager();
    const btn = document.getElementById('btnReadAloud');
    if (btn) btn.addEventListener('click', () => this.toggle());
  }

  isNeural() { return this.voiceURI.startsWith(PIPER) || this.voiceURI.startsWith(HD); }
  neuralId() { return this.voiceURI.startsWith(PIPER) ? this.voiceURI.slice(PIPER.length) : this.voiceURI; }
  setStatus(t) { this.el.status.textContent = t || ''; }
  setProgress(v) {
    if (v == null) { this.el.progwrap.hidden = true; return; }
    this.el.progwrap.hidden = false;
    this.el.prog.value = v;
    this.el.pct.textContent = Math.round(v * 100) + '%';
  }

  toggle(force) {
    const show = typeof force === 'boolean' ? force : this.el.panel.hidden;
    this.el.panel.hidden = !show;
    if (show) this.refreshVoices();
  }

  async refreshVoices() {
    this.voices = this.synth ? (this.synth.getVoices() || []).slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)) : [];
    this.neuralIds = await storedVoices();
    const sel = this.el.voice;
    sel.innerHTML = '';
    const group = (label) => { const g = document.createElement('optgroup'); g.label = label; sel.appendChild(g); return g; };
    const opt = (g, value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; g.appendChild(o); };
    if (kokoroReady()) {
      ['English (US)', 'English (UK)', 'Hindi'].forEach((lang) => {
        const g = group(`HD - ${lang}`);
        HD_VOICES.filter((v) => v.lang === lang).forEach((v) => opt(g, v.id, `${v.name} (${v.gender})`));
      });
    }
    if (this.neuralIds.length) {
      const g = group('Light voices (downloaded)');
      this.neuralIds.forEach((id) => opt(g, PIPER + id, id.replace(/[-_]/g, ' ')));
    }
    if (this.voices.length) {
      const g = group('System voices');
      this.voices.forEach((v) => opt(g, v.voiceURI, `${v.name} (${v.lang})${v.localService ? '' : ' - online'}`));
    }
    if (!sel.options.length) {
      const o = document.createElement('option');
      o.textContent = 'No voice yet - download one below';
      sel.appendChild(o);
    }
    const ok = Array.from(sel.options).some((o) => o.value === this.voiceURI);
    if (ok) sel.value = this.voiceURI; else this.voiceURI = sel.value || '';
    this.el.play.disabled = !(sel.options.length && sel.options[0].value);
  }

  /* ------------------------------- HD voices section ------------------------------- */
  renderHd() {
    const box = this.el.hd;
    const ready = kokoroReady();
    const s = hdSettings();
    const max = maxCpuLanes();
    box.innerHTML = `
      <p class="ra-help">${ready
    ? `Ready: ${HD_VOICES.length} natural voices (English and Hindi). Pick one in the Voice list above.`
    : 'Natural, expressive voices in English (US and UK) and Hindi. One download of about 120 MB, then it works offline.'}</p>
      <div class="ra-hd-actions"></div>
      <div class="ra-proc">
        <div class="ra-proc-title">Processing</div>
        <label class="ra-check"><input type="checkbox" class="ra-gpu"> <span>Graphics card (GPU)<small class="ra-gpu-note">Faster. Ticking this downloads a bigger model (about 330 MB) once.</small></span></label>
        <div class="ra-check ra-gpupick" hidden><span>Which graphics card<small class="ra-gpuname"></small><small>Windows lets one app use one card at a time. Changing it restarts Marko.</small></span>
          <select class="ra-gpusel"><option value="0">Auto</option><option value="1">Integrated</option><option value="2">Dedicated</option></select></div>
        <label class="ra-check ra-cpurow"><span>Processor (CPU) workers<small>${cpuCores()} cores found. More workers = faster, uses more memory.</small></span>
          <select class="ra-cpu">${Array.from({ length: max + 1 }, (_, i) => `<option value="${i}">${i === 0 ? 'Off' : i}</option>`).join('')}</select></label>
        <small class="ra-help">GPU and CPU can run together: each one works on a different part of the text.</small>
      </div>`;
    const actions = box.querySelector('.ra-hd-actions');
    const btn = document.createElement('button');
    btn.className = ready ? 'btn-action btn-text' : 'btn-action btn-primary ra-wide';
    btn.textContent = ready ? 'Remove HD voices' : 'Download HD voices (120 MB)';
    btn.addEventListener('click', () => this.hdAction(btn, ready));
    actions.appendChild(btn);
    const gpu = box.querySelector('.ra-gpu');
    const cpu = box.querySelector('.ra-cpu');
    gpu.checked = s.gpu;
    cpu.value = String(Math.min(s.cpu, max));
    gpuAvailable().then((ok) => {
      if (!ok) { gpu.disabled = true; gpu.checked = false; box.querySelector('.ra-gpu-note').textContent = 'No compatible graphics card found on this device.'; }
    });
    const api = window.electronAPI;
    if (api?.getGpuPreference && api?.setGpuPreference) {
      const pick = box.querySelector('.ra-gpupick');
      const sel = box.querySelector('.ra-gpusel');
      pick.hidden = false;
      api.getGpuPreference().then((v) => { sel.value = String(v || 0); });
      gpuName().then((n) => { box.querySelector('.ra-gpuname').textContent = n ? `Now using: ${n}` : ''; });
      sel.addEventListener('change', async () => {
        this.setStatus('Switching graphics card. Marko will restart...');
        const ok = await api.setGpuPreference(parseInt(sel.value, 10));
        if (!ok) this.setStatus('Could not change the graphics card setting.');
      });
    }
    const apply = async () => {
      let next = { gpu: gpu.checked, cpu: parseInt(cpu.value, 10) || 0 };
      if (!next.gpu && next.cpu === 0) { next = { gpu: false, cpu: 1 }; cpu.value = '1'; }
      setHdSettings(next);
      this.pre.clear();
      this.setStatus('Processing updated. It applies from the next play.');
      if (gpu.checked && kokoroReady()) {
        gpu.disabled = true;
        try {
          this.setStatus('Downloading the graphics-card model (about 330 MB). Please wait...');
          this.setProgress(0);
          await prepareHd((p) => this.setProgress(p));
          this.setStatus(['Graphics card is ready.', ...hdNotes()].join(' '));
        } catch { this.setStatus('Could not set up the graphics card. Check your internet connection.'); }
        this.setProgress(null);
        gpu.disabled = false;
      }
    };
    gpu.addEventListener('change', apply);
    cpu.addEventListener('change', apply);
  }

  async hdAction(btn, ready) {
    btn.disabled = true;
    try {
      if (ready) {
        await removeKokoro();
        if (this.voiceURI.startsWith(HD)) { this.stop(); this.voiceURI = ''; }
      } else {
        this.setStatus('Downloading HD voices (about 120 MB). This can take a few minutes...');
        this.setProgress(0);
        await downloadKokoro((p, voices) => {
          this.setProgress(voices ? 0.7 + 0.3 * voices : 0.7 * p);
          btn.textContent = `Downloading ${Math.round((voices ? 0.7 + 0.3 * voices : 0.7 * p) * 100)}%`;
        });
        this.voiceURI = `${HD}af_heart`;
        localStorage.setItem(LS.voice, this.voiceURI);
        this.setStatus(['HD voices are ready.', ...hdNotes()].join(' '));
      }
    } catch (e) {
      this.setStatus('HD download failed. Check your internet connection and try again.');
    }
    this.setProgress(null);
    await this.refreshVoices();
    this.renderHd();
  }

  /* ------------------------------ light voices section ------------------------------ */
  async loadManager() {
    if (this.catalog) { this.renderList(); return; }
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
    this.renderList();
  }

  renderList() {
    const list = this.el.list;
    list.innerHTML = '';
    const rows = (this.catalog || []).filter((v) => v.lang === this.el.lang.value);
    rows.forEach((v) => {
      const have = this.neuralIds.includes(v.id);
      const row = document.createElement('div');
      row.className = 'ra-voice-row';
      row.innerHTML = '<div class="ra-vname"><b></b><small></small></div><div class="ra-vbtns"></div>';
      row.querySelector('b').textContent = v.name.replace(/_/g, ' ');
      row.querySelector('small').textContent = `${v.quality.replace('_', ' ')} quality - ${formatSize(v.size)}`;
      const btns = row.querySelector('.ra-vbtns');
      const act = document.createElement('button');
      act.className = 'btn-action btn-text';
      act.textContent = have ? 'Remove' : 'Download';
      act.addEventListener('click', async () => {
        act.disabled = true;
        try {
          if (have) {
            await removeVoice(v.id);
            if (this.voiceURI === PIPER + v.id) { this.stop(); this.voiceURI = ''; }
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
          this.voiceURI = PIPER + v.id;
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
    this.setStatus('');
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

  /** Convert every part of the text to audio first (all workers in parallel). */
  async synthAll(id, chunks, onProgress, cancelled) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const results = new Array(chunks.length);
    let next = 0; let done = 0;
    const lanes = id.startsWith(HD) ? hdLaneCount() : 1;
    const work = async () => {
      while (next < chunks.length) {
        if (cancelled()) throw new Error('cancel');
        const i = next++;
        const blob = await speakToBlob(id, chunks[i]);
        results[i] = await ctx.decodeAudioData(await blob.arrayBuffer());
        done++;
        onProgress(done, chunks.length);
      }
    };
    try { await Promise.all(Array.from({ length: lanes }, work)); } finally { ctx.close?.(); }
    if (cancelled()) throw new Error('cancel');
    return results;
  }

  /** Join all parts into one WAV file (short gaps between sentences). */
  joinWav(results) {
    const sr = results[0].sampleRate;
    const gap = Math.round(sr * 0.18);
    const total = results.reduce((n, b) => n + b.length + gap, 0);
    const pcm = new Int16Array(total);
    let o = 0;
    results.forEach((b) => {
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) { const v = Math.max(-1, Math.min(1, d[i])); pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff; }
      o += gap;
    });
    const wav = new ArrayBuffer(44 + pcm.length * 2);
    const dv = new DataView(wav);
    const w = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(wav, 44).set(pcm);
    return new Blob([wav], { type: 'audio/wav' });
  }

  clearPrepared() { /* nothing is prepared ahead any more: the whole text is converted first */ }

  /** The whole document is converted to voice first, then played in one go. */
  async speakNeural() {
    const mine = ++this.token;
    const id = this.neuralId();
    if (this.mode !== 'full') { await this.speakRealtime(mine, id); return; }
    try {
      this.setProgress(0);
      this.setStatus('Converting the whole text to voice...');
      const results = await this.synthAll(id, this.chunks, (d, n) => {
        if (mine === this.token) { this.setStatus(`Converting ${d} of ${n}...`); this.setProgress(d / n); }
      }, () => mine !== this.token || this.state === 'idle');
      this.setProgress(null);
      this.setStatus('');
      const url = URL.createObjectURL(this.joinWav(results));
      const a = new Audio(url);
      a.playbackRate = this.rate;
      this.audio = a;
      a.onended = () => { URL.revokeObjectURL(url); if (mine === this.token) this.stop(); };
      a.onerror = () => { if (mine === this.token) { this.setStatus('Could not play this voice.'); this.stop(); } };
      if (this.state === 'playing') await a.play();
    } catch (e) {
      this.setProgress(null);
      if (mine === this.token && e.message !== 'cancel') { this.setStatus('This voice could not start. Try another voice.'); this.stop(); }
    }
  }
  /** Real-time preview: convert a few parts ahead, play each as soon as it is ready. */
  async speakRealtime(mine, id) {
    const chunks = this.chunks; const n = chunks.length;
    const lanes = id.startsWith(HD) ? hdLaneCount() : 1;
    const ahead = lanes + 2;
    const jobs = new Map(); let produced = 0;
    const start = (i) => {
      if (i < n && !jobs.has(i)) jobs.set(i, speakToBlob(id, chunks[i]).then((b) => { produced++; if (mine === this.token) this.setProgress(produced / n); return b; }));
    };
    const dead = () => mine !== this.token || this.state === 'idle';
    try {
      this.setProgress(0);
      for (let i = this.index; i < n; i++) {
        if (dead()) return;
        for (let k = i; k < Math.min(n, i + ahead); k++) start(k);
        if (i === this.index) this.setStatus('Preparing the first part...');
        const blob = await jobs.get(i); jobs.delete(i);
        if (dead()) return;
        while (this.state === 'paused' && mine === this.token) await new Promise((r) => setTimeout(r, 150));
        if (dead()) return;
        this.index = i;
        this.setStatus(`Playing ${i + 1} of ${n}`);
        await new Promise((res) => {
          const url = URL.createObjectURL(blob);
          const a = new Audio(url);
          a.playbackRate = this.rate;
          this.audio = a;
          const fin = () => { URL.revokeObjectURL(url); res(); };
          a.onended = fin; a.onerror = fin;
          a.play().catch(fin);
        });
      }
      if (mine === this.token) { this.setProgress(null); this.stop(); }
    } catch (e) {
      this.setProgress(null);
      if (mine === this.token && e.message !== 'cancel') { this.setStatus('This voice could not start. Try another voice.'); this.stop(); }
    }
  }
  restartFromCurrent() {
    this.token += 1;
    this.synth?.cancel();
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.clearPrepared();
    this.state = 'playing';
    this.speakCurrent();
    this.ui();
  }

  stop() {
    this.token += 1;
    this.synth?.cancel();
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.clearPrepared();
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
      this.setStatus('To save audio, pick an HD or light voice (not a system voice).');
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
      const results = new Array(chunks.length);
      let next = 0; let done = 0;
      const lanes = id.startsWith(HD) ? hdLaneCount() : 1;
      const work = async () => {
        while (next < chunks.length) {
          if (this.exportCancel) throw new Error('cancel');
          const i = next++;
          const blob = await speakToBlob(id, chunks[i]);
          const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
          results[i] = buf;
          done++;
          this.setStatus(`Converting ${done} of ${chunks.length}...`);
          this.setProgress(done / chunks.length);
        }
      };
      this.setProgress(0);
      await Promise.all(Array.from({ length: lanes }, work));
      ctx.close?.();
      const sr = results[0].sampleRate;
      const parts = [];
      results.forEach((b) => { parts.push(b.getChannelData(0).slice()); parts.push(new Float32Array(Math.round(sr * 0.18))); });
      const total = parts.reduce((n, p) => n + p.length, 0);
      const pcm = new Int16Array(total);
      let o = 0;
      parts.forEach((p) => { for (let i = 0; i < p.length; i++) { const v = Math.max(-1, Math.min(1, p[i])); pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff; } });
      let out;
      if (fmt === 'mp3') {
        this.setStatus('Making MP3...');
        await new Promise((r) => setTimeout(r, 30));
        const { Mp3Encoder } = await import('@breezystack/lamejs');
        const enc = new Mp3Encoder(1, sr, 128);
        const data = [];
        for (let i = 0; i < pcm.length; i += 1152) {
          const b = enc.encodeBuffer(pcm.subarray(i, i + 1152));
          if (b.length) data.push(new Uint8Array(b));
          if (i % (1152 * 400) === 0) await new Promise((r) => setTimeout(r, 0));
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
      this.setProgress(null);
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
