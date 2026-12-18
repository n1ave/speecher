// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Settings popup.
const VOICES = globalThis.PIPER_VOICES;
const CACHE_NAME = 'piper-voices-v1';
const $ = (id) => document.getElementById(id);

const SAMPLES = {
  en: 'Hello! This is how I sound when reading the web to you.',
  de: 'Hallo! So klinge ich, wenn ich dir Texte vorlese.',
  fr: 'Bonjour ! Voici ma voix quand je vous lis un texte.',
  es: '¡Hola! Así sueno cuando te leo un texto.',
  it: 'Ciao! Ecco come suono quando ti leggo un testo.',
  nl: 'Hallo! Zo klink ik als ik tekst voor je voorlees.',
  pt: 'Olá! É assim que eu soo quando leio um texto para você.',
  pl: 'Cześć! Tak brzmię, gdy czytam ci tekst.',
  ru: 'Привет! Вот так я звучу, когда читаю вам текст.',
  uk: 'Привіт! Ось так я звучу, коли читаю вам текст.',
  sv: 'Hej! Så här låter jag när jag läser text för dig.',
  no: 'Hei! Slik høres jeg ut når jeg leser tekst for deg.',
  da: 'Hej! Sådan lyder jeg, når jeg læser tekst op for dig.',
  fi: 'Hei! Tältä kuulostan, kun luen sinulle tekstiä.',
  tr: 'Merhaba! Size metin okurken sesim böyle.',
  cs: 'Ahoj! Takhle zním, když vám čtu text.',
  zh: '你好！这是我为你朗读文字时的声音。',
};

let settings;
let downloaded = new Set();
let previewSession = null;

const langLabel = (v) => `${v.langName} (${v.country})`;
const mb = (bytes) => `${Math.round(bytes / 1e6)} MB`;
const titleCase = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

async function refreshDownloads() {
  const cache = await caches.open(CACHE_NAME);
  const keys = await cache.keys();
  downloaded = new Set(
    keys.map((r) => r.url).filter((u) => u.endsWith('.onnx'))
      .map((u) => VOICES.find((v) => u.endsWith(v.path))?.key).filter(Boolean),
  );
  const list = VOICES.filter((v) => downloaded.has(v.key));
  const total = list.reduce((n, v) => n + v.size, 0);
  $('storage').textContent = list.length
    ? `Downloaded voices: ${list.length} · ${mb(total)}`
    : 'No voices downloaded yet';

  const ul = $('downloads');
  ul.replaceChildren();
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Voices download automatically the first time you use them.';
    ul.append(li);
  }
  for (const v of list) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = `${titleCase(v.name)} · ${v.quality.replace('_', '-')} · ${mb(v.size)}`;
    name.title = v.key;
    const del = document.createElement('button');
    del.className = 'link';
    del.textContent = 'Delete';
    del.onclick = async () => {
      const base = globalThis.PIPER_VOICE_BASE + v.path;
      await cache.delete(base);
      await cache.delete(base + '.json');
      refreshDownloads();
    };
    li.append(name, del);
    ul.append(li);
  }
  renderVoiceNote();
  markDownloadedOptions();
}

function fillLanguages() {
  const langs = new Map();
  for (const v of VOICES) if (!langs.has(v.lang)) langs.set(v.lang, langLabel(v));
  const sorted = [...langs].sort((a, b) => a[1].localeCompare(b[1]));
  $('lang').replaceChildren(...sorted.map(([code, label]) => new Option(label, code)));
}

function fillVoices(lang) {
  const list = VOICES.filter((v) => v.lang === lang);
  const order = { x_low: 0, low: 1, medium: 2, high: 3 };
  list.sort((a, b) => a.name.localeCompare(b.name) || order[a.quality] - order[b.quality]);
  $('voice').replaceChildren(...list.map((v) => new Option(`${titleCase(v.name)} — ${v.quality.replace('_', '-')}`, v.key)));
  markDownloadedOptions();
}

function markDownloadedOptions() {
  for (const opt of $('voice').options) {
    const v = VOICES.find((x) => x.key === opt.value);
    const base = `${titleCase(v.name)} — ${v.quality.replace('_', '-')}`;
    opt.textContent = downloaded.has(v.key) ? `${base}  ✓` : base;
  }
}

function fillSpeakers(voice) {
  const field = $('speakerField');
  if (!voice.speakers) { field.hidden = true; return; }
  field.hidden = false;
  $('speaker').replaceChildren(...voice.speakers.map(([name, id]) => new Option(titleCase(name), id)));
  const current = Number(settings.speaker) || 0;
  $('speaker').value = voice.speakers.some(([, id]) => id === current) ? current : voice.speakers[0][1];
}

