# Contributing

Thanks for helping improve Speecher.

- **Bugs:** open an issue with your Chrome version, the voice, what you selected
  (or a link to the page) and what happened. Errors from the offscreen engine
  are in `chrome://extensions` → Speecher → *Inspect views: offscreen.html*.
- **Changes:** fork, branch and open a pull request. See
  [docs/development.md](docs/development.md) for setup, debugging and the manual
  test checklist, and [docs/architecture.md](docs/architecture.md) for how things
  fit together.
- **Licence:** Speecher is GPL-3.0-or-later. By contributing you agree that
  your contribution is licensed under the same terms. Start new source files with
  the SPDX header described in [docs/licensing.md](docs/licensing.md#licence-headers).
- **Dependencies:** new bundled libraries must be GPL-3.0-compatible, and must be
  added to `THIRD_PARTY_NOTICES.md`, `licenses/` and the table in
  `extension/about.html`.
