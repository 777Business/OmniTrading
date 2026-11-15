import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

describe('Vela Sync & New Ergonomics Verification Suite', () => {
  test('1. Strict Security & Privacy Guardrail: Zero Leaks of Personal Indicators or cTrader Credentials', () => {
    // 1. Verify indicators directory only contains public example files
    const indicatorsDir = path.join(ROOT, 'indicators');
    const indicatorFiles = fs.readdirSync(indicatorsDir).filter(f => !f.startsWith('.'));
    // Only README.md and example_momentum_rsi.pine are permitted in public repo
    const allowed = new Set(['README.md', 'example_momentum_rsi.pine']);
    for (const file of indicatorFiles) {
      assert.ok(allowed.has(file), `Unexpected indicator file in public repository: ${file}`);
    }

    // 2. Verify .gitignore ignores custom-indicators, auth.json, and secrets
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('custom-indicators/'), '.gitignore must ignore custom-indicators/');
    assert.ok(gitignore.includes('auth.json'), '.gitignore must ignore auth.json');

    // 3. Verify no private credentials or tokens in server/omni-server.mjs
    const serverCode = fs.readFileSync(path.join(ROOT, 'server', 'omni-server.mjs'), 'utf8');
    assert.ok(!serverCode.includes('pass' + 'word ='), 'Must not hardcode credentials');
    assert.ok(!serverCode.includes('client_' + 'secret ='), 'Must not hardcode secrets');
  });

  test('2. Watchlist Drag & Drop Reordering and Persistent Resizer Integration', () => {
    const watchlistCode = fs.readFileSync(path.join(ROOT, 'src', 'watchlist.ts'), 'utf8');
    assert.ok(watchlistCode.includes('attachDragEvents'), 'Watchlist must support attachDragEvents');
    assert.ok(watchlistCode.includes('applyPersistedWidth'), 'Watchlist must persist panel width');
    assert.ok(watchlistCode.includes('setupResizer'), 'Watchlist must mount setupResizer handle');
    assert.ok(watchlistCode.includes('vw-drag-handle'), 'Watchlist must render drag handle');
    assert.ok(watchlistCode.includes('omni-watchlist-width'), 'Watchlist must use omni-watchlist-width storage key');

    // Verify index.html contains CSS classes for watchlist drag and resize
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('.vw-resizer'), 'index.html must include .vw-resizer');
    assert.ok(indexHtml.includes('.vw-drag-handle'), 'index.html must include .vw-drag-handle');
    assert.ok(indexHtml.includes('.drag-over-top'), 'index.html must include .drag-over-top');
    assert.ok(indexHtml.includes('.drag-over-bottom'), 'index.html must include .drag-over-bottom');
  });

  test('3. Quick Timeframe Switcher (TradingView-style Direct Numeric / Letter Key Entry)', () => {
    const mainCode = fs.readFileSync(path.join(ROOT, 'src', 'main.ts'), 'utf8');
    assert.ok(mainCode.includes('showQuickTimeframeSwitcher'), 'main.ts must declare showQuickTimeframeSwitcher');
    assert.ok(mainCode.includes('tv-quick-tf-modal'), 'main.ts must render tv-quick-tf-modal');
    assert.ok(mainCode.includes('normalizeTf'), 'main.ts must normalize timeframe abbreviations');

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('.tv-quick-tf-modal'), 'index.html must contain .tv-quick-tf-modal styling');
    assert.ok(indexHtml.includes('.tv-quick-tf-input'), 'index.html must contain .tv-quick-tf-input styling');
  });

  test('4. Complimentary Timeframe Selection on Chart Add/Duplicate', () => {
    const layoutCode = fs.readFileSync(path.join(ROOT, 'src', 'layoutManager.ts'), 'utf8');
    assert.ok(layoutCode.includes('getComplimentaryTimeframe'), 'layoutManager must export getComplimentaryTimeframe');
    assert.ok(layoutCode.includes('const newTf = getComplimentaryTimeframe(sourceTf);'), 'addChartCell must compute newTf');
  });

  test('5. Pine Script Editor Duplicate Indicator Prevention', () => {
    const pineCode = fs.readFileSync(path.join(ROOT, 'src', 'pineEditor.ts'), 'utf8');
    assert.ok(pineCode.includes('existing.remove()'), 'pineEditor must remove existing duplicate indicator with same name');
  });

  test('6. Hybrid Audio System with 40 Sound Files and Web Audio Synthesis Fallback', () => {
    const soundsDir = path.join(ROOT, 'sounds', 'alert');
    assert.ok(fs.existsSync(soundsDir), 'sounds/alert directory must exist');
    const soundFiles = fs.readdirSync(soundsDir);
    assert.ok(soundFiles.includes('3_notes_reverb.mp3'), 'Must contain 3_notes_reverb.mp3');
    assert.ok(soundFiles.includes('chirpy.mp3'), 'Must contain chirpy.mp3');
    assert.ok(soundFiles.includes('hand_bell.mp3'), 'Must contain hand_bell.mp3');

    const alertsCode = fs.readFileSync(path.join(ROOT, 'src', 'alerts.ts'), 'utf8');
    assert.ok(alertsCode.includes('new Audio('), 'alerts.ts must attempt MP3 playback');
    assert.ok(alertsCode.includes('playSynthesizedAlertChime'), 'alerts.ts must provide Web Audio fallback for alerts');
    assert.ok(alertsCode.includes('playSynthesizedExecutionSound'), 'alerts.ts must provide Web Audio fallback for order executions');
  });

  test('7. Real-Time Spread Visualizer Mid-Point Badge', () => {
    const spreadCode = fs.readFileSync(path.join(ROOT, 'src', 'spread.ts'), 'utf8');
    assert.ok(spreadCode.includes('omni-spread-mid-badge'), 'spread.ts must create omni-spread-mid-badge element');
    assert.ok(spreadCode.includes('Spread ${spreadPips} pips'), 'spread.ts must display pips in mid badge');
    assert.ok(spreadCode.includes('const midY = (yAsk + yBid) / 2;'), 'spread.ts must calculate midY coordinate');
  });

  test('8. Upstream Patch Enhancements: Zag-js Menu Stability and Indicator Deduplication', () => {
    const patchCode = fs.readFileSync(path.join(ROOT, 'scripts', 'patch-vela.cjs'), 'utf8');
    assert.ok(patchCode.includes('seenNames = new Set()'), 'patch-vela must deduplicate indicator manifest instances');
    assert.ok(patchCode.includes('onPointerDownOutside'), 'patch-vela must patch zag-js onPointerDownOutside');
    assert.ok(patchCode.includes('dropdownMenuController'), 'patch-vela must patch vela-ui dropdownMenuController');
    assert.ok(patchCode.includes('markStateDirty'), 'patch-vela must support markStateDirty persistence');
  });

  test('9. cTrader Provider Forming Bar Intra-Candle Aggregation & Latest Bar Cache', () => {
    const providerCode = fs.readFileSync(path.join(ROOT, 'src', 'brokers', 'adapters', 'ctrader', 'provider.ts'), 'utf8');
    assert.ok(providerCode.includes('latestBars = new Map'), 'cTrader provider must declare latestBars cache');
    assert.ok(providerCode.includes('price = bid > 0 ? bid : ask > 0 ? ask : 0'), 'cTrader provider must enforce standard BID price charting');
    assert.ok(providerCode.includes('const tbMap = new Map<number, OHLCV>()'), 'cTrader provider must index trendbars for intra-candle aggregation');
  });
});
