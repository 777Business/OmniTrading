<div align="center">
  <img src="docs/images/omni-banner.svg" alt="OmniTrading — Fast, local, 100% private trading workspace" width="100%" />

  <br /><br />

  [![License: MIT](https://img.shields.io/badge/License-MIT-22d3a5.svg?style=flat-square)](LICENSE)
  [![Node: >=18.0.0](https://img.shields.io/badge/Node-%3E%3D18.0.0-089981.svg?style=flat-square)](https://nodejs.org)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-4f8bff.svg?style=flat-square)](https://www.typescriptlang.org)
  [![Privacy: 100% Local](https://img.shields.io/badge/Privacy-100%25%20Local-22d3a5.svg?style=flat-square)](SECURITY.md)
  [![Zero Telemetry](https://img.shields.io/badge/Telemetry-Zero-0f172a.svg?style=flat-square)](SECURITY.md)
  [![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-22d3a5.svg?style=flat-square)](CONTRIBUTING.md)

  <p>
    <a href="#live-workspace">Preview</a> &nbsp;·&nbsp;
    <a href="#features">Features</a> &nbsp;·&nbsp;
    <a href="#try-it-in-30-seconds">Quickstart</a> &nbsp;·&nbsp;
    <a href="#supported-brokers">Brokers</a> &nbsp;·&nbsp;
    <a href="#privacy--security">Security</a> &nbsp;·&nbsp;
    <a href="#adding-a-broker-adapter">Build an Adapter</a>
  </p>
</div>

<br />

<img src="docs/images/omni-security-strip.svg" alt="Kill Switch, Zero Browser Secrets, Zero Telemetry, Live Safe-by-Default" width="100%" />

---

## Live Workspace

OmniTrading combines high-performance charting powered by [Vela™](https://luxalgo.com/vela) ([velacharts.dev](https://velacharts.dev)) with instant multi-asset Paper Trading, an Order Flow suite, Quick Trade execution, draggable TP/SL overlays, a docked Trade Manager, and local-only broker connectivity.

<div align="center">
  <img src="docs/images/omni-trading-4charts.png" alt="OmniTrading 4-Chart Multi-Theme Workspace" width="100%" style="border-radius: 10px;" />
  <p><em>OmniTrading v0.1.0 — 4-chart multi-theme workspace with instant Paper Trading, Quick Trade bar, corner controls, and Trade Manager</em></p>
</div>

> **Capture more views locally:** Run `npm start` and then `node scripts/take_screenshots.mjs` in a second terminal to generate fresh Paper-Trading-only PNG captures for the Order Flow Quad, Footprint Settings, Broker Modal, Pine Script Editor, and Alerts Manager inside `docs/images/`.

---

## Features

<img src="docs/images/omni-features-grid.svg" alt="OmniTrading Platform Capabilities Grid" width="100%" />

<br />

| Category | What's Included |
| :--- | :--- |
| **Multi-Charting** | Progressive **1 to 8 chart layouts**, **Order Flow Quad (4-in-1)**, **Quad Multi-Theme Palette** (2 light, 2 dark), color-linked symbol & drawing sync, fullscreen maximize (`ESC` to exit), pop-out multi-monitor windows |
| **Order Flow Suite** | **Footprint** candle style with Bar Statistics & Diagonal Imbalance detection, **Liquidity Heatmap**, sub-minute (`1S`–`45S`), **Tick** (`50T`–`1000T`), and **Range** (`5R`–`20R`) bars |
| **Execution** | Sleek floating **Quick Trade** bar (1-Click toggle, precision lot stepper), draggable **on-chart TP/SL lines** with Left/Middle/Right tag alignment, docked resizable **Trade Manager** (Positions, History, Analytics, Break-Even, 50% Partial Close, Close All) |
| **Market Tools** | Real-time **Bid/Ask Spread Visualizer** with mid-point pip badge, **Bar Replay**, draggable **Watchlist** with sections & resizer, quick keyboard timeframe switcher (just type `15`, `240`, `D`, `W`, `M`) |
| **Alerts & Themes** | **40 bundled local alert sounds** with automatic Web Audio synthesis fallback, draggable price alert lines, full **Light & Dark UI** parity, built-in **Custom Theme Builder** |
| **Extensibility** | Built-in **Pine Script Code Editor** (`Alt+P`), private gitignored `custom-indicators/` folder, pluggable `BrokerAdapter` TypeScript interface |

---

## Privacy & Security

<img src="docs/images/omni-architecture.svg" alt="OmniTrading Local-First Privacy Architecture" width="100%" />

- **No central server, no cloud accounts, no telemetry:** OmniTrading runs strictly on your own computer (`127.0.0.1:8787`).
- **No broker secrets in browser storage:** API keys, client secrets, passwords, and OAuth tokens are never written to `localStorage`. They are stored only inside `~/.config/omni-trading/auth.json` with strict `0600` filesystem permissions (readable only by your OS user).
- **Protected against malicious websites:** Strict `Host` & `Origin` validation, constant-time token comparison, per-session cryptographic CSRF tokens (`x-omni-session`) on every state-changing endpoint (including indicator saves and kill switch), and an HTTP static file allowlist blocking `.git/`, `.env`, `server/`, `scripts/`, `tests/`, and `package.json`.
- **Docker/LAN lockdown:** Binding to `0.0.0.0` requires `OMNI_AUTH_TOKEN`, issuing opaque `HttpOnly`, `SameSite=Strict` session cookies with failed-login rate limiting.
- **Built-in trading safeguards:** One-click topbar **Kill Switch**, server-enforced max lot limit (`20` lots default), and **Live accounts disabled by default** until you explicitly opt in.

Read the full policy in [SECURITY.md](SECURITY.md).

---

## Supported Brokers

<img src="docs/images/omni-brokers-strip.svg" alt="OmniTrading Broker-Neutral Ecosystem" width="100%" />

<br />

| Broker / Platform | Adapter ID | Status | Auth Type | Markets | Environment | Docs |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Paper Trading (Universal Multi-Asset)** | `paper` | **Stable (Default)** | None (Zero-config) | Forex, Gold, Silver, Oil, Crypto, Stocks | Paper | *Built in* |
| **cTrader** | `ctrader` | **Beta (Open API)** | OAuth 2.0 (BYO App) | Forex & CFDs | Demo & Live | [cTrader Open API](https://openapi.ctrader.com/apps) |
| **MetaTrader 5 (MT5)** | `metatrader5` | **In Development** | Local Bridge / Token | Forex & Prop Firms | Demo & Live | [MT5 Bridge Guide](docs/MT5_GATEWAY.md) |
| **Interactive Brokers (IBKR)** | `ibkr` | **In Development** | Client Portal / TWS | Stocks, FX, Futures | Paper & Live | [IBKR Web API](https://www.interactivebrokers.com/campus/ibkr-api-page/web-api/) |
| **Binance** | `binance` | **In Development** | API Key / Secret | Crypto Spot & Futures | Testnet & Live | [Binance API](https://binance-docs.github.io/apidocs/spot/en/) |
| **Alpaca Markets** | `alpaca` | **In Development** | API Key ID / Secret | US Equities, ETFs, Crypto | Paper & Live | [Alpaca Docs](https://docs.alpaca.markets/) |
| **OANDA** | `oanda` | **In Development** | Personal Access Token | Forex Majors & CFDs | Practice & Live | [OANDA v20 API](https://developer.oanda.com/rest-live-v20/introduction/) |

> **Transparency Guarantee:** Adapters marked **In Development** are interface previews that simulate execution locally with clearly labeled preview balances. **Do not enter live production keys into In-Development adapters.**

### Built-In Paper Trading Accounts

Switch instantly between 4 pre-configured simulated environments:
- **Omni Universal Multi-Asset** (`SIM-ALL-01`) — `$50,000` across Forex, Gold, Silver, Oil, Crypto, and US Equities
- **Forex & Commodities** (`SIM-FX-10K`) — `$10,000` with standard 100k lot sizing and fractional pip calculation
- **Binance Crypto Simulation** (`SIM-BINANCE-USDT`) — `100,000 USDT` for Spot & Perpetual Futures practice
- **Alpaca US Equities Simulation** (`SIM-EQUITY-100K`) — `$100,000` share-based stocks & ETFs simulation

---

## Try It in 30 Seconds

No broker accounts, signups, or API keys required. Requires [Node.js](https://nodejs.org) v18+ and npm v9+.

```bash
git clone https://github.com/Vassity/OmniTrading.git
cd OmniTrading
npm install
npm start
```

Open **`http://127.0.0.1:8787`** in your browser and start trading in Paper mode immediately.

### Other Launch Options
- **Linux / macOS helper script:** `./launch.sh`
- **Windows (npm 11+):** If `esbuild` postinstall is blocked, run `npm rebuild esbuild` once before `npm start`
- **Docker Compose:** Set a strong random `OMNI_AUTH_TOKEN` inside `docker-compose.yml`, then run `docker compose up -d`

### Troubleshooting

| Issue | Solution |
| :--- | :--- |
| Port `8787` already in use | Run `PORT=8788 npm start` |
| `esbuild` binary error on Windows | Run `npm rebuild esbuild && npm run build` |
| cTrader OAuth popup blocked | Click the inline **Open Authorization Page ↗** link inside the Broker modal |
| Docker refuses to start | Set a strong `OMNI_AUTH_TOKEN` environment variable |

---

## Connecting Your Own Broker Account

1. Click the **Account Chip** in the top bar (defaults to `Paper Trading`).
2. Pick your broker from the left sidebar.
3. For **cTrader Open API (Beta)**:
   - Register your own free app at [openapi.ctrader.com/apps](https://openapi.ctrader.com/apps) with **Trading** scope.
   - Add the exact Redirect URI shown in the modal (default: `http://127.0.0.1:8787/api/auth/callback`).
   - Enter your **Client ID** and **Client Secret** — saved strictly to `~/.config/omni-trading/auth.json` (`0600`) on your machine.
   - Click **Continue with cTrader** and approve access in the opened tab.
4. Click **Clear saved broker credentials** anytime to delete `auth.json` without losing your layouts, themes, or alerts.

---

## Custom Indicators & Pine Script Add-on

- Drop `.pine`, `.js`, or `.ts` files into **`custom-indicators/`** (gitignored so private strategies stay on your computer).
- See [indicators/example_momentum_rsi.pine](indicators/example_momentum_rsi.pine) for an MIT-licensed example.
- To keep OmniTrading 100% MIT-licensed, the AGPL-3.0 Pine execution engine (`@luxalgo/vela-pinets`) is **not bundled**. Install it locally for personal use with:
  ```bash
  npm run add:pine
  ```

---

## Adding a Broker Adapter

1. Copy [src/brokers/template/customBrokerAdapter.ts](src/brokers/template/customBrokerAdapter.ts) to `src/brokers/adapters/<broker-id>/adapter.ts`.
2. Implement `BrokerAdapter` — keep all secrets strictly on the local server (`~/.config/omni-trading/auth.json`), never in `localStorage`.
3. Register it in `src/brokers/registry.ts`.
4. See [src/brokers/template/README.md](src/brokers/template/README.md) for the complete interface guide.

---

## Risk Disclaimer & Attribution

- **High Risk:** Trading forex, crypto, stocks, commodities, and derivatives carries substantial risk of loss. OmniTrading is provided **"AS IS"** without warranty of any kind, is not a broker, holds no user funds, and provides no financial advice.
- **Charting Engine:** Powered by **Vela™** ([luxalgo.com/vela](https://luxalgo.com/vela) / [velacharts.dev](https://velacharts.dev)) by LuxAlgo, licensed under Apache-2.0. All required attribution marks and watermarks are preserved intact.
- **Independent Project:** Not affiliated with, sponsored by, or endorsed by LuxAlgo, Spotware/cTrader, Binance, Alpaca, Interactive Brokers, OANDA, MetaQuotes, or TradingView.
- See [NOTICE](NOTICE), [MODIFICATIONS.md](MODIFICATIONS.md), and [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) for full notices.

---

<div align="center">
  <img src="omni-icon.svg" width="44" height="44" alt="OmniTrading" />
  <br />
  <sub>Licensed under the <a href="LICENSE">MIT License</a> · Copyright © 2026 <strong>Vassity</strong></sub>
</div>
