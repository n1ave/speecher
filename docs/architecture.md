# Architecture

Speecher is a Manifest V3 Chrome extension made of five cooperating parts. All
speech is generated locally: text goes through the **eSpeak NG phonemizer**
(text → phonemes) and then a **Piper VITS voice model** run by **ONNX Runtime
Web** (phonemes → audio), both compiled to WebAssembly.

```
 Web page                         Extension
┌──────────────────────┐   speak  ┌──────────────────┐  speak/control  ┌───────────────────┐  synth  ┌──────────────────┐
│ content.js           │ ───────▶ │ background.js    │ ──────────────▶ │ offscreen.js      │ ──────▶ │ tts-worker.js    │
│ · selection → text   │          │ (service worker) │                 │ (offscreen doc)   │         │ (Web Worker)     │
│ · chunking (shared.js)│ ◀─────── │ · shortcuts      │ ◀── relay ───── │ · AudioContext    │ ◀────── │ · eSpeak NG WASM │
│ · mini player        │  state/  │ · context menu   │                 │ · chunk pipeline  │  PCM +  │ · ONNX Runtime   │
│ · highlighting       │  timing  │ · message routing│                 │ · word timings    │ weights │ · voice cache    │
└──────────────────────┘          └──────────────────┘                 └───────────────────┘         └──────────────────┘
                                          ▲                                                                   │
                                          │ settings (chrome.storage.sync)              voice download (once) │
                                  ┌───────┴────────┐                                                          ▼
                                  │ popup.html/js  │                                          huggingface.co/rhasspy/piper-voices
                                  └────────────────┘
```

## Files

| File | Runs in | Responsibility |
|---|---|---|
| `manifest.json` | — | Permissions, commands (shortcuts), content script, COOP/COEP headers, CSP. |
| `background.js` | Service worker | Handles shortcuts and the context menu; creates the offscreen document; routes messages between pages, popup and engine; pushes setting changes to the engine. |
| `content.js` | Every page and frame (isolated world) | Reads the selection and maps it to DOM positions; asks for speech; shows the mini player (top frame only); draws highlights. |
| `shared.js` | Content script, service worker, popup, about page | Default settings, `getSettings()`, voice lookup, `buildChunks()` (text → sentence-sized chunks with word offsets). |
| `offscreen.html/js` | Offscreen document | Owns the `AudioContext` and the worker. Runs the synthesis pipeline, gapless playback, pause/resume/stop and live setting changes. Estimates word timings. |
| `tts-worker.js` | Dedicated worker inside the offscreen document | Downloads and caches voice models; phonemizes; runs the ONNX model; returns PCM audio. |
| `popup.html/js/css` | Toolbar popup | Settings, voice preview, downloaded-voice management. |
| `about.html/js/css` | Extension page | Version, disclaimer, terms, privacy, licences. |
| `voices.js` | Generated | Piper's voice catalog (`globalThis.PIPER_VOICES`), built by `scripts/build.mjs`. |
| `vendor/` | Generated | ONNX Runtime Web, the phonemizer and the licence texts, copied in by the build. |

## A reading, step by step

1. **Trigger.** The shortcut fires `chrome.commands.onCommand` in the service
   worker, which sends `read-selection` to every frame of the active tab. If the
   content script isn't there yet (tab opened before install), it's injected with
   `chrome.scripting` and the message is retried.
2. **Capture.** The frame with a selection walks the selection's text nodes
   (`mapRange`) and builds two things: the text to read, and a map from each text
   offset back to a `(textNode, offset)` pair. Block boundaries and `<br>` become
   line breaks; source-code line breaks inside normal text become spaces; hidden
   text, scripts and styles are skipped. Lengths are preserved, so the map stays
   exact.
3. **Chunk.** `buildChunks()` splits the text with `Intl.Segmenter` into
   sentences (merging false breaks after abbreviations like "Dr."), then lines,
   then pieces of at most 220 characters, preferring clause breaks. The first
   chunk is capped at 90 characters so audio starts sooner. Each chunk carries
   absolute word offsets from `Intl.Segmenter`'s word mode.
4. **Speak.** The content script sends the chunks to the service worker, which
   creates the offscreen document if needed and forwards them with the current
   settings and a session id.
5. **Synthesise.** The offscreen engine keeps up to two chunks synthesised ahead
   of the one playing (`LOOKAHEAD = 2`). For each chunk the worker:
   - creates a **fresh** eSpeak NG instance from the cached compiled module and
     data. Reusing one instance corrupts eSpeak's global state after about 60
     calls, and a fresh one costs about 20 ms;
   - phonemizes the text and maps phonemes to model IDs with the voice's own
     `phoneme_id_map` (`^` start, `_` padding between phonemes, `$` end);
   - runs the model with `scales = [noise_scale, length_scale / speed, noise_w]`,
     plus `sid` for multi-speaker voices;
   - returns Float32 PCM and per-word *weights* (phoneme counts, plus pause
     weight for punctuation).
