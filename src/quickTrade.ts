/**
 * OmniTrading - Floating Quick Trade Widget
 *
 * Provides a compact, draggable 1-Click Buy/Sell widget across chart cells.
 * Operates through the universal BrokerAdapter interface, working seamlessly
 * with Paper Trading and universal broker adapters.
 *
 * Features:
 * - Multi-chart support: active across all charts by default with menu toggle
 * - Ultra-compact 1-line bar: SELL / Lot Stepper / BUY / 1-Click toggle
 * - Clean TradingView/cTrader ergonomics with instant execution
 * - Precision stepper for fractional and standard lot sizes
 * - Draggable with position persistence
 *
 * Copyright (c) 2026 777Business
 * Licensed under the MIT License.
 */

import type { VelaWorkspace } from '@luxalgo/vela/workspace';
import { BrokerRegistry } from './brokers/registry';
import type { OrderSide, SymbolSpec } from './brokers/types';
import { playExecutionSound } from './alerts';

interface QuickTradePrefs {
  lots: number;
  tpEnabled: boolean;
  tpPips: number;
  slEnabled: boolean;
  slPips: number;
  instantExecution: boolean;
  minimized: boolean;
  visible?: boolean;
  qtDisplayMode?: 'all' | 'active';
  posX?: number;
  posY?: number;
}

const QT_PREFS_KEY = 'omni-quick-trade-prefs';

