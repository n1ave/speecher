// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// About page: fills in the version and a link to the current voice's model card.
document.getElementById('version').textContent = chrome.runtime.getManifest().version;

(async () => {
  const { voice } = await Speecher.getSettings();
  const v = (globalThis.PIPER_VOICES || []).find((x) => x.key === voice);
  if (!v) return;
  const dir = v.path.slice(0, v.path.lastIndexOf('/') + 1);
  const p = document.getElementById('currentVoice');
  p.append('Your current voice is ');
  const code = document.createElement('code');
  code.textContent = v.key;
  p.append(code, '. Check its licence in its ');
  const a = document.createElement('a');
  a.href = `https://huggingface.co/rhasspy/piper-voices/blob/main/${dir}MODEL_CARD`;
  a.textContent = 'model card';
  p.append(a, '.');
})();
