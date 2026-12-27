/**
 * Downloadable voices for Marko (all open source, all run on this device):
 *  - HD voices: Kokoro-82M (Apache-2.0) - natural, expressive. Runs on CPU workers and/or the graphics card (WebGPU).
 *  - Light voices: Piper (MIT) - small, fast, many languages, work on any device incl. phones.
 * Voice engines run in Web Workers so the app never freezes while a voice loads or speaks.
 */
import * as piper from '@realtimex/piper-tts-web';

const base = new URL('./piper/', document.baseURI).href;
const PIPER_WASM = {
  onnxWasm: base,
  piperData: `${base}piper_phonemize.data`,
  piperWasm: `${base}piper_phonemize.wasm`
};
const KOKORO_BASE = new URL('./kokoro/', document.baseURI).href;

const QUALITY = ['high', 'medium', 'low', 'x_low'];
const FIRST_LANGS = ['hi_IN', 'en_IN', 'en_US', 'en_GB'];
const rankLang = (code) => { const i = FIRST_LANGS.indexOf(code); return i === -1 ? 99 : i; };

export const isMobileDevice = () => Boolean(window.Capacitor?.isNativePlatform?.()) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

/* ------------------------------ Piper catalog (light voices) ------------------------------ */
let catalog = null;

export async function listCatalog() {
  if (catalog) return catalog;
  const all = await piper.voices();
  catalog = all
    .map((v) => ({
      id: v.key,
      name: v.name,
      lang: v.language?.code || '',
      langName: v.language?.name_english || v.language?.family || '',
      native: v.language?.name_native || '',
      quality: v.quality,
      speakers: v.num_speakers || 1,
      size: Object.values(v.files || {}).reduce((n, f) => n + (f.size_bytes || 0), 0)
    }))
    .filter((v) => v.speakers <= 1)
    .sort((a, b) => rankLang(a.lang) - rankLang(b.lang) || a.langName.localeCompare(b.langName) || a.lang.localeCompare(b.lang)
      || QUALITY.indexOf(a.quality) - QUALITY.indexOf(b.quality) || a.name.localeCompare(b.name));
  return catalog;
}

export async function storedVoices() {
  try { return await piper.stored(); } catch { return []; }
}

async function savedSize(id) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('piper');
    const model = await (await dir.getFileHandle(`${id}.onnx`)).getFile();
    await dir.getFileHandle(`${id}.onnx.json`);
    return model.size;
  } catch { return 0; }
}

