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
    .sort((a, b) => a.langName.localeCompare(b.langName) || a.name.localeCompare(b.name));
  return catalog;
}

export async function storedVoices() {
  try { return await piper.stored(); } catch { return []; }
}

export function downloadVoice(id, onProgress) {
  return piper.download(id, (p) => {
    if (onProgress && p && p.total) onProgress(Math.min(1, p.loaded / p.total));
  });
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
  const s = await session(id);
  return s.predict(text);
}

export function formatSize(bytes) {
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(0)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
