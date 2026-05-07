/**
 * SecureVault Background Service Worker
 * Central hub for message routing, session management, and alarms.
 */

import { isVaultInitialized, initializeVault, unlockVault, lockVault, isUnlocked, getSessionKey } from '../lib/auth.js';
import { getAllCredentials, getCredentialsForUrl, addCredential, updateCredential, deleteCredential, reEncryptAll } from '../lib/storage.js';

// ── Message Router ───────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch(err => sendResponse({ error: err.message }));
  return true; // keep channel open for async response
});

async function handleMessage(msg) {
  switch (msg.type) {
    case 'CHECK_INIT':
      return { initialized: await isVaultInitialized() };

    case 'INIT_VAULT':
      await initializeVault(msg.password);
      return { success: true };

    case 'CHECK_UNLOCKED':
      return { unlocked: isUnlocked() };

    case 'UNLOCK':
      await unlockVault(msg.password);
      // Notify all tabs so content scripts can auto-fill
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => {
          chrome.tabs.sendMessage(tab.id, { type: 'VAULT_UNLOCKED' }).catch(() => {});
        });
      });
      return { success: true };

    case 'LOCK':
      lockVault();
      return { success: true };

    case 'GET_ALL':
      return { credentials: await getAllCredentials(getSessionKey()) };

    case 'GET_FOR_URL':
      return { credentials: await getCredentialsForUrl(msg.url, getSessionKey()) };

    case 'ADD':
      const added = await addCredential(msg.data, getSessionKey());
      return { success: true, id: added.id };

    case 'UPDATE':
      await updateCredential(msg.id, msg.data, getSessionKey());
      return { success: true };

    case 'DELETE':
      await deleteCredential(msg.id);
      return { success: true };

    case 'TOUCH':
      // Keep session alive
      if (isUnlocked()) getSessionKey();
      return { success: true };

    default:
      return { error: 'Unknown message type' };
  }
}

// ── Auto-lock alarm ──────────────────────────────────────────────
chrome.alarms.create('sv_session_check', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'sv_session_check' && !isUnlocked()) {
    // Notify all tabs
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, { type: 'VAULT_LOCKED' }).catch(() => {});
      });
    });
  }
});

// ── Extension install/update ─────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/setup.html') });
  }
});

console.log('[SecureVault] Service worker started.');
