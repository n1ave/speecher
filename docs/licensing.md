# Licensing

## Speecher's licence: GPL-3.0-or-later

Speecher is licensed under the **GNU General Public License, version 3 or (at
your option) any later version**. See [`LICENSE`](../LICENSE).

### Why the GPL

The extension bundles a WebAssembly build of **eSpeak NG**, which turns text into
phonemes (speech sounds) before the voice model runs. eSpeak NG is
GPL-3.0-or-later, and its compiled code and language data are part of every copy
of Speecher (`extension/vendor/piper_phonemize.wasm` and `.data`). Distributing
GPL code as part of a combined program means the combined program has to be
distributed under the GPL too.

The npm package these files come from (`@diffusionstudio/piper-wasm`) declares
itself MIT. That applies to the packaging, not to the eSpeak NG code compiled
inside it.

The other bundled components (ONNX Runtime Web, piper-phonemize, nlohmann/json)
are MIT-licensed. MIT is compatible with the GPL, so they can be combined; their
notices just have to be kept. See [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## What the GPL requires when you distribute Speecher

Whenever you give anyone a copy, whether through the Chrome Web Store, a zip or
anything else:

1. **Licence and notices travel with it.** `npm run build` copies the GPL text,
   `THIRD_PARTY_NOTICES.md` and every licence in `licenses/` into
   `extension/vendor/LICENSES/`, so they're inside every package.
   The About page in the extension links to them.
2. **Source code is available.** Speecher's source is public at
   https://github.com/n1ave/speecher. The About page and store listing should
   link to it.
3. **Recipients get the same rights.** You can't add restrictions on top of the
   GPL, for example a licence key that stops people from modifying or
   redistributing the code.

### Known gap: source for the prebuilt phonemizer

The GPL asks for the *corresponding source* of the object code you distribute,
meaning the exact source and build scripts. `piper_phonemize.wasm` was built by a
third party from upstream `master` branches (see
`node_modules/@diffusionstudio/piper-wasm/README.md`), and the exact commits
aren't recorded. Linking to the upstream repositories is reasonable for a hobby
project, but to be fully compliant before a wide release:

- build `piper_phonemize.{js,wasm,data}` yourself from **pinned commits** of
  `rhasspy/espeak-ng` and `piper-phonemize` (the recipe is in that README), and
- commit the build script and record the commit hashes, or publish the exact
  source archive alongside each release.

This also removes the dependency on an unmaintained third-party package.

## Voice models

Voices are **not** distributed with Speecher. The user's browser downloads them
from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). The
repository is marked MIT overall, but each voice's licence depends on its training
dataset, and is stated in that voice's `MODEL_CARD`. Some are public domain or
CC BY, and some are **non-commercial** or research-only.

This matters if:

- you **bundle** a voice in the extension: you're then distributing it, so its
  licence applies to you directly;
- you **charge money** for Speecher, or for features built around particular
  voices: stick to voices whose licence allows commercial use;
- users **publish or sell** generated audio: the Terms of Use make that their
  responsibility, but you could help by showing each voice's licence in the popup.

## Can Speecher have a paid tier?

Yes. The GPL allows selling software and charging for services. What it doesn't
allow is restricting the GPL-covered code itself. Practical options:

- charge for **services** that run on your servers (sync, cloud voices, hosted
  features), which the GPL doesn't cover;
- sell the convenience of the store-installed, supported build. Anyone can still
  build the same code for free, so this works best together with services;
- keep proprietary features in a **separate program** that talks to Speecher at
  arm's length (for example, a web service), rather than in the GPL extension.

A paid tier also raises the voice-licence point above. Get legal advice before
launching one.

## Licence headers

Each source file starts with:

```js
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
```

Add the same header to new files.

*This document explains the project's reasoning; it isn't legal advice.*