export async function downloadVoice(id, onProgress) {
  await piper.download(id, (p) => {
    if (onProgress && p && p.total) onProgress(Math.min(1, p.loaded / p.total));
  });
  // The library finishes writing the files to disk a moment after "download" returns: wait for it.
  for (let i = 0; i < 60; i++) {
    if ((await savedSize(id)) > 1000000) { await new Promise((r) => setTimeout(r, 400)); return; }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('voice file was not saved');
}

export async function removeVoice(id) {
  if (piperLane) piperLane.call({ type: 'drop', voice: id }).catch(() => {});
  await piper.remove(id);
}

export function formatSize(bytes) {
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(0)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ------------------------------------ worker lanes ------------------------------------ */
class Lane {
  constructor(engine, device) {
    this.engine = engine;
    this.device = device;
    this.busy = false;
    this.n = 0;
    this.pending = new Map();
    this.onProgress = null;
    this.w = new Worker(new URL('./tts-worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') { this.onProgress?.(m.p); return; }
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.type === 'error') p.rej(new Error(m.message)); else p.res(m);
    };
    this.w.onerror = (ev) => {
      const err = new Error(ev.message || 'voice worker failed');
      this.pending.forEach((p) => p.rej(err));
      this.pending.clear();
    };
  }

  call(msg) {
    return new Promise((res, rej) => {
      const id = ++this.n;
      this.pending.set(id, { res, rej });
      this.w.postMessage({ ...msg, id });
    });
  }

  init() {
    return this.engine === 'kokoro'
      ? this.call({ type: 'init', engine: 'kokoro', device: this.device, base: KOKORO_BASE })
      : this.call({ type: 'init', engine: 'piper', wasm: PIPER_WASM });
  }

  close() { this.w.terminate(); }
}

const toBlob = (m) => new Blob([m.buf], { type: 'audio/wav' });

/** Simple job queue over a list of lanes: every idle lane takes the next job, so lanes work in parallel. */
function makeScheduler() {
  const queue = [];
  let lanes = [];
  const pump = () => {
    for (const l of lanes) {
      if (l.busy || !queue.length) continue;
      const job = queue.shift();
      l.busy = true;
      l.call({ type: 'speak', engine: l.engine, voice: job.voice, text: job.text })
        .then((m) => job.res(toBlob(m)), job.rej)
        .finally(() => { l.busy = false; pump(); });
    }
  };
  return {
    setLanes(next) { lanes = next; },
    run(voice, text) { return new Promise((res, rej) => { queue.push({ voice, text, res, rej }); pump(); }); }
  };
}

/* ------------------------------ Piper (light voices) lane ------------------------------ */
let piperLane = null;
let piperReady = null;
const piperSched = makeScheduler();

async function ensurePiper() {
  if (!piperReady) {
    piperLane = new Lane('piper');
    piperReady = piperLane.init().then(() => piperSched.setLanes([piperLane]));
  }
  try { await piperReady; } catch (e) { piperLane?.close(); piperLane = null; piperReady = null; throw e; }
}

/* --------------------------------- HD voices (Kokoro) --------------------------------- */
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_FLAG = 'marko-kokoro-ready';
const PROC_KEY = 'marko-hd-processing';

// Every voice Kokoro ships that Marko can pronounce (English and Hindi).
export const HD_VOICES = [
  ['af_heart', 'Heart', 'English (US)', 'Female'], ['af_bella', 'Bella', 'English (US)', 'Female'],
  ['af_nicole', 'Nicole', 'English (US)', 'Female'], ['af_sarah', 'Sarah', 'English (US)', 'Female'],
  ['af_kore', 'Kore', 'English (US)', 'Female'], ['af_aoede', 'Aoede', 'English (US)', 'Female'],
  ['af_alloy', 'Alloy', 'English (US)', 'Female'], ['af_nova', 'Nova', 'English (US)', 'Female'],
  ['af_sky', 'Sky', 'English (US)', 'Female'], ['af_jessica', 'Jessica', 'English (US)', 'Female'],
  ['af_river', 'River', 'English (US)', 'Female'],
  ['am_michael', 'Michael', 'English (US)', 'Male'], ['am_fenrir', 'Fenrir', 'English (US)', 'Male'],
  ['am_puck', 'Puck', 'English (US)', 'Male'], ['am_adam', 'Adam', 'English (US)', 'Male'],
  ['am_echo', 'Echo', 'English (US)', 'Male'], ['am_eric', 'Eric', 'English (US)', 'Male'],
  ['am_liam', 'Liam', 'English (US)', 'Male'], ['am_onyx', 'Onyx', 'English (US)', 'Male'],
  ['am_santa', 'Santa', 'English (US)', 'Male'],
  ['bf_emma', 'Emma', 'English (UK)', 'Female'], ['bf_isabella', 'Isabella', 'English (UK)', 'Female'],
  ['bf_alice', 'Alice', 'English (UK)', 'Female'], ['bf_lily', 'Lily', 'English (UK)', 'Female'],
  ['bm_george', 'George', 'English (UK)', 'Male'], ['bm_fable', 'Fable', 'English (UK)', 'Male'],
  ['bm_lewis', 'Lewis', 'English (UK)', 'Male'], ['bm_daniel', 'Daniel', 'English (UK)', 'Male'],
  ['hf_alpha', 'Alpha', 'Hindi', 'Female'], ['hf_beta', 'Beta', 'Hindi', 'Female'],
  ['hm_omega', 'Omega', 'Hindi', 'Male'], ['hm_psi', 'Psi', 'Hindi', 'Male']
].map(([raw, name, lang, gender]) => ({ id: `kokoro:${raw}`, raw, name, lang, gender }));

export const kokoroReady = () => localStorage.getItem(KOKORO_FLAG) === '1';
export const cpuCores = () => Math.max(1, navigator.hardwareConcurrency || 4);
export const maxCpuLanes = () => Math.max(1, Math.min(8, Math.floor(cpuCores() / 2)));

export async function gpuName() {
  try {
    const a = await navigator.gpu?.requestAdapter();
    const i = a?.info || {};
    return [i.vendor, i.architecture].filter(Boolean).join(' ');
  } catch { return ''; }
}

/** Load the HD engine now (downloads the bigger graphics-card model when the GPU is switched on). */
export async function prepareHd(onProgress) { await ensureKokoro(onProgress); }

export async function gpuAvailable() {
  try { return Boolean(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { return false; }
}

/** Processing choice: use the graphics card, and/or N CPU workers. They run side by side. */
export function hdSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(PROC_KEY) || '{}'); } catch { /* defaults */ }
  const cpu = Number.isInteger(s.cpu) ? Math.max(0, Math.min(maxCpuLanes(), s.cpu)) : 1;
  const gpu = Boolean(s.gpu);
  return gpu || cpu > 0 ? { gpu, cpu } : { gpu: false, cpu: 1 };
}