function loadPrefs(): QuickTradePrefs {
  try {
    const raw = localStorage.getItem(QT_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.qtDisplayMode) parsed.qtDisplayMode = 'all';
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return {
    lots: 0.01,
    tpEnabled: false,
    tpPips: 20,
    slEnabled: false,
    slPips: 15,
    instantExecution: true,
    minimized: true,
    visible: true,
    qtDisplayMode: 'all',
  };
}

function savePrefs(p: QuickTradePrefs): void {
  try {
    localStorage.setItem(QT_PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

function getDecimals(num: number): number {
  const s = String(num);
  if (!s.includes('.')) return 0;
  return s.split('.')[1].length;
}

function calculateNextLots(current: number, delta: number, step: number, minVol: number, maxVol: number): number {
  const stepDecimals = getDecimals(step);
  const curDecimals = getDecimals(current);
  const decimals = Math.max(stepDecimals, curDecimals, 2);
  const factor = Math.pow(10, decimals);
  const next = Math.round((current + delta) * factor) / factor;
  return Math.max(minVol, Math.min(maxVol, Number(next.toFixed(decimals))));
}

export class QuickTradeWidget {
  private prefs: QuickTradePrefs = loadPrefs();
  private cellWidgets = new Map<string, { el: HTMLElement; cell: any; spec: SymbolSpec }>();
  private currentCell: any = null;
  private lastQuotes = new Map<string, { bid: number; ask: number }>();

  constructor(
    private readonly getWorkspace: () => VelaWorkspace | null,
    private readonly toast: (msg: string) => void,
  ) {
    (window as any).__omniQuickTrade = this;

    const handleTick = (e: any) => {
      const detail = e.detail;
      if (!detail?.symbol) return;
      const cleanTick = String(detail.symbol).toUpperCase().replace(/[\/\s_-]/g, '');
      const price = Number(detail.price || detail.bid || detail.ask || 0);
      if (price > 0) {
        const bid = Number(detail.bid) > 0 ? Number(detail.bid) : price;
        const ask = Number(detail.ask) > 0 ? Number(detail.ask) : price;
        this.lastQuotes.set(cleanTick, { bid, ask });
      }
    };

    window.addEventListener('vela:price-tick', handleTick);
    window.addEventListener('omni:price-tick', handleTick);
  }

  public isVisible(): boolean {
    return this.prefs.visible !== false;
  }

  public getDisplayMode(): 'all' | 'active' {
    return this.prefs.qtDisplayMode || 'all';
  }

  public toggleDisplayMode(): void {
    this.prefs.qtDisplayMode = this.prefs.qtDisplayMode === 'active' ? 'all' : 'active';
    savePrefs(this.prefs);
    this.syncWithWorkspace();
    this.toast(
      this.prefs.qtDisplayMode === 'all'
        ? '⚡ Quick Trade activated on All Charts'
        : '⚡ Quick Trade: Active Chart Only'
    );
  }

  public show(): void {
    this.prefs.visible = true;
    savePrefs(this.prefs);
    this.syncWithWorkspace();
  }

  public hide(): void {
    this.prefs.visible = false;
    savePrefs(this.prefs);
    this.cellWidgets.forEach(({ el }) => {
      el.style.display = 'none';
    });
  }

  public toggleVisibility(): void {
    this.prefs.visible = this.prefs.visible === false ? true : false;
    savePrefs(this.prefs);
    if (this.prefs.visible) {
      this.syncWithWorkspace();
    } else {
      this.cellWidgets.forEach(({ el }) => {
        el.style.display = 'none';
      });
    }
    this.toast(this.prefs.visible ? '👁️ Quick Trade Widget shown' : '👁️ Quick Trade Widget hidden');
  }

  public attachToCell(cell: any): void {
    if (!cell) return;
    this.currentCell = cell;
    this.syncWithWorkspace();
  }

  public syncWithWorkspace(ws?: VelaWorkspace | null): void {
    const targetWs = ws || this.getWorkspace();
    if (!targetWs || (targetWs as any).destroyed) return;

    if (this.prefs.visible === false) {
      this.cellWidgets.forEach(({ el }) => {
        el.style.display = 'none';
      });
      return;
    }

    const cells = targetWs.cells();
    const mode = this.prefs.qtDisplayMode || 'all';
    const activeCell = targetWs.active || this.currentCell || cells[0];

    cells.forEach((cell) => {
      const shouldShow = mode === 'all' || cell.id === activeCell?.id;
      if (shouldShow) {
        this.mountCellWidget(cell);
        const entry = this.cellWidgets.get(cell.id);
        if (entry) entry.el.style.display = 'block';
      } else {
        const entry = this.cellWidgets.get(cell.id);
        if (entry) entry.el.style.display = 'none';
      }
    });
  }

  private async getSymbolSpecForCell(cell: any): Promise<SymbolSpec> {
    const sym = cell?.symbol || 'BTCUSDT';
    const cleanSym = String(sym).toUpperCase().replace(/[\/\s_-]/g, '');
    const registry = BrokerRegistry.getInstance();
    const adapter = registry.getActiveAdapter();

    try {
      return await adapter.getSymbolSpec(sym);
    } catch {
      const isForex = /^(EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY){2}$/.test(cleanSym);
      const isJpy = cleanSym.includes('JPY');
      return {
        symbol: sym,
        minVolume: isForex ? 0.01 : 0.001,
        maxVolume: 100,
        stepVolume: isForex ? 0.01 : 0.001,
        lotSize: isForex ? 100000 : 1,
        digits: isJpy ? 3 : isForex ? 5 : 2,
        pipPosition: isJpy ? 2 : isForex ? 4 : 2,
        tickSize: isJpy ? 0.001 : isForex ? 0.00001 : 0.01,
      };
    }
  }

  private async mountCellWidget(cell: any): Promise<void> {
    if (!cell) return;
    const hostEl = (cell.host || cell.element || cell) as HTMLElement;
    if (!hostEl || !(hostEl instanceof HTMLElement)) return;

    // Check if an existing widget is already mounted in this host
    let entry = this.cellWidgets.get(cell.id);
    if (entry && entry.el && entry.el.parentElement === hostEl && entry.el.isConnected) {
      if (entry.cell.symbol !== cell.symbol) {
        entry.cell = cell;
        this.getSymbolSpecForCell(cell).then((spec) => {
          if (entry) {
            entry.spec = spec;
            this.renderWidget(entry);
          }
        });
      }
      return;
    }

    // Clean up any stray or duplicate quick trade elements in this cell host
    hostEl.querySelectorAll('.omni-quick-trade-widget').forEach((old) => old.remove());
    if (entry?.el) entry.el.remove();

    const el = document.createElement('div');
    el.className = 'omni-quick-trade-widget';
    el.dataset.cellId = cell.id;

    if (this.prefs.posX != null && this.prefs.posY != null) {
      el.style.left = `${this.prefs.posX}px`;
      el.style.top = `${this.prefs.posY}px`;
    } else {
      el.style.left = '94px';
      el.style.top = '6px';
    }

    hostEl.style.position = 'relative';
    hostEl.appendChild(el);

    // Synchronously create and register entry to prevent concurrent race condition duplicates!
    const defaultSpec: SymbolSpec = {
      symbol: cell.symbol || 'BTCUSDT',
      minVolume: 0.01,
      maxVolume: 100,
      stepVolume: 0.01,
      lotSize: 1,
      digits: 2,
      pipPosition: 2,
      tickSize: 0.01,
    };
    entry = { el, cell, spec: defaultSpec };
    this.cellWidgets.set(cell.id, entry);
    this.renderWidget(entry);

    // Asynchronously resolve true broker symbol spec and re-render with accurate step
    this.getSymbolSpecForCell(cell).then((spec) => {
      if (entry) {
        entry.spec = spec;
        this.renderWidget(entry);
      }
    });
  }

  private renderWidget(entry: { el: HTMLElement; cell: any; spec: SymbolSpec }): void {
    const { el, cell, spec } = entry;
    const sym = cell.symbol || spec.symbol || 'Instrument';
    const step = spec.stepVolume || 0.01;
    const minVol = spec.minVolume || 0.01;

    // Compact layout: SELL, Lot Stepper, BUY, 1-Click toggle.
    // Removed price displays from buttons and removed expandable TP/SL panel per user instructions.
    el.innerHTML = `
      <div class="omni-qt-bar">
        <div class="omni-qt-drag-handle" title="Drag widget (Double click to reset)">⋮⋮</div>
        <button type="button" class="omni-qt-btn omni-qt-sell btn-sell" title="Market Sell ${sym}">
          <span class="omni-qt-lbl">SELL</span>
        </button>
        <div class="omni-qt-qty-wrap">
          <button type="button" class="omni-qt-stepper btn-lot-down" title="Decrease lots">−</button>
          <input type="number" class="omni-qt-qty-input input-lots" value="${this.prefs.lots}" step="${step}" min="${minVol}" />
          <button type="button" class="omni-qt-stepper btn-lot-up" title="Increase lots">+</button>
        </div>
        <button type="button" class="omni-qt-btn omni-qt-buy btn-buy" title="Market Buy ${sym}">
          <span class="omni-qt-lbl">BUY</span>
        </button>
        <button type="button" class="omni-qt-instant-toggle btn-instant-toggle ${this.prefs.instantExecution ? 'active' : ''}" title="${this.prefs.instantExecution ? 'One-Click Trading is ON (instant execution)' : 'One-Click Trading is OFF (orders require confirmation)'}">
          ⚡ 1-Click
        </button>
      </div>
    `;

    this.wireWidgetEvents(entry);
  }

  private wireWidgetEvents(entry: { el: HTMLElement; cell: any; spec: SymbolSpec }): void {
    const { el, cell, spec } = entry;
    const lotsInput = el.querySelector('.input-lots') as HTMLInputElement;
    const btnDown = el.querySelector('.btn-lot-down') as HTMLButtonElement;
    const btnUp = el.querySelector('.btn-lot-up') as HTMLButtonElement;

    const step = spec.stepVolume || 0.01;
    const minVol = spec.minVolume || 0.01;
    const maxVol = spec.maxVolume || 1000;

    // Stepper Plus Button Fix: precision calculation to prevent rounding bugs
    btnUp?.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = parseFloat(lotsInput?.value) || this.prefs.lots || minVol;
      const next = calculateNextLots(cur, step, step, minVol, maxVol);
      this.setLots(next);
    });

    btnDown?.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = parseFloat(lotsInput?.value) || this.prefs.lots || minVol;
      const next = calculateNextLots(cur, -step, step, minVol, maxVol);
      this.setLots(next);
    });

    lotsInput?.addEventListener('change', () => {
      const val = parseFloat(lotsInput.value);
      if (!isNaN(val) && val >= minVol) {
        this.setLots(val);
      } else {
        lotsInput.value = String(this.prefs.lots);
      }
    });

    // 1-Click Toggle
    el.querySelector('.btn-instant-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleInstantExecution();
    });

    // Execution buttons
    el.querySelector('.btn-sell')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handleOrderClick('sell', cell, spec);
    });

    el.querySelector('.btn-buy')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handleOrderClick('buy', cell, spec);
    });

    this.setupWidgetDragging(el);
  }

  private setLots(val: number): void {
    this.prefs.lots = val;
    savePrefs(this.prefs);
    document.querySelectorAll<HTMLInputElement>('.omni-quick-trade-widget .input-lots').forEach((inp) => {
      inp.value = String(val);
    });
  }

  private toggleInstantExecution(): void {
    this.prefs.instantExecution = !this.prefs.instantExecution;
    savePrefs(this.prefs);
    document.querySelectorAll('.omni-quick-trade-widget .btn-instant-toggle').forEach((btn) => {
      btn.classList.toggle('active', this.prefs.instantExecution);
      btn.setAttribute(
        'title',
        this.prefs.instantExecution
          ? 'One-Click Trading is ON (instant execution)'
          : 'One-Click Trading is OFF (orders require confirmation)'
      );
    });
    this.toast(
      this.prefs.instantExecution
        ? '⚡ One-Click Trading enabled (instant execution)'
        : '🛡️ One-Click Trading disabled (order confirmation active)'
    );
  }

  public updatePrices(_bid: number, _ask: number): void {
    // Current price readout on buttons removed for ultra-compact layout
  }

  private async handleOrderClick(side: OrderSide, cell: any, spec: SymbolSpec): Promise<void> {
    const sym = cell?.symbol || spec.symbol;
    if (!sym) {
      this.toast('⚠️ No active symbol to trade.');
      return;
    }

    const cleanSym = String(sym).toUpperCase().replace(/[\/\s_-]/g, '');
    const quote = this.lastQuotes.get(cleanSym);
    let estPrice = side === 'buy' ? (quote?.ask || 0) : (quote?.bid || 0);

    if (!estPrice || estPrice <= 0) {
      const chart = cell?.chart;
      const renderer = (chart as any)?.rendererPort ?? (chart as any)?.orchestrator?.renderer ?? (chart as any)?.renderer;
      const readout = renderer?.dataWindowReadout?.() ?? chart?.dataWindowReadout?.();
      estPrice = Number(readout?.ohlc?.close ?? cell?._lastCrossPrice ?? 0);
      if (!estPrice || estPrice <= 0) {
        const bars = renderer?.bars ?? renderer?.scene?.bars;
        if (Array.isArray(bars) && bars.length > 0) {
          const last = bars[bars.length - 1];
          if (last?.close && Number(last.close) > 0) {
            estPrice = Number(last.close);
          }
        }
      }
    }
    if (!estPrice || estPrice <= 0) {
      try {
        const qRes = await fetch(`/api/market/quote?symbol=${encodeURIComponent(cleanSym)}`);
        if (qRes.ok) {
          const qData = await qRes.json();
          estPrice = side === 'buy' ? Number(qData.ask) : Number(qData.bid);
        }
      } catch {
        /* ignore */
      }
    }
    if (!estPrice || estPrice <= 0) {
      if (cleanSym.includes('BTC')) {
        estPrice = 65000.0;
      } else if (cleanSym.includes('ETH')) {
        estPrice = 3400.0;
      } else if (cleanSym.includes('SOL')) {
        estPrice = 180.0;
      } else if (cleanSym.includes('XRP')) {
        estPrice = 0.55;
      } else if (cleanSym.includes('DOGE')) {
        estPrice = 0.15;
      } else if (cleanSym === 'XAUUSD' || cleanSym.includes('GOLD')) {
        estPrice = 2720.0;
      } else if (cleanSym === 'USOIL' || cleanSym.includes('CRUDE') || cleanSym.includes('OIL')) {
        estPrice = 71.5;
      } else if (cleanSym.includes('JPY')) {
        estPrice = 153.5;
      } else if (cleanSym.length === 6 && (cleanSym.endsWith('USD') || cleanSym.startsWith('EUR') || cleanSym.startsWith('GBP'))) {
        estPrice = 1.085;
      } else {
        estPrice = 100.0;
      }
    }

    const orderParams = {
      symbol: sym,
      side,
      lots: this.prefs.lots,
      estPrice: Number(estPrice.toFixed(spec.digits)),
      digits: spec.digits,
    };

    if (this.prefs.instantExecution) {
      await this.executeOrder(orderParams);
    } else {
      this.showConfirmation(orderParams);
    }
  }

  private showConfirmation(params: {
    symbol: string;
    side: OrderSide;
    lots: number;
    estPrice: number;
    digits: number;
  }): void {
    document.querySelectorAll('.omni-trade-confirm-modal').forEach((m) => m.remove());

    const modal = document.createElement('div');
    modal.className = 'omni-trade-confirm-modal ct-overlay';
    modal.style.zIndex = '999999';

    const sideLabel = params.side.toUpperCase();
    const sideColor = params.side === 'buy' ? '#089981' : '#f23645';

    const registry = BrokerRegistry.getInstance();
    const adapter = registry.getActiveAdapter();
    const account = registry.getActiveAccount();
    const brokerName = adapter.name.split('(')[0].trim();
    const env = account?.environment || 'paper';

    modal.innerHTML = `
      <div class="ct-card" style="max-width:440px; padding:22px; background:var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius:12px; box-shadow:0 25px 60px rgba(0,0,0,0.8);">
        <header class="ct-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--vela-border, #263039); padding-bottom:12px;">
          <div>
            <h2 style="margin:0; font-size:16px; font-weight:700; color:#f8fafc; display:flex; align-items:center; gap:8px;">
              <span>Confirm Order</span>
              <span style="font-size:11px; padding:2px 6px; border-radius:4px; background:${env === 'live' ? 'rgba(239,68,68,0.2)' : 'rgba(34,211,165,0.15)'}; color:${env === 'live' ? '#ef4444' : 'var(--vela-accent, #22d3a5)'}; font-weight:700;">
                ${brokerName} (${env.toUpperCase()})
              </span>
            </h2>
            <p style="margin:3px 0 0 0; font-size:12px; color:var(--vela-fg-muted, #8b98a5);">Manual order execution</p>
          </div>
          <button type="button" class="ct-btn-close btn-cancel" style="background:none; border:none; color:var(--vela-fg-muted, #8b98a5); font-size:18px; cursor:pointer;">✕</button>
        </header>

        <div style="margin:16px 0; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 14px; background:${params.side === 'buy' ? 'rgba(8,153,129,0.12)' : 'rgba(242,54,69,0.12)'}; border:1px solid ${params.side === 'buy' ? 'rgba(8,153,129,0.35)' : 'rgba(242,54,69,0.35)'}; border-radius:6px;">
            <span style="color:var(--vela-fg-muted, #8b98a5); font-size:13px; font-weight:600;">Action</span>
            <strong style="color:${sideColor}; font-size:15px; font-weight:800;">${sideLabel} ${params.lots} Lots</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 14px;">
            <span style="color:var(--vela-fg-muted, #8b98a5); font-size:13px;">Instrument</span>
            <strong style="color:var(--vela-fg-bright, #f8fafc); font-size:14px;">${params.symbol}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 14px;">
            <span style="color:var(--vela-fg-muted, #8b98a5); font-size:13px;">Estimated Fill Price</span>
            <strong style="color:var(--vela-accent, #22d3a5); font-size:14px;">${params.estPrice > 0 ? params.estPrice.toFixed(params.digits) : 'Market Price'}</strong>
          </div>
        </div>

        <div style="margin:14px 0 6px 0; padding:10px 14px; background:var(--vela-surface-sunken, #0b0e11); border:1px solid var(--vela-border, #263039); border-radius:6px;">
          <label style="display:flex; align-items:center; gap:8px; font-size:12px; color:var(--vela-fg, #cbd5e1); cursor:pointer; user-select:none;">
            <input type="checkbox" class="cb-dont-ask-again" />
            <span>Don't ask again (Enable One-Click Trading)</span>
          </label>
        </div>

        <footer style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px;">
          <button type="button" class="btn-cancel" style="background:var(--vela-surface-sunken, #0b0e11); color:var(--vela-fg, #cbd5e1); border:1px solid var(--vela-border, #263039); padding:8px 16px; border-radius:6px; cursor:pointer; font-size:13px; font-weight:600;">Cancel</button>
          <button type="button" class="btn-confirm" style="background:${sideColor}; color:#fff; border:none; padding:8px 20px; border-radius:6px; cursor:pointer; font-size:13px; font-weight:700;">
            Confirm ${sideLabel}
          </button>
        </footer>
      </div>
    `;

    modal.querySelector('.btn-cancel')?.addEventListener('click', () => modal.remove());
    modal.querySelector('.ct-btn-close')?.addEventListener('click', () => modal.remove());
    modal.querySelector('.btn-confirm')?.addEventListener('click', async () => {
      const dontAsk = (modal.querySelector('.cb-dont-ask-again') as HTMLInputElement)?.checked;
      if (dontAsk) {
        this.prefs.instantExecution = true;
        savePrefs(this.prefs);
        this.syncWithWorkspace();
      }
      modal.remove();
      await this.executeOrder(params);
    });

    document.body.appendChild(modal);
  }

  private async executeOrder(params: {
    symbol: string;
    side: OrderSide;
    lots: number;
    estPrice: number;
    digits: number;
  }): Promise<void> {
    const registry = BrokerRegistry.getInstance();
    const adapter = registry.getActiveAdapter();

    try {
      this.toast(`⏳ Submitting ${params.side.toUpperCase()} ${params.lots} ${params.symbol} to ${adapter.name}...`);

      const res = await registry.placeOrder({
        symbol: params.symbol,
        side: params.side,
        volume: params.lots,
        price: params.estPrice,
        type: 'market',
      });

      if (res.success) {
        try {
          playExecutionSound('default', 0.7);
        } catch {}
        this.toast(`✅ ${params.side.toUpperCase()} ${params.lots} ${params.symbol} filled at ${res.executionPrice || params.estPrice}! Drag TP/SL brackets directly on chart.`);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('omni:order-placed', {
              detail: {
                symbol: params.symbol,
                side: params.side,
                volume: params.lots,
                price: res.executionPrice || params.estPrice,
                orderId: res.orderId,
              },
            }),
          );
        }
      } else {
        this.toast(`❌ Order rejected: ${res.message || 'Check broker log'}`);
      }
    } catch (err: any) {
      console.error('[omni] Quick trade error:', err);
      this.toast(`❌ Order failed: ${err?.message || err}`);
    }
  }

  private setupWidgetDragging(el: HTMLElement): void {
    const handle = el.querySelector('.omni-qt-drag-handle') as HTMLElement;
    if (!handle) return;

    handle.style.cursor = 'grab';
    handle.style.touchAction = 'none';

    handle.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.cellWidgets.forEach(({ el: wEl }) => {
        wEl.style.left = '94px';
        wEl.style.top = '6px';
      });
      delete this.prefs.posX;
      delete this.prefs.posY;
      savePrefs(this.prefs);
    });

    handle.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      handle.style.cursor = 'grabbing';

      const startX = e.clientX;
      const startY = e.clientY;
      const rect = el.getBoundingClientRect();
      const parentRect = el.parentElement?.getBoundingClientRect() || {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };
      const origLeft = rect.left - parentRect.left;
      const origTop = rect.top - parentRect.top;

      const onPointerMove = (moveEv: PointerEvent) => {
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        const maxL = Math.max(10, parentRect.width - rect.width - 10);
        const maxT = Math.max(10, parentRect.height - rect.height - 10);
        const newL = Math.max(4, Math.min(maxL, Math.round(origLeft + dx)));
        const newT = Math.max(4, Math.min(maxT, Math.round(origTop + dy)));

        this.cellWidgets.forEach(({ el: wEl }) => {
          wEl.style.left = `${newL}px`;
          wEl.style.top = `${newT}px`;
        });
      };

      const onPointerUp = (upEv: PointerEvent) => {
        handle.style.cursor = 'grab';
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);

        const dx = upEv.clientX - startX;
        const dy = upEv.clientY - startY;
        const maxL = Math.max(10, parentRect.width - rect.width - 10);
        const maxT = Math.max(10, parentRect.height - rect.height - 10);
        const finalL = Math.max(4, Math.min(maxL, Math.round(origLeft + dx)));
        const finalT = Math.max(4, Math.min(maxT, Math.round(origTop + dy)));

        this.prefs.posX = finalL;
        this.prefs.posY = finalT;
        savePrefs(this.prefs);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    });
  }

  public destroy(): void {
    if ((window as any).__omniQuickTrade === this) {
      delete (window as any).__omniQuickTrade;
    }
    this.cellWidgets.forEach(({ el }) => el.remove());
    this.cellWidgets.clear();
  }
}
