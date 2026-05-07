<p align="center">
  <img src="icons/icon128.png" width="80" alt="SecureVault Logo">
</p>

<h1 align="center">SecureVault — Password Manager</h1>

<p align="center">
  A production-grade Chrome extension that encrypts your passwords with <strong>AES-256-GCM</strong> and auto-fills login forms — just like 1Password.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-6366f1?style=flat-square" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Encryption-AES--256--GCM-06b6d4?style=flat-square" alt="AES-256-GCM">
  <img src="https://img.shields.io/badge/Key%20Derivation-PBKDF2%20600K-22c55e?style=flat-square" alt="PBKDF2">
  <img src="https://img.shields.io/badge/Dependencies-Zero-f59e0b?style=flat-square" alt="Zero Dependencies">
</p>

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🔐 **AES-256-GCM Encryption** | Military-grade encryption with unique IV per credential |
| 🔑 **PBKDF2 Key Derivation** | 600,000 iterations (OWASP 2023 recommendation) |
| ⚡ **Auto-Fill** | Automatically fills login forms when credentials are saved |
| 💾 **Auto-Save** | Click the icon or submit a form to save credentials instantly |
| 🎲 **Password Generator** | Generate strong, customizable random passwords |
| 🔒 **Auto-Lock** | Vault locks after 5 minutes of inactivity |
| 📋 **Clipboard Security** | Auto-clears clipboard 30 seconds after copying |
| 🌙 **Premium Dark UI** | Glassmorphism design with smooth animations |
| 🚫 **Zero Dependencies** | Built entirely with Vanilla JS — no frameworks, no bloat |
| 🛡️ **Zero Knowledge** | Master password never stored — only a verification hash |

---

## 📁 Project Structure

```
securevault/
├── manifest.json              # Chrome Extension Manifest V3
├── icons/
│   ├── icon16.png             # Toolbar icon
│   ├── icon48.png             # Extension management
│   └── icon128.png            # Chrome Web Store
├── lib/
│   ├── crypto.js              # AES-GCM encryption, PBKDF2, password generator
│   ├── auth.js                # Master password auth, session management
│   └── storage.js             # Encrypted CRUD with chrome.storage.local
├── background/
│   └── service-worker.js      # Message routing, alarms, tab notifications
├── popup/
│   ├── popup.html             # Lock → Vault → Add/Edit screens
│   ├── popup.css              # Dark glassmorphism styling
│   └── popup.js               # UI logic, search, credential management
├── content/
│   ├── content.js             # Login detection, auto-fill, auto-save
│   └── content.css            # Overlay icon & dropdown styles
├── pages/
│   ├── setup.html             # First-time setup wizard
│   ├── setup.css
│   └── setup.js
└── test-login.html            # Local test page for auto-fill
```

---

## 🚀 Installation

### From Source (Developer Mode)

1. **Clone or download** this repository:
   ```bash
   git clone https://github.com/your-username/securevault.git
   ```

2. Open **Chrome** and navigate to:
   ```
   chrome://extensions/
   ```

3. Enable **Developer mode** (toggle in top-right corner)

4. Click **"Load unpacked"** and select the project folder

5. **SecureVault** icon will appear in your browser toolbar

### First-Time Setup

1. After installation, a setup wizard will open automatically
2. Create a **master password** (minimum 8 characters with mixed case, numbers, and symbols)
3. Your encrypted vault is ready — click the toolbar icon to start saving passwords

---

## 🔄 How It Works

### Auto-Fill Flow

```
Page loads → Detects password fields → Shows 🔒 icon
                    │
                    ├── Vault unlocked + Credentials saved?
                    │   └── ✅ Auto-fills immediately (no click needed)
                    │
                    └── Click 🔒 icon:
                        ├── Credentials exist → Dropdown picker → Click to fill
                        ├── No credentials + Form has data → Auto-saves!
                        └── No credentials + Form empty → Shows hint
```

### Form Submit Auto-Save

When you submit a login form with new credentials, SecureVault automatically saves them — no manual action needed.

---

## 🛡️ Security Architecture

