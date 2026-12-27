/**
 * Downloadable neural voices for Marko, powered by Piper (open source, MIT).
 * The voice model is downloaded once from the Piper voice library and stored on this device,
 * after that it works fully offline. The runtime files are bundled inside the app (public/piper).
 */
import * as piper from '@realtimex/piper-tts-web';

const base = new URL('./piper/', document.baseURI).href;
const WASM = {
  onnxWasm: base,
  piperData: `${base}piper_phonemize.data`,
  piperWasm: `${base}piper_phonemize.wasm`
};

const QUALITY = ['high', 'medium', 'low', 'x_low'];
const FIRST_LANGS = ['hi_IN', 'en_IN', 'en_US', 'en_GB'];
const rankLang = (code) => { const i = FIRST_LANGS.indexOf(code); return i === -1 ? 99 : i; };

let catalog = null;
const sessions = new Map();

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
  sessions.delete(id);
  await piper.remove(id);
}

async function session(id) {
  if (!sessions.has(id)) {
    sessions.set(id, piper.TtsSession.create({
      voiceId: id,
      wasmPaths: WASM,
      allowLocalModels: true,
      fallbackStrategy: 'local'
    }));
  }
  try { return await sessions.get(id); } catch (e) { sessions.delete(id); throw e; }
}

/** Returns a WAV Blob for the text. */
export async function speakToBlob(id, text) {
  if (id.startsWith('kokoro:')) return kokoroToBlob(id.slice(7), text);
  const s = await session(id);
  return s.predict(text);
}

export function formatSize(bytes) {
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(0)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ------------------------------------------------------------------------------------------
 * HD voices: Kokoro-82M (Apache-2.0). Much more natural than Piper. One download (~100 MB model
 * + all voice files), then fully offline. Voice ids look like "kokoro:af_heart".
 * ---------------------------------------------------------------------------------------- */
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_FLAG = 'marko-kokoro-ready';

export const HD_VOICES = [
  ['af_heart', 'Heart', 'English (US)', 'Female', 'A'], ['af_bella', 'Bella', 'English (US)', 'Female', 'A-'],
  ['af_nicole', 'Nicole', 'English (US)', 'Female', 'B-'], ['af_sarah', 'Sarah', 'English (US)', 'Female', 'C+'],
  ['af_kore', 'Kore', 'English (US)', 'Female', 'C+'], ['am_michael', 'Michael', 'English (US)', 'Male', 'C+'],
  ['am_fenrir', 'Fenrir', 'English (US)', 'Male', 'C+'], ['am_puck', 'Puck', 'English (US)', 'Male', 'C+'],
  ['bf_emma', 'Emma', 'English (UK)', 'Female', 'B-'], ['bf_isabella', 'Isabella', 'English (UK)', 'Female', 'C'],
  ['bm_george', 'George', 'English (UK)', 'Male', 'C'], ['bm_fable', 'Fable', 'English (UK)', 'Male', 'C'],
  ['hf_alpha', 'Alpha', 'Hindi', 'Female', 'C'], ['hf_beta', 'Beta', 'Hindi', 'Female', 'C'],
  ['hm_omega', 'Omega', 'Hindi', 'Male', 'C'], ['hm_psi', 'Psi', 'Hindi', 'Male', 'C']
].map(([id, name, lang, gender, grade]) => ({ id: `kokoro:${id}`, raw: id, name, lang, gender, grade }));

export const kokoroReady = () => localStorage.getItem(KOKORO_FLAG) === '1';

let kokoroPromise = null;
async function kokoro(onProgress) {
  if (!kokoroPromise) {
    kokoroPromise = (async () => {
      const mod = await import('kokoro-js');
      mod.env.wasmPaths = new URL('./kokoro/', document.baseURI).href;
      return mod.KokoroTTS.from_pretrained(KOKORO_MODEL, {
        dtype: 'q8', device: 'wasm',
        progress_callback: (p) => { if (onProgress && p && p.status === 'progress' && p.total) onProgress(p.loaded / p.total); }
      });
    })();
  }
  try { return await kokoroPromise; } catch (e) { kokoroPromise = null; throw e; }
}

export async function downloadKokoro(onProgress) {
  const tts = await kokoro(onProgress);
  const cache = await caches.open('kokoro-voices');
  let n = 0;
  for (const v of HD_VOICES) {
    const url = `https://huggingface.co/${KOKORO_MODEL}/resolve/main/voices/${v.raw}.bin`;
    if (!(await cache.match(url))) {
      const r = await fetch(url);
      if (r.ok) await cache.put(url, r);
    }
    n++;
    if (onProgress) onProgress(1, n / HD_VOICES.length);
  }
  await tts.generate('Ready.', { voice: 'af_heart' });
  localStorage.setItem(KOKORO_FLAG, '1');
}

export async function removeKokoro() {
  localStorage.removeItem(KOKORO_FLAG);
  kokoroPromise = null;
  for (const name of await caches.keys()) if (/kokoro|transformers/i.test(name)) await caches.delete(name);
}

async function kokoroToBlob(raw, text) {
  const tts = await kokoro();
  let audio;
  if (raw[0] === 'h') {
    const { input_ids } = tts.tokenizer(await (await import('./hindi-ipa.js')).hindiToIPA(text), { truncation: true });
    audio = await tts.generate_from_ids(input_ids, { voice: raw, speed: 1 });
  } else {
    audio = await tts.generate(text, { voice: raw });
  }
  return audio.toBlob();
}