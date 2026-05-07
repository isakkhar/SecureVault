/**
 * SecureVault Crypto Engine
 * 
 * Production-grade encryption using Web Crypto API.
 * - AES-GCM 256-bit for data encryption
 * - PBKDF2 with 600,000 iterations for key derivation (OWASP 2023 recommendation)
 * - Unique IV per encryption operation
 * - Constant-time comparison for hash verification
 */

const PBKDF2_ITERATIONS = 600000;
const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const KEY_LENGTH = 256;
const ALGORITHM = 'AES-GCM';
const HASH_ALGORITHM = 'SHA-256';

/**
 * Generate cryptographically secure random bytes.
 * @param {number} length - Number of bytes
 * @returns {Uint8Array}
 */
export function generateRandomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

/**
 * Generate a unique UUID v4.
 * @returns {string}
 */
export function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Derive an AES-GCM CryptoKey from a master password using PBKDF2.
 * @param {string} password - The master password
 * @param {Uint8Array} salt - A 32-byte salt
 * @returns {Promise<CryptoKey>}
 */
export async function deriveKey(password, salt) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: PBKDF2_ITERATIONS,
      hash: HASH_ALGORITHM,
    },
    keyMaterial,
    {
      name: ALGORITHM,
      length: KEY_LENGTH,
    },
    false, // not extractable — key never leaves CryptoKey object
    ['encrypt', 'decrypt']
  );
}

/**
 * Derive a verification hash from the master password.
 * This hash is stored to verify the master password on unlock.
 * Uses a separate salt from the encryption key.
 * @param {string} password - The master password
 * @param {Uint8Array} salt - A 32-byte salt
 * @returns {Promise<ArrayBuffer>}
 */
export async function deriveVerificationHash(password, salt) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  return crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: PBKDF2_ITERATIONS,
      hash: HASH_ALGORITHM,
    },
    keyMaterial,
    256
  );
}

/**
 * Encrypt plaintext using AES-GCM with a unique IV.
 * @param {string} plaintext - The text to encrypt
 * @param {CryptoKey} key - The AES-GCM key
 * @returns {Promise<{ciphertext: string, iv: string}>} - Base64 encoded ciphertext and IV
 */
export async function encrypt(plaintext, key) {
  const encoder = new TextEncoder();
  const iv = generateRandomBytes(IV_LENGTH);

  const encrypted = await crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv: iv,
    },
    key,
    encoder.encode(plaintext)
  );

  return {
    ciphertext: arrayBufferToBase64(encrypted),
    iv: arrayBufferToBase64(iv),
  };
}

/**
 * Decrypt ciphertext using AES-GCM.
 * @param {string} ciphertextB64 - Base64 encoded ciphertext
 * @param {string} ivB64 - Base64 encoded IV
 * @param {CryptoKey} key - The AES-GCM key
 * @returns {Promise<string>} - The decrypted plaintext
 * @throws {Error} If decryption fails (wrong key or tampered data)
 */
export async function decrypt(ciphertextB64, ivB64, key) {
  try {
    const ciphertext = base64ToArrayBuffer(ciphertextB64);
    const iv = base64ToArrayBuffer(ivB64);

    const decrypted = await crypto.subtle.decrypt(
      {
        name: ALGORITHM,
        iv: iv,
      },
      key,
      ciphertext
    );

    return new TextDecoder().decode(decrypted);
  } catch (error) {
    throw new Error('Decryption failed: Invalid key or corrupted data.');
  }
}

/**
 * Generate a strong random password.
 * @param {object} options - Password generation options
 * @param {number} options.length - Password length (default: 20)
 * @param {boolean} options.uppercase - Include uppercase letters (default: true)
 * @param {boolean} options.lowercase - Include lowercase letters (default: true)
 * @param {boolean} options.numbers - Include numbers (default: true)
 * @param {boolean} options.symbols - Include symbols (default: true)
 * @returns {string}
 */
export function generatePassword(options = {}) {
  const {
    length = 20,
    uppercase = true,
    lowercase = true,
    numbers = true,
    symbols = true,
  } = options;

  let charset = '';
  if (uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (numbers) charset += '0123456789';
  if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';

  if (!charset) charset = 'abcdefghijklmnopqrstuvwxyz0123456789';

  const randomValues = generateRandomBytes(length);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset[randomValues[i] % charset.length];
  }

  // Ensure at least one character from each selected category
  const categories = [];
  if (uppercase) categories.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  if (lowercase) categories.push('abcdefghijklmnopqrstuvwxyz');
  if (numbers) categories.push('0123456789');
  if (symbols) categories.push('!@#$%^&*()_+-=[]{}|;:,.<>?');

  const passwordArr = password.split('');
  const positions = generateRandomBytes(categories.length);
  categories.forEach((cat, index) => {
    const pos = positions[index] % length;
    const charIdx = generateRandomBytes(1)[0] % cat.length;
    passwordArr[pos] = cat[charIdx];
  });

  return passwordArr.join('');
}

/**
 * Calculate password strength score (0-100).
 * @param {string} password
 * @returns {{score: number, label: string, color: string}}
 */
export function calculatePasswordStrength(password) {
  let score = 0;
  if (!password) return { score: 0, label: 'None', color: '#64748b' };

  // Length score
  if (password.length >= 8) score += 15;
  if (password.length >= 12) score += 15;
  if (password.length >= 16) score += 10;
  if (password.length >= 20) score += 10;

  // Character variety
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 10;
  if (/[0-9]/.test(password)) score += 10;
  if (/[^a-zA-Z0-9]/.test(password)) score += 10;

  // Bonus for mixed patterns
  if (/(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9])/.test(password)) score += 10;

  score = Math.min(score, 100);

  let label, color;
  if (score < 30) { label = 'Weak'; color = '#ef4444'; }
  else if (score < 50) { label = 'Fair'; color = '#f97316'; }
  else if (score < 70) { label = 'Good'; color = '#eab308'; }
  else if (score < 90) { label = 'Strong'; color = '#22c55e'; }
  else { label = 'Excellent'; color = '#06b6d4'; }

  return { score, label, color };
}

// ── Utility Functions ────────────────────────────────────────────

/**
 * Convert ArrayBuffer to Base64 string.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert Base64 string to ArrayBuffer.
 * @param {string} base64
 * @returns {ArrayBuffer}
 */
export function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Constant-time comparison of two ArrayBuffers.
 * Prevents timing attacks.
 * @param {ArrayBuffer} a
 * @param {ArrayBuffer} b
 * @returns {boolean}
 */
export function constantTimeEqual(a, b) {
  const viewA = new Uint8Array(a);
  const viewB = new Uint8Array(b);
  if (viewA.length !== viewB.length) return false;

  let result = 0;
  for (let i = 0; i < viewA.length; i++) {
    result |= viewA[i] ^ viewB[i];
  }
  return result === 0;
}
