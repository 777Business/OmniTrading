# OmniTrading

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node: >=18.0.0](https://img.shields.io/badge/node-%3E%3D18.0.0-green.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue.svg)](https://www.typescriptlang.org)
[![Local & Private](https://img.shields.io/badge/privacy-100%25%20local-22d3a5.svg)](SECURITY.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

> **Fast, local, private, fully customizable trading platform — bring your own broker.**

OmniTrading is an open-source, broker-neutral trading desktop web app. It pairs high-performance charting powered by [Vela™](https://luxalgo.com/vela) ([velacharts.dev](https://velacharts.dev)) with multi-account management, instant built-in Paper Trading, an Order Flow suite, custom Pine Script tooling, and strict local-only security guardrails.

---

<div align="center">
  <img src="omni-icon.svg" width="88" height="88" alt="OmniTrading Logo" />
  <br /><br />
  <img src="docs/images/omni-trading-4charts.png" alt="OmniTrading 4-Chart Multi-Theme Workspace" style="max-width: 100%; border-radius: 8px;" />
  <p><em>OmniTrading v0.1.0 — Multi-chart workspace with instant Paper Trading, Quick Trade, Trade Manager, and navigation tools</em></p>
</div>

---

## Table of Contents

- [Key Features](#key-features)
- [Architecture & Privacy](#architecture--privacy)
- [Supported Brokers & Platforms](#supported-brokers--platforms)
- [Try It in 30 Seconds](#try-it-in-30-seconds-paper-trading)
- [Quickstart & Installation](#quickstart--installation)
- [Connecting Your Own Broker Account](#connecting-your-own-broker-account)
- [Safety & Security Guardrails](#safety--security-guardrails)
- [Custom Indicators & Optional Pine Script Add-on](#adding-custom-indicators)
- [Generating Fresh Feature Screenshots](#generating-fresh-feature-screenshots)
- [Adding a Broker Adapter](#adding-a-broker-adapter)
- [Risk Disclaimer & Attribution](#trading-risk-disclaimer)

---

## Key Features

- **⚡ Instant Built-in Paper Trading**: Trade immediately with zero setup, zero API keys, and 4 simulated multi-asset environments (Forex, Metals, Oil, Crypto, US Stocks).
- **🔌 100% Broker-Neutral (Bring Your Own Credentials)**: No shared keys, no vendor lock-in, no cloud relay. Every user runs OmniTrading locally on their own computer and connects only their own accounts.
- **📊 Multi-Chart & Order Flow Suite**:
  - Progressive **1 to 8 chart layouts**, **Order Flow Quad (4-in-1)**, and **Quad Multi-Theme Palette** (2 light, 2 dark).
  - **Footprint chart style** with Bar Statistics & Diagonal Imbalance detection.
  - **Liquidity Heatmap** depth visualization and **Tick / Range / Sub-minute** charts.
  - Custom Timeframe Creator (`T`, `S`, `m`, `h`, `D`, `W`, `M`, `R`) plus TradingView-style quick keyboard switcher.
  - Color-linked symbol & drawing sync across charts, synced crosshairs, and floating favorites toolbar.
- **🎯 Execution & Risk Ergonomics**:
  - Compact floating **Quick Trade** widget with 1-Click toggle, lot stepper, and live TP/SL distances.
  - Interactive **chart position overlays** with draggable TP/SL lines and selectable tag alignment (Left / Middle / Right).
  - Docked resizable **Trade Manager** panel (Positions, Order History, Analytics).
  - Real-time **Bid/Ask Spread Visualizer** with mid-point pip badge.
  - **Bar Replay** with step controls and variable speeds.
- **🔔 Hybrid Alerts & Themes**:
  - 40 bundled local alert sound files with automatic Web Audio synthesis fallback.
  - Full Light & Dark theme support across charts, modals, popovers, and topbar controls, plus a Custom Theme builder.
- **🧩 Private Custom Indicators**: Drop `.pine` or TypeScript indicators into `custom-indicators/` (gitignored so your strategies never leak to Git).

---

## Architecture & Privacy

Everything runs locally on your machine (`127.0.0.1:8787`). No telemetry, no analytics, no hosted backend:

```mermaid
flowchart LR
  Browser["Browser UI\n(Charts, Themes, Paper Engine)"]
  Server["Local OmniTrading Server\n127.0.0.1:8787\n(CSRF, Host/Origin, Allowlist)"]
  Store["Local Credential File\n~/.config/omni-trading/auth.json\n(0600 permissions)"]
  Broker["Your Broker's Official API\n(cTrader Open API, etc.)"]

  Browser <-->|"HTTP / WS + CSRF Token"| Server
  Server <-->|"Server-side only"| Store
  Server <-->|"Direct from your PC"| Broker
```

- API secrets, client secrets, and access tokens are **never** stored in browser `localStorage`.
- Static file serving uses a strict allowlist — dotfiles (`.git`, `.env`), `server/`, `scripts/`, `tests/`, and `package.json` are never exposed over HTTP.
- All state-changing endpoints require a per-session cryptographic CSRF token (`x-omni-session`) and validate `Host` / `Origin` headers strictly.

---

## Supported Brokers & Platforms

| Broker / Platform | Adapter ID | Status | Auth Type | Markets | Environment | Official Documentation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Paper Trading (Universal Multi-Asset)** | `paper` | **Stable (Built-in Default)** | None (Zero-config) | Forex, Gold, Oil, Crypto, Stocks | Paper | *Built into OmniTrading* |
| **cTrader** | `ctrader` | **Beta (Open API OAuth)** | OAuth 2.0 (BYO App) | Forex & CFDs | Demo & Live | [cTrader Open API Docs](https://openapi.ctrader.com/apps) |
| **MetaTrader 5 (MT5)** | `metatrader5` | **In Development** | Local Bridge / Token | Forex, Prop Firms | Demo & Live | [MT5 Bridge Guide](docs/MT5_GATEWAY.md) |
| **Interactive Brokers (IBKR)** | `ibkr` | **In Development** | Client Portal / TWS | Global Multi-Asset | Paper & Live | [IBKR Web API Docs](https://www.interactivebrokers.com/campus/ibkr-api-page/web-api/) |
| **Binance** | `binance` | **In Development** | API Key / Secret | Crypto Spot & Futures | Testnet & Live | [Binance API Docs](https://binance-docs.github.io/apidocs/spot/en/) |
| **Alpaca Markets** | `alpaca` | **In Development** | API Key ID / Secret | US Equities, ETFs & Crypto | Paper & Live | [Alpaca Documentation](https://docs.alpaca.markets/) |
| **OANDA** | `oanda` | **In Development** | Personal Access Token | Forex Majors & CFDs | Practice & Live | [OANDA v20 REST API](https://developer.oanda.com/rest-live-v20/introduction/) |

> 🛡️ **Transparency Guarantee**: Adapters marked **In Development** are interface previews that simulate execution locally with clearly labeled preview balances. **Do not enter live production keys into In-Development adapters.** Live account trading always starts disabled until explicitly enabled by you.

### Universal Paper Trading Profiles

Switch instantly between 4 built-in simulated accounts with zero registration:
- **Omni Universal Multi-Asset** (`SIM-ALL-01`): $50,000 balance across Forex, Gold (`XAUUSD`), Silver (`XAGUSD`), Oil (`USOIL`, `BRENT`), Crypto, and US Stocks.
- **Forex & Commodities Account** (`SIM-FX-10K`): $10,000 balance with standard 100k lot sizing and fractional pip math.
- **Binance Crypto Simulation** (`SIM-BINANCE-USDT`): 100,000 USDT balance for Spot & Perpetual Futures simulation.
- **Alpaca US Equities Simulation** (`SIM-EQUITY-100K`): $100,000 USD balance with share-based stock and ETF execution.

---

## Try It in 30 Seconds (Paper Trading)

No broker accounts or API credentials required:

```bash
git clone https://github.com/Vassity/OmniTrading.git
cd OmniTrading
npm install
npm start
```

Open `http://127.0.0.1:8787` in your browser and start charting and paper trading immediately.

---

## Quickstart & Installation

### Prerequisites
- [Node.js](https://nodejs.org) v18.0.0 or higher
- npm v9.0.0 or higher

### Windows, macOS & Linux
```bash
git clone https://github.com/Vassity/OmniTrading.git
cd OmniTrading
npm install
npm start
```
- **Windows (npm 11+)**: If `esbuild` postinstall is blocked, run `npm rebuild esbuild` once before `npm start`, or run `npm run build`.
- **Optional desktop helper (Linux/macOS)**: `./launch.sh`.

### Docker
```bash
docker compose up -d
```

> [!WARNING]
> When binding to a non-localhost address (`0.0.0.0`), OmniTrading **requires** `OMNI_AUTH_TOKEN` and refuses to start without it. Change the placeholder token in `docker-compose.yml` to a long random secret before starting. Browser logins receive an opaque `HttpOnly`, `SameSite=Strict` session cookie (raw tokens are never stored in cookies).

### Troubleshooting

| Issue | Fix |
| :--- | :--- |
| Port `8787` already in use | Start with `PORT=8788 npm start` |
| `esbuild` binary error on Windows | Run `npm rebuild esbuild` then `npm run build` |
| cTrader popup blocked | Click the inline **Open Authorization Page ↗** link shown in the Broker modal |
| Docker refuses to start | Set a strong `OMNI_AUTH_TOKEN` environment variable |

---

## Connecting Your Own Broker Account

1. Click the **Account Chip** in the top bar (labeled `Paper Trading`).
2. Select your broker from the left sidebar.
3. For **cTrader Open API (Beta)**:
   - Register your own free Open API app at [openapi.ctrader.com/apps](https://openapi.ctrader.com/apps) with Scope **Trading**.
   - Add the exact Redirect URI shown in the modal (default: `http://127.0.0.1:8787/api/auth/callback`).
   - Enter your **Client ID** and **Client Secret** — OmniTrading stores them strictly in `~/.config/omni-trading/auth.json` (`0600` permissions, readable only by your OS user) and never sends them anywhere except Spotware's official token endpoint.
   - Click **Continue with cTrader** and approve access in the opened tab.
4. Click **Clear saved broker credentials** anytime inside the modal to delete `auth.json` (your chart layouts, themes, and alerts are preserved).

---

## Safety & Security Guardrails

1. **Topbar Kill Switch**: One click halts all order validation server-side immediately.
2. **Server-Enforced Order Size Cap**: Default max order limit of `20` lots enforced by the local Node server.
3. **Live Account Opt-In**: Connected live accounts start disabled until you explicitly click **Enable Live** and acknowledge risk.
4. **Local-Only Binding**: Defaults strictly to `127.0.0.1`. External bindings require `OMNI_AUTH_TOKEN` with opaque session cookies and failed-login rate limiting.
5. **No Browser Secret Storage**: Broker API keys, secrets, and tokens are never written to `localStorage`.
6. **Sanitized Local Audit Trail**: Order history entries record symbol/side/volume/timestamp only — never credentials.

See [SECURITY.md](SECURITY.md) for the full security policy.

---

## Adding Custom Indicators

1. Drop your `.pine`, `.js`, or `.ts` indicator files into `custom-indicators/` (gitignored by default so private code stays off Git).
2. Open the Indicators picker on any chart to load them immediately.
3. Check [indicators/example_momentum_rsi.pine](indicators/example_momentum_rsi.pine) for an MIT-licensed example.

## Optional Pine Script™ Add-on

To keep OmniTrading 100% MIT-licensed and free of copyleft dependencies, the Pine execution engine (`@luxalgo/vela-pinets`, AGPL-3.0) is **not bundled**. If you redistribute a build containing it, AGPL-3.0 terms apply to that build. Install it locally for personal browser execution with:

```bash
npm run add:pine
```

---

## Generating Fresh Feature Screenshots

To refresh or add Paper-Trading-only feature screenshots (4-chart grid, Order Flow Quad, Footprint Settings, Broker Modal, Pine Editor, Alerts) to `docs/images/`:

```bash
# Terminal 1: start OmniTrading in Paper Trading mode
npm start

# Terminal 2: capture clean screenshots into docs/images/
node scripts/take_screenshots.mjs
```

Always inspect generated screenshots before committing to ensure no personal symbols, account IDs, or credentials appear.

---

## Adding a Broker Adapter

1. Copy [src/brokers/template/customBrokerAdapter.ts](src/brokers/template/customBrokerAdapter.ts) to `src/brokers/adapters/<broker-id>/adapter.ts`.
2. Implement `BrokerAdapter` (handle credentials strictly server-side — never in `localStorage`).
3. Register it in `src/brokers/registry.ts`.
4. Read [src/brokers/template/README.md](src/brokers/template/README.md) for details.

---

## Trading Risk Disclaimer

> **IMPORTANT NOTICE: PLEASE READ BEFORE USING THIS SOFTWARE**

- **High Risk**: Trading forex, crypto, stocks, commodities, and derivatives carries substantial risk of loss and may not be suitable for all investors.
- **No Financial Advice**: OmniTrading is an analytical and manual trade-routing tool — not a broker, custodian, or financial advisor.
- **"AS IS" Warranty**: Provided under the MIT License without warranty of any kind. You are solely responsible for all trading decisions and credential security.
- **Test in Paper Mode First**: Always verify any adapter or strategy in Paper Trading or Demo mode before considering real capital.

---

## Legal & Attribution Notices

- **Charting Engine**: Powered by **Vela™** ([https://luxalgo.com/vela](https://luxalgo.com/vela) / [https://velacharts.dev](https://velacharts.dev)), developed by LuxAlgo under the Apache License, Version 2.0.
- **Independent Project**: OmniTrading is not affiliated with, sponsored by, or endorsed by LuxAlgo, Spotware/cTrader, Binance, Alpaca, Interactive Brokers, OANDA, MetaQuotes, or TradingView.
- See [NOTICE](NOTICE), [MODIFICATIONS.md](MODIFICATIONS.md), and [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) for full acknowledgments.

---

## License

OmniTrading is licensed under the [MIT License](LICENSE).  
Copyright (c) 2026 Vassity.
