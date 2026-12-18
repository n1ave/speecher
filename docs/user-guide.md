# User guide

## Installing

Speecher isn't on the Chrome Web Store yet, so you install it from the project
folder:

1. Build it once: `npm install && npm run build` (needs Node.js 18 or later).
2. Open `chrome://extensions` in Chrome (or any Chromium browser, version 116 or later).
3. Turn on **Developer mode** (the switch in the top-right corner).
4. Click **Load unpacked**, which appears once Developer mode is on.
5. Select the **`extension`** folder inside the project (the one containing
   `manifest.json`), not the project root.
6. Pin Speecher from the puzzle-piece menu so its icon stays in the toolbar.

Tabs that were open before you installed get Speecher's page script the first
time you use the shortcut. If anything seems stuck, refresh the tab.

## Reading text

1. Select text on a page.
2. Press **Alt+Shift+R**, or right-click the selection and choose **Read aloud**.

The first time you use a voice, it downloads (60–110 MB for most voices). The
mini player shows the progress. Later readings start in about a second, and the
voice then works offline.

### The mini player

A small pill appears in the bottom-right corner while Speecher is reading.

- **Round button**: pause and resume. It shows a spinner while the voice is
  downloading or the next sentence is being prepared.
- **Label**: what's happening, such as *Downloading voice 40%*, *Reading 3 of 12*
  or *Paused*. Drag the label to move the player.
- **■**: stop.
- **Thin bar along the bottom**: progress through the selection.

The player fades out when reading finishes.

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| **Alt+Shift+R** | Read the selection. With nothing selected, pause or resume. |
| **Alt+Shift+P** | Pause / resume |
| **Alt+Shift+X** | Stop |

To change them, open `chrome://extensions/shortcuts`; the popup has a **Change**
link. If a shortcut shows as *Not set*, another extension is already using
that key, so pick a different one.

### What gets read

- Text in the order it appears on the page. Headings, list items and paragraphs
  are read as separate sentences, even without a full stop.
- Hidden text, scripts and styles are skipped.
- Text selected inside an input box or text area is read, but without highlighting.
- Starting a new selection while something is playing replaces the current reading.

## Settings

Click the Speecher icon in the toolbar.

| Setting | What it does |
|---|---|
| **Language** | Filters the voice list. |
| **Voice** | Every voice in Piper's catalog. *x-low* and *low* quality voices are smaller and faster; *medium* is the best all-round choice; *high* sounds best but is slower to generate. ✓ marks downloaded voices. |
| **Speaker** | Only for voices with several speakers (for example *vctk* or *libritts*). |
| **Speed** | 0.5× to 2.5×. Speed changes how fast the voice speaks, without making it sound higher or lower. Changes apply within a sentence or two, including mid-reading. |
| **Highlight while reading** | *Off*, *Sentence* (tints the sentence being read) or *Word* (tints the sentence and marks the current word). |
| **Preview voice** | Plays a short sample, downloading the voice first if needed. |
| **Manage** | Lists downloaded voices with their sizes, with a **Delete** button for each. |
| **About, terms & licences** | Version, disclaimer, terms of use, privacy and the open-source licences. |

Settings sync between your browsers if Chrome sync is turned on.

## Highlighting

With highlighting on, the page follows along as text is read. It scrolls
automatically, but pauses following for a few seconds after you scroll yourself.

Piper doesn't report when each word is spoken, so Speecher estimates word
timing from the speech sounds in each word. It's usually close; numbers,
abbreviations and symbols are where it's most likely to drift. Highlighting
doesn't change the page's content and disappears when reading stops.

## Troubleshooting

| Problem | What to try |
|---|---|
| Nothing happens when I press the shortcut | Check `chrome://extensions/shortcuts` (the key may be *Not set* or taken). Refresh the tab. Some pages can't run extensions at all: `chrome://` pages, the Chrome Web Store and other extensions' pages. |
| "Select some text, then press the shortcut" | Nothing was selected in the page. In the built-in PDF viewer, use right-click → *Read aloud* instead. |
| Stuck on *Downloading voice* | The voice comes from huggingface.co. Check your connection and whether that site is blocked on your network. |
| An error shows in the player | Reload Speecher in `chrome://extensions`, refresh the tab and try again. If it keeps happening, report it with the voice name and roughly how much text you selected. |
| Speech is slow to start or stutters | Choose a *low* or *medium* voice instead of *high*, and close CPU-heavy tabs. On older computers, the first sentence can take a couple of seconds. |
| Words are pronounced wrongly | That's the phonemizer's (eSpeak NG's) pronunciation rules. Different voices for the same language share those rules, so switching voices rarely helps. |
| Highlighting is missing | It isn't available inside text boxes, PDFs or text that Speecher can't map back to the page (some unusual page structures). Reading still works. |
| I want the disk space back | Popup → **Manage** → **Delete**. Removing the extension deletes all voices. |

## Limitations

- Chrome's built-in PDF viewer: right-click reading works, without highlighting;
  the shortcut doesn't.
- Only the text you select is read. Speecher doesn't read whole pages, PDFs or
  documents on its own yet.
- Pronunciation and word-timing accuracy vary by language.
