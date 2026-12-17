# Speecher — Piper read-aloud for Chrome

Select text on any page, press **Alt+Shift+R**, and it's read aloud in a natural
[Piper](https://github.com/rhasspy/piper) neural voice. Everything runs on your
machine: the espeak-ng phonemizer and the voice model run as WebAssembly inside
the extension. The only network access is the one-time download of each voice
model from Piper's Hugging Face repository. After that, the voice works offline.

## Install

```bash
npm install
npm run build        # copies the WASM runtimes into extension/vendor, builds the voice list and icons
```

Then load it into Chrome. Speecher isn't on the Chrome Web Store, so you install it
from the folder with **Load unpacked**:

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (the switch in the top-right corner).
3. Click **Load unpacked** (top-left, appears once Developer mode is on).
4. In the folder picker, select the **`extension`** folder inside this project
   (`speecher/extension/`, the one containing `manifest.json`), not the project root.
5. Speecher appears in the list. Pin it from the puzzle-piece menu in the toolbar
   to keep the settings icon visible.

After you change the code or run `npm run build` again, click the reload icon on
Speecher's card in `chrome://extensions` to pick up the changes.

## Use

| Action | How |
| --- | --- |
| Read the selection | **Alt+Shift+R**, or right-click → *Read aloud* |
| Pause / resume | **Alt+Shift+P**, **Alt+Shift+R** with nothing selected, or the mini player |
| Stop | **Alt+Shift+X**, or ■ in the mini player |
| Settings | Click the toolbar icon |

To change the keys, go to `chrome://extensions/shortcuts` (the popup has a link).
If Chrome shows a shortcut as *Not set*, another extension already uses that key.
Assign a different one there.

The first time you use a voice it downloads (60–110 MB for most voices). The mini
player shows the progress. Later reads start in about a second.

**Settings (popup):** language, voice (every voice in Piper's catalog, ✓ marks the
downloaded ones), speaker for multi-speaker voices, speed (0.5–2.5×), and highlighting
(off / sentence / word). You can also preview a voice and delete downloaded voices.

**Highlighting:** the sentence being read gets a light tint and the current word a
stronger one. The page scrolls to follow along, but it stops following for a few
seconds after you scroll yourself. Piper doesn't report word timings, so word
positions are estimated from phoneme counts. They're close but not exact.
Highlighting uses the CSS Custom Highlight API, so the page's DOM is never changed.
Text selected inside an input or textarea is read without highlighting.

## How it works

```
content.js ──speak(chunks)──▶ background.js ──▶ offscreen.html/js ──▶ tts-worker.js
 (selection,                   (shortcuts,        (AudioContext,        (espeak-ng phonemizer +
  mini player,                  context menu,      gapless queue,        ONNX Runtime, voice
  highlights)  ◀──state/timing── routing)          pause/resume)         download + Cache Storage)
```

- `shared.js` splits text into sentence-sized chunks (the first is kept short so
  audio starts sooner) and records each word's offset.
- The offscreen engine synthesises up to 2 chunks ahead and queues them
  back-to-back. A change of speed or voice takes effect from the next chunk
  that isn't already queued.
- Speed uses Piper's `length_scale`, so the voice keeps its natural pitch.
- Extension pages are cross-origin isolated (COOP/COEP in the manifest), so ONNX
  Runtime can use several threads.

`npm run test:engine` runs the worker under Node against a real voice as a quick
check that synthesis works.

## Limitations

- Chrome's built-in PDF viewer: right-click → *Read aloud* works there, but
  without highlighting. The keyboard shortcut does not work in the PDF viewer.
- Pages Chrome doesn't let extensions run on (`chrome://`, the Web Store) can't be read.
