/**
 * OmniTrading - Interactive Chart Positions & TradingView-Style Order Overlay
 *
 * Renders real-time position lines, entry badges, Stop Loss (SL) lines,
 * Take Profit (TP) lines, and interactive drag-to-adjust handles directly
 * on all Vela chart canvases in the workspace.
 *
 * Features:
 * - Multi-chart support: automatically displays matching positions across all quad/split cells
 * - Direct coordinate resolution via Vela NativeRenderer & drawingProjector
 * - Horizontal dashed entry line with real-time PnL badge & 1-click close
 * - Draggable Take Profit (TP) line with real-time price & projected PnL preview
 * - Draggable Stop Loss (SL) line with real-time price & projected risk preview
 * - 1-Click '+ TP' / '+ SL' quick bracket buttons on entry badge
 * - Native Vela theme colors (emerald #089981 / red #f23645 / accent #22d3a5)
 *
 * Copyright (c) 2026 777Business
 * Licensed under the MIT License.
 */

import { BrokerRegistry } from '../brokers/registry';
import type { Position } from '../brokers/types';
import type { VelaWorkspace } from '@luxalgo/vela/workspace';

function cleanSymbol(sym: string): string {
  let s = String(sym || '').toUpperCase().trim();
  if (s.includes(':')) s = s.split(':').pop() || s;
  return s.replace(/[^A-Z0-9]/g, '');
}

function matchSymbol(posSymbol: string, cellSymbol: string): boolean {
  const p = cleanSymbol(posSymbol);
  const c = cleanSymbol(cellSymbol);
  if (!p || !c) return false;
  if (p === c) return true;
  if (p.includes(c) || c.includes(p)) return true;
  const cBase = c.replace(/(USDT|USD|PERP)$/, '');
  const pBase = p.replace(/(USDT|USD|PERP)$/, '');
  if (cBase && pBase && (cBase === pBase || cBase.includes(pBase) || pBase.includes(cBase))) return true;
  return false;
}

export function calculateEstBracketPnL(
  symbol: string,
  volume: number,
  entryPrice: number,
  targetPrice: number,
  side: 'buy' | 'sell',
): number {
  const diff = side === 'buy' ? targetPrice - entryPrice : entryPrice - targetPrice;
  const clean = cleanSymbol(symbol);
  const isJpy = clean.endsWith('JPY');
  const isForex =
    clean.length === 6 &&
    (clean.endsWith('USD') || clean.endsWith('JPY') || clean.startsWith('EUR') || clean.startsWith('GBP'));
  const lotSize = isForex ? 100000 : clean === 'XAUUSD' ? 100 : clean === 'USOIL' ? 1000 : 1;
  let pnl = diff * volume * lotSize;
  if (isJpy && targetPrice > 0) {
    pnl = pnl / targetPrice;
  }
  return Number(pnl.toFixed(2));
}

export type TagAlignment = 'left' | 'middle' | 'right';
const TAG_ALIGN_STORAGE_KEY = 'omni-tpsl-alignment';

export function getSavedTagAlignment(): TagAlignment {
  try {
    const val = localStorage.getItem(TAG_ALIGN_STORAGE_KEY);
    if (val === 'middle' || val === 'right') return val;
  } catch {}
  return 'left'; // Default: all the way to the left
}

export function saveTagAlignment(align: TagAlignment): void {
  try {
    localStorage.setItem(TAG_ALIGN_STORAGE_KEY, align);
  } catch {}
}

export function openTagAlignmentModal(onSelect?: (align: TagAlignment) => void): void {
  const existing = document.getElementById('omni-tpsl-alignment-modal');
  existing?.remove();

  const currentAlign = getSavedTagAlignment();

  const backdrop = document.createElement('div');
  backdrop.id = 'omni-tpsl-alignment-modal';
  backdrop.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 100000;
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #e2e8f0;
  `;

  const modal = document.createElement('div');
  modal.style.cssText = `
    background: #131722;
    border: 1px solid #2a2e39;
    border-radius: 12px;
    width: 460px;
    max-width: 92vw;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.7);
    overflow: hidden;
    animation: omni-fade-in 0.15s ease-out;
  `;

  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #2a2e39;">
      <div style="display:flex;align-items:center;gap:10px;">
        <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="#22d3a5" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2.5 8.5L8.5 2.5H13.5V7.5L7.5 13.5L2.5 8.5Z"/>
          <circle cx="10.5" cy="5.5" r="1" fill="#22d3a5"/>
        </svg>
        <div style="font-size:15px;font-weight:700;color:#f8fafc;letter-spacing:0.3px;">TP / SL Tags Position</div>
      </div>
      <button id="omni-tpsl-modal-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;padding:4px 8px;border-radius:4px;line-height:1;">&times;</button>
    </div>

    <div style="padding:20px;display:flex;flex-direction:column;gap:12px;">
      <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;line-height:1.4;">
        Select where Take Profit, Stop Loss, and Entry badges are displayed along the chart lines:
      </div>

      <!-- Option: Left (Default) -->
      <div class="omni-align-option" data-align="left" style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border:1px solid ${currentAlign === 'left' ? '#22d3a5' : '#2a2e39'};background:${currentAlign === 'left' ? 'rgba(34,211,165,0.08)' : '#1a1e29'};border-radius:8px;cursor:pointer;transition:all 0.15s ease;">
        <div style="display:flex;align-items:center;gap:12px;">
          <input type="radio" name="omni-tag-align" value="left" ${currentAlign === 'left' ? 'checked' : ''} style="accent-color:#22d3a5;cursor:pointer;margin:0;width:16px;height:16px;">
          <div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-weight:600;font-size:13px;color:#f8fafc;">All the way to the Left</span>
              <span style="font-size:10px;font-weight:700;background:rgba(34,211,165,0.2);color:#22d3a5;padding:1px 5px;border-radius:3px;">DEFAULT</span>
            </div>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">Tags pinned on the left side of the chart line (left: 20px)</div>
          </div>
        </div>
        <div style="display:inline-flex;align-items:center;padding:2px 8px;background:rgba(8,153,129,0.2);border:1px solid #08998188;border-radius:4px;font-size:10px;color:#22d3a5;font-weight:700;font-family:monospace;">
          TP +$15.00
        </div>
      </div>

      <!-- Option: Middle -->
      <div class="omni-align-option" data-align="middle" style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border:1px solid ${currentAlign === 'middle' ? '#22d3a5' : '#2a2e39'};background:${currentAlign === 'middle' ? 'rgba(34,211,165,0.08)' : '#1a1e29'};border-radius:8px;cursor:pointer;transition:all 0.15s ease;">
        <div style="display:flex;align-items:center;gap:12px;">
          <input type="radio" name="omni-tag-align" value="middle" ${currentAlign === 'middle' ? 'checked' : ''} style="accent-color:#22d3a5;cursor:pointer;margin:0;width:16px;height:16px;">
          <div>
            <span style="font-weight:600;font-size:13px;color:#f8fafc;">Middle</span>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">Tags centered directly on the chart line (center: 50%)</div>
          </div>
        </div>
        <div style="display:inline-flex;align-items:center;padding:2px 8px;background:rgba(8,153,129,0.2);border:1px solid #08998188;border-radius:4px;font-size:10px;color:#22d3a5;font-weight:700;font-family:monospace;">
          TP +$15.00
        </div>
      </div>

      <!-- Option: Right -->
      <div class="omni-align-option" data-align="right" style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border:1px solid ${currentAlign === 'right' ? '#22d3a5' : '#2a2e39'};background:${currentAlign === 'right' ? 'rgba(34,211,165,0.08)' : '#1a1e29'};border-radius:8px;cursor:pointer;transition:all 0.15s ease;">
        <div style="display:flex;align-items:center;gap:12px;">
          <input type="radio" name="omni-tag-align" value="right" ${currentAlign === 'right' ? 'checked' : ''} style="accent-color:#22d3a5;cursor:pointer;margin:0;width:16px;height:16px;">
          <div>
            <span style="font-weight:600;font-size:13px;color:#f8fafc;">All the way to the Right</span>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">Tags placed on the right side next to the price scale (right: 70px)</div>
          </div>
        </div>
        <div style="display:inline-flex;align-items:center;padding:2px 8px;background:rgba(8,153,129,0.2);border:1px solid #08998188;border-radius:4px;font-size:10px;color:#22d3a5;font-weight:700;font-family:monospace;">
          TP +$15.00
        </div>
      </div>
    </div>

    <div style="padding:12px 20px;background:#0d1117;border-top:1px solid #2a2e39;display:flex;justify-content:flex-end;align-items:center;">
      <button id="omni-tpsl-modal-ok" style="background:#2a2e39;border:1px solid #3b4252;color:#f8fafc;padding:6px 18px;border-radius:6px;font-size:13px;font-weight:500;cursor:pointer;">Done</button>
    </div>
  `;

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  modal.querySelector('#omni-tpsl-modal-close')?.addEventListener('click', close);
  modal.querySelector('#omni-tpsl-modal-ok')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const selectAlignment = (align: TagAlignment) => {
    saveTagAlignment(align);
    window.dispatchEvent(new CustomEvent('omni:tpsl-alignment-changed', { detail: align }));
    if (onSelect) onSelect(align);
    close();
  };

  const optionCards = modal.querySelectorAll('.omni-align-option');
  optionCards.forEach((card) => {
    const el = card as HTMLElement;
    const alignVal = el.getAttribute('data-align') as TagAlignment;
    el.addEventListener('click', () => {
      selectAlignment(alignVal);
    });
    el.addEventListener('mouseenter', () => {
      el.style.borderColor = '#22d3a5';
    });
    el.addEventListener('mouseleave', () => {
      const radio = el.querySelector('input[type="radio"]') as HTMLInputElement | null;
      if (!radio?.checked) {
        el.style.borderColor = '#2a2e39';
      }
    });
  });
}