export function setHdSettings(next) {
  localStorage.setItem(PROC_KEY, JSON.stringify({ gpu: Boolean(next.gpu), cpu: Math.max(0, next.cpu | 0) }));
  resetKokoro();
}

export const hdLaneCount = () => { const s = hdSettings(); return Math.max(1, (s.gpu ? 1 : 0) + s.cpu); };

let kokoroPool = null; // Promise<Lane[]>
let kokoroNotes = [];
const kokoroSched = makeScheduler();

function resetKokoro() {
  const old = kokoroPool;
  kokoroPool = null;
  kokoroSched.setLanes([]);
  old?.then((lanes) => lanes.forEach((l) => l.close())).catch(() => {});
}

export const hdNotes = () => kokoroNotes.slice();

async function buildPool(onProgress) {
  const s = hdSettings();
  kokoroNotes = [];
  const wanted = [];
  if (s.gpu) wanted.push(new Lane('kokoro', 'webgpu'));
  for (let i = 0; i < s.cpu; i++) wanted.push(new Lane('kokoro', 'wasm'));
  const report = (p) => { if (onProgress && p && p.status === 'progress' && p.total) onProgress(Math.min(1, p.loaded / p.total)); };
  const ok = [];
  // One after another: the first lane downloads the model, the others then load it from the cache.
  for (let i = 0; i < wanted.length; i++) {
    const lane = wanted[i];
    lane.onProgress = report;
    try {
      await lane.init();
      ok.push(lane);
    } catch (e) {
      lane.close();
      kokoroNotes.push(lane.device === 'webgpu'
        ? 'The graphics card could not be used, so the processor is used instead.'
        : 'One processor worker could not start.');
    }
  }
  if (!ok.length) {
    const fallback = new Lane('kokoro', 'wasm');
    fallback.onProgress = report;
    await fallback.init();
    ok.push(fallback);
  }
  return ok;
}

async function ensureKokoro(onProgress) {
  if (!kokoroPool) {
    kokoroPool = buildPool(onProgress).then((lanes) => { kokoroSched.setLanes(lanes); return lanes; });
  }
  try { return await kokoroPool; } catch (e) { resetKokoro(); throw e; }
}

export async function downloadKokoro(onProgress) {
  await ensureKokoro((p) => onProgress?.(p, 0));
  const cache = await caches.open('kokoro-voices');
  let n = 0;
  for (const v of HD_VOICES) {
    const url = `https://huggingface.co/${KOKORO_MODEL}/resolve/main/voices/${v.raw}.bin`;
    if (!(await cache.match(url))) {
      const r = await fetch(url);
      if (r.ok) await cache.put(url, r);
    }
    n++;
    onProgress?.(1, n / HD_VOICES.length);
  }
  localStorage.setItem(KOKORO_FLAG, '1');
}

export async function removeKokoro() {
  localStorage.removeItem(KOKORO_FLAG);
  resetKokoro();
  for (const name of await caches.keys()) if (/kokoro|transformers/i.test(name)) await caches.delete(name);
}

/** Returns a WAV Blob for the text. */
export async function speakToBlob(id, text) {
  if (id.startsWith('kokoro:')) {
    await ensureKokoro();
    return kokoroSched.run(id.slice(7), text);
  }
  await ensurePiper();
  return piperSched.run(id, text);
}
