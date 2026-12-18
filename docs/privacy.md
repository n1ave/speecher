# Privacy policy

*Applies to Speecher version 0.1.0 and later. Last updated 17 December 2026.*

Speecher is designed so that what you read stays on your computer.

## What Speecher does with your data

| Data | What happens to it |
|---|---|
| **Text you select and have read aloud** | Processed only inside your browser, on your device: split into sentences, converted to phonemes and synthesised by the voice model. It is never sent to any server, never stored and never logged. |
| **Settings** (voice, speaker, speed, highlighting) | Stored with Chrome's `storage.sync`. If Chrome sync is on, Chrome syncs them between your signed-in browsers. Speecher's authors can't see them. |
| **Downloaded voice models** | Stored in the extension's local Cache Storage on your device until you delete them (popup → *Manage*) or remove the extension. |
| **Page content** | The content script reads the text you have selected only when you ask it to read (shortcut or right-click). It doesn't read, collect or send anything else from pages you visit. |

Speecher has **no accounts, analytics, telemetry, advertising, tracking or
remote logging**, and it doesn't sell or share data with anyone.

## Network requests

The only network requests Speecher makes are downloads of voice files from
`huggingface.co` (and the Hugging Face CDN it redirects to), the first time you
use or preview a voice. Like any web server, Hugging Face receives your IP
address, your browser's user agent and the name of the voice file. Their handling
of that information is covered by the
[Hugging Face privacy policy](https://huggingface.co/privacy).

## Permissions and why they're needed

| Permission | Reason |
|---|---|
| Content script on all sites | To read the text you select, show the mini player and highlight words as they are read. Nothing happens until you start a reading. |
| `offscreen` | To run the speech engine and play audio in the background. |
| `storage`, `unlimitedStorage` | To save settings and keep downloaded voices (60–110 MB each) from being evicted. |
| `contextMenus` | The right-click *Read aloud* option. |
| `scripting`, `activeTab` | To set up the page script in tabs that were already open when Speecher was installed. |
| Access to `huggingface.co` | To download voice models. |

## Contact

Questions or concerns: open an issue at https://github.com/n1ave/speecher/issues.
