// Downloads the small runtime files that the Piper neural voices need (ONNX runtime + phonemizer)
// into public/piper so the packaged app can run voices fully offline. Runs before every build.
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'public', 'piper');
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const PH = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const FILES = [
  [ORT + 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.wasm'],
  [ORT + 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.mjs'],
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
