/**
 * SecureVault Storage Manager
 * CRUD operations for encrypted credentials using chrome.storage.local.
 */

import { encrypt, decrypt, generateUUID } from './crypto.js';

const CREDENTIALS_KEY = 'sv_credentials';

async function _getAllRaw() {
  return new Promise(r => {
    chrome.storage.local.get(CREDENTIALS_KEY, res => r(res[CREDENTIALS_KEY] || []));
  });
}

async function _saveAll(credentials) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [CREDENTIALS_KEY]: credentials }, () =>
      chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve()
    );
  });
}

/**
 * Add a new credential.
 * @param {{ url: string, title: string, username: string, password: string, notes?: string }} data
 * @param {CryptoKey} key
 * @returns {Promise<object>} The saved credential (encrypted)
 */
export async function addCredential(data, key) {
  const [encUser, encPass, encNotes] = await Promise.all([
    encrypt(data.username, key),
    encrypt(data.password, key),
    data.notes ? encrypt(data.notes, key) : Promise.resolve(null),
  ]);

  const credential = {
    id: generateUUID(),
    url: data.url,
    title: data.title || new URL(data.url).hostname,
    username: encUser,
    password: encPass,
    notes: encNotes,
    favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(data.url)}&sz=32`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const all = await _getAllRaw();
  all.push(credential);
  await _saveAll(all);
  return credential;
}

/**
 * Get all credentials (decrypted).
 * @param {CryptoKey} key
 * @returns {Promise<Array>}
 */
export async function getAllCredentials(key) {
  const all = await _getAllRaw();
  const decrypted = [];

  for (const cred of all) {
    try {
      const username = await decrypt(cred.username.ciphertext, cred.username.iv, key);
      const password = await decrypt(cred.password.ciphertext, cred.password.iv, key);
      let notes = '';
      if (cred.notes) {
        notes = await decrypt(cred.notes.ciphertext, cred.notes.iv, key);
      }
      decrypted.push({
        id: cred.id, url: cred.url, title: cred.title,
        username, password, notes,
        favicon: cred.favicon,
        createdAt: cred.createdAt, updatedAt: cred.updatedAt,
      });
    } catch {
      console.warn(`Failed to decrypt credential ${cred.id}`);
    }
  }
  return decrypted;
}

/**
 * Get credentials matching a URL.
 * @param {string} url
 * @param {CryptoKey} key
 * @returns {Promise<Array>}
 */
export async function getCredentialsForUrl(url, key) {
  const all = await getAllCredentials(key);
  let hostname;
  try { hostname = new URL(url).hostname; } catch { return []; }
  return all.filter(c => {
    try { return new URL(c.url).hostname === hostname; } catch { return false; }
  });
}

/**
 * Update a credential by ID.
 * @param {string} id
 * @param {{ url?: string, title?: string, username?: string, password?: string, notes?: string }} data
 * @param {CryptoKey} key
 */
export async function updateCredential(id, data, key) {
  const all = await _getAllRaw();
  const idx = all.findIndex(c => c.id === id);
  if (idx === -1) throw new Error('Credential not found.');

  if (data.username) all[idx].username = await encrypt(data.username, key);
  if (data.password) all[idx].password = await encrypt(data.password, key);
  if (data.notes !== undefined) all[idx].notes = data.notes ? await encrypt(data.notes, key) : null;
  if (data.url) {
    all[idx].url = data.url;
    all[idx].favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(data.url)}&sz=32`;
  }
  if (data.title) all[idx].title = data.title;
  all[idx].updatedAt = Date.now();

  await _saveAll(all);
}

/**
 * Delete a credential by ID.
 * @param {string} id
 */
export async function deleteCredential(id) {
  const all = await _getAllRaw();
  await _saveAll(all.filter(c => c.id !== id));
}

/**
 * Re-encrypt all credentials with a new key (for password change).
 * @param {CryptoKey} oldKey
 * @param {CryptoKey} newKey
 */
export async function reEncryptAll(oldKey, newKey) {
  const decrypted = await getAllCredentials(oldKey);
  const reEncrypted = [];
  for (const cred of decrypted) {
    const [encUser, encPass, encNotes] = await Promise.all([
      encrypt(cred.username, newKey),
      encrypt(cred.password, newKey),
      cred.notes ? encrypt(cred.notes, newKey) : Promise.resolve(null),
    ]);
    reEncrypted.push({
      id: cred.id, url: cred.url, title: cred.title,
      username: encUser, password: encPass, notes: encNotes,
      favicon: cred.favicon,
      createdAt: cred.createdAt, updatedAt: Date.now(),
    });
  }
  await _saveAll(reEncrypted);
}

/**
 * Export all credentials as encrypted JSON (for backup).
 * @returns {Promise<string>}
 */
export async function exportVault() {
  const raw = await _getAllRaw();
  return JSON.stringify({ version: '1.0.0', exported: Date.now(), credentials: raw });
}

/**
 * Import credentials from encrypted JSON backup.
 * @param {string} jsonStr
 */
export async function importVault(jsonStr) {
  const data = JSON.parse(jsonStr);
  if (!data.credentials || !Array.isArray(data.credentials)) throw new Error('Invalid backup format.');
  await _saveAll(data.credentials);
}
