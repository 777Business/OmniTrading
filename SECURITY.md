# Security Policy

## Reporting Vulnerabilities

If you discover a security vulnerability in OmniTrading, please disclose it responsibly. Do **NOT** report security vulnerabilities through public GitHub issues.

Submit reports privately via **GitHub Private Vulnerability Reporting**:
https://github.com/Vassity/OmniTrading/security/advisories/new

All vulnerability reports will be reviewed promptly.

---

## Security Architecture & Protections

OmniTrading is built so every user runs it locally on their own machine with their own credentials:

- **Strict Static File Allowlist**: Only public assets (`index.html`, `connected.html`, `omni-icon.svg`, `dist/`, `sounds/`, `indicators/`, `custom-indicators/`) are served over HTTP. Dotfiles (`.git`, `.env`), `server/`, `scripts/`, `tests/`, and `package.json` are blocked.
- **No Browser Secret Storage**: Broker API keys, client secrets, passwords, and OAuth tokens are never stored in browser `localStorage`. They are written solely to your local `~/.config/omni-trading/auth.json` file with `0600` permissions (readable only by your OS user).
- **CSRF & DNS-Rebinding Protection**: State-changing endpoints (trading guardrails, broker saves, indicator saves, auto-updater) enforce a per-session cryptographic `x-omni-session` token and strict `Host` / `Origin` hostname checks.
- **Constant-Time Token Checks & Opaque Cookies**: When `OMNI_AUTH_TOKEN` is enabled for Docker/LAN deployments, browser logins exchange the token for an opaque `HttpOnly`, `SameSite=Strict` session cookie (with failed-login rate limiting). Raw tokens are never stored in cookies or URLs.
- **MT5 Bridge Lockdown**: `scripts/mt5-bridge.py` restricts CORS to localhost origins, validates the `Host` header, and supports an optional `OMNI_MT5_TOKEN` shared secret (`X-Omni-Bridge-Token`) for order endpoints.

---

## Critical User Security Rules

### 1. Never Commit or Share Credentials
- Never commit `.env` files, API keys, client secrets, `auth.json`, or OAuth tokens to Git.
- Never paste broker credentials or account numbers into GitHub issues, discussions, or screenshots.
- Keep private strategies in `custom-indicators/` (gitignored by default).

### 2. Local-Only Binding & Network Exposure Warning
- By default, OmniTrading binds strictly to `127.0.0.1` (localhost).
- If deploying with Docker or binding to `0.0.0.0`, you **MUST** set a strong random `OMNI_AUTH_TOKEN`.
- **Never expose OmniTrading directly to the public internet** without a secure reverse proxy, TLS, and strong authentication.

### 3. Plaintext Local Storage Disclosure
- Credentials in `~/.config/omni-trading/auth.json` are stored as plaintext JSON protected by OS filesystem permissions (`0600`). Do not run OmniTrading on shared, untrusted, or compromised machines.

---

## Trading Risk Disclaimer

Trading financial instruments carries substantial risk of capital loss. OmniTrading is open-source software provided "AS IS" without warranty of any kind. OmniTrading is not a broker, holds no user funds, and provides no financial advice.
