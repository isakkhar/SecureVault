/**
 * SecureVault Authentication Module
 * Manages master password setup, verification, session state, and auto-lock.
 */

import {
  deriveKey, deriveVerificationHash, generateRandomBytes,
  arrayBufferToBase64, base64ToArrayBuffer, constantTimeEqual,
} from './crypto.js';

const STORAGE_KEYS = {
  VAULT_INITIALIZED: 'sv_vault_initialized',
  VERIFICATION_HASH: 'sv_verification_hash',
  KEY_SALT: 'sv_key_salt',
  HASH_SALT: 'sv_hash_salt',
  SESSION_TIMEOUT: 'sv_session_timeout',
};

const DEFAULT_TIMEOUT = 5 * 60 * 1000;
let _sessionKey = null;
let _sessionTimer = null;
let _lastActivity = null;

export async function isVaultInitialized() {
  return new Promise(r => {
    chrome.storage.local.get(STORAGE_KEYS.VAULT_INITIALIZED, res => {
      r(res[STORAGE_KEYS.VAULT_INITIALIZED] === true);
    });
  });
}

export async function initializeVault(masterPassword) {
  if (await isVaultInitialized()) throw new Error('Vault already initialized.');
  if (!masterPassword || masterPassword.length < 8) throw new Error('Password must be 8+ chars.');

  const keySalt = generateRandomBytes(32);
  const hashSalt = generateRandomBytes(32);
  const hash = await deriveVerificationHash(masterPassword, hashSalt);

  await new Promise((resolve, reject) => {
    chrome.storage.local.set({
      [STORAGE_KEYS.VAULT_INITIALIZED]: true,
      [STORAGE_KEYS.VERIFICATION_HASH]: arrayBufferToBase64(hash),
      [STORAGE_KEYS.KEY_SALT]: arrayBufferToBase64(keySalt),
      [STORAGE_KEYS.HASH_SALT]: arrayBufferToBase64(hashSalt),
      [STORAGE_KEYS.SESSION_TIMEOUT]: DEFAULT_TIMEOUT,
    }, () => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve());
  });

  await unlockVault(masterPassword);
}

export async function unlockVault(masterPassword) {
  if (!(await isVaultInitialized())) throw new Error('Vault not initialized.');

  const stored = await new Promise(r => {
    chrome.storage.local.get([
      STORAGE_KEYS.VERIFICATION_HASH, STORAGE_KEYS.KEY_SALT,
      STORAGE_KEYS.HASH_SALT, STORAGE_KEYS.SESSION_TIMEOUT
    ], r);
  });

  const hashSalt = new Uint8Array(base64ToArrayBuffer(stored[STORAGE_KEYS.HASH_SALT]));
  const storedHash = base64ToArrayBuffer(stored[STORAGE_KEYS.VERIFICATION_HASH]);
  const inputHash = await deriveVerificationHash(masterPassword, hashSalt);

  if (!constantTimeEqual(inputHash, storedHash)) throw new Error('Incorrect master password.');

  const keySalt = new Uint8Array(base64ToArrayBuffer(stored[STORAGE_KEYS.KEY_SALT]));
  _sessionKey = await deriveKey(masterPassword, keySalt);
  _lastActivity = Date.now();
  _startAutoLock(stored[STORAGE_KEYS.SESSION_TIMEOUT] || DEFAULT_TIMEOUT);
  return true;
}

export function lockVault() {
  _sessionKey = null;
  _lastActivity = null;
  if (_sessionTimer) { clearInterval(_sessionTimer); _sessionTimer = null; }
}

export function isUnlocked() { return _sessionKey !== null; }

export function getSessionKey() {
  if (!_sessionKey) throw new Error('Vault is locked.');
  _lastActivity = Date.now();
  return _sessionKey;
}

export async function changeMasterPassword(currentPwd, newPwd, reEncryptCb) {
  await unlockVault(currentPwd);
  if (!newPwd || newPwd.length < 8) throw new Error('New password must be 8+ chars.');
  const oldKey = _sessionKey;
  const newKeySalt = generateRandomBytes(32);
  const newHashSalt = generateRandomBytes(32);
  const newKey = await deriveKey(newPwd, newKeySalt);
  const newHash = await deriveVerificationHash(newPwd, newHashSalt);
  if (reEncryptCb) await reEncryptCb(oldKey, newKey);
  await new Promise((resolve, reject) => {
    chrome.storage.local.set({
      [STORAGE_KEYS.VERIFICATION_HASH]: arrayBufferToBase64(newHash),
      [STORAGE_KEYS.KEY_SALT]: arrayBufferToBase64(newKeySalt),
      [STORAGE_KEYS.HASH_SALT]: arrayBufferToBase64(newHashSalt),
    }, () => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve());
  });
  _sessionKey = newKey;
}

export async function resetVault() {
  lockVault();
  await new Promise(r => chrome.storage.local.clear(r));
}

function _startAutoLock(timeoutMs) {
  if (_sessionTimer) clearInterval(_sessionTimer);
  _sessionTimer = setInterval(() => {
    if (_lastActivity && Date.now() - _lastActivity >= timeoutMs) {
      lockVault();
      chrome.runtime.sendMessage({ type: 'VAULT_LOCKED' }).catch(() => {});
    }
  }, 10000);
}