function renderVoiceNote() {
  const v = VOICES.find((x) => x.key === settings.voice);
  if (!v) return;
  $('voiceNote').textContent = downloaded.has(v.key)
    ? 'Downloaded — works offline.'
    : `Downloads on first use (${mb(v.size)}).`;
}

function renderSpeed() {
  $('speed').value = settings.speed;
  $('speedOut').textContent = `${Number(settings.speed).toFixed(2)}×`;
}

function renderHighlight() {
  for (const b of $('highlight').querySelectorAll('button')) {
    b.setAttribute('aria-checked', String(b.dataset.value === settings.highlight));
  }
}

async function save(patch) {
  Object.assign(settings, patch);
  await chrome.storage.sync.set(patch);
}

function selectVoice(key) {
  const v = VOICES.find((x) => x.key === key) || VOICES.find((x) => x.key === Speecher.DEFAULTS.voice) || VOICES[0];
  $('lang').value = v.lang;
  fillVoices(v.lang);
  $('voice').value = v.key;
  fillSpeakers(v);
  renderVoiceNote();
  return v;
}

async function init() {
  settings = await Speecher.getSettings();
  fillLanguages();
  selectVoice(settings.voice);
  renderSpeed();
  renderHighlight();
  refreshDownloads();

  $('lang').onchange = () => {
    const lang = $('lang').value;
    fillVoices(lang);
    // Prefer a downloaded or medium-quality voice in the new language.
    const options = VOICES.filter((v) => v.lang === lang);
    const pick = options.find((v) => downloaded.has(v.key)) || options.find((v) => v.quality === 'medium') || options[0];
    $('voice').value = pick.key;
    $('voice').onchange();
  };
  $('voice').onchange = async () => {
    const v = VOICES.find((x) => x.key === $('voice').value);
    await save({ voice: v.key, speaker: v.speakers ? v.speakers[0][1] : 0 });
    fillSpeakers(v);
    renderVoiceNote();
  };
  $('speaker').onchange = () => save({ speaker: Number($('speaker').value) });

  let speedTimer;
  $('speed').oninput = () => {
    settings.speed = Number($('speed').value);
    renderSpeed();
    clearTimeout(speedTimer);
    speedTimer = setTimeout(() => save({ speed: settings.speed }), 250);
  };
  $('speedReset').onclick = () => { settings.speed = 1; renderSpeed(); save({ speed: 1 }); };

  $('highlight').onclick = (e) => {
    const value = e.target.closest('button')?.dataset.value;
    if (value) { save({ highlight: value }); renderHighlight(); }
  };

  $('preview').onclick = async () => {
    if (previewSession) {
      chrome.runtime.sendMessage({ type: 'control', action: 'stop' });
      return;
    }
    const v = VOICES.find((x) => x.key === settings.voice);
    const text = SAMPLES[v.lang.split('_')[0]] || SAMPLES.en;
    $('previewLabel').textContent = 'Starting…';
    const res = await chrome.runtime.sendMessage({ type: 'preview', text });
    previewSession = res?.id ?? null;
  };

  $('shortcuts').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  $('about').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('about.html') });
  $('version').textContent = `v${chrome.runtime.getManifest().version}`;
  $('manage').onclick = () => {
    const ul = $('downloads');
    ul.hidden = !ul.hidden;
    $('manage').textContent = ul.hidden ? 'Manage' : 'Done';
  };

  const commands = await chrome.commands.getAll();
  const read = commands.find((c) => c.name === 'read-selection');
  $('shortcut').textContent = read?.shortcut || 'Not set';

  const status = await chrome.runtime.sendMessage({ type: 'status' });
  if (status?.active) $('status').textContent = status.paused ? 'Paused' : 'Reading…';
}

// Engine events (preview progress, and status of any reading).
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.target !== 'relay') return;
  const p = msg.payload;
  if (p.type !== 'state') return;
  const isPreview = p.session === previewSession;
  const label = $('previewLabel');
  if (isPreview) {
    if (p.state === 'downloading') label.textContent = `Downloading ${Math.round((p.loaded / (p.total || 1)) * 100)}%`;
    else if (p.state === 'loading') label.textContent = 'Preparing…';
    else if (p.state === 'playing') label.textContent = 'Stop preview';
    else {
      label.textContent = p.state === 'error' ? `Error: ${p.message}` : 'Preview voice';
      previewSession = null;
      refreshDownloads();
    }
  }
  $('status').textContent = ({ playing: 'Reading…', paused: 'Paused', loading: 'Preparing…', downloading: 'Downloading…' })[p.state] || '';
});

init();
