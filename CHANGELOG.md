# Changelog

## Unreleased

- Added an **About, terms & licences** page in the extension, linked from the popup.
- Licensed Speecher under GPL-3.0-or-later (required by the bundled eSpeak NG)
  and added third-party notices. Licence texts now ship inside the package.
- Added `npm run package` to build a Chrome Web Store zip.
- Added full documentation in `docs/`.
- Voice catalog refreshed (193 voices).

## 0.1.0

- First version: read selected text aloud with Piper voices running locally.
- Shortcut, right-click menu, floating mini player with pause/resume/stop.
- Settings popup: language, voice, speaker, speed, highlighting, preview, manage
  downloaded voices.
- Sentence and estimated word highlighting with auto-scroll.
- Fixed a "memory access out of bounds" crash when reading long selections.