interface DraggingState {
  cell: any;
  type: 'tp' | 'sl';
  pos: Position;
  startY: number;
  currentY: number;
  currentPrice: number;
  lineEl: SVGLineElement;
  badgeEl: HTMLElement;
  tooltipEl: HTMLElement;
  decimals: number;
  hitLineEl?: SVGLineElement;
}

interface MountedPositionItem {
  pos: Position;
  entryLine: SVGLineElement;
  entryBadge: HTMLElement;
  tpLine: SVGLineElement | null;
  tpHitLine: SVGLineElement | null;
  tpBadge: HTMLElement | null;
  slLine: SVGLineElement | null;
  slHitLine: SVGLineElement | null;
  slBadge: HTMLElement | null;
}

interface CellOverlayContext {
  cell: any;
  host: HTMLElement;
  container: HTMLElement;
  svg: SVGSVGElement;
  badgesContainer: HTMLElement;
  mountedItems: MountedPositionItem[];
  resizeObserver: ResizeObserver | null;
  chartListeners: Array<() => void>;
}

export class ChartPositionsOverlay {
  private activeCell: any = null;
  private cellOverlays: Map<string, CellOverlayContext> = new Map();
  private positions: Position[] = [];
  private unsubs: Array<() => void> = [];
  private rafId: number | null = null;
  private draggingState: DraggingState | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private isTrackingActive: boolean = false;
  private trackingRafId: number | null = null;
  private tagAlignment: TagAlignment = getSavedTagAlignment();

  constructor(
    private readonly getWorkspace: () => VelaWorkspace | null,
    private readonly toast: (msg: string) => void,
  ) {
    this.bindGlobalEvents();
  }

  private bindGlobalEvents(): void {
    const registry = BrokerRegistry.getInstance();

    // 1. Listen for position changes from broker adapters
    const onPosChange = (e: any) => {
      if (e.detail?.positions) {
        this.positions = e.detail.positions;
        this.render();
      } else {
        this.refreshPositions();
      }
    };
    window.addEventListener('omni:position-change', onPosChange);
    this.unsubs.push(() => window.removeEventListener('omni:position-change', onPosChange));

    // 2. Listen for order placed
    const onOrderPlaced = () => {
      this.refreshPositions();
    };
    window.addEventListener('omni:order-placed', onOrderPlaced);
    this.unsubs.push(() => window.removeEventListener('omni:order-placed', onOrderPlaced));

    // 3. Listen for price ticks to update live PnL and sync coordinates
    const onTick = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      this.syncCoordinates();
    };
    window.addEventListener('omni:price-tick', onTick);
    window.addEventListener('vela:price-tick', onTick);
    this.unsubs.push(() => window.removeEventListener('omni:price-tick', onTick));
    this.unsubs.push(() => window.removeEventListener('vela:price-tick', onTick));

    // 4. Registry listener
    const unsubReg = registry.subscribe(() => {
      this.refreshPositions();
    });
    this.unsubs.push(unsubReg);

    // 5. Window resize and scroll/wheel for immediate tracking
    const onResize = () => {
      this.syncCoordinates();
    };
    window.addEventListener('resize', onResize);
    this.unsubs.push(() => window.removeEventListener('resize', onResize));

    const onWheel = () => {
      this.syncCoordinates();
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    this.unsubs.push(() => window.removeEventListener('wheel', onWheel));

    // 6. Global pointer tracking: whenever mouse button is pressed anywhere (dragging chart, price scale, etc.)
    const onPointerDown = (e: PointerEvent) => {
      if (e.buttons > 0) this.startActiveTracking();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons > 0) {
        this.syncCoordinates();
        this.startActiveTracking();
      }
    };
    const onPointerUp = () => {
      this.stopActiveTracking();
      this.syncCoordinates();
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    this.unsubs.push(() => window.removeEventListener('pointerdown', onPointerDown));
    this.unsubs.push(() => window.removeEventListener('pointermove', onPointerMove));
    this.unsubs.push(() => window.removeEventListener('pointerup', onPointerUp));

    // 7. TP/SL tag alignment change listener
    const onAlignChange = (e: any) => {
      const align = e?.detail as TagAlignment;
      if (align === 'left' || align === 'middle' || align === 'right') {
        this.tagAlignment = align;
        this.render();
      }
    };
    window.addEventListener('omni:tpsl-alignment-changed', onAlignChange);
    this.unsubs.push(() => window.removeEventListener('omni:tpsl-alignment-changed', onAlignChange));

    this.refreshPositions();
  }

  public setTagAlignment(align: TagAlignment): void {
    if (align === 'left' || align === 'middle' || align === 'right') {
      this.tagAlignment = align;
      saveTagAlignment(align);
      this.render();
    }
  }

  public getTagAlignment(): TagAlignment {
    return this.tagAlignment;
  }

