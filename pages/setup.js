/**
 * SecureVault Setup Page Logic
 * Handles the first-time master password creation wizard.
 */

import { calculatePasswordStrength } from '../lib/crypto.js';

const $ = id => document.getElementById(id);

// ── Step Navigation ──────────────────────────────────────────────
function showStep(n) {
  document.querySelectorAll('.step').forEach(s => s.classList.remove('active'));
  $(`step-${n}`).classList.add('active');
}

// ── Password Validation Rules ────────────────────────────────────
function validatePassword(pwd) {
  const rules = {
    length: pwd.length >= 8,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    special: /[^a-zA-Z0-9]/.test(pwd),
  };

  $('rule-length').className = 'rule' + (rules.length ? ' pass' : '');
  $('rule-upper').className = 'rule' + (rules.upper ? ' pass' : '');
  $('rule-lower').className = 'rule' + (rules.lower ? ' pass' : '');
  $('rule-number').className = 'rule' + (rules.number ? ' pass' : '');
  $('rule-special').className = 'rule' + (rules.special ? ' pass' : '');

  const { score, label, color } = calculatePasswordStrength(pwd);
  $('strength-bar').style.width = score + '%';
  $('strength-bar').style.backgroundColor = color;
  $('strength-text').textContent = label;
  $('strength-text').style.color = color;

  return Object.values(rules).every(Boolean);
}

function checkForm() {
  const pwd = $('master-pwd').value;
  const confirm = $('confirm-pwd').value;
  const valid = validatePassword(pwd);
  const match = pwd === confirm && confirm.length > 0;

  $('match-error').classList.toggle('hidden', match || !confirm);
  $('create-vault-btn').disabled = !(valid && match);
}

// ── Event Binding ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Step navigation
  $('start-btn').addEventListener('click', () => showStep(2));
  $('back-to-1').addEventListener('click', () => showStep(1));

  // Password inputs
  $('master-pwd').addEventListener('input', checkForm);
  $('confirm-pwd').addEventListener('input', checkForm);

  // Toggle visibility
  $('toggle-pwd-1').addEventListener('click', () => {
    const input = $('master-pwd');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  $('toggle-pwd-2').addEventListener('click', () => {
    const input = $('confirm-pwd');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  // Create vault
  $('create-vault-btn').addEventListener('click', async () => {
    const btn = $('create-vault-btn');
    const errorEl = $('setup-error');
    btn.disabled = true;
    btn.textContent = 'Creating vault...';
    errorEl.classList.add('hidden');

    try {
      const response = await new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(
          { type: 'CHECK_INIT' },
          (res) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(res);
          }
        );
      });

      if (response.initialized) {
        showStep(3);
        return;
      }

      // Initialize vault via auth module (background handles it)
      await new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(
          { type: 'INIT_VAULT', password: $('master-pwd').value },
          (res) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else if (res?.error) reject(new Error(res.error));
            else resolve(res);
          }
        );
      });

      showStep(3);
    } catch (err) {
      errorEl.textContent = err.message || 'Failed to create vault.';
      errorEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Create Vault';
    }
  });

  // Close setup
  $('close-setup-btn').addEventListener('click', () => {
    window.close();
  });
});
