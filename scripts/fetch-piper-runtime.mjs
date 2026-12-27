// Downloads the small runtime files that the Piper neural voices need (ONNX runtime + phonemizer)
// into public/piper so the packaged app can run voices fully offline. Runs before every build.
import { mkdir, writeFile, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'public', 'piper');
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const PH = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const FILES = [
  [ORT + 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.wasm'],
  [ORT + 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.mjs'],
  [ORT + 'ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.wasm'],
  [ORT + 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.mjs'],
  [PH + 'piper_phonemize.wasm', 'piper_phonemize.wasm'],
  [PH + 'piper_phonemize.data', 'piper_phonemize.data'],
  [PH + 'piper_phonemize.js', 'piper_phonemize.js']
];

await mkdir(OUT, { recursive: true });
for (const [url, name] of FILES) {
  const dest = join(OUT, name);
  try { if ((await stat(dest)).size > 1000) continue; } catch { /* not there yet */ }
  const res = await fetch(url);
  if (!res.ok) { console.warn(`[piper] could not fetch ${name}: ${res.status}`); continue; }
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
  console.log(`[piper] ${name} ok`);
}

// Use the full original Piper voice library (it includes Hindi and many more high quality voices).
const LIB = join(process.cwd(), 'node_modules', '@realtimex', 'piper-tts-web', 'dist', 'piper-tts-web.js');
const PROXY = "const PATH_MAP = new Proxy(PATH_MAP_BASE, { has: () => true, get: (t, k) => { if (typeof k !== 'string') return undefined; if (t[k]) return t[k]; const m = /^([a-z]{2,3})_([A-Z]{2})-(.+)-([a-z_]+)$/.exec(k); return m ? `${m[1]}/${m[1]}_${m[2]}/${m[3]}/${m[4]}/${k}.onnx` : undefined; } });";
try {
  let js = await readFile(LIB, 'utf8');
  const from = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main';
  if (js.includes(from)) js = js.split(from).join('https://huggingface.co/rhasspy/piper-voices/resolve/main');
  if (!js.includes('PATH_MAP_BASE')) js = js.replace('const PATH_MAP = {', 'const PATH_MAP_BASE = {');
  if (/^const PATH_MAP = new Proxy.*$/m.test(js)) {
    js = js.replace(/^const PATH_MAP = new Proxy.*$/m, () => PROXY);
  } else {
    js = js.replace(/\};(\r?\n)async function writeBlob/, (m, nl) => '};' + nl + PROXY + nl + 'async function writeBlob');
  }
  await writeFile(LIB, js);
  console.log('[piper] voice library patched (full catalog, any voice id)');
} catch (e) { console.warn('[piper] could not patch voice library:', e.message); }

// Kokoro HD voices: copy the ONNX runtime files that @huggingface/transformers needs into public/kokoro.
try {
  const { copyFile } = await import('node:fs/promises');
  const SRC = join(process.cwd(), 'node_modules', '@huggingface', 'transformers', 'dist');
  const KOUT = join(process.cwd(), 'public', 'kokoro');
  await mkdir(KOUT, { recursive: true });
  for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
    await copyFile(join(SRC, f), join(KOUT, f));
  }
  console.log('[kokoro] runtime files ok');
} catch (e) { console.warn('[kokoro] runtime copy failed:', e.message); }
