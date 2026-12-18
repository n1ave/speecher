# Third-party notices

Speecher is licensed under the GNU General Public License, version 3 or (at
your option) any later version. The full text is in [`LICENSE`](LICENSE).

The extension package bundles the third-party components below, in
`extension/vendor/`. Each one stays under its own licence. Full licence texts are
in [`licenses/`](licenses/), and `npm run build` copies them into the extension
package (`extension/vendor/LICENSES/`), so they ship with every copy.

| Component | Version | Shipped as | Licence |
|---|---|---|---|
| [eSpeak NG](https://github.com/rhasspy/espeak-ng) (rhasspy fork) | upstream `master` at build time (see below) | compiled into `piper_phonemize.wasm`; language data in `piper_phonemize.data` | GPL-3.0-or-later |
| [piper-phonemize](https://github.com/rhasspy/piper-phonemize) (wide-video fork) | upstream `master` at build time | compiled into `piper_phonemize.wasm` / `piper_phonemize.js` | MIT |
| [nlohmann/json](https://github.com/nlohmann/json) | as vendored by piper-phonemize | compiled into `piper_phonemize.wasm` | MIT |
| [@diffusionstudio/piper-wasm](https://www.npmjs.com/package/@diffusionstudio/piper-wasm) | 1.0.0 | the npm package that distributes the three items above | MIT (per its `package.json`) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | 1.22.0 | `ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm` | MIT, plus Microsoft's third-party notices |

## eSpeak NG

> eSpeak NG Text-to-Speech is released under the GPL version 3 or later license.

eSpeak NG's Unicode character database tools include data from the Unicode
Consortium under the Unicode data licence: [`licenses/espeak-ng-COPYING.UCD.txt`](licenses/espeak-ng-COPYING.UCD.txt).

Because the extension includes eSpeak NG in compiled form, the whole extension is
distributed under GPL-3.0-or-later. See [docs/licensing.md](docs/licensing.md)
for what that means and how source is made available.

**Source for the compiled files.** `piper_phonemize.{js,wasm,data}` are taken
unmodified from `@diffusionstudio/piper-wasm@1.0.0`. Its README says they were
built with Emscripten 3.1.47 from:

- eSpeak NG: https://github.com/rhasspy/espeak-ng
- piper-phonemize: https://github.com/wide-video/piper-phonemize
- build recipe: https://github.com/wide-video/piper-wasm

## piper-phonemize

MIT License, Copyright (c) 2023 Michael Hansen. Full text:
[`licenses/piper-phonemize-LICENSE.txt`](licenses/piper-phonemize-LICENSE.txt).

## nlohmann/json

MIT License, Copyright (c) 2013-2026 Niels Lohmann. Full text:
[`licenses/nlohmann-json-LICENSE.txt`](licenses/nlohmann-json-LICENSE.txt).

## @diffusionstudio/piper-wasm

Published on npm by Konstantin Paulus with `"license": "MIT"` in its
`package.json`. The package doesn't include a separate licence file. The files
it distributes are covered by the licences above.

## ONNX Runtime Web

MIT License, Copyright (c) Microsoft Corporation. Full text:
[`licenses/onnxruntime-LICENSE.txt`](licenses/onnxruntime-LICENSE.txt).

ONNX Runtime's WebAssembly build includes third-party code under its own
(permissive) licences. Microsoft lists it in
[`licenses/onnxruntime-ThirdPartyNotices.txt`](licenses/onnxruntime-ThirdPartyNotices.txt)
(taken from the v1.22.0 tag).

## Not bundled: Piper voice models

Voice models aren't part of the extension. The user's browser downloads them
on demand from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
on Hugging Face. The repository as a whole is marked MIT, but **each voice has its
own licence, set by the dataset it was trained on**. Some voices require
attribution or forbid commercial use. Each voice's `MODEL_CARD` in that
repository states its licence.
