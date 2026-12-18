// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Offscreen document: owns the TTS worker and the AudioContext.
// Synthesises chunks a few ahead of playback, plays them back-to-back without
// gaps, and reports state + word timings to the page that asked for speech.

const LOOKAHEAD = 2; // chunks synthesised ahead of the one playing

const worker = new Worker('tts-worker.js');
let reqId = 0;
const pending = new Map();

worker.onmessage = ({ data }) => {
  if (data.type === 'download') {
    if (session && session.settings.voice.key === data.voice) {
      emit({ type: 'state', state: 'downloading', loaded: data.loaded, total: data.total });
    }
    return;
  }
  const p = pending.get(data.id);
  if (!p) return;
  pending.delete(data.id);
  data.ok ? p.resolve(data) : p.reject(new Error(data.error));
};

function call(msg, transfer) {
  const id = ++reqId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id }, transfer || []);
  });
}

// ---------------------------------------------------------------- session

let ctx = null;
let session = null;

/*
session = {
  id, target: {tabId, frameId} | null, settings: {voice, speaker, speed},
  chunks: [{text, offset, words: [[start,end],...]}]  (word offsets are absolute in the page text),
  nextSynth, synthBusy, ready: Map(index -> {buffer, wordStarts}),
  nextSchedule, scheduled: [{index, source, startAt, duration, wordStarts}],
  paused, done
}
*/

function emit(payload) {
  if (!session) return;
  chrome.runtime.sendMessage({
    target: 'relay',
    to: session.target,
    payload: { ...payload, session: session.id },
  }).catch(() => {});
}

function getCtx() {
  if (!ctx || ctx.state === 'closed') ctx = new AudioContext({ latencyHint: 'playback' });
  return ctx;
}

function stopSession(reason = 'stopped') {
  if (!session) return;
  const s = session;
  for (const item of s.scheduled) {
    item.source.onended = null;
    try { item.source.stop(); } catch {}
  }
  s.scheduled = [];
  s.ready.clear();
  s.done = true;
  emit({ type: 'state', state: reason });
  session = null;
}

async function start({ id, to, chunks, settings }) {
  stopSession('stopped');
  const c = getCtx();
  if (c.state === 'suspended') await c.resume();
  session = {
    id, target: to, chunks, settings,
    gen: 0,
    nextSynth: 0, synthBusy: false, ready: new Map(),
    nextSchedule: 0, scheduled: [],
    paused: false, done: false,
  };
  emit({ type: 'state', state: 'loading', index: 0, total: chunks.length });
  pump();
}

function playingIndex(s) {
  return s.scheduled.length ? s.scheduled[0].index : s.nextSchedule;
}

/** Start synthesising the next chunk if we're not too far ahead of playback. */
function pump() {
  const s = session;
  if (!s || s.done || s.synthBusy) return;
  if (s.nextSynth >= s.chunks.length) return;
  if (s.nextSynth - playingIndex(s) > LOOKAHEAD) return;

  const index = s.nextSynth++;
  const gen = s.gen;
  const chunk = s.chunks[index];
  const { voice, speaker, speed } = s.settings;
  s.synthBusy = true;
  call({ type: 'synth', voice, speaker, text: chunk.text, lengthScale: 1 / speed })
    .then((res) => {
      if (session !== s || s.done) return;
      s.synthBusy = false;
      if (gen !== s.gen) return pump(); // settings changed while synthesising: drop it
      const buffer = getCtx().createBuffer(1, res.pcm.length, res.sampleRate);
      buffer.copyToChannel(res.pcm, 0);
      s.ready.set(index, { buffer, wordStarts: wordTimings(chunk, res) });
      schedule();
      pump();
    })
    .catch((err) => {
      if (session !== s) return;
      s.synthBusy = false;
      console.error(err);
      emit({ type: 'state', state: 'error', message: err.message });
      stopSession('error');
    });
}

/** Queue ready chunks into the AudioContext so they play back-to-back. */
function schedule() {
  const s = session;
  if (!s || s.done) return;
  const c = getCtx();
  // Keep at most the playing chunk + one queued after it, so a speed or voice
  // change takes effect from the next sentence.
  while (s.scheduled.length < 2 && s.ready.has(s.nextSchedule)) {
    const index = s.nextSchedule++;
    const { buffer, wordStarts } = s.ready.get(index);
    s.ready.delete(index);

    const last = s.scheduled[s.scheduled.length - 1];
    const startAt = Math.max(last ? last.startAt + last.duration : 0, c.currentTime + 0.05);
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.connect(c.destination);
    source.start(startAt);
    const item = { index, source, startAt, duration: buffer.duration, wordStarts };
    source.onended = () => onEnded(s, item);
    s.scheduled.push(item);
    sendTiming(item);
    if (s.scheduled.length === 1 && !s.paused) {
      emit({ type: 'state', state: 'playing', index, total: s.chunks.length });
    }
  }
  if (!s.scheduled.length && s.nextSchedule < s.chunks.length && !s.paused) {
    // Waiting on synthesis (start of reading, or playback caught up).
    emit({ type: 'state', state: 'loading', index: s.nextSchedule, total: s.chunks.length });
  }
}