  public getBadgePositionStyle(y: number, align: TagAlignment = this.tagAlignment): string {
    if (align === 'middle') {
      return `position: absolute; left: 50%; right: auto; top: ${y}px; transform: translate(-50%, -50%);`;
    }
    if (align === 'right') {
      return `position: absolute; right: 70px; left: auto; top: ${y}px; transform: translateY(-50%);`;
    }
    return `position: absolute; left: 20px; right: auto; top: ${y}px; transform: translateY(-50%);`;
  }

  public applyBadgeAlignment(badge: HTMLElement, y: number, align: TagAlignment = this.tagAlignment): void {
    badge.style.top = `${y}px`;
    if (align === 'middle') {
      badge.style.left = '50%';
      badge.style.right = 'auto';
      badge.style.transform = 'translate(-50%, -50%)';
    } else if (align === 'right') {
      badge.style.left = 'auto';
      badge.style.right = '70px';
      badge.style.transform = 'translateY(-50%)';
    } else {
      badge.style.left = '20px';
      badge.style.right = 'auto';
      badge.style.transform = 'translateY(-50%)';
    }
  }

  public getTooltipPositionStyle(y: number, align: TagAlignment = this.tagAlignment): string {
    if (align === 'middle') {
      return `position: absolute; left: calc(50% + 70px); right: auto; top: ${y}px; transform: translateY(-50%);`;
    }
    if (align === 'right') {
      return `position: absolute; right: 180px; left: auto; top: ${y}px; transform: translateY(-50%);`;
    }
    return `position: absolute; left: 145px; right: auto; top: ${y}px; transform: translateY(-50%);`;
  }

  public startActiveTracking = (): void => {
    if (this.isTrackingActive) return;
    this.isTrackingActive = true;
    const loop = () => {
      if (!this.isTrackingActive) return;
      this.syncCoordinates();
      this.trackingRafId = requestAnimationFrame(loop);
    };
    this.trackingRafId = requestAnimationFrame(loop);
  };

  public stopActiveTracking = (): void => {
    this.isTrackingActive = false;
    if (this.trackingRafId !== null) {
      cancelAnimationFrame(this.trackingRafId);
      this.trackingRafId = null;
    }
  };

  public async refreshPositions(): Promise<void> {
    const registry = BrokerRegistry.getInstance();
    try {
      this.positions = await registry.getPositions();
      this.render();
    } catch {
      /* ignore */
    }
  }

  /**
   * Synchronizes position overlays with all cells in the workspace.
   */
  public syncWithWorkspace(ws?: VelaWorkspace | null): void {
    const workspace = ws || this.getWorkspace?.();
    if (!workspace) return;

    const cells = workspace.cells();
    const currentCellIds = new Set(cells.map((c: any) => String(c.id)));

    // Clean up overlays for cells that no longer exist
    for (const [cellId, entry] of this.cellOverlays.entries()) {
      if (!currentCellIds.has(cellId)) {
        this.destroyCellOverlay(entry);
        this.cellOverlays.delete(cellId);
      }
    }

    // Ensure overlay for each cell in workspace
    for (const cell of cells) {
      this.ensureCellOverlay(cell);
    }

    this.render();
  }

  /**
   * Attaches overlay to a cell (backwards compatibility).
   */
  public attachToCell(cell: any): void {
    if (!cell) return;
    this.activeCell = cell;
    this.ensureCellOverlay(cell);
    this.render();
  }

  private ensureCellOverlay(cell: any): CellOverlayContext | null {
    if (!cell) return null;
    const cellId = String(cell.id || 'default');
    const host = (cell.host || cell.element) as HTMLElement;
    if (!host) return null;
    host.style.position = 'relative';

    let existing = this.cellOverlays.get(cellId);
    if (existing && existing.container.isConnected && existing.host === host) {
      this.hookRenderer(cell);
      return existing;
    }

    if (existing) {
      this.destroyCellOverlay(existing);
      this.cellOverlays.delete(cellId);
    }

    // Clean up any stale overlay DOM elements inside host
    const staleContainers = host.querySelectorAll('.omni-chart-positions-overlay');
    staleContainers.forEach((el) => el.remove());

    const container = document.createElement('div');
    container.className = 'omni-chart-positions-overlay';
    container.style.cssText = `
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 12;
      overflow: hidden;
    `;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'omni-positions-lines-svg');
    svg.style.cssText = `
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      overflow: visible;
    `;

    const badgesContainer = document.createElement('div');
    badgesContainer.className = 'omni-positions-badges-layer';
    badgesContainer.style.cssText = `
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    `;

    container.appendChild(svg);
    container.appendChild(badgesContainer);
    host.appendChild(container);

    let resizeObserver: ResizeObserver | null = null;
    try {
      resizeObserver = new ResizeObserver(() => this.syncCoordinates());
      resizeObserver.observe(host);
    } catch {}

    const chartListeners: Array<() => void> = [];
    try {
      const onVp = () => this.syncCoordinates();
      cell.chart?.on?.('viewport:changed', onVp);
      cell.chart?.on?.('pane:changed', onVp);
      cell.chart?.on?.('priceStyle:change', onVp);
      const onMarket = () => {
        this.render();
      };
      cell.chart?.on?.('market:changed', onMarket);

      chartListeners.push(() => {
        try {
          cell.chart?.off?.('viewport:changed', onVp);
          cell.chart?.off?.('pane:changed', onVp);
          cell.chart?.off?.('priceStyle:change', onVp);
          cell.chart?.off?.('market:changed', onMarket);
        } catch {}
      });
    } catch {}

    this.hookRenderer(cell);

    const ctx: CellOverlayContext = {
      cell,
      host,
      container,
      svg,
      badgesContainer,
      mountedItems: [],
      resizeObserver,
      chartListeners,
    };

