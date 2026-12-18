// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Content script: captures the selection, shows the mini player (top frame
// only) and highlights the sentence/word being read.
(() => {
  if (window.__speecher) return;
  window.__speecher = true;

  const isTop = window === window.top;

  // ============================================================ selection -> text map

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'OPTION', 'TEMPLATE', 'SVG']);
  const INLINE = /^(inline|contents|ruby)/;
  const blockCache = new WeakMap();

  function blockOf(node) {
    let el = node.parentElement;
    while (el) {
      let isBlock = blockCache.get(el);
      if (isBlock === undefined) {
        isBlock = !INLINE.test(getComputedStyle(el).display);
        blockCache.set(el, isBlock);
      }
      if (isBlock) return el;
      el = el.parentElement;
    }
    return null;
  }

  function visible(node) {
    const el = node.parentElement;
    if (!el) return false;
    for (let e = el; e; e = e.parentElement) if (SKIP.has(e.tagName.toUpperCase())) return false;
    return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : true;
  }

  /**
   * Walk the text nodes inside a Range and build the text to read plus a map
   * from text offsets back to DOM positions (for highlighting).
   */
  function mapRange(range) {
    const root = range.commonAncestorContainer;
    const segs = []; // {node, nodeStart, start, end}
    let text = '';
    let lastBlock;

    const preCache = new WeakMap();
    const isPre = (el) => {
      let v = preCache.get(el);
      if (v === undefined) { v = /^pre|break-spaces/.test(getComputedStyle(el).whiteSpace); preCache.set(el, v); }
      return v;
    };
    const lineBreak = () => { if (text && !text.endsWith('\n')) text += '\n'; };

    const add = (node, from, to) => {
      if (to <= from || !visible(node)) return;
      const block = blockOf(node);
      if (segs.length && block !== lastBlock) lineBreak();
      lastBlock = block;
      let chunk = node.data.slice(from, to);
      // Source line breaks in normal text render as spaces (same length keeps the map exact).
      if (!isPre(node.parentElement)) chunk = chunk.replace(/[\n\r]/g, ' ');
      segs.push({ node, nodeStart: from, start: text.length, end: text.length + chunk.length });
      text += chunk;
    };

    if (root.nodeType === Node.TEXT_NODE) {
      add(root, range.startOffset, range.endOffset);
    } else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: (n) => {
          if (!range.intersectsNode(n)) return NodeFilter.FILTER_REJECT;
          if (n.nodeType === Node.TEXT_NODE || n.tagName === 'BR') return NodeFilter.FILTER_ACCEPT;
          return NodeFilter.FILTER_SKIP;
        },
      });
      for (let n; (n = walker.nextNode());) {
        if (n.nodeType !== Node.TEXT_NODE) { lineBreak(); continue; }
        const from = n === range.startContainer ? range.startOffset : 0;
        const to = n === range.endContainer ? range.endOffset : n.data.length;
        add(n, from, to);
      }
    }
    return { text, segs };
  }

  /** DOM Range for text offsets [a, b) of a mapped selection. */
  function rangeFor(map, a, b) {
    const { segs } = map;
    const find = (pos, preferEnd) => {
      let lo = 0, hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (segs[mid].end < pos || (!preferEnd && segs[mid].end === pos)) lo = mid + 1;
        else hi = mid;
      }
      const s = segs[lo];
      const clamped = Math.min(Math.max(pos, s.start), s.end);
      return [s.node, s.nodeStart + clamped - s.start];
    };
    if (!segs.length) return null;
    try {
      const r = document.createRange();
      r.setStart(...find(a, false));
      r.setEnd(...find(b, true));
      return r;
    } catch {
      return null; // page changed under us
    }
  }

  function readSelection() {
    // Text fields: read the selected part of the value (no highlighting).
    const el = document.activeElement;
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|email)?$/.test(el.type)))) {
      const t = el.value?.slice(el.selectionStart, el.selectionEnd) || '';
      if (t.trim()) return { text: t, map: null };
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const plain = sel.toString();
    if (!plain.trim()) return null;
    const map = mapRange(sel.getRangeAt(0));
    if (map.text.replace(/\s/g, '').length < plain.replace(/\s/g, '').length * 0.5) {
      // Mapping missed most of it (shadow DOM, odd markup): read without highlighting.
      return { text: plain, map: null };
    }
    return { text: map.text, map };
  }

  // ============================================================ highlighting

  const hlSupported = 'highlights' in CSS && typeof Highlight === 'function';
  let reading = null; // {session, chunks, map, timings: Map, highlight}
  let rafId = 0;
  let lastWordKey = '';
  let userScrolledAt = 0;

  for (const ev of ['wheel', 'touchmove', 'keydown']) {
    addEventListener(ev, () => { userScrolledAt = performance.now(); }, { passive: true, capture: true });
  }

  function ensureHighlightStyle() {
    if (document.getElementById('speecher-hl-style')) return;
    const style = document.createElement('style');
    style.id = 'speecher-hl-style';
    style.textContent = `
      ::highlight(speecher-sentence) { background-color: rgba(99, 102, 241, 0.13); }
      ::highlight(speecher-word) { background-color: rgba(99, 102, 241, 0.38); }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearHighlights() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastWordKey = '';
    if (hlSupported) {
      CSS.highlights.delete('speecher-sentence');
      CSS.highlights.delete('speecher-word');
    }
  }

  function setHighlight(name, range) {
    if (!range) CSS.highlights.delete(name);
    else CSS.highlights.set(name, new Highlight(range));
  }

  function scrollIfNeeded(range) {
    if (performance.now() - userScrolledAt < 4000) return;
    const rect = range.getBoundingClientRect();
    if (!rect.height) return;
    if (rect.top < 40 || rect.bottom > innerHeight - 80) {
      const target = range.startContainer.parentElement;
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function tick() {
    rafId = 0;
    const r = reading;
    if (!r || r.paused || !r.map) return;
    const now = performance.now();
    // Latest chunk that has started playing.
    let current = null;
    for (const t of r.timings.values()) {
      if (t.t0 <= now && (!current || t.t0 > current.t0)) current = t;
    }
    if (current && now < current.t0 + current.durationMs + 300) {
      const chunk = r.chunks[current.index];
      const elapsed = now - current.t0;
      let w = -1;
      if (r.highlight === 'word') {
        for (let i = 0; i < current.wordStartsMs.length; i++) {
          if (current.wordStartsMs[i] <= elapsed) w = i; else break;
        }
      }
      const key = current.index + ':' + w;
      if (key !== lastWordKey) {
        lastWordKey = key;
        const end = chunk.offset + chunk.text.length;
        const sentence = rangeFor(r.map, chunk.offset, end);
        setHighlight('speecher-sentence', sentence);
        const word = w >= 0 && chunk.words[w] ? rangeFor(r.map, chunk.words[w][0], chunk.words[w][1]) : null;
        setHighlight('speecher-word', word);
        const anchor = word || sentence;
        if (anchor) scrollIfNeeded(anchor);
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  function startTicking() {
    if (!rafId && reading?.map && reading.highlight !== 'off' && hlSupported) rafId = requestAnimationFrame(tick);
  }

  // ============================================================ mini player (top frame)

  let player = null;

  const ICONS = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg>',
    spin: '<svg viewBox="0 0 24 24" class="spin"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-dasharray="36 60" stroke-linecap="round"/></svg>',
  };

  function createPlayer() {
    const host = document.createElement('speecher-player');
    host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; right: 20px; bottom: 20px;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        .pill {
          --bg: rgba(255,255,255,0.94); --fg: #1f2330; --muted: #6b7083; --line: rgba(15,20,40,0.10);
          --accent: #4f46e5; --accent-fg: #fff; --track: rgba(79,70,229,0.15);
          display: flex; align-items: center; gap: 6px;
          height: 44px; padding: 0 6px 0 6px; box-sizing: border-box;
          background: var(--bg); color: var(--fg);
          border: 1px solid var(--line); border-radius: 22px;
          box-shadow: 0 6px 24px rgba(15,20,40,0.16), 0 1px 3px rgba(15,20,40,0.08);
          backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
          font: 500 12.5px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
          position: relative; overflow: hidden; user-select: none;
          opacity: 0; transform: translateY(8px); transition: opacity .18s ease, transform .18s ease;
        }
        .pill.show { opacity: 1; transform: none; }
        @media (prefers-color-scheme: dark) {
          .pill { --bg: rgba(32,34,44,0.94); --fg: #eceef6; --muted: #9a9fb3; --line: rgba(255,255,255,0.10);
                  --accent: #818cf8; --accent-fg: #14162a; --track: rgba(129,140,248,0.2); }
        }
        button {
          all: unset; box-sizing: border-box; cursor: pointer; display: grid; place-items: center;
          width: 32px; height: 32px; border-radius: 50%; color: var(--fg); flex: none;
        }
        button:hover { background: var(--line); }
        button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
        button.main { background: var(--accent); color: var(--accent-fg); }
        button.main:hover { filter: brightness(1.08); background: var(--accent); }
        svg { width: 16px; height: 16px; fill: currentColor; }
        button.small svg { width: 13px; height: 13px; }
        .label { min-width: 92px; max-width: 170px; padding: 0 4px; color: var(--muted);
                 white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: grab; }
        .label:active { cursor: grabbing; }
        .bar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: var(--track); }
        .bar > i { display: block; height: 100%; width: 0; background: var(--accent); transition: width .3s ease; }
        .spin { animation: spin 0.9s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .close { width: 26px; height: 26px; color: var(--muted); }
      </style>
      <div class="pill" role="toolbar" aria-label="Speecher">
        <button class="main" title="Pause (Alt+Shift+P)" aria-label="Pause"></button>
        <div class="label" aria-live="polite"></div>
        <button class="small stop" title="Stop (Alt+Shift+X)" aria-label="Stop">${ICONS.stop}</button>
        <div class="bar"><i></i></div>
      </div>`;
    const pill = root.querySelector('.pill');
    const main = root.querySelector('.main');
    const label = root.querySelector('.label');
    const bar = root.querySelector('.bar > i');
    const stopBtn = root.querySelector('.stop');

    main.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'control', action: 'toggle' }));
    stopBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'control', action: 'stop' }));

    // Drag by the label.
    label.addEventListener('pointerdown', (e) => {
      const rect = host.getBoundingClientRect();
      const dx = e.clientX - rect.left, dy = e.clientY - rect.top;
      label.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const x = Math.min(Math.max(ev.clientX - dx, 4), innerWidth - rect.width - 4);
        const y = Math.min(Math.max(ev.clientY - dy, 4), innerHeight - rect.height - 4);
        host.style.left = x + 'px'; host.style.top = y + 'px';
        host.style.right = 'auto'; host.style.bottom = 'auto';
      };
      const up = () => { label.removeEventListener('pointermove', move); label.removeEventListener('pointerup', up); };
      label.addEventListener('pointermove', move);
      label.addEventListener('pointerup', up);
    });

    document.documentElement.appendChild(host);
    requestAnimationFrame(() => pill.classList.add('show'));

    let hideTimer = 0;
    return {
      update({ state, text, progress, mainIcon }) {
        clearTimeout(hideTimer);
        if (!host.isConnected) document.documentElement.appendChild(host);
        pill.classList.add('show');
        label.textContent = text;
        if (mainIcon) {
          main.innerHTML = ICONS[mainIcon];
          const isPause = mainIcon === 'pause';
          main.title = isPause ? 'Pause (Alt+Shift+P)' : 'Play (Alt+Shift+P)';
          main.setAttribute('aria-label', isPause ? 'Pause' : 'Play');
        }
        main.disabled = state === 'notice';
        main.style.display = state === 'notice' ? 'none' : '';
        stopBtn.style.display = state === 'notice' ? 'none' : '';
        if (progress != null) bar.style.width = Math.round(progress * 100) + '%';
      },
      hide(delay = 0) {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          pill.classList.remove('show');
          setTimeout(() => { if (!pill.classList.contains('show')) host.remove(); }, 250);
        }, delay);
      },
    };
  }

  function showPlayer(opts) {
    if (!isTop) return;
    player ??= createPlayer();
    player.update(opts);
  }

  function onState(msg) {
    const total = msg.total || reading?.chunks.length || 0;
    const pos = total ? (msg.index ?? 0) / total : 0;
    switch (msg.state) {
      case 'downloading': {
        const pct = msg.total ? Math.round((msg.loaded / msg.total) * 100) : 0;
        const mb = (msg.total / 1e6).toFixed(0);
        showPlayer({ state: 'loading', text: `Downloading voice ${pct}% of ${mb} MB`, progress: msg.loaded / (msg.total || 1), mainIcon: 'spin' });
        break;
      }
      case 'loading':
        showPlayer({ state: 'loading', text: 'Preparing…', progress: pos, mainIcon: 'spin' });
        break;
      case 'playing':
        showPlayer({ state: 'playing', text: total > 1 ? `Reading ${(msg.index ?? 0) + 1} of ${total}` : 'Reading', progress: (((msg.index ?? 0) + 0.5) / (total || 1)), mainIcon: 'pause' });
        break;
      case 'paused':
        showPlayer({ state: 'paused', text: 'Paused', mainIcon: 'play' });
        break;
      case 'ended':
        showPlayer({ state: 'ended', text: 'Finished', progress: 1, mainIcon: 'play' });
        player?.hide(1500);
        break;
      case 'stopped':
        player?.hide(0);
        break;
      case 'error':
        showPlayer({ state: 'error', text: msg.message ? `Error: ${msg.message}` : 'Something went wrong', mainIcon: 'play' });
        player?.hide(6000);
        break;
    }
  }

  // ============================================================ messages

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg?.type) {
      case 'read-selection': {
        const sel = readSelection();
        if (!sel) { sendResponse({ ok: false }); return; }
        (async () => {
          const settings = await Speecher.getSettings();
          const lang = document.documentElement.lang || undefined;
          const chunks = Speecher.buildChunks(sel.text, lang);
          if (!chunks.length) return sendResponse({ ok: false });
          clearHighlights();
          const res = await chrome.runtime.sendMessage({ type: 'speak', cmd: msg.cmd, chunks });
          reading = {
            session: res?.id, chunks, map: sel.map, timings: new Map(),
            highlight: hlSupported && sel.map ? settings.highlight : 'off', paused: false,
          };
          if (reading.highlight !== 'off') {
            ensureHighlightStyle();
            // Drop the browser's selection so our highlight is visible.
            window.getSelection()?.removeAllRanges();
          }
          sendResponse({ ok: true });
        })();
        return true;
      }

      case 'state': {
        const mine = reading && msg.session === reading.session;
        if (mine) {
          reading.paused = msg.state === 'paused';
          if (['ended', 'stopped', 'error'].includes(msg.state)) { clearHighlights(); reading = null; }
          else if (msg.state === 'playing') startTicking();
        }
        if (isTop) onState(msg);
        break;
      }

      case 'timing': {
        if (reading && msg.session === reading.session) {
          reading.timings.set(msg.index, {
            index: msg.index,
            t0: performance.now() + msg.startsInMs,
            durationMs: msg.durationMs,
            wordStartsMs: msg.wordStartsMs,
          });
          // Forget chunks that finished long ago.
          for (const k of reading.timings.keys()) if (k < msg.index - 2) reading.timings.delete(k);
          startTicking();
        }
        break;
      }

      case 'notice':
        showPlayer({ state: 'notice', text: msg.text });
        player?.hide(2500);
        break;
    }
  });
})();