function onEnded(s, item) {
  if (session !== s) return;
  s.scheduled = s.scheduled.filter((x) => x !== item);
  if (s.scheduled.length === 0 && s.nextSchedule >= s.chunks.length) {
    stopSession('ended');
    return;
  }
  if (s.scheduled.length) {
    emit({ type: 'state', state: s.paused ? 'paused' : 'playing', index: s.scheduled[0].index, total: s.chunks.length });
  }
  schedule();
  pump();
}

function sendTiming(item) {
  const c = getCtx();
  const latency = (c.outputLatency || c.baseLatency || 0) * 1000;
  emit({
    type: 'timing',
    index: item.index,
    // ms until this chunk is heard (negative when it is already playing)
    startsInMs: (item.startAt - c.currentTime) * 1000 + latency,
    durationMs: item.duration * 1000,
    wordStartsMs: item.wordStarts,
  });
}

/** Estimate when each word of a chunk starts, in ms from the chunk's start. */
function wordTimings(chunk, { pcm, sampleRate, wordWeights }) {
  const words = chunk.words;
  if (!words.length) return [];
  // Find where speech actually starts and stops inside the clip.
  const threshold = 0.02;
  let head = 0, tail = pcm.length - 1;
  while (head < pcm.length && Math.abs(pcm[head]) < threshold) head++;
  while (tail > head && Math.abs(pcm[tail]) < threshold) tail--;
  if (head >= tail) { head = 0; tail = pcm.length; }

  let weights;
  if (wordWeights.length === words.length) {
    weights = wordWeights;
  } else {
    // Phoneme words don't line up with page words (numbers, abbreviations...):
    // fall back to character counts, with a pause after punctuation.
    weights = words.map(([a, b]) => {
      const after = chunk.text.slice(b - chunk.offset, b - chunk.offset + 2);
      return [b - a, /[,;:]/.test(after) ? 3 : /[.!?…]/.test(after) ? 5 : 0];
    });
  }
  const total = weights.reduce((n, [w, p]) => n + w + p, 0) || 1;
  const span = (tail - head) / sampleRate * 1000;
  const starts = [];
  let acc = 0;
  for (const [w, p] of weights) {
    starts.push(head / sampleRate * 1000 + (acc / total) * span);
    acc += w + p;
  }
  return starts;
}

async function pause() {
  const s = session;
  if (!s || s.paused) return;
  s.paused = true;
  await getCtx().suspend();
  emit({ type: 'state', state: 'paused', index: playingIndex(s), total: s.chunks.length });
}

async function resume() {
  const s = session;
  if (!s || !s.paused) return;
  s.paused = false;
  await getCtx().resume();
  for (const item of s.scheduled) sendTiming(item);
  emit({ type: 'state', state: s.scheduled.length ? 'playing' : 'loading', index: playingIndex(s), total: s.chunks.length });
  schedule();
}

/** Voice or speed changed mid-read: re-synthesise everything not yet queued. */
function updateSettings(settings) {
  const s = session;
  if (!s) return;
  const prev = s.settings;
  s.settings = { ...prev, ...settings };
  const changed = prev.voice.key !== s.settings.voice.key
    || prev.speaker !== s.settings.speaker
    || prev.speed !== s.settings.speed;
  if (!changed) return;
  s.gen++;
  s.ready.clear();
  s.nextSynth = s.nextSchedule;
  pump();
}

// ---------------------------------------------------------------- messages

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  switch (msg.type) {
    case 'speak': start(msg); break;
    case 'pause': pause(); break;
    case 'resume': resume(); break;
    case 'toggle': session?.paused ? resume() : pause(); break;
    case 'stop': stopSession('stopped'); break;
    case 'settings': updateSettings(msg.settings); break;
    case 'preload': call({ type: 'load', voice: msg.voice }).catch((e) => console.warn(e)); break;
    case 'status':
      sendResponse(session
        ? { active: true, paused: session.paused, session: session.id, target: session.target }
        : { active: false });
      return;
  }
  sendResponse({ ok: true });
});

call({ type: 'warmup' }).catch((e) => console.warn('warmup failed', e));
