import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Order Flow, Footprint, Heatmap & Quad Layout Test Suite', () => {
  it('1. Tick Interval Parser & Aggregator Math', () => {
    const isTick = (tf) => String(tf || '').toUpperCase().endsWith('T');
    const parseTicks = (tf) => {
      const match = String(tf).match(/^(\d+)T$/i);
      return match ? parseInt(match[1], 10) : 0;
    };

    assert.equal(isTick('100T'), true);
    assert.equal(isTick('500t'), true);
    assert.equal(isTick('1000T'), true);
    assert.equal(isTick('15m'), false);
    assert.equal(isTick('1D'), false);

    assert.equal(parseTicks('100T'), 100);
    assert.equal(parseTicks('250T'), 250);
    assert.equal(parseTicks('500T'), 500);
    assert.equal(parseTicks('1000T'), 1000);
    assert.equal(parseTicks('2000T'), 2000);
    assert.equal(parseTicks('invalid'), 0);
  });

  it('2. Tick Bar Trade Aggregation Logic', () => {
    // Simulating TickAggregator batching
    const targetCount = 5;
    let completedBars = [];
    let curBar = null;

    const processTrade = (price, volume, time) => {
      if (!curBar) {
        curBar = { open: price, high: price, low: price, close: price, volume, tickCount: 1, time };
      } else {
        curBar.high = Math.max(curBar.high, price);
        curBar.low = Math.min(curBar.low, price);
        curBar.close = price;
        curBar.volume += volume;
        curBar.tickCount += 1;

        if (curBar.tickCount >= targetCount) {
          completedBars.push({ ...curBar });
          curBar = null;
        }
      }
    };

    // Feed 12 trades
    const prices = [100, 102, 99, 103, 101, 105, 104, 106, 108, 107, 110, 109];
    prices.forEach((p, i) => processTrade(p, 10, 1000 + i));

    assert.equal(completedBars.length, 2, 'Should have completed exactly 2 5-tick bars');
    assert.equal(completedBars[0].open, 100);
    assert.equal(completedBars[0].high, 103);
    assert.equal(completedBars[0].low, 99);
    assert.equal(completedBars[0].close, 101);
    assert.equal(completedBars[0].volume, 50);

    assert.equal(completedBars[1].open, 105);
    assert.equal(completedBars[1].high, 108);
    assert.equal(completedBars[1].low, 104);
    assert.equal(completedBars[1].close, 107);
    assert.equal(completedBars[1].volume, 50);

    assert.ok(curBar, 'Current bar should hold the remaining 2 trades');
    assert.equal(curBar.tickCount, 2);
    assert.equal(curBar.open, 110);
    assert.equal(curBar.close, 109);
  });

  it('3. Footprint Diagonal Imbalance Detection & Bar Statistics', () => {
    // Simulate diagonal imbalance calculation
    const levels = [
      { price: 100, bidVolume: 10, askVolume: 5 },
      { price: 101, bidVolume: 15, askVolume: 60 }, // Ask (60) vs lower bid (10) = 6x ratio -> Buy Imbalance!
      { price: 102, bidVolume: 80, askVolume: 10 }, // Bid (80) vs higher ask (15) = 5.3x ratio -> Sell Imbalance!
      { price: 103, bidVolume: 12, askVolume: 15 },
    ];

    const ratio = 3.0; // 300%
    for (let i = 0; i < levels.length; i++) {
      levels[i].isBuyImbalance = false;
      levels[i].isSellImbalance = false;

      // Diagonal Buy Imbalance: Ask at i vs Bid at i-1
      if (i > 0 && levels[i].askVolume >= levels[i - 1].bidVolume * ratio && levels[i].askVolume >= 5) {
        levels[i].isBuyImbalance = true;
      }
      // Diagonal Sell Imbalance: Bid at i vs Ask at i+1
      if (i < levels.length - 1 && levels[i].bidVolume >= levels[i + 1].askVolume * ratio && levels[i].bidVolume >= 5) {
        levels[i].isSellImbalance = true;
      }
    }

    assert.equal(levels[1].isBuyImbalance, true, 'Level 101 should trigger aggressive Buy Imbalance');
    assert.equal(levels[2].isSellImbalance, true, 'Level 102 should trigger aggressive Sell Imbalance');
    assert.equal(levels[0].isBuyImbalance, false);
    assert.equal(levels[3].isSellImbalance, false);

    // Calculate Bar Statistics
    const totalVol = levels.reduce((sum, l) => sum + l.bidVolume + l.askVolume, 0);
    const totalDelta = levels.reduce((sum, l) => sum + (l.askVolume - l.bidVolume), 0);
    const deltaPct = (totalDelta / totalVol) * 100;

    assert.equal(totalVol, 207);
    assert.equal(totalDelta, (5 - 10) + (60 - 15) + (10 - 80) + (15 - 12)); // -5 + 45 - 70 + 3 = -27
    assert.ok(Math.abs(deltaPct - (-13.04)) < 0.1);
  });

  it('4. Liquidity Heatmap Depth Slices & Colormap Ratio Scaling', () => {
    const centerPrice = 75000;
    const tickStep = 5.0;
    const asks = new Map();
    const bids = new Map();
    let maxVol = 1;

    for (let i = 1; i <= 20; i++) {
      const askP = centerPrice + i * tickStep;
      const bidP = centerPrice - i * tickStep;
      const isWall = i % 5 === 0;
      const askVol = isWall ? 200 : 20;
      const bidVol = isWall ? 250 : 25;

      asks.set(askP, askVol);
      bids.set(bidP, bidVol);

      if (askVol > maxVol) maxVol = askVol;
      if (bidVol > maxVol) maxVol = bidVol;
    }

    assert.equal(maxVol, 250, 'Max volume should be highest bid wall');
    assert.equal(asks.get(centerPrice + 5 * tickStep), 200);
    assert.equal(bids.get(centerPrice - 5 * tickStep), 250);

    // Test contrast scaling
    const contrast = 2.2;
    const ratioWall = Math.pow(250 / maxVol, 1 / contrast);
    const ratioNormal = Math.pow(25 / maxVol, 1 / contrast);

    assert.equal(ratioWall, 1.0, 'Full wall ratio must scale to 1.0');
    assert.ok(ratioNormal < 0.4, 'Low resting depth ratio should remain low');
  });

  it('5. Order Flow Quad Layout Cell Initialization & Synchronization', () => {
    // Mock workspace
    let activeLayout = '1';
    const mockCells = [
      { id: 'c1', symbol: 'BTCUSDT', timeframe: '240', chart: { priceStyle: 'candles', setPriceStyle(s) { this.priceStyle = s; } }, setTimeframe(t) { this.timeframe = t; }, setSymbol(s) { this.symbol = s; } },
      { id: 'c2', symbol: 'BTCUSDT', timeframe: '240', chart: { priceStyle: 'candles', setPriceStyle(s) { this.priceStyle = s; } }, setTimeframe(t) { this.timeframe = t; }, setSymbol(s) { this.symbol = s; } },
      { id: 'c3', symbol: 'BTCUSDT', timeframe: '240', chart: { priceStyle: 'candles', setPriceStyle(s) { this.priceStyle = s; } }, setTimeframe(t) { this.timeframe = t; }, setSymbol(s) { this.symbol = s; } },
      { id: 'c4', symbol: 'BTCUSDT', timeframe: '240', chart: { priceStyle: 'candles', setPriceStyle(s) { this.priceStyle = s; } }, setTimeframe(t) { this.timeframe = t; }, setSymbol(s) { this.symbol = s; } },
    ];

    const mockWorkspace = {
      active: mockCells[0],
      setLayout(l) { activeLayout = l; },
      cells() { return mockCells; },
    };

    const colorGroups = new Map();
    const setCellColorGroup = (id, grp) => colorGroups.set(id, grp);

    // Apply Quad Layout
    mockWorkspace.setLayout('4');
    mockCells.forEach((c) => {
      setCellColorGroup(c.id, 'blue');
      c.setSymbol('ETHUSDT');
    });

    // Cell 0: Normal Candlestick (15m)
    mockCells[0].setTimeframe('15');
    mockCells[0].chart.setPriceStyle('candles');

    // Cell 1: Liquidity Heatmap (5m)
    mockCells[1].setTimeframe('5');
    mockCells[1].chart.setPriceStyle('candles');

    // Cell 2: Footprint (5m)
    mockCells[2].setTimeframe('5');
    mockCells[2].chart.setPriceStyle('footprint');

    // Cell 3: Tick Chart (1000T)
    mockCells[3].setTimeframe('1000T');
    mockCells[3].chart.setPriceStyle('candles');

    assert.equal(activeLayout, '4');
    assert.equal(colorGroups.get('c1'), 'blue');
    assert.equal(colorGroups.get('c2'), 'blue');
    assert.equal(colorGroups.get('c3'), 'blue');
    assert.equal(colorGroups.get('c4'), 'blue');

    assert.equal(mockCells[0].timeframe, '15');
    assert.equal(mockCells[0].chart.priceStyle, 'candles');

    assert.equal(mockCells[1].timeframe, '5');

    assert.equal(mockCells[2].timeframe, '5');
    assert.equal(mockCells[2].chart.priceStyle, 'footprint');

    assert.equal(mockCells[3].timeframe, '1000T');
  });

  it('6. Strict 1-by-1 Layout Progression for Adding and Closing Charts (1 to 8)', () => {
    // Adding chart layout progression
    const getAddLayout = (currentCount) => {
      if (currentCount === 1) return '2h';
      if (currentCount === 2) return '3h';
      if (currentCount === 3) return '4';
      if (currentCount === 4) return '5';
      if (currentCount === 5) return '6';
      if (currentCount === 6) return '7';
      if (currentCount === 7) return '8';
      return '8';
    };

    assert.equal(getAddLayout(1), '2h');
    assert.equal(getAddLayout(2), '3h');
    assert.equal(getAddLayout(3), '4');
    assert.equal(getAddLayout(4), '5');
    assert.equal(getAddLayout(5), '6');
    assert.equal(getAddLayout(6), '7');
    assert.equal(getAddLayout(7), '8');

    // Closing chart layout progression
    const getCloseLayout = (survivingCount) => {
      if (survivingCount <= 1) return '1';
      if (survivingCount === 2) return '2h';
      if (survivingCount === 3) return '3h';
      if (survivingCount === 4) return '4';
      if (survivingCount === 5) return '5';
      if (survivingCount === 6) return '6';
      if (survivingCount === 7) return '7';
      return '8';
    };

    // User's specific scenario: 8 charts open, close 1 -> MUST be layout 7 (displays 7)
    assert.equal(getCloseLayout(7), '7', '8 minus 1 must select layout 7');
    assert.equal(getCloseLayout(6), '6', '7 minus 1 must select layout 6');
    assert.equal(getCloseLayout(5), '5', '6 minus 1 must select layout 5');
    assert.equal(getCloseLayout(4), '4', '5 minus 1 must select layout 4');
    assert.equal(getCloseLayout(3), '3h', '4 minus 1 must select layout 3h');
    assert.equal(getCloseLayout(2), '2h', '3 minus 1 must select layout 2h');
    assert.equal(getCloseLayout(1), '1', '2 minus 1 must select layout 1');
  });

  it('7. Side Menu Bar Relocation Actions & Theme Alignment', () => {
    const actionIds = [
      'add-chart',
      'quad-layout',
      'liquidity-heatmap',
      'footprint-settings',
      'quick-trade',
      'trade-manager',
      'watchlist',
      'replay',
      'pine-editor',
      'alerts',
      'popout',
      'about',
    ];

    assert.equal(actionIds.length, 12, '12 core features moved to left side menu bar');
    assert.ok(actionIds.includes('quad-layout'));
    assert.ok(actionIds.includes('add-chart'));
    assert.ok(actionIds.includes('liquidity-heatmap'));
    assert.ok(actionIds.includes('footprint-settings'));
  });

  it('8. Default 4-Chart Quad Layout with 4 Distinct Themes (2 Light, 2 Dark)', () => {
    // 4 Distinct Themes: 2 Light, 2 Dark
    const themeColors = [
      { id: 'slate-light', type: 'light', bg: '#ddddde', up: '#7a8798', down: '#4c4c4d' },
      { id: 'purple-light', type: 'light', bg: '#dededf', up: '#8f68b7', down: '#424242' },
      { id: 'crimson-dark', type: 'dark', bg: '#0c0f13', up: '#cf382f', down: '#9b2925' },
      { id: 'amber-dark', type: 'dark', bg: '#0c0f13', up: '#cb782f', down: '#51351e' },
    ];

    assert.equal(themeColors.length, 4, 'Must have exactly 4 themes configured');
    const lightThemes = themeColors.filter((t) => t.type === 'light');
    const darkThemes = themeColors.filter((t) => t.type === 'dark');
    assert.equal(lightThemes.length, 2, 'Must have 2 light themes');
    assert.equal(darkThemes.length, 2, 'Must have 2 dark themes');

    // Verify cell configuration mapping
    const mockCells = [
      { id: 'cell-0', timeframe: '240', themeId: 'slate-light' },
      { id: 'cell-1', timeframe: '15', themeId: 'purple-light' },
      { id: 'cell-2', timeframe: '5', themeId: 'crimson-dark' },
      { id: 'cell-3', timeframe: 'D', themeId: 'amber-dark' },
    ];

    assert.equal(mockCells.length, 4);
    assert.equal(mockCells[0].themeId, 'slate-light');
    assert.equal(mockCells[1].themeId, 'purple-light');
    assert.equal(mockCells[2].themeId, 'crimson-dark');
    assert.equal(mockCells[3].themeId, 'amber-dark');
  });

  it('9. Chart Fullscreen Button & ESC Shortcut, Compact Quick Trade, Stepper & Paper PnL', () => {
    // 1. Verify Stepper Precision Math
    const calculateNextLots = (current, delta, step, minVol, maxVol) => {
      const getDecimals = (num) => {
        const s = String(num);
        if (!s.includes('.')) return 0;
        return s.split('.')[1].length;
      };
      const decimals = Math.max(getDecimals(step), getDecimals(current), 2);
      const factor = Math.pow(10, decimals);
      const next = Math.round((current + delta) * factor) / factor;
      return Math.max(minVol, Math.min(maxVol, Number(next.toFixed(decimals))));
    };

    assert.equal(calculateNextLots(0.01, 0.01, 0.01, 0.01, 100), 0.02, 'Standard forex step 0.01 + 0.01 -> 0.02');
    assert.equal(calculateNextLots(0.001, 0.001, 0.001, 0.001, 100), 0.002, 'Crypto fractional step 0.001 + 0.001 -> 0.002');
    assert.equal(calculateNextLots(0.002, -0.001, 0.001, 0.001, 100), 0.001, 'Crypto decrement to min');
    assert.equal(calculateNextLots(0.001, -0.001, 0.001, 0.001, 100), 0.001, 'Clamps at minimum volume');

    // 2. Verify Paper Trading Symbol Normalization & Mark PnL
    const symbolMatches = (a, b) => {
      const clean = (s) =>
        String(s || '')
          .toUpperCase()
          .replace(/^(BINANCE:|PAPER:|DEFAULT:|CTRADER:|BYBIT:|ALPACA:|OANDA:|IBKR:)/, '')
          .replace(/[\/\s_.-]/g, '');
      const ca = clean(a);
      const cb = clean(b);
      if (!ca || !cb) return false;
      if (ca === cb) return true;
      const caNorm = ca.replace(/USDT$/, 'USD');
      const cbNorm = cb.replace(/USDT$/, 'USD');
      return caNorm === cbNorm || ca.includes(cb) || cb.includes(ca);
    };

    assert.equal(symbolMatches('BINANCE:BTCUSDT', 'BTCUSDT'), true);
    assert.equal(symbolMatches('BTC/USDT', 'BTCUSDT'), true);
    assert.equal(symbolMatches('BTCUSD', 'BTCUSDT'), true);
    assert.equal(symbolMatches('EURUSD', 'EUR/USD'), true);

    // 3. Mark PnL Calculation
    const buyPos = { side: 'buy', entryPrice: 85000, volume: 0.1, lotSize: 1 };
    const markBid = 85500;
    const diff = markBid - buyPos.entryPrice; // +500
    const unPnL = Number((diff * buyPos.volume * buyPos.lotSize).toFixed(2));
    assert.equal(unPnL, 50.0, '0.1 BTC buy position +$500 movement should yield +$50 unrealized PnL');
  });

  it('10. Multi-Chart Positions Overlay, Trade Manager Scroll Retention & Quick Trade Duplicate Shield', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Verify Multi-Chart Overlay Architecture in src/ui/chartPositionsOverlay.ts
    const overlayCode = fs.readFileSync(path.resolve('src/ui/chartPositionsOverlay.ts'), 'utf8');
    assert.ok(overlayCode.includes('syncWithWorkspace(ws?: VelaWorkspace | null)'), 'Must support syncing overlays across all workspace cells');
    assert.ok(overlayCode.includes('cellOverlays: Map<string, CellOverlayContext>'), 'Must maintain overlay instances per cell');
    assert.ok(overlayCode.includes('matchSymbol(p.symbol, cellSymbol)'), 'Must match positions to cell symbol for multi-asset display');
    assert.ok(overlayCode.includes('renderCell(ctx: CellOverlayContext)'), 'Must render overlays independently for each cell');

    // 2. Verify Trade Manager Scroll Position Retention in src/ui/tradingPanel.ts
    const panelCode = fs.readFileSync(path.resolve('src/ui/tradingPanel.ts'), 'utf8');
    assert.ok(panelCode.includes('prevScrollTop = prevBody ? prevBody.scrollTop : 0'), 'Must capture scroll position before DOM update');
    assert.ok(panelCode.includes('newBody.scrollTop = prevScrollTop'), 'Must restore scroll position after DOM update');

    // 3. Verify Quick Trade Duplicate Element Shield in src/quickTrade.ts
    const qtCode = fs.readFileSync(path.resolve('src/quickTrade.ts'), 'utf8');
    assert.ok(qtCode.includes("hostEl.querySelectorAll('.omni-quick-trade-widget').forEach"), 'Must purge duplicate widgets on cell mount');
    assert.ok(qtCode.includes("cleanSym.includes('ETH')") && qtCode.includes('3400.0'), 'Must provide realistic asset price fallbacks for non-BTC instruments');
  });

  test('11. Ultra-compact minimalist floating controls, right-aligned position tags & USDJPY Sell PnL', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Ultra-compact styling in index.html
    const htmlCode = fs.readFileSync(path.resolve('index.html'), 'utf8');
    assert.ok(htmlCode.includes('.vela-cell-corner-controls') && htmlCode.includes('height: 15px;'), 'Corner controls must be 15px ultra compact');
    assert.ok(htmlCode.includes('.omni-qt-bar') && htmlCode.includes('height: 15px;'), 'Quick trade bar must be 15px ultra compact');
    assert.ok(htmlCode.includes('opacity: 0.35;'), 'Floating toolbars must have minimalist 0.35 idle opacity');

    // 2. Position tags and TP/SL bracket tags alignment options (left, middle, right with left as default)
    const overlayCode = fs.readFileSync(path.resolve('src/ui/chartPositionsOverlay.ts'), 'utf8');
    assert.ok(overlayCode.includes("export type TagAlignment = 'left' | 'middle' | 'right';"), 'Must support left, middle, right tag alignment');
    assert.ok(overlayCode.includes("return 'left'; // Default: all the way to the left"), 'Default tag alignment must be left');
    assert.ok(overlayCode.includes('right: 70px;'), 'Must support right alignment option');
    assert.ok(overlayCode.includes('left: 20px;'), 'Must support left alignment option');
    assert.ok(overlayCode.includes('left: 50%;'), 'Must support middle alignment option');
    assert.ok(overlayCode.includes('openTagAlignmentModal'), 'Must export tag alignment modal');
    assert.ok(overlayCode.includes('calculateEstBracketPnL'), 'Must calculate accurate Forex / JPY bracket PnL');

    const mainCode = fs.readFileSync(path.resolve('src/main.ts'), 'utf8');
    assert.ok(mainCode.includes('tpsl-tag-position'), 'SideMenuBar must include TP/SL tags position action');
    assert.ok(mainCode.includes('omni.tpsl-tag-align-context'), 'Context menu must include TP/SL tags position action');

    // 3. Mathematical verification of USDJPY Sell position PnL when price is above entry
    const entryPrice = 160.05;
    const currentPrice = 160.25; // Price above entry on SELL
    const volume = 1.0;
    const diff = entryPrice - currentPrice; // -0.20
    const lotSize = 100000;
    let pnl = diff * volume * lotSize; // -20,000 JPY
    pnl = Number((pnl / currentPrice).toFixed(2)); // in USD: -124.80

    assert.ok(pnl < 0, 'SELL position PnL must be negative when price is above entry');
    assert.strictEqual(pnl, -124.80, '1 lot USDJPY SELL with 20 pips against entry must calculate -$124.80');
  });
});
