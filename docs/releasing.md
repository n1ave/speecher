# Releasing

## 1. Prepare

1. Update `version` in `extension/manifest.json` and `package.json`. Chrome Web
   Store uploads must increase the version.
2. Add a section to [`CHANGELOG.md`](../CHANGELOG.md).
3. Run through the manual checklist in [development.md](development.md#testing).
4. If ONNX Runtime or the phonemizer changed, update `THIRD_PARTY_NOTICES.md`,
   `licenses/` and the libraries table in `extension/about.html`.
5. Commit, tag (`git tag v0.2.0`) and push the tag. The GPL requires the source
   of each release to be available, and a tag makes that unambiguous.

## 2. Package

```bash
npm run package
```

This builds and writes `dist/speecher-<version>.zip` with `manifest.json` at the
root, plus the licence texts under `vendor/LICENSES/`. The zip is about 12 MB.

## 3. Chrome Web Store

First time only: register at the
[Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
(one-time US$5 fee, account verification).

1. **Upload** the zip (*New item*, or *Package → Upload new package* for updates).
2. **Store listing:** description, category (*Accessibility* or *Productivity*),
   the 128×128 icon, at least one 1280×800 or 640×400 screenshot, and optionally
   a 440×280 promo tile. Say clearly that Speecher *uses Piper voices* and is
   independent of the Piper project.
3. **Privacy practices:**
   - Single purpose: "Reads selected text aloud using on-device neural voices."
   - Permission justifications: copy from the table in [privacy.md](privacy.md#permissions-and-why-theyre-needed).
   - Data use: Speecher collects no user data. Tick the certifications that
     data isn't sold or transferred.
   - Privacy policy URL: publish [privacy.md](privacy.md), for example via GitHub
     Pages or the GitHub file URL, and link it.
   - Remote code: **No**. All code is in the package; voice models are data.
4. **Distribution:** *Public*, or *Unlisted* for a soft launch.
5. **Submit for review.** This usually takes a few days. Extensions with
   all-sites content scripts can take longer.

## 4. Microsoft Edge Add-ons (optional)

The same zip works. Register (free) at Partner Center and follow similar steps.

## 5. After release

- Create a GitHub release for the tag, attach the zip and paste the changelog.
- Watch the store dashboard for review feedback and crash reports.
