// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Runs extension/tts-worker.js under Node with minimal browser shims, using a
// real Piper voice, to check phonemization, synthesis and word weights.
// Usage: node scripts/test-engine.mjs [voiceKey]
// Set VOICE_DIR to a folder holding <voice>.onnx(.json) to skip the download.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const voiceKey = process.argv[2] || 'en_US-lessac-medium';

// --- shims
const store = new Map();
globalThis.caches = { open: async () => ({
  match: async (u) => (store.has(u) ? new Response(store.get(u)) : undefined),
  put: async (u, r) => store.set(u, await r.arrayBuffer()),
}) };
globalThis.self = globalThis;
self.location = { href: 'file://' + ext + '/tts-worker.js' };
self.importScripts = (...files) => {
  for (const f of files) {
    let code = fs.readFileSync(path.join(ext, f), 'utf8');
    // The emscripten glue sees Node and wants require(); give it a CommonJS-ish scope.
    const mod = { exports: {} };
    vm.runInThisContext(`(function(module, exports, require, __filename, __dirname){${code}\n;if (typeof createPiperPhonemize !== 'undefined') globalThis.createPiperPhonemize = createPiperPhonemize;})`)(
      mod, mod.exports, requireShim, path.join(ext, f), path.dirname(path.join(ext, f)));
  }
};
const requireShim = createRequire(path.join(ext, 'vendor/x.js'));
const messages = [];
self.postMessage = (m) => messages.push(m);

// Local files for wasm (file:// URLs) are read from disk by the emscripten/ORT node paths.
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (String(u).startsWith('file://')) return new Response(fs.readFileSync(fileURLToPath(u)));
  return realFetch(u, o);
};

const ortNode = await import(path.join(root, 'node_modules/onnxruntime-web/dist/ort.wasm.min.mjs'));
globalThis.ort = ortNode;
const origImport = self.importScripts;
self.importScripts = (...files) => origImport(...files.filter((f) => !f.includes('ort.')));
vm.runInThisContext(fs.readFileSync(path.join(ext, 'tts-worker.js'), 'utf8').replace('ort.env.wasm.wasmPaths = VENDOR;', '').replace("new URL('vendor/', self.location.href).href", JSON.stringify(ext + '/vendor/')));
const onmessage = self.onmessage;

const voices = vm.runInThisContext(fs.readFileSync(path.join(ext, 'voices.js'), 'utf8') + ';globalThis.PIPER_VOICES');
vm.runInThisContext(fs.readFileSync(path.join(ext, 'shared.js'), 'utf8'));
const v = voices.find((x) => x.key === voiceKey);
const voice = { key: v.key, url: globalThis.PIPER_VOICE_BASE + v.path, size: v.size };

// Pre-seed cache from a local copy if present.
const local = process.env.VOICE_DIR;
if (local) {
  const ab = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  store.set(voice.url, ab(path.join(local, path.basename(v.path))));
  store.set(voice.url + '.json', ab(path.join(local, path.basename(v.path) + '.json')));
}

async function rpc(msg) {
  messages.length = 0;
  await onmessage({ data: { id: 1, ...msg } });
  return messages.find((m) => m.id === 1);
}

const text = `The quick brown fox jumps over the lazy dog. Dr. Smith paid $42 for 3 books, didn't he?
Piper is a fast, local neural text to speech system!`;
const chunks = Speecher.buildChunks(text, 'en');
let t = Date.now();
const load = await rpc({ type: 'load', voice });
console.log('load', load.ok ? 'ok' : load.error, Date.now() - t, 'ms');
for (const c of chunks) {
  t = Date.now();
  const r = await rpc({ type: 'synth', voice, text: c.text, speaker: 0, lengthScale: 1 });
  if (!r.ok) { console.log('FAIL', r.error); process.exit(1); }
  const secs = r.pcm.length / r.sampleRate;
  console.log(`${JSON.stringify(c.text)}\n  ${secs.toFixed(2)}s audio in ${Date.now() - t}ms; words ${c.words.length}, weights ${r.wordWeights.length}${c.words.length === r.wordWeights.length ? '' : '  (mismatch -> char fallback)'}`);
}
const fast = await rpc({ type: 'synth', voice, text: chunks[0].text, speaker: 0, lengthScale: 1 / 1.5 });
const norm = await rpc({ type: 'synth', voice, text: chunks[0].text, speaker: 0, lengthScale: 1 });
console.log('speed 1.5x length ratio:', (fast.pcm.length / norm.pcm.length).toFixed(2));