6. **Play.** Chunks are queued as `AudioBufferSourceNode`s back to back on one
   `AudioContext`, with at most the playing chunk plus one more queued. Each
   source's `onended` schedules the next.
7. **Time words.** For each chunk, the engine trims leading and trailing silence
   and spreads the speech across the words in proportion to their weights. If
   eSpeak's word count doesn't match the page's (numbers, abbreviations), it
   falls back to character counts. It sends the page a `timing` message: the
   chunk's start time relative to now (including output latency), its duration and
   each word's start.
8. **Highlight.** The content script runs a `requestAnimationFrame` loop. It finds
   the current chunk and word from those timings, turns offsets into `Range`s via
   the map, and registers them with the **CSS Custom Highlight API**
   (`::highlight(speecher-sentence)`, `::highlight(speecher-word)`). The page's
   DOM is never modified. The page scrolls to keep the word in view, except within
   4 s of the user scrolling.
9. **Finish.** When the last source ends, the engine emits `ended`; highlights
   clear and the player fades out.

## Messages

All messages use `chrome.runtime.sendMessage` or `chrome.tabs.sendMessage`.

| From → to | Message | Purpose |
|---|---|---|
| background → content | `{type: 'read-selection', cmd}` | Read your selection, if you have one. |
| background → content | `{type: 'notice', text}` | Show a short notice in the player. |
| content → background | `{type: 'speak', cmd, chunks}` → `{id}` | Start a reading; returns the session id. |
| content / popup → background | `{type: 'control', action: 'toggle' \| 'pause' \| 'resume' \| 'stop'}` | Player buttons. |
| popup → background | `{type: 'preview', text}`, `{type: 'status'}` | Voice preview; engine state. |
| background → offscreen | `{target: 'offscreen', type: 'speak' \| 'toggle' \| 'pause' \| 'resume' \| 'stop' \| 'settings' \| 'preload' \| 'status'}` | Engine control. |
| offscreen → background → page | `{target: 'relay', to: {tabId, frameId}, payload}` | Engine events, forwarded to the originating frame and to the top frame (which hosts the player). |
| payload | `{type: 'state', state, index, total, loaded?, message?}` | `downloading`, `loading`, `playing`, `paused`, `ended`, `stopped`, `error`. |
| payload | `{type: 'timing', index, startsInMs, durationMs, wordStartsMs}` | Word timing for one chunk. |
| offscreen ↔ worker | `{id, type: 'warmup' \| 'load' \| 'synth', …}` | RPC; the worker also posts `{type: 'download', loaded, total}` progress. |

The popup also receives relayed engine events directly, which drives the
preview button.

## Design decisions

- **Offscreen document for audio.** MV3 service workers can't play audio and are
  shut down when idle. The offscreen document is created with reasons
  `AUDIO_PLAYBACK` and `WORKERS`; the second keeps it alive while paused (an
  audio-only offscreen document is closed after about 30 s of silence).
- **Synthesis in a worker.** Each sentence takes hundreds of milliseconds of
  CPU. Running it in a worker keeps the offscreen document responsive to
  pause/stop.
- **Word timing in the page.** The page receives a schedule and animates it
  with `requestAnimationFrame`, instead of the engine sending a message per
  word. Hidden documents (like the offscreen one) have their timers throttled;
  the visible page doesn't.
- **Speed via `length_scale`.** Changing the model's duration scale keeps natural
  pitch and timbre, which speeding up playback wouldn't. Live speed or voice
  changes drop the synthesised-but-not-queued chunks and resynthesise from the next
  unqueued chunk.
- **Cross-origin isolation.** `cross_origin_embedder_policy: require-corp` and
  `cross_origin_opener_policy: same-origin` make extension pages
  `crossOriginIsolated`, enabling `SharedArrayBuffer` so ONNX Runtime can use up to
  4 threads. Hugging Face serves CORS headers, so downloads still work.
- **Highlight API rather than DOM changes.** Wrapping words in `<span>`s breaks
  pages and frameworks; `CSS.highlights` paints over existing text without
  touching it.
- **Classic scripts everywhere.** The content script, service worker and worker
  share `shared.js` and `voices.js` as plain scripts, avoiding a bundler and
  module-loading differences between contexts.

## Storage

| Where | What |
|---|---|
| `chrome.storage.sync` | `voice`, `speaker`, `speed`, `highlight` (defaults in `shared.js`). |
| Cache Storage `piper-voices-v1` (extension origin) | Voice models and their `.onnx.json` configs, keyed by Hugging Face URL. Protected from eviction by `unlimitedStorage`. |
| Worker memory | Up to two loaded voice sessions; compiled phonemizer module and data. |
