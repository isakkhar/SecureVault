/**
 * SecureVault Popup Logic
 * Manages UI state, credential display, and user interactions.
 */

import { generatePassword, calculatePasswordStrength } from '../lib/crypto.js';

// ── DOM Elements ─────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const screens = {
  lock: $('lock-screen'),
  vault: $('vault-screen'),
  form: $('form-screen'),
};

// ── State ────────────────────────────────────────────────────────
let credentials = [];
let editingId = null;

// ── Init ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

async function init() {
  const { initialized } = await sendMessage({ type: 'CHECK_INIT' });
  if (!initialized) {
    window.location.href = chrome.runtime.getURL('pages/setup.html');
    return;
  }

  const { unlocked } = await sendMessage({ type: 'CHECK_UNLOCKED' });
  if (unlocked) {
    await showVault();
  } else {
    showScreen('lock');
  }

  bindEvents();
}

// ── Event Binding ────────────────────────────────────────────────
function bindEvents() {
  // Lock screen
  $('unlock-btn').addEventListener('click', handleUnlock);
  $('master-password-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleUnlock();
  });
  $('toggle-password-visibility').addEventListener('click', () => {
    togglePasswordVisibility('master-password-input');
  });

  // Vault
  $('add-btn').addEventListener('click', () => showForm());
  $('add-first-btn')?.addEventListener('click', () => showForm());
  $('lock-btn').addEventListener('click', handleLock);
  $('search-input').addEventListener('input', handleSearch);

  // Form
  $('back-btn').addEventListener('click', () => showVault());
  $('credential-form').addEventListener('submit', handleSave);
  $('toggle-cred-password').addEventListener('click', () => {
    togglePasswordVisibility('cred-password');
  });
  $('delete-cred-btn').addEventListener('click', handleDelete);

  // Password generator
  $('generate-password-btn').addEventListener('click', toggleGenerator);
  $('gen-length').addEventListener('input', updateGenerator);
  $('gen-upper').addEventListener('change', updateGenerator);
  $('gen-lower').addEventListener('change', updateGenerator);
  $('gen-numbers').addEventListener('change', updateGenerator);
  $('gen-symbols').addEventListener('change', updateGenerator);
  $('regenerate-btn').addEventListener('click', updateGenerator);
  $('use-password-btn').addEventListener('click', useGeneratedPassword);
  $('copy-generated').addEventListener('click', copyGenerated);

  // Password strength
  $('cred-password').addEventListener('input', updateStrength);

  // Listen for vault lock messages
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'VAULT_LOCKED') {
      credentials = [];
      showScreen('lock');
    }
  });
}

// ── Unlock ───────────────────────────────────────────────────────
async function handleUnlock() {
  const input = $('master-password-input');
  const errorEl = $('lock-error');
  const btn = $('unlock-btn');

  if (!input.value) {
    showError(errorEl, 'Please enter your master password.');
    return;
  }

  setLoading(btn, true);
  try {
    await sendMessage({ type: 'UNLOCK', password: input.value });
    input.value = '';
    errorEl.classList.add('hidden');
    await showVault();
  } catch (err) {
    showError(errorEl, err.message || 'Incorrect master password.');
    input.value = '';
    input.focus();
  } finally {
    setLoading(btn, false);
  }
}

// ── Lock ─────────────────────────────────────────────────────────
async function handleLock() {
  await sendMessage({ type: 'LOCK' });
  credentials = [];
  showScreen('lock');
  $('master-password-input').focus();
}

// ── Show Vault ───────────────────────────────────────────────────
async function showVault() {
  try {
    const result = await sendMessage({ type: 'GET_ALL' });
    credentials = result.credentials || [];
    renderCredentials(credentials);
    showScreen('vault');
  } catch (err) {
    showScreen('lock');
    showError($('lock-error'), 'Session expired. Please unlock again.');
  }
}

