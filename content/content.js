/**
 * SecureVault Content Script
 * 
 * Features:
 * 1. Auto-fill: If vault is unlocked and credentials exist for this site → auto-fills on page load
 * 2. Save: Click the 🔒 icon → if no credentials saved, captures form data and saves it
 * 3. Choose: Click the 🔒 icon → if multiple credentials exist, shows a picker dropdown
 */

(function () {
  'use strict';

  if (window.__secureVaultInjected) return;
  window.__secureVaultInjected = true;

  let activeDropdown = null;
  let iconMap = new Map();
  let detectedFields = [];
  let scanDebounceTimer = null;
  let repositionRAF = null;
  let autoFillDone = false;

  // ── Selectors ────────────────────────────────────────────────
  const PASSWORD_SELECTORS = [
    'input[type="password"]:not([aria-hidden="true"])',
    'input[autocomplete="current-password"]:not([aria-hidden="true"])',
    'input[autocomplete="new-password"]:not([aria-hidden="true"])',
  ];

  const USERNAME_SELECTORS = [
    'input[type="email"]',
    'input[type="text"][autocomplete="username"]',
    'input[type="text"][autocomplete="email"]',
    'input[name*="user" i]',
    'input[name*="email" i]',
    'input[name*="login" i]',
    'input[name*="account" i]',
    'input[id*="user" i]',
    'input[id*="email" i]',
    'input[id*="login" i]',
    'input[placeholder*="email" i]',
    'input[placeholder*="user" i]',
    'input[placeholder*="username" i]',
    'input[type="text"]',
  ];

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
  }

  function findLoginFields() {
    const pwFields = document.querySelectorAll(PASSWORD_SELECTORS.join(','));
    if (!pwFields.length) return [];
    const results = [];
    const used = new Set();

    pwFields.forEach(pw => {
      if (!isVisible(pw)) return;
      const form = pw.closest('form');
      const scope = form || pw.parentElement?.closest('div, section, main, body') || document;
      let user = null;
      for (const sel of USERNAME_SELECTORS) {
        const candidates = scope.querySelectorAll(sel);
        for (const c of candidates) {
          if (c !== pw && isVisible(c) && !used.has(c)) { user = c; break; }
        }
        if (user) break;
      }
      if (user) used.add(user);
      results.push({ username: user, password: pw, form });
    });
    return results;
  }

  // ── Auto-fill on page load ───────────────────────────────────
  async function tryAutoFill() {
    if (autoFillDone) return;
    if (!detectedFields.length) return;

    try {
      const { unlocked } = await sendMessage({ type: 'CHECK_UNLOCKED' });
      if (!unlocked) return;

      const { credentials } = await sendMessage({ type: 'GET_FOR_URL', url: window.location.href });
      if (!credentials || !credentials.length) return;

      // Auto-fill the first matching credential
      const cred = credentials[0];
      const pair = detectedFields[0];

      if (pair.username && cred.username) {
        setNativeValue(pair.username, cred.username);
      }
      if (pair.password && cred.password) {
        setTimeout(() => setNativeValue(pair.password, cred.password), 50);
      }

      autoFillDone = true;
      showNotification('✓ SecureVault: Auto-filled');
    } catch {
      // silently fail
    }
  }

  // ── Overlay Icon ─────────────────────────────────────────────
  function createOverlayIcon(field) {
    if (iconMap.has(field)) return;

    const icon = document.createElement('div');
    icon.className = 'sv-fill-icon sv-visible'; // Always visible
    icon.setAttribute('data-sv-icon', 'true');
    icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="10" width="16" height="12" rx="2" stroke="currentColor" stroke-width="1.5"/>
      <path d="M8 10V7a4 4 0 018 0v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="12" cy="16" r="1.5" fill="currentColor"/>
    </svg>`;
    icon.title = 'SecureVault';

    document.documentElement.appendChild(icon);
    iconMap.set(field, icon);
    positionIcon(field, icon);

    icon.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }, true);

    icon.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      handleIconClick(field);
    }, true);
  }

  function positionIcon(field, icon) {
    const rect = field.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) { icon.style.display = 'none'; return; }
    icon.style.display = '';
    icon.style.top = (window.scrollY + rect.top + (rect.height - 22) / 2) + 'px';
    icon.style.left = (window.scrollX + rect.right - 30) + 'px';
  }

  function repositionAll() {
    iconMap.forEach((icon, field) => {
      if (!document.body.contains(field)) { icon.remove(); iconMap.delete(field); return; }
      isVisible(field) ? positionIcon(field, icon) : (icon.style.display = 'none');
    });
  }

  function scheduleReposition() {
    if (repositionRAF) cancelAnimationFrame(repositionRAF);
    repositionRAF = requestAnimationFrame(repositionAll);
  }

  window.addEventListener('scroll', scheduleReposition, { passive: true, capture: true });
  window.addEventListener('resize', scheduleReposition, { passive: true });

  // ── Icon Click Handler ───────────────────────────────────────
  async function handleIconClick(targetField) {
    closeDropdown();

    // 1. Check if vault is unlocked
    let unlocked = false;
    try {
      const res = await sendMessage({ type: 'CHECK_UNLOCKED' });
      unlocked = res.unlocked;
    } catch { unlocked = false; }

    if (!unlocked) {
      showLockedDropdown(targetField);
      return;
    }

    // 2. Get matching credentials
    let creds = [];
    try {
      const res = await sendMessage({ type: 'GET_FOR_URL', url: window.location.href });
      creds = res.credentials || [];
    } catch { creds = []; }

    // 3. If credentials exist → show picker / auto-fill
    if (creds.length > 0) {
      showCredentialDropdown(targetField, creds);
      return;
    }

    // 4. If NO credentials → capture form data and SAVE
    const pair = detectedFields.find(f => f.password === targetField || f.username === targetField);
    const usernameVal = pair?.username?.value?.trim() || '';
    const passwordVal = pair?.password?.value || '';

    if (!usernameVal && !passwordVal) {
      // Form is empty — show hint
      showEmptyDropdown(targetField);
      return;
    }

    // Save the credential
    try {
      const data = {
        url: window.location.href,
        title: document.title || window.location.hostname,
        username: usernameVal,
        password: passwordVal,
      };

      await sendMessage({ type: 'ADD', data });
      showNotification('✓ Credential saved to SecureVault!');
      highlightField(pair?.username);
      highlightField(pair?.password);
    } catch (err) {
      showNotification('✗ Failed to save: ' + (err.message || 'Unknown error'), true);
    }
  }

  // ── Dropdowns ────────────────────────────────────────────────
  function closeDropdown() {
    if (activeDropdown) { activeDropdown.remove(); activeDropdown = null; }
    document.removeEventListener('mousedown', onOutsideClick, true);
  }

  function showCredentialDropdown(targetField, creds) {
    const dropdown = createDropdownBase();
    dropdown.innerHTML = `
      <div class="sv-dropdown-header">
        <span class="sv-dropdown-title">SecureVault</span>
        <span class="sv-dropdown-count">${creds.length}</span>
      </div>
      <div class="sv-dropdown-list">
        ${creds.map(c => `
          <div class="sv-dropdown-item" data-sv-u="${escapeAttr(c.username)}" data-sv-p="${escapeAttr(c.password)}">
            <div class="sv-item-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            </div>
            <div class="sv-item-info">
              <div class="sv-item-title">${escapeHtml(c.title)}</div>
              <div class="sv-item-user">${escapeHtml(c.username)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    positionAndShowDropdown(dropdown, targetField);

    dropdown.querySelectorAll('.sv-dropdown-item').forEach(item => {
      item.addEventListener('click', e => {
        e.stopPropagation();
        const pair = detectedFields.find(f => f.password === targetField || f.username === targetField);
        fillFields(
          pair?.username, pair?.password,
          item.getAttribute('data-sv-u'),
          item.getAttribute('data-sv-p')
        );
        closeDropdown();
        showNotification('✓ Credentials filled');
      });
    });
  }

  function showLockedDropdown(targetField) {
    const dropdown = createDropdownBase();
    dropdown.innerHTML = `
      <div class="sv-dropdown-header">
        <span class="sv-dropdown-title">SecureVault</span>
      </div>
      <div class="sv-dropdown-locked">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="28" height="28">
          <rect x="3" y="11" width="18" height="11" rx="2"/>
          <path d="M7 11V7a5 5 0 0110 0v4"/>
        </svg>
        <span>Vault is locked</span>
        <small>Click the extension icon to unlock first</small>
      </div>
    `;
    positionAndShowDropdown(dropdown, targetField);
  }

  function showEmptyDropdown(targetField) {
    const dropdown = createDropdownBase();
    dropdown.innerHTML = `
      <div class="sv-dropdown-header">
        <span class="sv-dropdown-title">SecureVault</span>
      </div>
      <div class="sv-dropdown-empty-msg">
        <span>Enter your username & password first,</span>
        <span>then click this icon to save them.</span>
      </div>
    `;
    positionAndShowDropdown(dropdown, targetField);
    // Auto-close after 3 seconds
    setTimeout(() => { if (activeDropdown === dropdown) closeDropdown(); }, 3000);
  }

  function createDropdownBase() {
    const d = document.createElement('div');
    d.className = 'sv-dropdown';
    d.setAttribute('data-sv-dropdown', 'true');
    return d;
  }

  function positionAndShowDropdown(dropdown, targetField) {
    const icon = iconMap.get(targetField);
    const anchor = icon || targetField;
    const rect = anchor.getBoundingClientRect();
    const w = 290;
    let left = rect.right - w;
    if (left < 8) left = 8;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;

    dropdown.style.position = 'fixed';
    dropdown.style.top = (rect.bottom + 6) + 'px';
    dropdown.style.left = left + 'px';
    dropdown.style.zIndex = '2147483647';

    document.documentElement.appendChild(dropdown);
    activeDropdown = dropdown;

    setTimeout(() => {
      document.addEventListener('mousedown', onOutsideClick, { once: false, capture: true });
    }, 50);
  }

  function onOutsideClick(e) {
    if (activeDropdown && !activeDropdown.contains(e.target) && !e.target.closest('[data-sv-icon]')) {
      closeDropdown();
    }
  }

  // ── Notification Bar ─────────────────────────────────────────
  function showNotification(msg, isError) {
    // Remove existing
    const prev = document.querySelector('.sv-notification');
    if (prev) prev.remove();

    const el = document.createElement('div');
    el.className = 'sv-notification' + (isError ? ' sv-error' : '');
    el.textContent = msg;
    document.documentElement.appendChild(el);

    requestAnimationFrame(() => el.classList.add('sv-show'));
    setTimeout(() => {
      el.classList.remove('sv-show');
      setTimeout(() => el.remove(), 300);
    }, 2500);
  }

  // ── Fill Fields ──────────────────────────────────────────────
  function fillFields(usernameEl, passwordEl, username, password) {
    if (usernameEl && username) {
      setNativeValue(usernameEl, username);
      highlightField(usernameEl);
    }
    if (passwordEl && password) {
      setTimeout(() => {
        setNativeValue(passwordEl, password);
        highlightField(passwordEl);
      }, usernameEl ? 80 : 0);
    }
  }

  function setNativeValue(element, value) {
    element.focus();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(element, value); else element.value = value;

    // React fiber reset
    const tracker = element._valueTracker;
    if (tracker) tracker.setValue('');

    element.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    element.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Unidentified' }));
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }));
  }

  function highlightField(field) {
    if (!field) return;
    const prev = field.style.boxShadow;
    field.style.transition = 'box-shadow 0.3s ease';
    field.style.boxShadow = '0 0 0 2px rgba(99, 102, 241, 0.6), 0 0 12px rgba(99, 102, 241, 0.25)';
    setTimeout(() => { field.style.boxShadow = prev || ''; }, 1800);
  }

  // ── Form Submit Interception (Offer to Save) ─────────────────
  function watchFormSubmit() {
    document.addEventListener('submit', async (e) => {
      const form = e.target;
      if (!form || form.tagName !== 'FORM') return;

      const pwField = form.querySelector(PASSWORD_SELECTORS.join(','));
      if (!pwField) return;

      let userField = null;
      for (const sel of USERNAME_SELECTORS) {
        const c = form.querySelector(sel);
        if (c && c !== pwField) { userField = c; break; }
      }

      const username = userField?.value?.trim() || '';
      const password = pwField?.value || '';
      if (!username && !password) return;

      // Check if already saved
      try {
        const { unlocked } = await sendMessage({ type: 'CHECK_UNLOCKED' });
        if (!unlocked) return;

        const { credentials } = await sendMessage({ type: 'GET_FOR_URL', url: window.location.href });
        // Check if this exact credential already exists
        const exists = (credentials || []).some(c => c.username === username);
        if (exists) return;

        // Save automatically
        await sendMessage({
          type: 'ADD',
          data: {
            url: window.location.href,
            title: document.title || window.location.hostname,
            username,
            password,
          }
        });
        showNotification('✓ New credential saved to SecureVault!');
      } catch {
        // silent fail
      }
    }, true);
  }

  // ── Scanning ─────────────────────────────────────────────────
  function scanPage() {
    detectedFields = findLoginFields();
    detectedFields.forEach(pair => {
      if (pair.password) createOverlayIcon(pair.password);
    });

    // Cleanup removed fields
    iconMap.forEach((icon, field) => {
      if (!document.body.contains(field)) { icon.remove(); iconMap.delete(field); }
    });

    // Try auto-fill after detection
    if (!autoFillDone && detectedFields.length) {
      tryAutoFill();
    }
  }

  function debouncedScan() {
    if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
    scanDebounceTimer = setTimeout(scanPage, 400);
  }

  // Initial scans
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(scanPage, 300));
  } else {
    setTimeout(scanPage, 300);
  }
  setTimeout(scanPage, 1500);
  setTimeout(scanPage, 3000);

  // Watch form submissions
  watchFormSubmit();

  // MutationObserver for SPAs
  const observer = new MutationObserver(mutations => {
    const dominated = mutations.every(m => {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1 && (node.hasAttribute?.('data-sv-icon') || node.hasAttribute?.('data-sv-dropdown') || node.classList?.contains('sv-notification'))) {
          return true;
        }
      }
      return false;
    });
    if (dominated) return;
    debouncedScan();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }

  // ── Message Handler ──────────────────────────────────────────
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'VAULT_LOCKED') closeDropdown();
    if (msg.type === 'VAULT_UNLOCKED') { autoFillDone = false; scanPage(); }
  });

  // ── Utilities ────────────────────────────────────────────────
  function sendMessage(msg) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(msg, res => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else if (res?.error) reject(new Error(res.error));
        else resolve(res);
      });
    });
  }

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
  }

  function escapeAttr(s) {
    return (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
})();
