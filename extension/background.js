// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 n1ave. Part of Speecher; see LICENSE and THIRD_PARTY_NOTICES.md.
// Service worker: routes shortcuts, the context menu and page/popup requests
// to the offscreen audio engine, and relays its events back to the page.
importScripts('voices.js', 'shared.js');

const OFFSCREEN_URL = 'offscreen.html';
let creating = null;
let lastCommand = null; // {id, tabId, handled}

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  creating ??= chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
    justification: 'Run the Piper text-to-speech model and play its audio.',
  }).finally(() => { creating = null; });
  await creating;
}

async function toOffscreen(msg) {
  await ensureOffscreen();
  return chrome.runtime.sendMessage({ ...msg, target: 'offscreen' });
}

async function offscreenStatus() {
  if (!(await hasOffscreen())) return { active: false };
  try {
    return await chrome.runtime.sendMessage({ target: 'offscreen', type: 'status' });
  } catch {
    return { active: false };
  }
}

async function engineSettings() {
  const s = await Speecher.getSettings();
  const voice = Speecher.voiceInfo(s.voice) || Speecher.voiceInfo(Speecher.DEFAULTS.voice);
  return { voice, speaker: Number(s.speaker) || 0, speed: Number(s.speed) || 1 };
}

async function speak(chunks, target) {
  if (!chunks?.length) return null;
  const id = crypto.randomUUID();
  await toOffscreen({ type: 'speak', id, to: target, chunks, settings: await engineSettings() });
  return id;
}

/** Send a message to the content script in a tab; inject it first if needed. */
async function sendToTab(tabId, msg, frameId) {
  const opts = frameId == null ? undefined : { frameId };
  try {
    return await chrome.tabs.sendMessage(tabId, msg, opts);
  } catch {
    // Content script missing (tab opened before install/update): inject and retry.
    await chrome.scripting.executeScript({
      target: { tabId, ...(frameId == null ? {} : { frameIds: [frameId] }) },
      files: ['shared.js', 'content.js'],
    });
    return chrome.tabs.sendMessage(tabId, msg, opts);
  }
}

// ---------------------------------------------------------------- shortcuts

async function readSelectionCommand(tab) {
  if (!tab?.id) return;
  const cmd = { id: crypto.randomUUID(), tabId: tab.id, handled: false };
  lastCommand = cmd;
  try {
    // Every frame checks its own selection; the one that has some replies with 'speak'.
    await sendToTab(tab.id, { type: 'read-selection', cmd: cmd.id });
  } catch (e) {
    console.warn('Cannot reach this page:', e.message);
    return;
  }
  await new Promise((r) => setTimeout(r, 250));
  if (cmd.handled) return;
  // Nothing selected: act as play/pause for the current reading.
  const status = await offscreenStatus();
  if (status.active) {
    toOffscreen({ type: 'toggle' });
  } else {
    sendToTab(tab.id, { type: 'notice', text: 'Select some text, then press the shortcut.' }, 0).catch(() => {});
  }
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  tab ??= (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (command === 'read-selection') readSelectionCommand(tab);
  else if (command === 'toggle-pause') { if ((await offscreenStatus()).active) toOffscreen({ type: 'toggle' }); }
  else if (command === 'stop-reading') { if (await hasOffscreen()) toOffscreen({ type: 'stop' }); }
});

// ---------------------------------------------------------------- context menu

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'speecher-read',
    title: 'Read aloud',
    contexts: ['selection'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'speecher-read' || !tab?.id) return;
  const cmd = { id: crypto.randomUUID(), tabId: tab.id, handled: false };
  lastCommand = cmd;
  try {
    await sendToTab(tab.id, { type: 'read-selection', cmd: cmd.id }, info.frameId ?? 0);
    await new Promise((r) => setTimeout(r, 250));
  } catch {
    // Pages we can't script (e.g. the PDF viewer): fall through to plain text.
  }
  if (!cmd.handled && info.selectionText) {
    speak(Speecher.buildChunks(info.selectionText), null);
  }
});

// ---------------------------------------------------------------- messages

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return;

  // Offscreen engine -> page (and the top frame, which hosts the mini player).
  if (msg.target === 'relay') {
    const to = msg.to;
    if (to?.tabId != null) {
      chrome.tabs.sendMessage(to.tabId, msg.payload, { frameId: to.frameId ?? 0 }).catch(() => {});
      if (to.frameId) chrome.tabs.sendMessage(to.tabId, msg.payload, { frameId: 0 }).catch(() => {});
    }
    return;
  }

  switch (msg.type) {
    case 'speak': {
      if (lastCommand && msg.cmd === lastCommand.id) lastCommand.handled = true;
      const target = sender.tab ? { tabId: sender.tab.id, frameId: sender.frameId ?? 0 } : null;
      speak(msg.chunks, target).then((id) => sendResponse({ id }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    case 'preview': {
      speak(Speecher.buildChunks(msg.text), null).then((id) => sendResponse({ id }));
      return true;
    }
    case 'control': {
      (async () => {
        if (!(await hasOffscreen())) return sendResponse({ active: false });
        await chrome.runtime.sendMessage({ target: 'offscreen', type: msg.action });
        sendResponse({ ok: true });
      })();
      return true;
    }
    case 'status': {
      offscreenStatus().then(sendResponse);
      return true;
    }
    case 'preload': {
      engineSettings().then((s) => toOffscreen({ type: 'preload', voice: s.voice }));
      return;
    }
  }
});

// Voice/speed changes from the popup apply to the reading in progress.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'sync') return;
  if (!('voice' in changes || 'speed' in changes || 'speaker' in changes)) return;
  if (!(await hasOffscreen())) return;
  chrome.runtime.sendMessage({ target: 'offscreen', type: 'settings', settings: await engineSettings() }).catch(() => {});
});
