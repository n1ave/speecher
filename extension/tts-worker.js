// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Classic worker: runs Piper (espeak-ng phonemizer + VITS model via ONNX Runtime).
// Messages in:  {id, type:'load', voice}                     -> {id, ok}
//               {id, type:'synth', voice, text, speaker, lengthScale}
//                                                            -> {id, ok, pcm, sampleRate, wordWeights}
// Messages out: {type:'download', voice, loaded, total}      (model download progress)

/* global ort, createPiperPhonemize */
importScripts('vendor/ort.wasm.min.js', 'vendor/piper_phonemize.js');

const VENDOR = new URL('vendor/', self.location.href).href;
const CACHE_NAME = 'piper-voices-v1';

ort.env.wasm.wasmPaths = VENDOR;
ort.env.wasm.numThreads = self.crossOriginIsolated
  ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
  : 1;

// ---------------------------------------------------------------- phonemizer

// espeak-ng keeps global state that corrupts when one WASM instance runs main()
// many times (it crashes after ~60 calls with "memory access out of bounds").
// So every call gets a fresh instance. The compiled module and the 18 MB
// espeak data are fetched once and shared, so a new instance costs ~20 ms.
let phonemizerAssets = null;

function getPhonemizerAssets() {
  phonemizerAssets ??= (async () => {
    const [wasmModule, data] = await Promise.all([
      WebAssembly.compileStreaming(fetch(VENDOR + 'piper_phonemize.wasm')),
      fetch(VENDOR + 'piper_phonemize.data').then((r) => r.arrayBuffer()),
    ]);
    return { wasmModule, data };
  })();
  phonemizerAssets.catch(() => { phonemizerAssets = null; });
  return phonemizerAssets;
}

/** Returns a list of phoneme strings (one entry per IPA symbol) for each sentence espeak finds. */
async function phonemize(text, espeakVoice) {
  const { wasmModule, data } = await getPhonemizerAssets();
  const out = [];
  const errors = [];
  const mod = await createPiperPhonemize({
    print: (line) => out.push(line),
    printErr: (line) => errors.push(line),
    noInitialRun: true,
    getPreloadedPackage: () => data,
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(wasmModule, imports).then((instance) => done(instance, wasmModule));
      return {};
    },
  });
  mod.callMain([
    '-l', espeakVoice,
    '--input', JSON.stringify([{ text }]),
    '--espeak_data', '/espeak-ng-data',
  ]);
  if (!out.length) {
    throw new Error('Phonemizer produced no output' + (errors.length ? ': ' + errors.join(' ') : ''));
  }
  return out.map((line) => JSON.parse(line).phonemes);
}

// ---------------------------------------------------------------- voices

const voices = new Map(); // key -> Promise<{session, config}>

async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`);
  const total = +(res.headers.get('Content-Length') || 0);
  const reader = res.body.getReader();
  const parts = [];
  let loaded = 0;
  let lastReport = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    const now = performance.now();
    if (now - lastReport > 150) { lastReport = now; onProgress?.(loaded, total); }
  }
  onProgress?.(loaded, total || loaded);
  return new Blob(parts);
}

async function cachedFetch(url, onProgress) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(url);
  if (hit) return hit.arrayBuffer();
  const blob = await fetchWithProgress(url, onProgress);
  await cache.put(url, new Response(blob, { headers: { 'Content-Length': String(blob.size) } }));
  return blob.arrayBuffer();
}

function loadVoice(voice) {
  const key = voice.key;
  if (!voices.has(key)) {
    const p = (async () => {
      const configBuf = await cachedFetch(voice.url + '.json');
      const config = JSON.parse(new TextDecoder().decode(configBuf));
      const model = await cachedFetch(voice.url, (loaded, total) => {
        self.postMessage({ type: 'download', voice: key, loaded, total: total || voice.size });
      });
      const session = await ort.InferenceSession.create(model, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      return { session, config };
    })();
    p.catch(() => voices.delete(key));
    voices.set(key, p);
    // Keep at most two models in memory.
    if (voices.size > 2) {
      const oldest = voices.keys().next().value;
      const old = voices.get(oldest);
      voices.delete(oldest);
      old.then(({ session }) => session.release?.()).catch(() => {});
    }
  }
  return voices.get(key);
}

// ---------------------------------------------------------------- synthesis

function phonemesToIds(phonemes, idMap) {
  const pad = idMap['_'] ?? [0];
  const ids = [...(idMap['^'] ?? [1]), ...pad];
  for (const p of phonemes) {
    const id = idMap[p];
    if (!id) continue; // unknown symbol: skip, as Piper does
    ids.push(...id, ...pad);
  }
  ids.push(...(idMap['$'] ?? [2]));
  return ids;
}

/**
 * Splits the phoneme stream on spaces to estimate how long each word takes.
 * Returns one weight per space-separated phoneme word, plus a trailing pause
 * weight for punctuation. The offscreen document matches these to the words on
 * the page; if the counts disagree it falls back to character lengths.
 */
function wordWeights(sentences) {
  const weights = [];
  for (const phonemes of sentences) {
    let cur = 0;
    let pause = 0;
    const flush = () => {
      if (cur > 0) weights.push([cur, pause]);
      else if (weights.length) weights[weights.length - 1][1] += pause;
      cur = 0; pause = 0;
    };
    for (const p of phonemes) {
      if (p === ' ') flush();
      else if (/^[.,;:!?…—–-]$/.test(p)) pause += p === ',' ? 3 : 5;
      else if (p !== 'ˈ' && p !== 'ˌ' && p !== 'ː') cur += 1;
    }
    flush();
  }
  return weights;
}

async function synth({ voice, text, speaker, lengthScale }) {
  const { session, config } = await loadVoice(voice);
  const sampleRate = config.audio?.sample_rate ?? 22050;
  const idMap = config.phoneme_id_map;
  const inf = config.inference ?? {};

  let sentences;
  if (config.phoneme_type === 'text') {
    sentences = [Array.from(text.normalize('NFD'))];
  } else {
    sentences = await phonemize(text, config.espeak?.voice ?? 'en-us');
  }

  const scales = new ort.Tensor('float32', Float32Array.from([
    inf.noise_scale ?? 0.667,
    (inf.length_scale ?? 1) * lengthScale,
    inf.noise_w ?? 0.8,
  ]), [3]);
  const hasSpeakers = (config.num_speakers ?? 1) > 1;

  const parts = [];
  for (const phonemes of sentences) {
    const ids = phonemesToIds(phonemes, idMap);
    if (ids.length <= 3) continue;
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales,
    };
    if (hasSpeakers) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker ?? 0)]), [1]);
    const out = await session.run(feeds);
    parts.push(out.output.data);
  }

  const length = parts.reduce((n, p) => n + p.length, 0);
  const pcm = new Float32Array(length);
  let offset = 0;
  for (const p of parts) { pcm.set(p, offset); offset += p.length; }
  return { pcm, sampleRate, wordWeights: wordWeights(sentences) };
}

// ---------------------------------------------------------------- messaging

self.onmessage = async ({ data: msg }) => {
  try {
    if (msg.type === 'load') {
      await loadVoice(msg.voice);
      self.postMessage({ id: msg.id, ok: true });
    } else if (msg.type === 'synth') {
      const result = await synth(msg);
      self.postMessage({ id: msg.id, ok: true, ...result }, [result.pcm.buffer]);
    } else if (msg.type === 'warmup') {
      await getPhonemizerAssets();
      self.postMessage({ id: msg.id, ok: true });
    }
  } catch (e) {
    self.postMessage({ id: msg.id, ok: false, error: String(e?.message || e) });
  }
};
