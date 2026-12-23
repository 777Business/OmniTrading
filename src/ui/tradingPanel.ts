/**
 * OmniTrading - TradingView-Style Bottom Trading Panel & Trade Manager
 *
 * Provides a persistent docked bottom panel for managing live positions,
 * viewing real-time PnL, 1-click break-even & close actions, and order history.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

import { BrokerRegistry } from '../brokers/registry';
import type { Position, BrokerAccount } from '../brokers/types';
import type { VelaWorkspace } from '@luxalgo/vela/workspace';

function escapeHtml(t: string): string {
  return String(t || '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

export class TradingPanel {
  private panelEl: HTMLElement | null = null;
  private resizerEl: HTMLElement | null = null;
  private contentEl: HTMLElement | null = null;
  private isExpanded: boolean = true;
  private activeTab: 'positions' | 'history' | 'analytics' = 'positions';
  private positions: Position[] = [];
  private history: any[] = [];
  private unsubs: Array<() => void> = [];
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRefresh = false;
  private preferredHeight = 240;
  private isResizing = false;
  private startY = 0;
  private startHeight = 240;

  constructor(
    private readonly getWorkspace: () => VelaWorkspace | null,
    private readonly toast: (msg: string) => void,
  ) {
    this.preferredHeight = this.loadPreferredHeight();
    this.initPanel();
    this.bindEvents();
    this.refresh();
  }

  private loadPreferredHeight(): number {
    try {
      const stored = localStorage.getItem('omni-trade-panel-height');
      if (stored) {
        const val = parseInt(stored, 10);
        if (Number.isFinite(val) && val >= 100 && val <= (window.innerHeight * 0.85)) {
          return val;
        }
      }
    } catch {}
    return 240;
  }

  private initPanel(): void {
    const existing = document.getElementById('omni-bottom-trading-panel');
    if (existing) existing.remove();

    try {
      const savedExpanded = localStorage.getItem('omni-trade-panel-expanded');
      if (savedExpanded !== null) {
        this.isExpanded = savedExpanded === 'true';
      }
    } catch {}

    const panel = document.createElement('div');
    panel.id = 'omni-bottom-trading-panel';
    panel.className = 'omni-trading-panel';
    panel.style.cssText = `
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 900;
      background: var(--vela-surface, #12161c);
      border-top: 1px solid var(--vela-border, #263039);
      box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.5);
      display: flex;
      flex-direction: column;
      font-family: Inter, ui-sans-serif, system-ui, sans-serif;
      user-select: none;
      transition: height 0.2s ease;
      overflow: hidden;
    `;

    // Resizer handle at top edge
    const resizer = document.createElement('div');
    resizer.className = 'omni-panel-resizer';
    resizer.style.cssText = `
      position: absolute;
      top: -3px;
      left: 0;
      right: 0;
      height: 7px;
      cursor: ns-resize;
      z-index: 50;
      background: transparent;
      display: ${this.isExpanded ? 'flex' : 'none'};
      justify-content: center;
      align-items: center;
    `;
    resizer.title = 'Drag to resize Trade Manager height';
    resizer.innerHTML = `<div class="omni-resizer-grip" style="width: 40px; height: 3px; border-radius: 2px; background: var(--vela-border, #334155); opacity: 0.7; pointer-events: none; transition: all 0.15s ease;"></div>`;

    resizer.addEventListener('mouseenter', () => {
      const grip = resizer.querySelector('.omni-resizer-grip') as HTMLElement;
      if (grip) {
        grip.style.background = 'var(--vela-accent, #22d3a5)';
        grip.style.opacity = '1';
        grip.style.width = '60px';
      }
    });
    resizer.addEventListener('mouseleave', () => {
      if (!this.isResizing) {
        const grip = resizer.querySelector('.omni-resizer-grip') as HTMLElement;
        if (grip) {
          grip.style.background = 'var(--vela-border, #334155)';
          grip.style.opacity = '0.7';
          grip.style.width = '40px';
        }
      }
    });

    resizer.addEventListener('pointerdown', this.onResizerPointerDown);
    panel.appendChild(resizer);
    this.resizerEl = resizer;

    // Dedicated inner content container
    const content = document.createElement('div');
    content.className = 'omni-panel-inner';
    content.style.cssText = 'display:flex; flex-direction:column; height:100%; width:100%; overflow:hidden;';
    panel.appendChild(content);
    this.contentEl = content;

    document.body.appendChild(panel);
    this.panelEl = panel;
    this.syncWorkspaceOffset(this.isExpanded ? this.preferredHeight : 36, false);
    this.render();
  }

  private syncWorkspaceOffset(height: number, animate: boolean): void {
    const appEl = document.getElementById('app');
    if (appEl) {
      appEl.style.transition = animate ? 'bottom 0.2s ease' : 'none';
      appEl.style.bottom = `${height}px`;
    }
    const ws = this.getWorkspace();
    if (ws) {
      try {
        ws.resize();
      } catch {}
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('resize'));
    }
    if (animate) {
      setTimeout(() => {
        const wsLater = this.getWorkspace();
        if (wsLater) {
          try {
            wsLater.resize();
          } catch {}
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('resize'));
        }
      }, 220);
    }
  }

  private onResizerPointerDown = (e: PointerEvent): void => {
    e.preventDefault();
    this.isResizing = true;
    this.startY = e.clientY;
    this.startHeight = this.panelEl ? this.panelEl.offsetHeight : this.preferredHeight;
    if (!this.isExpanded) {
      this.isExpanded = true;
      this.render();
    }
    if (this.panelEl) {
      this.panelEl.style.transition = 'none';
    }
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    window.addEventListener('pointermove', this.onResizerPointerMove);
    window.addEventListener('pointerup', this.onResizerPointerUp);
  };

  private onResizerPointerMove = (e: PointerEvent): void => {
    if (!this.isResizing || !this.panelEl) return;
    const dy = this.startY - e.clientY;
    const maxH = Math.floor(window.innerHeight * 0.85);
    const newH = Math.min(maxH, Math.max(100, this.startHeight + dy));
    this.preferredHeight = newH;
    this.panelEl.style.height = `${newH}px`;
    this.syncWorkspaceOffset(newH, false);
  };

  private onResizerPointerUp = (): void => {
    if (!this.isResizing) return;
    this.isResizing = false;
    if (this.panelEl) {
      this.panelEl.style.transition = 'height 0.2s ease';
      const grip = this.panelEl.querySelector('.omni-resizer-grip') as HTMLElement;
      if (grip) {
        grip.style.background = 'var(--vela-border, #334155)';
        grip.style.opacity = '0.7';
        grip.style.width = '40px';
      }
    }
    this.syncWorkspaceOffset(this.preferredHeight, true);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    window.removeEventListener('pointermove', this.onResizerPointerMove);
    window.removeEventListener('pointerup', this.onResizerPointerUp);
    try {
      localStorage.setItem('omni-trade-panel-height', String(Math.round(this.preferredHeight)));
    } catch {}
  };

  private bindEvents(): void {
    const onThrottledUpdate = () => this.queueRefresh();
    window.addEventListener('omni:position-change', onThrottledUpdate);
    window.addEventListener('omni:order-placed', onThrottledUpdate);
    window.addEventListener('omni:price-tick', onThrottledUpdate);
    window.addEventListener('vela:price-tick', onThrottledUpdate);

    this.unsubs.push(() => window.removeEventListener('omni:position-change', onThrottledUpdate));
    this.unsubs.push(() => window.removeEventListener('omni:order-placed', onThrottledUpdate));
    this.unsubs.push(() => window.removeEventListener('omni:price-tick', onThrottledUpdate));
    this.unsubs.push(() => window.removeEventListener('vela:price-tick', onThrottledUpdate));

    const registry = BrokerRegistry.getInstance();
    const unsubReg = registry.subscribe(() => this.queueRefresh());
    this.unsubs.push(unsubReg);
  }

  public queueRefresh(): void {
    if (this.refreshTimer !== null) {
      this.pendingRefresh = true;
      return;
    }
    this.refresh();
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.pendingRefresh) {
        this.pendingRefresh = false;
        this.refresh();
      }
    }, 250);
  }

  public async refresh(): Promise<void> {
    const registry = BrokerRegistry.getInstance();
    try {
      this.positions = await registry.getPositions();
      if (this.isExpanded) {
        this.history = await registry.getOrdersHistory();
      }
      this.render();
    } catch {
      /* ignore */
    }
  }

  public toggle(): void {
    this.isExpanded = !this.isExpanded;
    try {
      localStorage.setItem('omni-trade-panel-expanded', String(this.isExpanded));
    } catch {}
    const currentH = this.isExpanded ? this.preferredHeight : 36;
    if (this.panelEl) {
      this.panelEl.style.height = `${currentH}px`;
      this.panelEl.dataset.collapsed = String(!this.isExpanded);
    }
    if (this.resizerEl) {
      this.resizerEl.style.display = this.isExpanded ? 'flex' : 'none';
    }
    this.syncWorkspaceOffset(currentH, true);
    this.render();
  }

  private render(): void {
    if (!this.panelEl || !this.contentEl) return;

    const registry = BrokerRegistry.getInstance();
    const adapter = registry.getActiveAdapter();
    const account = registry.getActiveAccount();

    const brokerName = adapter?.name.split('(')[0].trim() || 'Broker';
    const accNum = account?.accountNumber ? `#${account.accountNumber}` : 'Account';
    const env = account?.environment || 'paper';

    // Calculate total unrealized PnL
    let totalUnrealizedPnL = 0;
    for (const p of this.positions) {
      totalUnrealizedPnL += p.unrealizedPnL || 0;
    }
    const pnlFormatted = `${totalUnrealizedPnL >= 0 ? '+' : ''}$${totalUnrealizedPnL.toFixed(2)}`;
    const pnlColor = totalUnrealizedPnL >= 0 ? '#4ade80' : '#f87171';

    const balanceText = account?.balanceFormatted || `$${(account?.balance || 50000).toFixed(2)}`;
    const equityVal = (account?.balance || 50000) + totalUnrealizedPnL;
    const equityText = `$${equityVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const posCount = this.positions.length;
    const histCount = this.history.length;

    const currentH = this.isExpanded ? this.preferredHeight : 36;
    this.panelEl.style.height = `${currentH}px`;
    this.panelEl.dataset.collapsed = String(!this.isExpanded);
    if (this.resizerEl) {
      this.resizerEl.style.display = this.isExpanded ? 'flex' : 'none';
    }

    // Fast-path: only when DOM is ALREADY collapsed and updating tick numbers
    if (!this.isExpanded && !this.contentEl.querySelector('.omni-panel-body')) {
      const pnlEl = this.contentEl.querySelector('.omni-panel-unrealized-pnl') as HTMLElement | null;
      const eqEl = this.contentEl.querySelector('.omni-panel-equity-val') as HTMLElement | null;
      const balEl = this.contentEl.querySelector('.omni-panel-balance-val') as HTMLElement | null;
      if (pnlEl && eqEl && balEl) {
        pnlEl.textContent = pnlFormatted;
        pnlEl.style.color = pnlColor;
        eqEl.textContent = equityText;
        eqEl.style.color = pnlColor;
        balEl.textContent = balanceText;
        return;
      }
    }

    const prevBody = this.contentEl.querySelector('.omni-panel-body') as HTMLElement | null;
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const prevScrollLeft = prevBody ? prevBody.scrollLeft : 0;

    this.contentEl.innerHTML = `
      <!-- Docked Header Bar -->
      <div class="omni-panel-docked-header" style="height: 38px; min-height: 38px; padding: 0 16px; background: var(--vela-surface, #10151c); border-bottom: ${this.isExpanded ? '1px solid var(--vela-border, #1f2a38)' : 'none'}; display: flex; align-items: center; justify-content: space-between; cursor: ${this.isExpanded ? 'default' : 'pointer'}; gap: 12px;">

        <!-- Left: Title, Tabs -->
        <div style="display: flex; align-items: center; gap: 12px; min-width: 0;">
          <!-- Expand/Collapse Button -->
          <button type="button" class="btn-toggle-expand" title="${this.isExpanded ? 'Collapse Trade Manager' : 'Expand Trade Manager'}" style="background: none; border: none; color: var(--vela-fg-muted, #8b98a5); cursor: pointer; font-size: 12px; padding: 4px 6px; border-radius: 5px; display: flex; align-items: center; gap: 7px; white-space: nowrap;">
            <span style="display:inline-flex;width:18px;height:18px;border-radius:4px;background:rgba(34,211,165,0.12);color:var(--vela-accent, #22d3a5);align-items:center;justify-content:center;font-size:10px;">${this.isExpanded ? '▾' : '▸'}</span>
            <strong style="color: var(--vela-fg-bright, var(--ct-text)); font-size: 11.5px; letter-spacing: 0.06em;">TRADE MANAGER</strong>
          </button>

          ${
            this.isExpanded
              ? `
            <div style="display: flex; align-items: center; gap: 2px; background: var(--vela-surface-sunken, var(--ct-bg)); padding: 3px; border-radius: 7px; border: 1px solid var(--vela-border, var(--ct-border));">
              <button type="button" class="tab-btn" data-tab="positions" style="background: ${this.activeTab === 'positions' ? 'rgba(34, 211, 165, 0.16)' : 'transparent'}; color: ${this.activeTab === 'positions' ? 'var(--vela-accent, #22d3a5)' : 'var(--vela-fg-muted, var(--ct-muted))'}; border: ${this.activeTab === 'positions' ? '1px solid rgba(34, 211, 165, 0.35)' : '1px solid transparent'}; border-radius: 5px; padding: 3px 10px; font-size: 11px; font-weight: 700; cursor: pointer; transition: all 0.15s ease; white-space: nowrap;">
                Positions <span style="opacity:0.8;margin-left:3px;">${posCount}</span>
              </button>
              <button type="button" class="tab-btn" data-tab="history" style="background: ${this.activeTab === 'history' ? 'rgba(34, 211, 165, 0.16)' : 'transparent'}; color: ${this.activeTab === 'history' ? 'var(--vela-accent, #22d3a5)' : 'var(--vela-fg-muted, var(--ct-muted))'}; border: ${this.activeTab === 'history' ? '1px solid rgba(34, 211, 165, 0.35)' : '1px solid transparent'}; border-radius: 5px; padding: 3px 10px; font-size: 11px; font-weight: 700; cursor: pointer; transition: all 0.15s ease; white-space: nowrap;">
                History <span style="opacity:0.8;margin-left:3px;">${histCount}</span>
              </button>
              <button type="button" class="tab-btn" data-tab="analytics" style="background: ${this.activeTab === 'analytics' ? 'rgba(34, 211, 165, 0.16)' : 'transparent'}; color: ${this.activeTab === 'analytics' ? 'var(--vela-accent, #22d3a5)' : 'var(--vela-fg-muted, var(--ct-muted))'}; border: ${this.activeTab === 'analytics' ? '1px solid rgba(34, 211, 165, 0.35)' : '1px solid transparent'}; border-radius: 5px; padding: 3px 10px; font-size: 11px; font-weight: 700; cursor: pointer; transition: all 0.15s ease; white-space: nowrap;">
                Analytics
              </button>
            </div>
          `
              : ''
          }
        </div>

        <!-- Right: Compact Account KPI Strip & Close All -->
        <div style="display: flex; align-items: center; gap: 10px; white-space: nowrap;">
          <div style="display: flex; align-items: center; gap: 8px; font-size: 11px; background: var(--vela-surface-elev, var(--ct-panel)); padding: 3px 10px; border-radius: 6px; border: 1px solid var(--vela-border, var(--ct-border));">
            <span style="width:6px;height:6px;border-radius:50%;background:${env === 'live' ? '#ef4444' : 'var(--vela-accent, #22d3a5)'};"></span>
            <span style="color: var(--vela-fg-bright, var(--ct-text)); font-weight: 650;">${escapeHtml(brokerName)}</span>
            <span style="color: var(--vela-fg-muted, var(--ct-muted)); font-size: 10.5px;">${escapeHtml(accNum)}</span>
            <span style="background: ${env === 'live' ? 'rgba(239,68,68,0.16)' : 'rgba(34,211,165,0.14)'}; color: ${env === 'live' ? '#ef4444' : 'var(--vela-accent, #22d3a5)'}; font-size: 9px; font-weight: 800; padding: 1px 5px; border-radius: 3px; letter-spacing: 0.04em;">
              ${env.toUpperCase()}
            </span>
            <span style="color: var(--vela-border, var(--ct-border));">│</span>
            <span style="color: var(--vela-fg-muted, var(--ct-muted));">Bal <strong class="omni-panel-balance-val" style="color: var(--vela-fg-bright, var(--ct-text)); font-variant-numeric: tabular-nums;">${balanceText}</strong></span>
            <span style="color: var(--vela-border, var(--ct-border));">│</span>
            <span style="color: var(--vela-fg-muted, var(--ct-muted));">Eq <strong class="omni-panel-equity-val" style="color: ${pnlColor}; font-variant-numeric: tabular-nums;">${equityText}</strong></span>
            <span style="color: var(--vela-border, var(--ct-border));">│</span>
            <span style="color: var(--vela-fg-muted, var(--ct-muted));">PnL <strong class="omni-panel-unrealized-pnl" style="color: ${pnlColor}; font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums;">${pnlFormatted}</strong></span>
          </div>

          ${
            posCount > 0
              ? `
            <span class="omni-close-all-wrap">
              <button type="button" class="btn-close-all" style="background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(239, 68, 68, 0.45); color: #ef4444; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer;">
                Close All (${posCount})
              </button>
            </span>
          `
              : ''
          }
        </div>
      </div>

      <!-- Drawer Body (when expanded) -->
      ${
        this.isExpanded
          ? `
        <div class="omni-panel-body" style="flex: 1; overflow-y: auto; padding: 10px 16px; background: var(--vela-surface-sunken, var(--ct-bg));">
          ${this.renderActiveTabContent()}
        </div>
      `
          : ''
      }
    `;

    // Wire events
    const toggleBtn = this.contentEl.querySelector('.btn-toggle-expand');
    toggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    const headerBar = this.contentEl.querySelector('.omni-panel-docked-header');
    headerBar?.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (!this.isExpanded && !target.closest('button') && !target.closest('.btn-close-all')) {
        this.toggle();
      }
    });

    this.contentEl.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tab = btn.getAttribute('data-tab') as any;
        if (tab) {
          this.activeTab = tab;
          this.render();
        }
      });
    });

    const closeAllWrap = this.contentEl.querySelector('.omni-close-all-wrap') as HTMLElement | null;
    closeAllWrap?.querySelector('.btn-close-all')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllWrap.innerHTML = `
        <span style="font-size:11px;color:#ef4444;margin-right:4px;">Close ${posCount}?</span>
        <button type="button" class="btn-confirm-close-all" style="background:#ef4444;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:11px;font-weight:700;cursor:pointer;">Yes</button>
        <button type="button" class="btn-abort-close-all" style="background:none;border:1px solid var(--vela-border, var(--ct-border));color:var(--vela-fg-muted, var(--ct-muted));border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;">No</button>
      `;
      closeAllWrap.querySelector('.btn-abort-close-all')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.render();
      });
      closeAllWrap.querySelector('.btn-confirm-close-all')?.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        try {
          await registry.closeAllPositions();
          this.toast(`Closed all ${posCount} positions at market.`);
          this.refresh();
        } catch (err: any) {
          this.toast(`Close all failed: ${err?.message || String(err)}`);
        }
      });
    });

    this.wireTableActions();

    if (this.isExpanded) {
      const newBody = this.contentEl.querySelector('.omni-panel-body') as HTMLElement | null;
      if (newBody) {
        if (prevScrollTop > 0) newBody.scrollTop = prevScrollTop;
        if (prevScrollLeft > 0) newBody.scrollLeft = prevScrollLeft;
      }
    }
  }

  private renderActiveTabContent(): string {
    if (this.activeTab === 'positions') {
      return this.renderPositionsTable();
    }
    if (this.activeTab === 'history') {
      return this.renderHistoryTable();
    }
    return this.renderAnalytics();
  }

  private renderPositionsTable(): string {
    if (this.positions.length === 0) {
      return `
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 140px; color: var(--vela-fg-muted, var(--ct-muted)); gap: 8px; border: 1px dashed var(--vela-border, var(--ct-border)); border-radius: 10px; background: var(--vela-surface, var(--ct-panel));">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="var(--vela-accent, #22d3a5)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.85;">
            <path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/>
          </svg>
          <div style="font-size: 13px; font-weight: 650; color: var(--vela-fg-bright, var(--ct-text));">No open positions</div>
          <div style="font-size: 11.5px; color: var(--vela-fg-muted, var(--ct-muted));">Use the floating <strong style="color: var(--vela-fg, var(--ct-text));">Quick Trade</strong> bar on any chart to place a simulated or live order.</div>
        </div>
      `;
    }

    return `
      <table style="width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 11.5px; text-align: left;">
        <thead>
          <tr style="color: var(--vela-fg-muted, var(--ct-muted)); border-bottom: 1px solid var(--vela-border, var(--ct-border)); text-transform: uppercase; font-size: 10px; letter-spacing: 0.06em;">
            <th style="width: 12%; padding: 7px 10px;">Symbol</th>
            <th style="width: 8%; padding: 7px 10px;">Side</th>
            <th style="width: 8%; padding: 7px 10px;">Volume</th>
            <th style="width: 12%; padding: 7px 10px;">Entry Price</th>
            <th style="width: 12%; padding: 7px 10px;">Current Price</th>
            <th style="width: 10%; padding: 7px 10px;">Stop Loss</th>
            <th style="width: 10%; padding: 7px 10px;">Take Profit</th>
            <th style="width: 12%; padding: 7px 10px;">PnL ($)</th>
            <th style="width: 16%; padding: 7px 10px; text-align: right;">Manage</th>
          </tr>
        </thead>
        <tbody>
          ${this.positions
            .map((pos) => {
              const isBuy = pos.side === 'buy';
              const sideColor = isBuy ? '#22c55e' : '#ef4444';
              const pnl = pos.unrealizedPnL || 0;
              const pnlColor = pnl >= 0 ? '#4ade80' : '#f87171';
              const pnlFormatted = `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`;

              return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.04); transition: background 0.15s ease;" onmouseover="this.style.background='rgba(255,255,255,0.02)'" onmouseout="this.style.background='transparent'">
                  <td style="padding: 8px 10px; font-weight: 700; color: #f8fafc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(pos.symbol)}</td>
                  <td style="padding: 8px 10px; overflow: hidden; white-space: nowrap;">
                    <span style="background: ${isBuy ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}; color: ${sideColor}; font-weight: 800; padding: 2px 6px; border-radius: 4px; font-size: 10px;">
                      ${isBuy ? 'BUY' : 'SELL'}
                    </span>
                  </td>
                  <td style="padding: 8px 10px; color: #cbd5e1; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${pos.volume.toFixed(2)}</td>
                  <td style="padding: 8px 10px; color: #cbd5e1; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${pos.entryPrice}</td>
                  <td style="padding: 8px 10px; color: var(--vela-accent, #22d3a5); font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${pos.currentPrice}</td>
                  <td style="padding: 8px 10px; color: ${pos.stopLoss ? '#f87171' : 'var(--vela-fg-muted, #8b98a5)'}; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">
                    ${pos.stopLoss || 'None'}
                  </td>
                  <td style="padding: 8px 10px; color: ${pos.takeProfit ? '#4ade80' : 'var(--vela-fg-muted, #8b98a5)'}; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">
                    ${pos.takeProfit || 'None'}
                  </td>
                  <td style="padding: 8px 10px; font-weight: 700; color: ${pnlColor}; font-family: monospace; font-variant-numeric: tabular-nums; font-size: 12px; overflow: hidden; white-space: nowrap;">
                    ${pnlFormatted}
                  </td>
                  <td style="padding: 8px 10px; text-align: right; overflow: hidden; white-space: nowrap;">
                    <div style="display: inline-flex; align-items: center; gap: 6px;">
                      <!-- Break Even Button -->
                      <button type="button" class="btn-be" data-id="${pos.id}" data-entry="${pos.entryPrice}" title="Set Stop Loss to Entry Price (Break-Even)" style="background: rgba(34, 211, 165, 0.12); border: 1px solid var(--vela-accent, #22d3a5); color: var(--vela-accent, #22d3a5); font-size: 10px; font-weight: 700; padding: 3px 6px; border-radius: 4px; cursor: pointer;">
                        BE
                      </button>
                      <!-- Edit SL/TP Button -->
                      <button type="button" class="btn-edit-sl-tp" data-id="${pos.id}" data-sym="${pos.symbol}" data-sl="${pos.stopLoss || ''}" data-tp="${pos.takeProfit || ''}" title="Edit Stop Loss and Take Profit" style="background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); color: var(--vela-fg, #cbd5e1); font-size: 10px; font-weight: 600; padding: 3px 6px; border-radius: 4px; cursor: pointer;">
                        ✏️ SL/TP
                      </button>
                      <!-- Partial Close (50%) -->
                      <button type="button" class="btn-partial-close" data-id="${pos.id}" data-vol="${pos.volume}" title="Close 50% of position" style="background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.3); color: #fbbf24; font-size: 10px; font-weight: 700; padding: 3px 6px; border-radius: 4px; cursor: pointer;">
                        50%
                      </button>
                      <!-- Close Full -->
                      <button type="button" class="btn-close-single" data-id="${pos.id}" title="Close position" style="background: rgba(239, 68, 68, 0.18); border: 1px solid #ef4444; color: #f87171; font-size: 10px; font-weight: 700; padding: 3px 7px; border-radius: 4px; cursor: pointer;">
                        ✕
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  private renderHistoryTable(): string {
    if (this.history.length === 0) {
      return `
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 140px; color: var(--vela-fg-muted, var(--ct-muted)); gap: 8px; border: 1px dashed var(--vela-border, var(--ct-border)); border-radius: 10px; background: var(--vela-surface, var(--ct-panel));">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="var(--vela-accent, #22d3a5)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.85;">
            <path d="M9 12h6m-6 4h6M7 4h10a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2z"/>
          </svg>
          <div style="font-size: 13px; font-weight: 650; color: var(--vela-fg-bright, var(--ct-text));">No trade history yet</div>
          <div style="font-size: 11.5px; color: var(--vela-fg-muted, var(--ct-muted));">Filled orders and closed positions will appear here automatically.</div>
        </div>
      `;
    }

    return `
      <table style="width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 11px; text-align: left;">
        <thead>
          <tr style="color: #64748b; border-bottom: 1px solid #1e293b; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px;">
            <th style="width: 11%; padding: 6px 10px;">Time</th>
            <th style="width: 12%; padding: 6px 10px;">Order ID</th>
            <th style="width: 12%; padding: 6px 10px;">Symbol</th>
            <th style="width: 8%; padding: 6px 10px;">Side</th>
            <th style="width: 10%; padding: 6px 10px;">Action</th>
            <th style="width: 10%; padding: 6px 10px;">Volume</th>
            <th style="width: 12%; padding: 6px 10px;">Exec Price</th>
            <th style="width: 11%; padding: 6px 10px;">Status</th>
            <th style="width: 14%; padding: 6px 10px; text-align: right;">Realized PnL</th>
          </tr>
        </thead>
        <tbody>
          ${this.history
            .slice(0, 50)
            .map((h) => {
              const timeStr = new Date(h.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
              const isBuy = h.side === 'buy';
              const pnl = h.realizedPnL;
              const hasPnl = typeof pnl === 'number';
              const pnlColor = hasPnl ? (pnl >= 0 ? '#4ade80' : '#f87171') : '#64748b';
              const pnlText = hasPnl ? `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}` : '--';

              const orderIdStr = String(h.orderId || h.id || '');
              const execPrice = h.fillPrice || h.price || 0;

              return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.03);">
                  <td style="padding: 6px 10px; color: #94a3b8; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${timeStr}</td>
                  <td style="padding: 6px 10px; color: #64748b; font-family: monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(orderIdStr.slice(-10))}</td>
                  <td style="padding: 6px 10px; font-weight: 700; color: #f8fafc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(h.symbol)}</td>
                  <td style="padding: 6px 10px; overflow: hidden; white-space: nowrap;">
                    <span style="color: ${isBuy ? '#22c55e' : '#ef4444'}; font-weight: 700;">${isBuy ? 'BUY' : 'SELL'}</span>
                  </td>
                  <td style="padding: 6px 10px; color: #94a3b8; overflow: hidden; white-space: nowrap;">${h.action || 'TRADE'}</td>
                  <td style="padding: 6px 10px; color: #cbd5e1; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${Number(h.volume).toFixed(2)}</td>
                  <td style="padding: 6px 10px; color: var(--vela-accent, #22d3a5); font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">${execPrice}</td>
                  <td style="padding: 6px 10px; overflow: hidden; white-space: nowrap;">
                    <span style="background: rgba(34,211,165,0.15); color:var(--vela-accent, #22d3a5); font-size:9.5px; padding:1px 5px; border-radius:3px; font-weight:700;">
                      ${h.status || 'FILLED'}
                    </span>
                  </td>
                  <td style="padding: 6px 10px; text-align: right; font-weight: 700; color: ${pnlColor}; font-family: monospace; font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap;">
                    ${pnlText}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  private renderAnalytics(): string {
    const closedTrades = this.history.filter((h) => typeof h.realizedPnL === 'number');
    const winningTrades = closedTrades.filter((h) => h.realizedPnL > 0);
    const losingTrades = closedTrades.filter((h) => h.realizedPnL < 0);
    const winRate = closedTrades.length > 0 ? ((winningTrades.length / closedTrades.length) * 100).toFixed(1) : '0.0';

    let totalRealized = 0;
    for (const h of closedTrades) totalRealized += h.realizedPnL;

    return `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; padding: 10px 0;">
        <div style="background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius: 8px; padding: 12px 16px;">
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); font-weight: 600;">WIN RATE</div>
          <div style="font-size: 20px; font-weight: 800; color: var(--vela-accent, #22d3a5); margin-top: 4px;">${winRate}%</div>
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); margin-top: 2px;">${winningTrades.length} won / ${closedTrades.length} closed</div>
        </div>

        <div style="background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius: 8px; padding: 12px 16px;">
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); font-weight: 600;">NET REALIZED PNL</div>
          <div style="font-size: 20px; font-weight: 800; color: ${totalRealized >= 0 ? '#4ade80' : '#f87171'}; margin-top: 4px;">
            ${totalRealized >= 0 ? '+' : ''}$${totalRealized.toFixed(2)}
          </div>
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); margin-top: 2px;">Cumulative profits</div>
        </div>

        <div style="background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius: 8px; padding: 12px 16px;">
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); font-weight: 600;">OPEN TRADES COUNT</div>
          <div style="font-size: 20px; font-weight: 800; color: var(--vela-fg-bright, #f8fafc); margin-top: 4px;">${this.positions.length}</div>
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); margin-top: 2px;">Active in market</div>
        </div>

        <div style="background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius: 8px; padding: 12px 16px;">
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); font-weight: 600;">PROFIT FACTOR</div>
          <div style="font-size: 20px; font-weight: 800; color: var(--vela-accent, #22d3a5); margin-top: 4px;">
            ${winningTrades.length > 0 && losingTrades.length > 0 ? (winningTrades.length / losingTrades.length).toFixed(2) : '--'}
          </div>
          <div style="font-size: 11px; color: var(--vela-fg-muted, #8b98a5); margin-top: 2px;">Wins to Losses ratio</div>
        </div>
      </div>
    `;
  }

  private wireTableActions(): void {
    if (!this.panelEl) return;
    const registry = BrokerRegistry.getInstance();

    // 1. Break-Even Button
    this.panelEl.querySelectorAll('.btn-be').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const entry = parseFloat(btn.getAttribute('data-entry') || '0');
        if (id && entry > 0) {
          try {
            await registry.modifyPosition({ positionId: id, stopLoss: entry });
            this.toast(`🛡️ Position moved to Break-Even (SL: ${entry})`);
            this.refresh();
          } catch (err: any) {
            this.toast(`❌ Break-Even failed: ${err.message}`);
          }
        }
      });
    });

    // 2. Close Single Position
    this.panelEl.querySelectorAll('.btn-close-single').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        if (id) {
          try {
            await registry.closePosition(id);
            this.toast('✅ Position closed at market price.');
            this.refresh();
          } catch (err: any) {
            this.toast(`❌ Close failed: ${err.message}`);
          }
        }
      });
    });

    // 3. Partial Close (50%)
    this.panelEl.querySelectorAll('.btn-partial-close').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const vol = parseFloat(btn.getAttribute('data-vol') || '0');
        if (id && vol > 0) {
          const halfVol = Number((vol / 2).toFixed(2));
          try {
            await registry.closePosition(id, halfVol);
            this.toast(`✅ Closed 50% (${halfVol} lots) of position.`);
            this.refresh();
          } catch (err: any) {
            this.toast(`❌ Partial close failed: ${err.message}`);
          }
        }
      });
    });

    // 4. Edit SL/TP Modal
    this.panelEl.querySelectorAll('.btn-edit-sl-tp').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const sym = btn.getAttribute('data-sym') || '';
        const curSl = btn.getAttribute('data-sl') || '';
        const curTp = btn.getAttribute('data-tp') || '';
        if (id) {
          this.openEditPositionModal(id, sym, curSl, curTp);
        }
      });
    });
  }

  private openEditPositionModal(positionId: string, symbol: string, currentSl: string, currentTp: string): void {
    const existing = document.getElementById('omni-edit-pos-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'omni-edit-pos-modal';
    modal.className = 'ct-overlay';
    modal.style.zIndex = '1000';

    modal.innerHTML = `
      <div class="ct-card" style="max-width: 400px; padding: 22px; background: var(--vela-surface-elev, #1a1d24); border: 1px solid var(--vela-border, #263039); border-radius: 12px; box-shadow: 0 25px 60px rgba(0,0,0,0.85); font-family: system-ui, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--vela-border, #263039); padding-bottom: 12px;">
          <h3 style="margin: 0; font-size: 16px; color: var(--vela-fg-bright, #f8fafc); font-weight: 700;">Manage Trade: ${escapeHtml(symbol)}</h3>
          <button type="button" class="btn-cancel" style="background:none; border:none; color:var(--vela-fg-muted, #8b98a5); font-size:18px; cursor:pointer;">✕</button>
        </div>

        <form class="edit-pos-form" style="display: flex; flex-direction: column; gap: 14px; margin-top: 16px;">
          <div style="display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 12px; color: #f87171; font-weight: 600;">Stop Loss (SL Price)</label>
            <input type="number" step="any" name="sl" value="${escapeHtml(currentSl)}" placeholder="Leave empty for None" style="padding: 8px 12px; background: var(--vela-surface-sunken, #0b0e11); border: 1px solid var(--vela-border, #263039); border-radius: 6px; color: var(--vela-fg-bright, #f8fafc); font-size: 13px;" />
          </div>

          <div style="display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 12px; color: #4ade80; font-weight: 600;">Take Profit (TP Price)</label>
            <input type="number" step="any" name="tp" value="${escapeHtml(currentTp)}" placeholder="Leave empty for None" style="padding: 8px 12px; background: var(--vela-surface-sunken, #0b0e11); border: 1px solid var(--vela-border, #263039); border-radius: 6px; color: var(--vela-fg-bright, #f8fafc); font-size: 13px;" />
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 10px;">
            <button type="button" class="btn-cancel" style="background: var(--vela-surface, #12161c); border: 1px solid var(--vela-border, #263039); color: var(--vela-fg, #cbd5e1); padding: 8px 14px; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">Cancel</button>
            <button type="submit" style="background: var(--vela-accent, #22d3a5); color: #0b0e11; border: none; padding: 8px 18px; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer;">Save Protection</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);

    const closeModal = () => modal.remove();
    modal.querySelectorAll('.btn-cancel').forEach((b) => b.addEventListener('click', closeModal));

    const form = modal.querySelector('.edit-pos-form') as HTMLFormElement;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const slVal = fd.get('sl') ? parseFloat(fd.get('sl') as string) : undefined;
      const tpVal = fd.get('tp') ? parseFloat(fd.get('tp') as string) : undefined;

      try {
        const registry = BrokerRegistry.getInstance();
        await registry.modifyPosition({
          positionId,
          stopLoss: isNaN(slVal as any) ? undefined : slVal,
          takeProfit: isNaN(tpVal as any) ? undefined : tpVal,
        });
        this.toast(`✅ Updated protection for ${symbol}`);
        closeModal();
        this.refresh();
      } catch (err: any) {
        this.toast(`Failed to update position: ${err?.message || String(err)}`);
      }
    });
  }

  public destroy(): void {
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
    }
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }
}