// ── Render Credentials ──────────────────────────────────────────
function renderCredentials(creds) {
  const list = $('credentials-list');

  if (!creds.length) {
    list.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 48 48" fill="none"><rect x="8" y="20" width="32" height="24" rx="4" stroke="currentColor" stroke-width="1.5" opacity="0.3"/><path d="M16 20V14C16 9.58 19.58 6 24 6C28.42 6 32 9.58 32 14V20" stroke="currentColor" stroke-width="1.5" opacity="0.3"/></svg>
        <p>No saved credentials yet</p>
        <button id="add-first-btn" class="btn-secondary">Add your first password</button>
      </div>`;
    // Bind event after DOM update
    const addFirstBtn = list.querySelector('#add-first-btn');
    if (addFirstBtn) addFirstBtn.addEventListener('click', () => showForm());
    return;
  }

  list.innerHTML = creds.map((c, i) => `
    <div class="cred-item" data-id="${c.id}" style="animation-delay: ${i * 0.05}s">
      <div class="cred-favicon">
        <img src="${c.favicon}" alt="">
      </div>
      <div class="cred-info">
        <div class="cred-title">${escapeHtml(c.title)}</div>
        <div class="cred-username">${escapeHtml(c.username)}</div>
      </div>
      <div class="cred-actions">
        <button class="icon-btn copy-user-btn" title="Copy username" data-username="${escapeAttr(c.username)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        </button>
        <button class="icon-btn copy-pass-btn" title="Copy password" data-password="${escapeAttr(c.password)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
        </button>
      </div>
    </div>
  `).join('');

  // Handle favicon load errors without inline onerror
  list.querySelectorAll('.cred-favicon img').forEach(img => {
    img.addEventListener('error', () => { img.style.display = 'none'; });
  });

  // Bind click events
  list.querySelectorAll('.cred-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.copy-user-btn') || e.target.closest('.copy-pass-btn')) return;
      const id = el.dataset.id;
      const cred = credentials.find(c => c.id === id);
      if (cred) showForm(cred);
    });
  });

  list.querySelectorAll('.copy-user-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(btn.dataset.username, 'Username copied!');
    });
  });

  list.querySelectorAll('.copy-pass-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(btn.dataset.password, 'Password copied!');
    });
  });
}

// ── Search ───────────────────────────────────────────────────────
function handleSearch() {
  const query = $('search-input').value.toLowerCase().trim();
  if (!query) {
    renderCredentials(credentials);
    return;
  }
  const filtered = credentials.filter(c =>
    c.title.toLowerCase().includes(query) ||
    c.username.toLowerCase().includes(query) ||
    c.url.toLowerCase().includes(query)
  );
  renderCredentials(filtered);
}

// ── Show Form ────────────────────────────────────────────────────
function showForm(cred = null) {
  editingId = cred ? cred.id : null;
  $('form-title').textContent = cred ? 'Edit Credential' : 'Add Credential';
  $('form-submit-text').textContent = cred ? 'Update' : 'Save Credential';
  $('delete-cred-btn').classList.toggle('hidden', !cred);
  $('generator-panel').classList.add('hidden');

  $('cred-id').value = cred ? cred.id : '';
  $('cred-url').value = cred ? cred.url : '';
  $('cred-title').value = cred ? cred.title : '';
  $('cred-username').value = cred ? cred.username : '';
  $('cred-password').value = cred ? cred.password : '';
  $('cred-notes').value = cred ? (cred.notes || '') : '';

  if (cred) updateStrength();
  else $('password-strength').classList.add('hidden');

  showScreen('form');
  $('cred-url').focus();
}

// ── Save Credential ──────────────────────────────────────────────
async function handleSave(e) {
  e.preventDefault();
  const btn = e.target.querySelector('.btn-primary');
  setLoading(btn, true);

  const data = {
    url: $('cred-url').value.trim(),
    title: $('cred-title').value.trim(),
    username: $('cred-username').value.trim(),
    password: $('cred-password').value,
    notes: $('cred-notes').value.trim(),
  };

  try {
    if (editingId) {
      await sendMessage({ type: 'UPDATE', id: editingId, data });
      showToast('Credential updated!', 'success');
    } else {
      await sendMessage({ type: 'ADD', data });
      showToast('Credential saved!', 'success');
    }
    await showVault();
  } catch (err) {
    showToast(err.message || 'Failed to save.', 'error');
  } finally {
    setLoading(btn, false);
  }
}

// ── Delete ───────────────────────────────────────────────────────
async function handleDelete() {
  if (!editingId) return;
  if (!confirm('Delete this credential permanently?')) return;

  try {
    await sendMessage({ type: 'DELETE', id: editingId });
    showToast('Credential deleted.', 'success');
    await showVault();
  } catch (err) {
    showToast(err.message || 'Failed to delete.', 'error');
  }
}

// ── Password Generator ──────────────────────────────────────────
function toggleGenerator() {
  const panel = $('generator-panel');
  const isHidden = panel.classList.contains('hidden');
  panel.classList.toggle('hidden');
  if (isHidden) updateGenerator();
}

function updateGenerator() {
  const length = parseInt($('gen-length').value);
  $('length-value').textContent = length;

  const password = generatePassword({
    length,
    uppercase: $('gen-upper').checked,
    lowercase: $('gen-lower').checked,
    numbers: $('gen-numbers').checked,
    symbols: $('gen-symbols').checked,
  });

  $('generated-password').textContent = password;
}

function useGeneratedPassword() {
  const password = $('generated-password').textContent;
  $('cred-password').value = password;
  $('generator-panel').classList.add('hidden');
  updateStrength();
  showToast('Password applied!', 'success');
}

function copyGenerated() {
  copyToClipboard($('generated-password').textContent, 'Password copied!');
}

// ── Password Strength ────────────────────────────────────────────
function updateStrength() {
  const password = $('cred-password').value;
  const container = $('password-strength');

  if (!password) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  const { score, label, color } = calculatePasswordStrength(password);
  container.querySelector('.strength-fill').style.width = score + '%';
  container.querySelector('.strength-fill').style.backgroundColor = color;
  const labelEl = container.querySelector('.strength-label');
  labelEl.textContent = label;
  labelEl.style.color = color;
}

// ── Helpers ──────────────────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

function sendMessage(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (response?.error) {
        reject(new Error(response.error));
      } else {
        resolve(response);
      }
    });
  });
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function setLoading(btn, loading) {
  const span = btn.querySelector('span');
  const loader = btn.querySelector('.btn-loader');
  if (span) span.style.display = loading ? 'none' : '';
  if (loader) loader.classList.toggle('hidden', !loading);
  btn.disabled = loading;
}

function togglePasswordVisibility(inputId) {
  const input = $(inputId);
  input.type = input.type === 'password' ? 'text' : 'password';
}

function copyToClipboard(text, message) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(message, 'success');
    // Auto-clear clipboard after 30 seconds for security
    setTimeout(() => navigator.clipboard.writeText(''), 30000);
  }).catch(() => showToast('Failed to copy.', 'error'));
}

function showToast(message, type = '') {
  const toast = $('toast');
  toast.textContent = message;
  toast.className = 'toast ' + type;
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 2500);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