    this.cellOverlays.set(cellId, ctx);
    return ctx;
  }

  private destroyCellOverlay(ctx: CellOverlayContext): void {
    if (ctx.resizeObserver) {
      ctx.resizeObserver.disconnect();
      ctx.resizeObserver = null;
    }
    for (const unsub of ctx.chartListeners) {
      unsub();
    }
    ctx.chartListeners = [];
    ctx.mountedItems = [];
    if (ctx.container.isConnected) {
      ctx.container.remove();
    }
  }

  private hookRenderer(cell: any): void {
    const chart = cell?.chart;
    if (!chart) return;
    const renderer = (chart as any).rendererPort ?? (chart as any).orchestrator?.renderer ?? (chart as any).renderer;
    if (!renderer || (renderer as any)._omniPositionsHooked) return;
    (renderer as any)._omniPositionsHooked = true;

    const origRenderFrame = renderer.renderFrame;
    if (typeof origRenderFrame === 'function') {
      renderer.renderFrame = (...args: any[]) => {
        const out = origRenderFrame.apply(renderer, args);
        this.syncCoordinates();
        return out;
      };
    }

    const origAnimTick = renderer.animTick;
    if (typeof origAnimTick === 'function') {
      renderer.animTick = (...args: any[]) => {
        const out = origAnimTick.apply(renderer, args);
        this.syncCoordinates();
        return out;
      };
    }
  }

  /**
   * Resolves the native Vela renderer, coordinates system, and drawing projector for a cell.
   */
  private resolveRenderer(targetCell?: any): {
    renderer: any;
    coords: any;
    pane: any;
    projector: any;
    chartWidth: number;
    chartHeight: number;
  } | null {
    const cell = targetCell || this.activeCell || this.getWorkspace?.()?.active;
    if (!cell?.chart) return null;

    const chart = cell.chart;
    // On Vela charts: rendererPort is NativeRenderer, or orchestrator.renderer
    const renderer = (chart as any).rendererPort ?? (chart as any).orchestrator?.renderer ?? (chart as any).renderer;
    const coords = renderer?.coords ?? (chart as any).coords;
    const scene = renderer?.scene ?? (chart as any).scene;
    const pane =
      scene?.panes?.get?.('price') ??
      renderer?.paneNodeAtY?.(20) ??
      scene?.orderedPanes?.()?.find?.((p: any) => p.kind === 'price');

    const projector = typeof renderer?.drawingProjector === 'function' ? renderer.drawingProjector() : null;

    const host = (cell.host || cell.element) as HTMLElement;
    const chartWidth = coords?.width || host?.clientWidth || 800;
    const chartHeight = coords?.height || host?.clientHeight || 600;

    if (!coords && !projector) return null;

    return { renderer, coords, pane, projector, chartWidth, chartHeight };
  }

  private priceToY(price: number, res: { coords: any; pane: any; projector: any }): number | null {
    if (typeof price !== 'number' || isNaN(price) || price <= 0) return null;

    if (res.projector && typeof res.projector.yOf === 'function') {
      const y = res.projector.yOf(price, 'price');
      if (typeof y === 'number' && !isNaN(y)) return y;
    }

    if (res.coords && res.pane?.scale && res.pane?.bounds && typeof res.coords.priceToY === 'function') {
      const y = res.coords.priceToY(price, res.pane.scale, res.pane.bounds);
      if (typeof y === 'number' && !isNaN(y)) return y;
    }

    return null;
  }

  private yToPrice(y: number, res: { coords: any; pane: any; projector: any }): number | null {
    if (res.projector && typeof res.projector.pxToPoint === 'function') {
      const pt = res.projector.pxToPoint(0, y, 'price');
      if (pt && typeof pt.price === 'number' && !isNaN(pt.price) && pt.price > 0) return pt.price;
    }

    if (res.coords && res.pane?.scale && res.pane?.bounds && typeof res.coords.yToPrice === 'function') {
      const pr = res.coords.yToPrice(y, res.pane.scale, res.pane.bounds);
      if (typeof pr === 'number' && !isNaN(pr) && pr > 0) return pr;
    }

    return null;
  }

  private getCellLivePrice(cell: any): number | null {
    if (!cell?.chart) return null;
    const chart = cell.chart;
    const renderer = (chart as any)?.rendererPort ?? (chart as any)?.orchestrator?.renderer ?? (chart as any)?.renderer;
    const readout = renderer?.dataWindowReadout?.() ?? chart?.dataWindowReadout?.();
    const rClose = Number(readout?.ohlc?.close);
    if (rClose && !isNaN(rClose) && rClose > 0) return rClose;

    const bars = renderer?.bars ?? renderer?.scene?.bars ?? (chart as any)?.data?.bars;
    if (Array.isArray(bars) && bars.length > 0) {
      const last = bars[bars.length - 1];
      const bClose = Number(last?.close);
      if (bClose && !isNaN(bClose) && bClose > 0) return bClose;
    }

    const cross = Number((cell as any)._lastCrossPrice);
    if (cross && !isNaN(cross) && cross > 0) return cross;

    return null;
  }

  public render(): void {
    if (this.draggingState) return;

    const ws = this.getWorkspace?.();
    if (ws) {
      const cells = ws.cells();
      for (const cell of cells) {
        this.ensureCellOverlay(cell);
      }
    } else if (this.activeCell) {
      this.ensureCellOverlay(this.activeCell);
    }

    for (const ctx of this.cellOverlays.values()) {
      this.renderCell(ctx);
    }
  }

  private renderCell(ctx: CellOverlayContext): void {
    const { cell, svg, badgesContainer } = ctx;
    const res = this.resolveRenderer(cell);
    if (!res) {
      if (this.retryTimer === null) {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          this.render();
        }, 80);
      }
      return;
    }

    const { chartWidth, chartHeight } = res;
    if (chartWidth <= 0 || chartHeight <= 0) return;

    const cellSymbol = cleanSymbol(cell.symbol || cell.chart?.market?.symbol || cell.state?.symbol || '');

    // Filter positions belonging to this cell's symbol
    const activePositions = this.positions.filter((p) => matchSymbol(p.symbol, cellSymbol));

    if (activePositions.length === 0) {
      ctx.mountedItems = [];
      if (svg.hasChildNodes()) svg.innerHTML = '';
      if (badgesContainer.hasChildNodes()) badgesContainer.innerHTML = '';
      return;
    }

    // Clear previous DOM
    svg.innerHTML = '';
    badgesContainer.innerHTML = '';
    const newMounted: MountedPositionItem[] = [];

    const rightGutter = 68; // Leave room for price axis
    const maxLineX = Math.max(100, chartWidth - rightGutter);

    for (const pos of activePositions) {
      const isBuy = pos.side === 'buy';
      const sideText = isBuy ? 'BUY' : 'SELL';
      const entryColor = isBuy ? '#089981' : '#f23645'; // Native Vela Up/Down palette

      // Determine price decimal places
      const priceDecimals = String(pos.entryPrice).includes('.')
        ? String(pos.entryPrice).split('.')[1].length
        : 2;

      let currentMounted: MountedPositionItem | null = null;

      // -------------------------------------------------------------
      // 1. POSITION ENTRY LINE & BADGE (Discreet cTrader/TradingView style)
      // -------------------------------------------------------------
      const yEntry = this.priceToY(pos.entryPrice, res);
      const isVisibleY = yEntry !== null && yEntry >= 0 && yEntry <= chartHeight;
      const clampedY = yEntry !== null ? Math.max(12, Math.min(chartHeight - 14, yEntry)) : 12;
      const isOffScreen = yEntry !== null && (yEntry < 0 || yEntry > chartHeight);

      if (yEntry !== null) {
        const entryLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        entryLine.setAttribute('x1', '0');
        entryLine.setAttribute('y1', String(yEntry));
        entryLine.setAttribute('x2', String(maxLineX));
        entryLine.setAttribute('y2', String(yEntry));
        entryLine.setAttribute('stroke', entryColor);
        entryLine.setAttribute('stroke-width', '1');
        entryLine.setAttribute('stroke-dasharray', '4,4');
        entryLine.setAttribute('opacity', '0.85');
        if (!isVisibleY) entryLine.style.display = 'none';
        svg.appendChild(entryLine);

        const liveCellPrice = this.getCellLivePrice(cell);
        let pnl = pos.unrealizedPnL || 0;
        if (liveCellPrice && liveCellPrice > 0) {
          pnl = calculateEstBracketPnL(pos.symbol, pos.volume, pos.entryPrice, liveCellPrice, pos.side);
          pos.currentPrice = liveCellPrice;
          pos.unrealizedPnL = pnl;
        }
        const pnlFormatted = `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`;
        const pnlColor = pnl >= 0 ? '#22d3a5' : '#f87171';

        const entryBadge = document.createElement('div');
        entryBadge.className = 'omni-chart-position-badge';
        entryBadge.style.cssText = `
          ${this.getBadgePositionStyle(clampedY)}
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: rgba(18, 22, 28, 0.92);
          backdrop-filter: blur(4px);
          border: 1px solid ${entryColor}88;
          border-radius: 4px;
          padding: 1px 6px;
          font-size: 11px;
          height: 20px;
          box-sizing: border-box;
          color: var(--vela-fg-bright, #f8fafc);
          pointer-events: auto;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
          user-select: none;
          z-index: 10;
        `;

        const hasTp = typeof pos.takeProfit === 'number' && pos.takeProfit > 0;
        const hasSl = typeof pos.stopLoss === 'number' && pos.stopLoss > 0;
        const offArrow = isOffScreen ? (yEntry < 0 ? '▲ ' : '▼ ') : '';

        entryBadge.innerHTML = `
          <span style="background:${entryColor}; color:#ffffff; font-weight:700; font-size:9.5px; padding:1px 5px; border-radius:3px; letter-spacing:0.3px; line-height:1.2;">
            ${offArrow}${sideText} ${pos.volume}
          </span>
          <span class="pos-pnl-text" style="color:${pnlColor}; font-weight:700; font-size:10px; font-family:monospace; line-height:1.2;">${pnlFormatted}</span>
          ${!hasTp ? `<button type="button" class="btn-add-tp" title="Add Take Profit bracket" style="background:none; border:none; color:#22d3a5; font-size:9.5px; font-weight:700; padding:0 2px; cursor:pointer; opacity:0.8; transition:opacity 0.15s ease;">+TP</button>` : ''}
          ${!hasSl ? `<button type="button" class="btn-add-sl" title="Add Stop Loss bracket" style="background:none; border:none; color:#fca5a5; font-size:9.5px; font-weight:700; padding:0 2px; cursor:pointer; opacity:0.8; transition:opacity 0.15s ease;">+SL</button>` : ''}
          <button type="button" class="btn-close-pos" title="Close Position at Market" style="
            background: transparent;
            border: none;
            color: #94a3b8;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            padding: 0 2px;
            margin-left: 2px;
            line-height: 1;
            border-radius: 2px;
            transition: color 0.15s ease;
          ">✕</button>
        `;

        const addTpBtn = entryBadge.querySelector('.btn-add-tp') as HTMLElement | null;
        if (addTpBtn) {
          addTpBtn.addEventListener('mouseenter', () => { addTpBtn.style.opacity = '1'; });
          addTpBtn.addEventListener('mouseleave', () => { addTpBtn.style.opacity = '0.8'; });
          addTpBtn.addEventListener('pointerdown', (e: PointerEvent) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            this.startNewBracketDrag(cell, 'tp', pos, priceDecimals, e);
          });
          addTpBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const offsetPercent = isBuy ? 0.015 : -0.015;
            const defaultTp = Number((pos.entryPrice * (1 + offsetPercent)).toFixed(priceDecimals));
            try {
              const registry = BrokerRegistry.getInstance();
              await registry.modifyPosition({ positionId: pos.id, takeProfit: defaultTp });
              this.toast(`🎯 Set Take Profit at ${defaultTp}. Drag line on chart to adjust.`);
              this.refreshPositions();
            } catch (err: any) {
              this.toast(`❌ Could not set TP: ${err.message}`);
            }
          });
        }

        const addSlBtn = entryBadge.querySelector('.btn-add-sl') as HTMLElement | null;
        if (addSlBtn) {
          addSlBtn.addEventListener('mouseenter', () => { addSlBtn.style.opacity = '1'; });
          addSlBtn.addEventListener('mouseleave', () => { addSlBtn.style.opacity = '0.8'; });
          addSlBtn.addEventListener('pointerdown', (e: PointerEvent) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            this.startNewBracketDrag(cell, 'sl', pos, priceDecimals, e);
          });
          addSlBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const offsetPercent = isBuy ? -0.01 : 0.01;
            const defaultSl = Number((pos.entryPrice * (1 + offsetPercent)).toFixed(priceDecimals));
            try {
              const registry = BrokerRegistry.getInstance();
              await registry.modifyPosition({ positionId: pos.id, stopLoss: defaultSl });
              this.toast(`🛡️ Set Stop Loss at ${defaultSl}. Drag line on chart to adjust.`);
              this.refreshPositions();
            } catch (err: any) {
              this.toast(`❌ Could not set SL: ${err.message}`);
            }
          });
        }

        const closeBtn = entryBadge.querySelector('.btn-close-pos') as HTMLElement | null;
        if (closeBtn) {
          closeBtn.addEventListener('mouseenter', () => {
            closeBtn.style.color = '#f87171';
          });
          closeBtn.addEventListener('mouseleave', () => {
            closeBtn.style.color = '#94a3b8';
          });
          closeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
              const registry = BrokerRegistry.getInstance();
              await registry.closePosition(pos.id);
              this.toast(`✅ Closed ${sideText} position ${pos.id} at market.`);
              this.refreshPositions();
            } catch (err: any) {
              this.toast(`❌ Close failed: ${err.message}`);
            }
          });
        }

        badgesContainer.appendChild(entryBadge);

        currentMounted = {
          pos,
          entryLine,
          entryBadge,
          tpLine: null,
          tpHitLine: null,
          tpBadge: null,
          slLine: null,
          slHitLine: null,
          slBadge: null,
        };
      }

      // -------------------------------------------------------------
      // 2. TAKE PROFIT (TP) LINE & INTERACTIVE DRAGGABLE HANDLE
      // -------------------------------------------------------------
      if (typeof pos.takeProfit === 'number' && pos.takeProfit > 0) {
        const yTp = this.priceToY(pos.takeProfit, res);
        if (yTp !== null && yTp >= 0 && yTp <= chartHeight) {
          const tpLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          tpLine.setAttribute('x1', '0');
          tpLine.setAttribute('y1', String(yTp));
          tpLine.setAttribute('x2', String(maxLineX));
          tpLine.setAttribute('y2', String(yTp));
          tpLine.setAttribute('stroke', '#089981');
          tpLine.setAttribute('stroke-width', '1');
          tpLine.setAttribute('stroke-dasharray', '4,3');
          tpLine.setAttribute('opacity', '0.85');
          svg.appendChild(tpLine);

          const tpHitLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          tpHitLine.setAttribute('x1', '0');
          tpHitLine.setAttribute('y1', String(yTp));
          tpHitLine.setAttribute('x2', String(maxLineX));
          tpHitLine.setAttribute('y2', String(yTp));
          tpHitLine.setAttribute('stroke', 'transparent');
          tpHitLine.setAttribute('stroke-width', '16');
          tpHitLine.style.cursor = 'ns-resize';
          tpHitLine.style.pointerEvents = 'stroke';
          svg.appendChild(tpHitLine);

          const tpVal = calculateEstBracketPnL(pos.symbol, pos.volume, pos.entryPrice, pos.takeProfit, pos.side);
          const tpPnlEst = Math.abs(tpVal);
          const tpSign = tpVal >= 0 ? '+' : '-';

          const tpBadge = document.createElement('div');
          tpBadge.className = 'omni-chart-tp-badge';
          tpBadge.style.cssText = `
            ${this.getBadgePositionStyle(yTp)}
            display: inline-flex;
            align-items: center;
            gap: 4px;
            background: rgba(18, 22, 28, 0.92);
            border: 1px solid rgba(8, 153, 129, 0.6);
            border-radius: 4px;
            padding: 1px 6px;
            height: 19px;
            box-sizing: border-box;
            color: #22d3a5;
            font-size: 10px;
            font-weight: 700;
            cursor: ns-resize;
            pointer-events: auto;
            box-shadow: 0 2px 6px rgba(0,0,0,0.4);
            z-index: 10;
            user-select: none;
          `;
          tpBadge.title = 'Drag to adjust Take Profit';

          tpBadge.innerHTML = `
            <span class="omni-drag-handle tp-label-text" style="font-family:monospace; line-height:1.2;">TP ${tpSign}$${tpPnlEst.toFixed(2)}</span>
            <button type="button" class="btn-remove-tp" title="Remove Take Profit" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:10px; padding:0 1px; line-height:1; transition:color 0.15s ease;">✕</button>
          `;

          const removeTpBtn = tpBadge.querySelector('.btn-remove-tp') as HTMLElement | null;
          if (removeTpBtn) {
            removeTpBtn.addEventListener('mouseenter', () => {
              removeTpBtn.style.color = '#f87171';
            });
            removeTpBtn.addEventListener('mouseleave', () => {
              removeTpBtn.style.color = '#94a3b8';
            });
            removeTpBtn.addEventListener('click', async (e) => {
              e.stopPropagation();
              try {
                const registry = BrokerRegistry.getInstance();
                await registry.modifyPosition({ positionId: pos.id, takeProfit: undefined });
                this.toast('Take Profit removed.');
                this.refreshPositions();
              } catch (err: any) {
                this.toast(`❌ Failed: ${err.message}`);
              }
            });
          }

          this.setupBracketDrag(tpBadge, cell, 'tp', pos, tpLine, tpBadge, priceDecimals, tpHitLine);
          this.setupBracketDrag(tpHitLine, cell, 'tp', pos, tpLine, tpBadge, priceDecimals, tpHitLine);

          badgesContainer.appendChild(tpBadge);

          if (currentMounted) {
            currentMounted.tpLine = tpLine;
            currentMounted.tpHitLine = tpHitLine;
            currentMounted.tpBadge = tpBadge;
          }
        }
      }

      // -------------------------------------------------------------
      // 3. STOP LOSS (SL) LINE & INTERACTIVE DRAGGABLE HANDLE
      // -------------------------------------------------------------
      if (typeof pos.stopLoss === 'number' && pos.stopLoss > 0) {
        const ySl = this.priceToY(pos.stopLoss, res);
        if (ySl !== null && ySl >= 0 && ySl <= chartHeight) {
          const slLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          slLine.setAttribute('x1', '0');
          slLine.setAttribute('y1', String(ySl));
          slLine.setAttribute('x2', String(maxLineX));
          slLine.setAttribute('y2', String(ySl));
          slLine.setAttribute('stroke', '#f23645');
          slLine.setAttribute('stroke-width', '1');
          slLine.setAttribute('stroke-dasharray', '4,3');
          slLine.setAttribute('opacity', '0.85');
          svg.appendChild(slLine);

          const slHitLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          slHitLine.setAttribute('x1', '0');
          slHitLine.setAttribute('y1', String(ySl));
          slHitLine.setAttribute('x2', String(maxLineX));
          slHitLine.setAttribute('y2', String(ySl));
          slHitLine.setAttribute('stroke', 'transparent');
          slHitLine.setAttribute('stroke-width', '16');
          slHitLine.style.cursor = 'ns-resize';
          slHitLine.style.pointerEvents = 'stroke';
          svg.appendChild(slHitLine);

          const slVal = calculateEstBracketPnL(pos.symbol, pos.volume, pos.entryPrice, pos.stopLoss, pos.side);
          const slPnlEst = Math.abs(slVal);
          const slSign = slVal >= 0 ? '+' : '-';

          const slBadge = document.createElement('div');
          slBadge.className = 'omni-chart-sl-badge';
          slBadge.style.cssText = `
            ${this.getBadgePositionStyle(ySl)}
            display: inline-flex;
            align-items: center;
            gap: 4px;
            background: rgba(18, 22, 28, 0.92);
            border: 1px solid rgba(242, 54, 69, 0.6);
            border-radius: 4px;
            padding: 1px 6px;
            height: 19px;
            box-sizing: border-box;
            color: #fca5a5;
            font-size: 10px;
            font-weight: 700;
            cursor: ns-resize;
            pointer-events: auto;
            box-shadow: 0 2px 6px rgba(0,0,0,0.4);
            z-index: 10;
            user-select: none;
          `;
          slBadge.title = 'Drag to adjust Stop Loss';

          slBadge.innerHTML = `
            <span class="omni-drag-handle sl-label-text" style="font-family:monospace; line-height:1.2;">SL ${slSign}$${slPnlEst.toFixed(2)}</span>
            <button type="button" class="btn-remove-sl" title="Remove Stop Loss" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:10px; padding:0 1px; line-height:1; transition:color 0.15s ease;">✕</button>
          `;

          const removeSlBtn = slBadge.querySelector('.btn-remove-sl') as HTMLElement | null;
          if (removeSlBtn) {
            removeSlBtn.addEventListener('mouseenter', () => {
              removeSlBtn.style.color = '#f87171';
            });
            removeSlBtn.addEventListener('mouseleave', () => {
              removeSlBtn.style.color = '#94a3b8';
            });
            removeSlBtn.addEventListener('click', async (e) => {
              e.stopPropagation();
              try {
                const registry = BrokerRegistry.getInstance();
                await registry.modifyPosition({ positionId: pos.id, stopLoss: undefined });
                this.toast('Stop Loss removed.');
                this.refreshPositions();
              } catch (err: any) {
                this.toast(`❌ Failed: ${err.message}`);
              }
            });
          }

          this.setupBracketDrag(slBadge, cell, 'sl', pos, slLine, slBadge, priceDecimals, slHitLine);
          this.setupBracketDrag(slHitLine, cell, 'sl', pos, slLine, slBadge, priceDecimals, slHitLine);

          badgesContainer.appendChild(slBadge);

          if (currentMounted) {
            currentMounted.slLine = slLine;
            currentMounted.slHitLine = slHitLine;
            currentMounted.slBadge = slBadge;
          }
        }
      }

      if (currentMounted) {
        newMounted.push(currentMounted);
      }
    }

    ctx.mountedItems = newMounted;
    this.syncCellCoordinates(ctx);
  }

  public syncCoordinates = (): void => {
    for (const ctx of this.cellOverlays.values()) {
      this.syncCellCoordinates(ctx);
    }
  };

  private syncCellCoordinates(ctx: CellOverlayContext): void {
    if (ctx.mountedItems.length === 0) return;
    const res = this.resolveRenderer(ctx.cell);
    if (!res) return;

    const { chartWidth, chartHeight } = res;
    if (chartWidth <= 0 || chartHeight <= 0) return;

    const rightGutter = 68;
    const maxLineX = Math.max(100, chartWidth - rightGutter);

    for (const item of ctx.mountedItems) {
      const pos = item.pos;

      // 1. Entry Line & Badge
      const yEntry = this.priceToY(pos.entryPrice, res);
      if (yEntry !== null) {
        const isVisibleY = yEntry >= 0 && yEntry <= chartHeight;
        const clampedY = Math.max(12, Math.min(chartHeight - 14, yEntry));
        if (isVisibleY) {
          item.entryLine.style.display = '';
          item.entryLine.setAttribute('x2', String(maxLineX));
          item.entryLine.setAttribute('y1', String(yEntry));
          item.entryLine.setAttribute('y2', String(yEntry));
        } else {
          item.entryLine.style.display = 'none';
        }
        item.entryBadge.style.display = 'inline-flex';
        this.applyBadgeAlignment(item.entryBadge, clampedY);

        const liveCellPrice = this.getCellLivePrice(ctx.cell);
        if (liveCellPrice && liveCellPrice > 0) {
          const livePnl = calculateEstBracketPnL(pos.symbol, pos.volume, pos.entryPrice, liveCellPrice, pos.side);
          pos.currentPrice = liveCellPrice;
          pos.unrealizedPnL = livePnl;
          const pnlEl = item.entryBadge.querySelector('.pos-pnl-text');
          if (pnlEl) {
            pnlEl.textContent = `${livePnl >= 0 ? '+' : ''}$${livePnl.toFixed(2)}`;
            (pnlEl as HTMLElement).style.color = livePnl >= 0 ? '#22d3a5' : '#f87171';
          }
        }
      } else {
        item.entryLine.style.display = 'none';
        item.entryBadge.style.display = 'none';
      }

      // 2. TP Line & Badge
      if (item.tpLine && item.tpBadge && typeof pos.takeProfit === 'number' && pos.takeProfit > 0) {
        if (!this.draggingState || this.draggingState.pos.id !== pos.id || this.draggingState.type !== 'tp') {
          const yTp = this.priceToY(pos.takeProfit, res);
          if (yTp !== null && yTp >= 0 && yTp <= chartHeight) {
            item.tpLine.style.display = '';
            item.tpLine.setAttribute('x2', String(maxLineX));
            item.tpLine.setAttribute('y1', String(yTp));
            item.tpLine.setAttribute('y2', String(yTp));
            if (item.tpHitLine) {
              item.tpHitLine.style.display = '';
              item.tpHitLine.setAttribute('x2', String(maxLineX));
              item.tpHitLine.setAttribute('y1', String(yTp));
              item.tpHitLine.setAttribute('y2', String(yTp));
            }
            item.tpBadge.style.display = 'inline-flex';
            this.applyBadgeAlignment(item.tpBadge, yTp);
          } else {
            item.tpLine.style.display = 'none';
            if (item.tpHitLine) item.tpHitLine.style.display = 'none';
            item.tpBadge.style.display = 'none';
          }
        }
      }

      // 3. SL Line & Badge
      if (item.slLine && item.slBadge && typeof pos.stopLoss === 'number' && pos.stopLoss > 0) {
        if (!this.draggingState || this.draggingState.pos.id !== pos.id || this.draggingState.type !== 'sl') {
          const ySl = this.priceToY(pos.stopLoss, res);
          if (ySl !== null && ySl >= 0 && ySl <= chartHeight) {
            item.slLine.style.display = '';
            item.slLine.setAttribute('x2', String(maxLineX));
            item.slLine.setAttribute('y1', String(ySl));
            item.slLine.setAttribute('y2', String(ySl));
            if (item.slHitLine) {
              item.slHitLine.style.display = '';
              item.slHitLine.setAttribute('x2', String(maxLineX));
              item.slHitLine.setAttribute('y1', String(ySl));
              item.slHitLine.setAttribute('y2', String(ySl));
            }
            item.slBadge.style.display = 'inline-flex';
            this.applyBadgeAlignment(item.slBadge, ySl);
          } else {
            item.slLine.style.display = 'none';
            if (item.slHitLine) item.slHitLine.style.display = 'none';
            item.slBadge.style.display = 'none';
          }
        }
      }
    }
  }

  /**
   * Interactive drag handler for TP and SL bracket lines.
   * Tracks pointermove, converts pixel Y to price in real time,
   * updates line and floating tooltip, and commits to broker on pointerup.
   */
  public setupBracketDrag(
    handle: HTMLElement | SVGElement,
    cell: any,
    type: 'tp' | 'sl',
    pos: Position,
    lineEl: SVGLineElement,
    badgeEl: HTMLElement,
    decimals: number,
    hitLineEl?: SVGLineElement,
  ): void {
    handle.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const host = (cell?.host || cell?.element) as HTMLElement;
      if (!host) return;

      const hostRect = host.getBoundingClientRect();
      const startY = e.clientY - hostRect.top;
      const initialPrice = type === 'tp' ? (pos.takeProfit || pos.entryPrice) : (pos.stopLoss || pos.entryPrice);

      const tooltip = document.createElement('div');
      tooltip.className = 'omni-bracket-drag-tooltip';
      tooltip.style.cssText = `
        ${this.getTooltipPositionStyle(startY)}
        background: var(--vela-surface-elev, #1a1d24);
        border: 1px solid ${type === 'tp' ? '#089981' : '#f23645'};
        color: var(--vela-fg-bright, #f8fafc);
        padding: 3px 8px;
        border-radius: 5px;
        font-size: 10px;
        font-weight: 700;
        box-shadow: 0 4px 14px rgba(0,0,0,0.8);
        pointer-events: none;
        z-index: 100;
        display: flex;
        align-items: center;
        gap: 6px;
      `;
      host.appendChild(tooltip);

      this.draggingState = {
        cell,
        type,
        pos,
        startY,
        currentY: startY,
        currentPrice: initialPrice,
        lineEl,
        badgeEl,
        tooltipEl: tooltip,
        decimals,
        hitLineEl,
      };

      document.body.style.cursor = 'ns-resize';
      document.body.style.userSelect = 'none';

      const onPointerMove = (moveEv: PointerEvent) => {
        if (!this.draggingState) return;
        const currentY = Math.max(10, Math.min(hostRect.height - 20, moveEv.clientY - hostRect.top));
        this.draggingState.currentY = currentY;

        const res = this.resolveRenderer(cell);
        if (!res) return;

        const price = this.yToPrice(currentY, res);
        if (price === null) return;

        const roundedPrice = Number(price.toFixed(decimals));
        this.draggingState.currentPrice = roundedPrice;

        lineEl.setAttribute('y1', String(currentY));
        lineEl.setAttribute('y2', String(currentY));
        if (hitLineEl) {
          hitLineEl.setAttribute('y1', String(currentY));
          hitLineEl.setAttribute('y2', String(currentY));
        }

        this.applyBadgeAlignment(badgeEl, currentY);

        const bracketPnlVal = calculateEstBracketPnL(pos.symbol, pos.volume, pos.entryPrice, roundedPrice, pos.side);
        const estPnl = Math.abs(bracketPnlVal);
        const sign = bracketPnlVal >= 0 ? '+' : '-';

        const labelText = badgeEl.querySelector(`.${type}-label-text`);
        if (labelText) {
          labelText.textContent = `${type.toUpperCase()} ${sign}$${estPnl.toFixed(2)}`;
        }

        tooltip.style.top = `${currentY}px`;
        tooltip.innerHTML = `
          <span>${type === 'tp' ? '🎯 Adjust TP' : '🛡️ Adjust SL'}: <strong>${roundedPrice.toFixed(decimals)}</strong></span>
          <span style="color: ${bracketPnlVal >= 0 ? '#22d3a5' : '#f87171'};">(${sign}$${estPnl.toFixed(2)})</span>
        `;
      };

      const onPointerUp = async () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);

        document.body.style.cursor = '';
        document.body.style.userSelect = '';

        if (!this.draggingState) return;
        const { currentPrice } = this.draggingState;
        tooltip.remove();
        this.draggingState = null;

        try {
          const registry = BrokerRegistry.getInstance();
          if (type === 'tp') {
            await registry.modifyPosition({ positionId: pos.id, takeProfit: currentPrice });
            this.toast(`🎯 Take Profit updated to ${currentPrice.toFixed(decimals)}`);
          } else {
            await registry.modifyPosition({ positionId: pos.id, stopLoss: currentPrice });
            this.toast(`🛡️ Stop Loss updated to ${currentPrice.toFixed(decimals)}`);
          }
        } catch (err: any) {
          this.toast(`❌ Failed to update ${type.toUpperCase()}: ${err.message}`);
        }

        this.refreshPositions();
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    });
  }

  /**
   * Drag-to-create a new bracket directly from the +TP or +SL button on the position entry badge.
   * Pulls out a live TP/SL line that tracks the mouse in real time just like TradingView.
   */
  private startNewBracketDrag(
    cell: any,
    type: 'tp' | 'sl',
    pos: Position,
    decimals: number,
    startEv: PointerEvent,
  ): void {
    const res = this.resolveRenderer(cell);
    const cellId = String(cell?.id || 'default');
    const ctx = this.cellOverlays.get(cellId);
    if (!res || !ctx) return;
    const host = (cell?.host || cell?.element) as HTMLElement;
    if (!host) return;

    const hostRect = host.getBoundingClientRect();
    const startY = startEv.clientY - hostRect.top;
    const isBuy = pos.side === 'buy';
    const offsetPercent = type === 'tp' ? (isBuy ? 0.015 : -0.015) : (isBuy ? -0.01 : 0.01);
    const defaultPrice = Number((pos.entryPrice * (1 + offsetPercent)).toFixed(decimals));

    const color = type === 'tp' ? '#089981' : '#f23645';
    const rightGutter = 68;
    const maxLineX = Math.max(100, res.chartWidth - rightGutter);

    const lineEl = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    lineEl.setAttribute('x1', '0');
    lineEl.setAttribute('y1', String(startY));
    lineEl.setAttribute('x2', String(maxLineX));
    lineEl.setAttribute('y2', String(startY));
    lineEl.setAttribute('stroke', color);
    lineEl.setAttribute('stroke-width', '1');
    lineEl.setAttribute('stroke-dasharray', '4,3');
    lineEl.setAttribute('opacity', '0.9');
    ctx.svg.appendChild(lineEl);

    const badgeEl = document.createElement('div');
    badgeEl.className = `omni-chart-${type}-badge`;
    badgeEl.style.cssText = `
      ${this.getBadgePositionStyle(startY)}
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(18, 22, 28, 0.92);
      border: 1px solid ${type === 'tp' ? 'rgba(8, 153, 129, 0.6)' : 'rgba(242, 54, 69, 0.6)'};
      border-radius: 4px;
      padding: 1px 6px;
      height: 19px;
      box-sizing: border-box;
      color: ${type === 'tp' ? '#22d3a5' : '#fca5a5'};
      font-size: 10px;
      font-weight: 700;
      cursor: ns-resize;
      pointer-events: auto;
      box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      z-index: 10;
      user-select: none;
    `;
    badgeEl.innerHTML = `<span class="omni-drag-handle ${type}-label-text" style="font-family:monospace; line-height:1.2;">${type.toUpperCase()}</span>`;
    ctx.badgesContainer.appendChild(badgeEl);

    const tooltip = document.createElement('div');
    tooltip.className = 'omni-bracket-drag-tooltip';
    tooltip.style.cssText = `
      ${this.getTooltipPositionStyle(startY)}
      background: var(--vela-surface-elev, #1a1d24);
      border: 1px solid ${color};
      color: var(--vela-fg-bright, #f8fafc);
      padding: 3px 8px;
      border-radius: 5px;
      font-size: 10px;
      font-weight: 700;
      box-shadow: 0 4px 14px rgba(0,0,0,0.8);
      pointer-events: none;
      z-index: 100;
      display: flex;
      align-items: center;
      gap: 6px;
    `;
    host.appendChild(tooltip);

    this.draggingState = {
      cell,
      type,
      pos,
      startY,
      currentY: startY,
      currentPrice: defaultPrice,
      lineEl,
      badgeEl,
      tooltipEl: tooltip,
      decimals,
    };

    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    let hasMoved = false;

    const onPointerMove = (moveEv: PointerEvent) => {
      hasMoved = true;
      if (!this.draggingState) return;
      const currentY = Math.max(10, Math.min(hostRect.height - 20, moveEv.clientY - hostRect.top));
      this.draggingState.currentY = currentY;

      const r = this.resolveRenderer(cell);
      if (!r) return;

      const price = this.yToPrice(currentY, r);
      if (price === null) return;

      const roundedPrice = Number(price.toFixed(decimals));
      this.draggingState.currentPrice = roundedPrice;

      lineEl.setAttribute('y1', String(currentY));
      lineEl.setAttribute('y2', String(currentY));
      this.applyBadgeAlignment(badgeEl, currentY);

      const diff = Math.abs(roundedPrice - pos.entryPrice);
      const estPnl = diff * pos.volume;
      const isFavorable = type === 'tp'
        ? (isBuy ? roundedPrice > pos.entryPrice : roundedPrice < pos.entryPrice)
        : (isBuy ? roundedPrice < pos.entryPrice : roundedPrice > pos.entryPrice);
      const sign = isFavorable ? (type === 'tp' ? '+' : '-') : (type === 'tp' ? '-' : '+');

      const labelText = badgeEl.querySelector(`.${type}-label-text`);
      if (labelText) {
        labelText.textContent = `${type.toUpperCase()} ${sign}$${estPnl.toFixed(2)}`;
      }

      tooltip.style.top = `${currentY}px`;
      tooltip.innerHTML = `
        <span>${type === 'tp' ? '🎯 Set TP' : '🛡️ Set SL'}: <strong>${roundedPrice.toFixed(decimals)}</strong></span>
        <span style="color: ${type === 'tp' ? '#22d3a5' : '#f87171'};">(${sign}$${estPnl.toFixed(2)})</span>
      `;
    };

    const onPointerUp = async () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      document.body.style.cursor = '';
      document.body.style.userSelect = '';

      if (!this.draggingState) return;
      const targetPrice = hasMoved ? this.draggingState.currentPrice : defaultPrice;
      tooltip.remove();
      this.draggingState = null;

      try {
        const registry = BrokerRegistry.getInstance();
        if (type === 'tp') {
          await registry.modifyPosition({ positionId: pos.id, takeProfit: targetPrice });
          this.toast(`🎯 Take Profit set to ${targetPrice.toFixed(decimals)}. Drag line to adjust.`);
        } else {
          await registry.modifyPosition({ positionId: pos.id, stopLoss: targetPrice });
          this.toast(`🛡️ Stop Loss set to ${targetPrice.toFixed(decimals)}. Drag line to adjust.`);
        }
      } catch (err: any) {
        this.toast(`❌ Failed to set ${type.toUpperCase()}: ${err.message}`);
      }

      this.refreshPositions();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }

  public destroy(): void {
    this.stopActiveTracking();
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    for (const ctx of this.cellOverlays.values()) {
      this.destroyCellOverlay(ctx);
    }
    this.cellOverlays.clear();
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
  }
}
