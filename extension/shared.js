// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Shared helpers, loaded as a classic script by the service worker, content
// script and popup. Exposes globalThis.Speecher.
(() => {
  const DEFAULTS = {
    voice: 'en_US-lessac-medium',
    speaker: 0,
    speed: 1.0,
    highlight: 'word', // 'off' | 'sentence' | 'word'
  };

  const MAX_CHUNK = 220;   // characters per synthesis chunk
  const FIRST_CHUNK = 90;  // keep the first chunk short so audio starts quickly

  async function getSettings() {
    const stored = await chrome.storage.sync.get(DEFAULTS);
    return { ...DEFAULTS, ...stored };
  }

  function voiceInfo(key) {
    const v = (globalThis.PIPER_VOICES || []).find((x) => x.key === key);
    if (!v) return null;
    return { key: v.key, url: globalThis.PIPER_VOICE_BASE + v.path, size: v.size };
  }

  const ABBREV = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Prof|Sr|Jr|Mt|vs|approx|e\.g|i\.e)\.$/i;

  const hasSpeech = (s) => /[\p{L}\p{N}]/u.test(s);

  /** Split [start, end) of text into pieces no longer than max, preferring clause breaks, then spaces. */
  function splitLong(text, start, end, max) {
    const out = [];
    let s = start;
    while (end - s > max) {
      const window = text.slice(s, s + max);
      let cut = -1;
      const clause = /[,;:—–)]\s/g;
      for (let m; (m = clause.exec(window));) if (m.index > max * 0.3) cut = m.index + 1;
      if (cut < 0) cut = window.lastIndexOf(' ');
      if (cut <= 0) cut = max;
      out.push([s, s + cut]);
      s += cut;
      while (s < end && /\s/.test(text[s])) s++;
    }
    if (end > s) out.push([s, end]);
    return out;
  }

  /**
   * Break text into chunks for synthesis: roughly one sentence each, with
   * absolute word offsets so the page can highlight what's being read.
   * Returns [{text, offset, words: [[start, end], ...]}].
   */
  function buildChunks(text, lang) {
    const ranges = [];
    // Merge sentence breaks that follow common abbreviations ("Dr. Smith").
    const spans = [];
    for (const { index, segment } of new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text)) {
      const prev = spans[spans.length - 1];
      if (prev && ABBREV.test(text.slice(prev[0], prev[1]).trimEnd())) prev[1] = index + segment.length;
      else spans.push([index, index + segment.length]);
    }
    for (const [index, spanEnd] of spans) {
      let s = index, e = spanEnd;
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      if (e <= s || !hasSpeech(text.slice(s, e))) continue;
      // A single "sentence" spanning several lines (headings, list items with no
      // full stop) reads better as separate lines.
      const lines = [];
      let ls = s;
      for (let i = s; i <= e; i++) {
        if (i === e || text[i] === '\n') {
          let a = ls, b = i;
          while (a < b && /\s/.test(text[a])) a++;
          while (b > a && /\s/.test(text[b - 1])) b--;
          if (b > a && hasSpeech(text.slice(a, b))) lines.push([a, b]);
          ls = i + 1;
        }
      }
      for (const [a, b] of lines) {
        let from = a;
        if (ranges.length === 0) {
          const first = splitLong(text, a, b, FIRST_CHUNK)[0];
          ranges.push(first);
          from = first[1];
          while (from < b && /\s/.test(text[from])) from++;
        }
        if (b > from) ranges.push(...splitLong(text, from, b, MAX_CHUNK));
      }
    }

    const words = [];
    for (const w of new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)) {
      if (w.isWordLike) words.push([w.index, w.index + w.segment.length]);
    }

    let wi = 0;
    return ranges.filter(([a, b]) => hasSpeech(text.slice(a, b))).map(([a, b]) => {
      while (wi < words.length && words[wi][0] < a) wi++;
      const ws = [];
      while (wi < words.length && words[wi][1] <= b) ws.push(words[wi++]);
      return { text: text.slice(a, b).replace(/\s/g, ' '), offset: a, words: ws };
    });
  }

  globalThis.Speecher = { DEFAULTS, getSettings, voiceInfo, buildChunks };
})();