```
Master Password
       │
       ├── PBKDF2 (600K iterations, SHA-256)
       │         │
       │         ├── Verification Hash ──→ Stored (for password check)
       │         └── AES-256-GCM Key ───→ Memory only (never stored)
       │
       └── Encryption Key
                 │
                 ├── encrypt(credential) ──→ chrome.storage.local
                 └── decrypt(credential) ──→ displayed in popup
```

### Security Measures

| Measure | Implementation |
|---------|---------------|
| **Encryption** | AES-GCM 256-bit with unique 12-byte IV per entry |
| **Key Derivation** | PBKDF2 with 600,000 iterations and 32-byte salt |
| **Timing Attack Prevention** | Constant-time hash comparison (`constantTimeEqual`) |
| **Zero Knowledge** | Master password is never stored in any form |
| **Session Security** | Encryption key exists only in memory, wiped on lock |
| **Auto-Lock** | Vault locks after 5 minutes of inactivity |
| **Clipboard Hygiene** | Copied passwords auto-clear after 30 seconds |
| **CSP Hardened** | `script-src 'self'` — no inline scripts allowed |
| **SPA Compatible** | Native value setter + React fiber reset for modern frameworks |

---

## 🛠️ Technology Stack

| Technology | Purpose |
|-----------|---------|
| **Chrome Manifest V3** | Extension framework (latest standard) |
| **Vanilla JavaScript (ES6+)** | Zero-dependency logic |
| **Web Crypto API** | Native browser cryptography (AES-GCM, PBKDF2) |
| **Chrome Storage API** | Local encrypted data persistence |
| **Vanilla CSS** | Premium dark-mode UI with glassmorphism |
| **Google Fonts (Inter)** | Modern typography |

---

## 📸 Screenshots

### Lock Screen
The vault requires your master password to unlock.

### Vault
View, search, copy, and manage all your saved credentials.

### Auto-Fill
The 🔒 icon appears on login forms. Click to save or fill credentials.

### Password Generator
Generate strong passwords with customizable length and character options.

---

## ☁️ Cloud Sync (Future Roadmap)

SecureVault currently stores data locally. Here are the paths to add cloud sync:

### Option 1: Chrome Sync (Simplest)
Change `chrome.storage.local` → `chrome.storage.sync` in `lib/storage.js`.
- **Pros**: One-line change, syncs across Chrome instances with same Google account
- **Cons**: 100KB storage limit, 8KB per item

### Option 2: Firebase (Serverless)
- Firebase Auth for user accounts
- Firestore for encrypted vault storage
- No custom backend needed
- E2E encrypted — server never sees plaintext

### Option 3: Custom Backend (Full Control)
- Node.js/Express or Django REST API
- PostgreSQL/MongoDB for storage
- JWT authentication
- End-to-End encryption (encryption/decryption always client-side)

**Required API endpoints:**
```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/vault/pull
PUT    /api/vault/sync
DELETE /api/vault
```

> ⚠️ **Important**: Regardless of sync method, encryption/decryption always happens client-side. The server only stores encrypted blobs and can never read your passwords.

---

## 🧪 Testing

### Using the Test Page

1. Load the extension in Chrome
2. Open `test-login.html` in your browser
3. Set up a master password and unlock the vault
4. Enter credentials in the test form and click the 🔒 icon to save
5. Refresh the page — credentials should auto-fill

### Testing on Real Sites

1. Navigate to any login page (e.g., `github.com/login`)
2. Look for the 🔒 icon on the password field
3. Enter your credentials and click the icon to save
4. Next visit — credentials will auto-fill automatically

---

## 📋 Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Enter` | Unlock vault (on lock screen) |
| Click 🔒 icon | Save or fill credentials |

---

## ⚠️ Disclaimer

This is an **educational/demonstration project**. While it implements industry-standard cryptographic practices, a production password manager intended for public release should undergo:

- Professional security audit
- Penetration testing
- Memory protection hardening
- Formal threat modeling
- Chrome Web Store security review

**Do not use this as your sole password manager for critical accounts without proper review.**

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

<p align="center">
  Built with 🔐 by SecureVault
</p>
