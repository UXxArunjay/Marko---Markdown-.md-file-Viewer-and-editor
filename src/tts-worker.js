/* Runs the voice engines (Kokoro HD voices and Piper) off the main thread so Marko never freezes. */
import * as piper from '@realtimex/piper-tts-web';
import { KokoroTTS, env } from 'kokoro-js';
import { hindiToIPA } from './hindi-ipa.js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let kokoro = null;
let piperWasm = null;
const piperSessions = new Map();

async function initKokoro(m) {
  env.wasmPaths = m.base;
  const gpu = m.device === 'webgpu';
  if (gpu) {
    const ad = self.navigator && navigator.gpu ? await navigator.gpu.requestAdapter() : null;
    if (!ad) throw new Error('No graphics card (WebGPU) available');
  }
  kokoro = await KokoroTTS.from_pretrained(MODEL, {
    dtype: gpu ? 'fp32' : 'q8',
    device: gpu ? 'webgpu' : 'wasm',
    progress_callback: (p) => self.postMessage({ type: 'progress', id: m.id, p: { status: p.status, loaded: p.loaded, total: p.total } })
  });
  await kokoro.generate('Ready.', { voice: 'af_heart' });
}

async function speakKokoro(raw, text) {
  let audio;
  if (raw[0] === 'h') {
    const { input_ids } = kokoro.tokenizer(await hindiToIPA(text), { truncation: true });
    audio = await kokoro.generate_from_ids(input_ids, { voice: raw, speed: 1 });
  } else {
    audio = await kokoro.generate(text, { voice: raw });
  }
  return audio.toBlob();
}

function piperSession(id) {
  if (!piperSessions.has(id)) {
    piperSessions.set(id, piper.TtsSession.create({ voiceId: id, wasmPaths: piperWasm, allowLocalModels: true, fallbackStrategy: 'local' }));
  }
  return piperSessions.get(id).catch((e) => { piperSessions.delete(id); throw e; });
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      if (m.engine === 'kokoro') await initKokoro(m);
      else piperWasm = m.wasm;
      self.postMessage({ type: 'ready', id: m.id });
    } else if (m.type === 'speak') {
      const blob = m.engine === 'kokoro' ? await speakKokoro(m.voice, m.text) : await (await piperSession(m.voice)).predict(m.text);
      const buf = await blob.arrayBuffer();
      self.postMessage({ type: 'done', id: m.id, buf }, [buf]);
    } else if (m.type === 'drop') {
      piperSessions.delete(m.voice);
      self.postMessage({ type: 'done', id: m.id });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
  }
};
