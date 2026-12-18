# Speecher — natural read-aloud for Chrome, on your device

Select text on any page, press **Alt+Shift+R**, and Speecher reads it aloud in a
natural-sounding neural voice. It uses voices from the open-source
[Piper](https://github.com/rhasspy/piper) project.

- **Private:** speech is generated entirely in your browser. The text you read
  never leaves your computer. No account, no tracking.
- **About 190 voices in about 40 languages**, downloaded once and then available
  offline.
- **Unobtrusive:** a small floating player with pause/resume and stop, and
  optional highlighting of the sentence and word being read.
- **Adjustable speed** from 0.5× to 2.5×, without the chipmunk effect.
- **Free software** under the GPL v3.

> Speecher is an independent project and isn't affiliated with the Piper project,
> Hugging Face or Google. See the [disclaimer and terms of use](TERMS_OF_USE.md).

## Quick start

```bash
npm install
npm run build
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

## Using it

| Action | How |
|---|---|
| Read the selection | **Alt+Shift+R**, or right-click → *Read aloud* |
| Pause / resume | **Alt+Shift+P**, **Alt+Shift+R** with nothing selected, or the mini player |
| Stop | **Alt+Shift+X**, or ■ in the mini player |
| Settings | Click the toolbar icon |

The first reading with a new voice downloads it (60–110 MB), and the mini player
shows the progress. The [user guide](docs/user-guide.md) covers settings,
highlighting and troubleshooting.

## Documentation

| Document | For |
|---|---|
| [User guide](docs/user-guide.md) | Installing, reading, settings, highlighting, troubleshooting |
| [Privacy policy](docs/privacy.md) | What data is used, network requests, permissions |
| [Terms of use & disclaimer](TERMS_OF_USE.md) | Conditions of use, warranty disclaimer, voice licences |
| [Architecture](docs/architecture.md) | How the extension works internally |
| [Development](docs/development.md) | Building, debugging, testing, updating dependencies |
| [Releasing](docs/releasing.md) | Packaging and publishing to the Chrome Web Store |
| [Licensing](docs/licensing.md) | Why Speecher is GPL, obligations, voice licences |
| [Third-party notices](THIRD_PARTY_NOTICES.md) | Bundled libraries and their licences |
| [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) | |

Inside the extension, the popup's **About, terms & licences** link opens the same
disclaimer, terms, privacy notice and library list.

## Built with

| Library | Role | Licence |
|---|---|---|
| [eSpeak NG](https://github.com/rhasspy/espeak-ng) | Text → phonemes | GPL-3.0-or-later |
| [piper-phonemize](https://github.com/rhasspy/piper-phonemize) | Piper's phonemizer front end | MIT |
| [nlohmann/json](https://github.com/nlohmann/json) | JSON in the phonemizer | MIT |
| [@diffusionstudio/piper-wasm](https://www.npmjs.com/package/@diffusionstudio/piper-wasm) | WebAssembly build of the above | MIT |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Runs the voice models | MIT |
| [Piper voices](https://huggingface.co/rhasspy/piper-voices) | Voice models, downloaded on demand (not bundled) | Per voice, see each `MODEL_CARD` |

## Licence

Copyright © 2026 n1ave. Speecher is free software: you can redistribute it and/or
modify it under the terms of the GNU General Public License as published by the
Free Software Foundation, either version 3 of the License, or (at your option)
any later version. It is distributed WITHOUT ANY WARRANTY. See [`LICENSE`](LICENSE).

Speecher is GPL because it bundles eSpeak NG. See [docs/licensing.md](docs/licensing.md)
for details, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for every bundled
component's licence.
