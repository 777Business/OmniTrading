/**
 * OmniTrading - Main Application Entry Point
 *
 * Fast, local, private, fully customizable trading platform.
 * Integrates Vela open-source charting, universal broker adapters,
 * multi-account management, top navigation bar, Pine Script editor,
 * cell splitting and grouping, and server-enforced safety guardrails.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

import { VelaWorkspace } from '@luxalgo/vela/workspace';
import { registerIcon, registerWidgetAction } from '@luxalgo/vela';

import {
  BUILTIN_THEMES,
  getAllThemes,
  applyTheme,
  getSavedThemeId,
  getSavedThemePreset,
  registerAllThemes,
  openThemeSettingsModal,
  openCustomThemeModal,
  deleteCustomTheme,
} from './theme';

import {
  getSavedLayouts,
  saveLayout,
  loadLayout,
  deleteLayout,
  addChartCell,
  closeCell,
  duplicateIndicator,
  applyCleanView,
  toggleGridlines,
  applyOrderFlowQuadLayout,
  applyQuadThemePaletteLayout,
} from './layoutManager';

import {
  renderColorLinkBadge,
  updateWorkspaceColorSync,
  refreshAllColorBadges,
  getCellColorGroup,
  setCellColorGroupDirect,
  setCellColorGroup,
  COLOR_GROUPS,
} from './colorLink';
import * as colorLink from './colorLink';

(window as any).colorLink = colorLink;
(window as any).layoutManager = {
  addChartCell,
  closeCell,
  duplicateIndicator,
  saveLayout,
  loadLayout,
  applyOrderFlowQuadLayout,
  applyQuadThemePaletteLayout,
};

import { WatchlistManager } from './watchlist';
import { FavoritesBarController } from './favoritesBar';
import './templateModal';

import {
  addAlert,
  getAlerts,
  removeAlert,
  checkPriceAlerts,
  wireCellAlerts,
  openManageAlertsModal,
  createOmniAlertDrawing,
  playOmniAlertSound,
  updateTopbarAlertBadge,
  initAlertsWorkspaceWiring,
} from './alerts';

import { QuickTradeWidget } from './quickTrade';
import { SpreadVisualizer } from './spread';
import { PineScriptEditor } from './pineEditor';
import { ReplayManager } from './replay';
import { openAboutModal } from './ui/aboutModal';
import { initUpdateChecker } from './ui/updateModal';
import { openCustomTimeframeModal } from './ui/customTimeframeModal';
import { SideMenuBar } from './ui/sideMenuBar';
import { registerFootprintStyle, openFootprintSettingsModal } from './footprint';
import { registerLiquidityHeatmap, toggleLiquidityHeatmap } from './heatmap';
import { TickAggregator } from './tickChart';
import { ChartPositionsOverlay, openTagAlignmentModal } from './ui/chartPositionsOverlay';
import { TradingPanel } from './ui/tradingPanel';

import { BrokerRegistry } from './brokers/registry';
import type { BrokerAccount } from './brokers/types';
import { openBrokerModal } from './ui/brokerModal';
import * as api from './api';
import { loadPrefs, savePrefs } from './config';

const PERSIST_KEY = 'omni-workspace';
const DEFAULT_TIMEFRAME = '240';
const DEFAULT_BARS = 1000;
const DEFAULT_SYMBOL = 'BTCUSDT';

let workspace: VelaWorkspace | null = null;
let favBarInstance: FavoritesBarController | null = null;
let brokerChip: HTMLButtonElement | null = null;
let killSwitchBtn: HTMLButtonElement | null = null;
let isKillSwitchActive = false;

// ---- Sub-components -------------------------------------------------------

const watchlist = new WatchlistManager(() => workspace);
const spreadVisualizer = new SpreadVisualizer(() => workspace);
const quickTrade = new QuickTradeWidget(() => workspace, (msg) => showToast(msg));
const chartPositionsOverlay = new ChartPositionsOverlay(() => workspace, (msg) => showToast(msg));
const tradingPanel = new TradingPanel(() => workspace, (msg) => showToast(msg));
const pineEditor = new PineScriptEditor(() => workspace, (msg) => showToast(msg));
const replayManager = new ReplayManager(() => workspace, (msg) => showToast(msg));

(window as any).__openPineEditor = (code?: string, name?: string) => pineEditor.open(code, name);
(window as any).__replayManager = replayManager;
(window as any).__quickTrade = quickTrade;
(window as any).__chartPositionsOverlay = chartPositionsOverlay;
(window as any).__tradingPanel = tradingPanel;
(window as any).__spreadVisualizer = spreadVisualizer;
(window as any).__openFootprintSettings = openFootprintSettingsModal;
(window as any).__toggleLiquidityHeatmap = toggleLiquidityHeatmap;

// ---- Register Footprint (Order Flow) Chart Style & Heatmap ---------------

try {
  registerFootprintStyle();
  registerLiquidityHeatmap();
  TickAggregator.getInstance();
} catch (err) {
  console.warn('[omni] footprint, heatmap & tick engine registration:', err);
}

// ---- Register Topbar Icons & Widget Actions -------------------------------

try {
  registerIcon(
    'bar-replay',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6.5 4 2.5 8 6.5 12"/><polyline points="13.5 4 9.5 8 13.5 12"/><line x1="2.5" y1="4" x2="2.5" y2="12"/></svg>',
  );
  registerIcon(
    'code-editor',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 4 1.5 8 5 12"/><polyline points="11 4 14.5 8 11 12"/><line x1="9.5" y1="2.5" x2="6.5" y2="13.5"/></svg>',
  );
  registerIcon(
    'alerts-bell',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a4 4 0 0 1 8 0v5l1.5 2H2.5L4 11z"/><path d="M6.5 13a1.5 1.5 0 0 0 3 0"/></svg>',
  );
  registerIcon(
    'trade-quick',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 10.5 6 7l2.5 2.5L13.5 4.5"/><path d="M10 4.5h3.5V8"/></svg>',
  );
  registerIcon(
    'popout-window',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9.5V13.5H2.5V4H6.5"/><polyline points="9.5 2.5 13.5 2.5 13.5 6.5"/><line x1="7" y1="9" x2="13.5" y2="2.5"/></svg>',
  );
  registerIcon(
    'split-chart',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>',
  );
  registerIcon(
    'quad-layout',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="13.5"/><line x1="2.5" y1="8" x2="13.5" y2="8"/></svg>',
  );
  registerIcon(
    'info-about',
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.5"/><line x1="8" y1="11" x2="8" y2="7.5"/><line x1="8" y1="5" x2="8.01" y2="5"/></svg>',
  );

  registerWidgetAction({
    id: 'omni.custom-timeframe',
    target: 'topbar',
    label: '+ Timeframe',
    icon: 'time-custom',
    order: 85.5,
    run: () => {
      openCustomTimeframeModal((canonical) => {
        if (workspace?.active) {
          workspace.active.setTimeframe(canonical);
          showToast(`Timeframe: ${formatTfDisplay(canonical)}`);
        }
      });
    },
  });
} catch {
  /* ignore */
}

let sideMenuBar: SideMenuBar | null = null;

function initSideMenuBar(): void {
  if (sideMenuBar) {
    sideMenuBar.refresh();
    return;
  }
  sideMenuBar = new SideMenuBar(
    () => workspace,
    showToast,
    [
      {
        id: 'add-chart',
        title: 'Add Chart (+)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>',
        run: () => {
          if (workspace) addChartCell(workspace, undefined, showToast);
        },
      },
      {
        id: 'quad-layout',
        title: 'Order Flow Quad Layout (4-in-1)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="13.5"/><line x1="2.5" y1="8" x2="13.5" y2="8"/></svg>',
        run: () => {
          if (workspace) applyOrderFlowQuadLayout(workspace, showToast);
        },
      },
      {
        id: 'quad-theme-palette',
        title: 'Quad Palette Layout (4 Multi-Color Themes)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="13.5"/><line x1="2.5" y1="8" x2="13.5" y2="8"/><circle cx="5.2" cy="5.2" r="1.2" fill="#7a8798"/><circle cx="10.8" cy="5.2" r="1.2" fill="#8f68b7"/><circle cx="5.2" cy="10.8" r="1.2" fill="#cf382f"/><circle cx="10.8" cy="10.8" r="1.2" fill="#cb782f"/></svg>',
        run: () => {
          if (workspace) applyQuadThemePaletteLayout(workspace, showToast);
        },
      },
      {
        id: 'liquidity-heatmap',
        title: 'Toggle Liquidity Heatmap',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="12" height="12" rx="2" stroke="#eab308"/><line x1="2" y1="5" x2="14" y2="5" stroke="#ef4444" stroke-width="1.5"/><line x1="2" y1="8" x2="14" y2="8" stroke="#22d3a5" stroke-width="0.8" stroke-dasharray="1 1"/><line x1="2" y1="11" x2="14" y2="11" stroke="#38bdf8" stroke-width="1.8"/></svg>',
        run: () => {
          const active = toggleLiquidityHeatmap();
          showToast(`Liquidity Heatmap: ${active ? 'ENABLED' : 'DISABLED'}`);
        },
      },
      {
        id: 'footprint-settings',
        title: 'Footprint Settings',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.5"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3"/></svg>',
        run: () => {
          openFootprintSettingsModal();
        },
      },
      {
        id: 'quick-trade',
        title: 'Quick Trade',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 10.5 6 7l2.5 2.5L13.5 4.5"/><path d="M10 4.5h3.5V8"/></svg>',
        run: () => {
          quickTrade.toggleVisibility();
        },
        isActive: () => quickTrade.isVisible(),
      },
      {
        id: 'quick-trade-mode',
        title: 'Quick Trade Mode (All Charts / Active)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>',
        run: () => {
          quickTrade.toggleDisplayMode();
        },
      },
      {
        id: 'toggle-maximize-chart',
        title: 'Full Screen / Maximize Chart (ESC)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>',
        run: () => {
          if (!workspace) return;
          const isMax = (workspace as any).maximizedId != null;
          if (isMax) {
            (workspace as any).maximizeCell(null);
            showToast('Restored multi-chart layout');
          } else if (workspace.active) {
            (workspace as any).maximizeCell(workspace.active.id);
            showToast('Maximized chart (Press ESC to exit full screen)');
          }
        },
      },
      {
        id: 'trade-manager',
        title: 'Trade Manager (Positions & Orders)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="M6 3.5V2.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1"/><line x1="2.5" y1="7" x2="13.5" y2="7"/></svg>',
        run: () => {
          tradingPanel.toggle();
        },
        isActive: () => tradingPanel.isOpen(),
      },
      {
        id: 'tpsl-tag-position',
        title: 'TP/SL Tags Position (Left / Middle / Right)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.5L8.5 2.5H13.5V7.5L7.5 13.5L2.5 8.5Z"/><circle cx="10.5" cy="5.5" r="1" fill="currentColor"/></svg>',
        run: () => {
          openTagAlignmentModal((align) => {
            chartPositionsOverlay.setTagAlignment(align);
            showToast(`TP/SL tags position: ${align.toUpperCase()}`);
          });
        },
      },
      {
        id: 'watchlist',
        title: 'Watchlist',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2.5h9v11L8 10.5l-4.5 3v-11z"/></svg>',
        run: () => {
          watchlist.toggle();
        },
        isActive: () => Boolean(watchlist.isOpen),
      },
      {
        id: 'replay',
        title: 'Bar Replay',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6.5 4 2.5 8 6.5 12"/><polyline points="13.5 4 9.5 8 13.5 12"/><line x1="2.5" y1="4" x2="2.5" y2="12"/></svg>',
        run: () => {
          replayManager.toggle();
        },
      },
      {
        id: 'pine-editor',
        title: 'Pine Script Code Editor (Alt+P)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 4 1.5 8 5 12"/><polyline points="11 4 14.5 8 11 12"/><line x1="9.5" y1="2.5" x2="6.5" y2="13.5"/></svg>',
        run: () => {
          pineEditor.open();
        },
      },
      {
        id: 'alerts',
        title: 'Price Alerts',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a4 4 0 0 1 8 0v5l1.5 2H2.5L4 11z"/><path d="M6.5 13a1.5 1.5 0 0 0 3 0"/></svg>',
        run: () => {
          if (workspace) openManageAlertsModal(workspace, showToast);
        },
      },
      {
        id: 'popout',
        title: 'Pop Out (New Window)',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9.5V13.5H2.5V4H6.5"/><polyline points="9.5 2.5 13.5 2.5 13.5 6.5"/><line x1="7" y1="9" x2="13.5" y2="2.5"/></svg>',
        run: () => {
          openPopoutWindow();
        },
      },
      {
        id: 'about',
        title: 'About OmniTrading',
        iconSvg: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.5"/><line x1="8" y1="11" x2="8" y2="7.5"/><line x1="8" y1="5" x2="8.01" y2="5"/></svg>',
        run: () => {
          openAboutModal();
        },
      },
    ]
  );
}

function openPopoutWindow(): void {
  if (!workspace) return;
  const active = workspace.active;
  const sym = active?.symbol || DEFAULT_SYMBOL;
  const tf = active?.timeframe || DEFAULT_TIMEFRAME;
  const url = `${window.location.origin}${window.location.pathname}?popout=true&symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`;
  window.open(url, '_blank', 'width=1280,height=850,menubar=no,toolbar=no,location=no,status=no');
  showToast(`Opened ${sym} in pop-out window — Drag to second monitor`);
}

// ---- Register Right-Click Context Menu Actions ----------------------------

try {
  registerWidgetAction({
    id: 'duplicate-chart',
    target: 'context:body',
    label: '⧉ Duplicate Chart (Split View)',
    order: -40,
    run: () => {
      if (workspace) {
        addChartCell(workspace, workspace.active?.id, showToast);
      }
    },
  });

  registerWidgetAction({
    id: 'close-chart',
    target: 'context:body',
    label: '✕ Close Chart',
    order: -39.5,
    when: () => {
      return Boolean(workspace && workspace.cells().length > 1);
    },
    run: () => {
      if (workspace && workspace.active) {
        closeCell(workspace, workspace.active.id, showToast);
      }
    },
  });

  registerWidgetAction({
    id: 'duplicate-indicator',
    target: 'context:body',
    label: '⧉ Duplicate Indicator',
    order: -39,
    when: () => {
      const active = workspace?.active;
      const inds = active?.chart?.indicators?.();
      return Boolean(inds && inds.length > 0);
    },
    run: (ctx: any) => {
      if (!workspace) return;
      const active = workspace.active;
      const inds = active?.chart?.indicators?.();
      if (!inds || inds.length === 0) {
        showToast('No indicators on this chart to duplicate');
        return;
      }
      const targetPane = ctx?.pointer?.paneId;
      let targetInd = targetPane ? inds.find((h: any) => (h as any).paneId === targetPane) : null;
      if (!targetInd) {
        targetInd = inds[inds.length - 1];
      }
      duplicateIndicator(workspace, targetInd.id, showToast);
    },
  });

  registerWidgetAction({
    id: 'duplicate-drawing',
    target: 'context:body',
    label: '📋 Duplicate Drawing',
    order: -38,
    when: (ctx: any) => {
      const d = ctx?.chart?.drawings;
      return Boolean(d && (d.selectedIds?.length > 0 || (d as any)._userDrawings?.selectedIds?.size > 0 || (d as any)._userDrawings?.hoveredId));
    },
    run: (ctx: any) => {
      const d = ctx?.chart?.drawings;
      if (!d) return;
      const sel = d.selectedIds?.length > 0 ? d.selectedIds : Array.from((d as any)._userDrawings?.selectedIds || []);
      const target = sel.length > 0 ? sel : [(d as any)._userDrawings?.hoveredId].filter(Boolean);
      if (target.length > 0) {
        d.duplicate?.(target);
        showToast('Drawing duplicated');
      }
    },
  });

  registerWidgetAction({
    id: 'set-price-alert',
    target: 'context:body',
    label: '⏰ Add Alert at Price (Alt+A)',
    order: -35,
    run: (ctx: any) => {
      const activeCell = workspace?.active;
      const activeChart = activeCell?.chart;
      if (!activeChart) return;

      const price =
        ctx.pointer?.price ??
        (activeCell as any)?._lastCrossPrice ??
        (window as any)._lastCrosshairPrice ??
        activeChart.getVisibleRange()?.to;

      if (!price || isNaN(price)) {
        showToast('⚠️ Could not detect price at cursor');
        return;
      }

      const symbol = ctx.symbol || activeCell?.symbol || DEFAULT_SYMBOL;
      const drawing = createOmniAlertDrawing(activeChart, symbol, price);

      addAlert(symbol, price, price, drawing?.id, activeCell?.id);
      playOmniAlertSound();
      showToast(`⏰ Alert set for ${symbol} at ${price.toFixed(5)} (Drag line to adjust)`);
    },
  });

  registerWidgetAction({
    id: 'set-price-alert-axis',
    target: 'context:price-axis',
    label: '⏰ Add Alert (Alt+A)',
    order: -90,
    run: (ctx: any) => {
      const activeCell = workspace?.active;
      const activeChart = activeCell?.chart;
      if (!activeChart) return;

      const price =
        ctx.pointer?.price ??
        (activeCell as any)?._lastCrossPrice ??
        (window as any)._lastCrosshairPrice;

      if (!price || isNaN(price)) return;
      const symbol = ctx.symbol || activeCell?.symbol || DEFAULT_SYMBOL;

      const drawing = createOmniAlertDrawing(activeChart, symbol, price);

      addAlert(symbol, price, price, drawing?.id, activeCell?.id);
      playOmniAlertSound();
      showToast(`⏰ Alert set for ${symbol} at ${price.toFixed(5)}`);
    },
  });

  registerWidgetAction({
    id: 'omni-hline',
    target: 'context:body',
    label: '― Horizontal Line (Alt+H)',
    order: -33,
    run: (ctx: any) => {
      const activeCell = workspace?.active;
      const activeChart = activeCell?.chart;
      if (!activeChart) return;

      const price =
        ctx.pointer?.price ??
        (activeCell as any)?._lastCrossPrice ??
        (window as any)._lastCrosshairPrice;

      if (!price || isNaN(price)) return;
      activeChart.drawings.add('hline', {
        anchors: [{ time: Date.now(), price }],
        style: { lineColor: '#ffffff', lineWidth: 1, lineStyle: 'solid' },
      });
      showToast(`― Horizontal line at ${price.toFixed(5)}`);
    },
  });

  registerWidgetAction({
    id: 'vela-clean-view',
    target: 'context:body',
    label: '✨ Reset Chart / Clean View (Alt+R)',
    order: -32,
    run: () => {
      if (workspace) {
        applyCleanView(workspace, 'active');
        showToast('Clean View applied to active chart.');
      }
    },
  });

  registerWidgetAction({
    id: 'vela-fav-bar-toggle',
    target: 'context:body',
    label: '⭐ Toggle Favorite Drawings Bar',
    order: -31,
    run: () => {
      window.dispatchEvent(new CustomEvent('vela:toggle-favorites-bar'));
    },
  });

  registerWidgetAction({
    id: 'manage-price-alerts',
    target: 'context:body',
    label: '⚙️ Manage Alerts (Alarms)...',
    order: -30,
    run: () => {
      if (workspace) {
        openManageAlertsModal(workspace, showToast);
      }
    },
  });

  registerWidgetAction({
    id: 'open-pine-editor',
    target: 'context:body',
    label: '</> Pine Script Code Editor (Alt+P)',
    order: -29,
    run: () => {
      pineEditor.open();
    },
  });

  registerWidgetAction({
    id: 'omni.custom-timeframe-context',
    target: 'context:body',
    label: '⏱️ Custom Timeframe (Ticks, Sec, Range)...',
    order: -28,
    run: () => {
      openCustomTimeframeModal((canonical) => {
        if (workspace?.active) {
          workspace.active.setTimeframe(canonical);
          showToast(`Timeframe: ${formatTfDisplay(canonical)}`);
        }
      });
    },
  });

  registerWidgetAction({
    id: 'omni.quad-theme-palette-context',
    target: 'context:body',
    label: '🎨 4-Chart Multi-Theme Quad Layout...',
    order: -28,
    run: () => {
      if (workspace) {
        applyQuadThemePaletteLayout(workspace, showToast);
      }
    },
  });

  registerWidgetAction({
    id: 'omni.orderflow-quad-context',
    target: 'context:body',
    label: '📊 Load Order Flow Quad Layout (4-in-1)...',
    order: -27,
    run: () => {
      if (workspace) {
        applyOrderFlowQuadLayout(workspace, showToast);
      }
    },
  });

  registerWidgetAction({
    id: 'omni.tpsl-tag-align-context',
    target: 'context:body',
    label: '🏷️ TP/SL Tags Position (Left / Middle / Right)...',
    order: -26,
    run: () => {
      openTagAlignmentModal((align) => {
        chartPositionsOverlay.setTagAlignment(align);
        showToast(`TP/SL tags position: ${align.toUpperCase()}`);
      });
    },
  });

  registerWidgetAction({
    id: 'omni.about-menu',
    target: 'context:body',
    label: 'ℹ About OmniTrading...',
    order: 100,
    run: () => {
      openAboutModal();
    },
  });
} catch (err) {
  /* ignore */
}

// Global Alt+P shortcut to open Pine Editor
window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'p' || e.key === 'P')) {
    e.preventDefault();
    pineEditor.open();
  }
});

// Observer to inject "Pine Script Editor" button into Vela Indicator Picker dialog
const indDialogObserver = new MutationObserver((mutations) => {
  for (const m of mutations) {
    for (const node of Array.from(m.addedNodes)) {
      if (!(node instanceof HTMLElement)) continue;
      // Skip high-frequency chart SVG elements and trade panel/overlay DOM elements
      if (node.tagName === 'svg' || node.tagName === 'line' || node.tagName === 'rect' || node.tagName === 'path') continue;
      if (node.classList?.contains('omni-chart-position-badge') || node.classList?.contains('omni-positions-lines-svg')) continue;
      if (node.closest?.('.omni-trading-panel, .omni-chart-positions-overlay, .vela-statusline')) continue;

      const dialog = node.matches?.('.vela-dialog, [class*="indicator"]') ? node : node.querySelector?.('.vela-dialog');
      if (dialog) {
        const titleEl = dialog.querySelector('.vela-dialog-title, [class*="title"]');
        if (titleEl && /indicator/i.test(titleEl.textContent || '')) {
          const header = dialog.querySelector('.vela-dialog-header, [class*="header"]');
          if (header && !header.querySelector('.btn-open-pine-editor')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-open-pine-editor';
            btn.textContent = '+ Pine Script Editor';
            btn.style.cssText = 'margin-left: auto; margin-right: 12px; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.3); color: #38bdf8; font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 4px; cursor: pointer;';
            btn.onclick = (e) => {
              e.stopPropagation();
              pineEditor.open();
            };
            header.insertBefore(btn, header.lastElementChild);
          }
        }
      }
    }
  }
});
indDialogObserver.observe(document.body, { childList: true, subtree: true });

// ---- Cell Corner Controls Bar (Link Badge, Add Chart '+', Close Chart '✕') ---

function attachCellControls(ws: VelaWorkspace): void {
  const cells = ws.cells();
  cells.forEach((cell) => {
    // 1. Mount or update link badge into .vela-statusline (next to symbol ticker)
    const sl = cell.host.querySelector('.vela-statusline');
    if (sl) {
      const existingSlBadge = sl.querySelector('.omni-link-badge-statusline') as HTMLElement | null;
      if (!existingSlBadge) {
        const badge = renderColorLinkBadge(cell, ws, 'statusline', showToast);
        const symEl = sl.querySelector('.vela-sl-symbol');
        if (symEl && symEl.parentElement) {
          symEl.parentElement.insertBefore(badge, symEl);
        } else {
          sl.insertBefore(badge, sl.firstChild);
        }
      } else {
        existingSlBadge.dataset.cellId = cell.id;
      }
    }

    // 2. Corner controls bar (contains Link Badge, Add Chart '+', Close Chart '✕')
    let bar = cell.host.querySelector('.vela-cell-corner-controls') as HTMLElement | null;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'vela-cell-corner-controls';
      bar.dataset.cellId = cell.id;

      // Color link badge
      const cornerBadge = renderColorLinkBadge(cell, ws, 'corner', showToast);
      bar.appendChild(cornerBadge);

      // Separator
      const sep = document.createElement('span');
      sep.className = 'vela-corner-sep';
      bar.appendChild(sep);

      // Add chart '+' button
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'vela-corner-btn add-btn';
      addBtn.title = 'Duplicate Chart (All Settings)';
      addBtn.innerHTML = '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="8" y1="2" x2="8" y2="14"/><line x1="2" y1="8" x2="14" y2="8"/></svg>';
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = bar?.dataset.cellId || cell.id;
        addChartCell(ws, targetId, showToast);
      });
      bar.appendChild(addBtn);

      // Maximize / Fullscreen chart button (TradingView style, ESC to exit)
      const maxBtn = document.createElement('button');
      maxBtn.type = 'button';
      maxBtn.className = 'vela-corner-btn max-btn';
      const isMax = (ws as any).maximizedId === cell.id;
      maxBtn.title = isMax ? 'Restore Grid (ESC)' : 'Maximize Chart (ESC)';
      maxBtn.innerHTML = isMax
        ? '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v4H2M10 2v4h4M14 10h-4v4M2 10h4v4"/></svg>'
        : '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';
      maxBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = bar?.dataset.cellId || cell.id;
        const currentlyMax = (ws as any).maximizedId === targetId;
        if (currentlyMax) {
          (ws as any).maximizeCell(null);
          showToast('Restored multi-chart layout');
        } else {
          (ws as any).maximizeCell(targetId);
          showToast('Maximized chart (Press ESC to exit full screen)');
        }
      });
      bar.appendChild(maxBtn);

      // Close chart '✕' button
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'vela-corner-btn close-btn';
      closeBtn.title = `Close ${cell.symbol || 'chart'}`;
      closeBtn.innerHTML = '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = bar?.dataset.cellId || cell.id;
        closeCell(ws, targetId, showToast);
      });
      bar.appendChild(closeBtn);

      cell.host.style.position = 'relative';
      cell.host.appendChild(bar);
    } else {
      bar.dataset.cellId = cell.id;
      const cornerBadge = bar.querySelector('.omni-link-badge-corner') as HTMLElement | null;
      if (cornerBadge) cornerBadge.dataset.cellId = cell.id;
      const maxBtn = bar.querySelector('.max-btn') as HTMLElement | null;
      if (maxBtn) {
        const isMax = (ws as any).maximizedId === cell.id;
        maxBtn.classList.toggle('active', isMax);
        maxBtn.title = isMax ? 'Restore Grid (ESC)' : 'Maximize Chart (ESC)';
        maxBtn.innerHTML = isMax
          ? '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v4H2M10 2v4h4M14 10h-4v4M2 10h4v4"/></svg>'
          : '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';
      }
      const closeBtn = bar.querySelector('.close-btn') as HTMLElement | null;
      if (closeBtn) closeBtn.title = `Close ${cell.symbol || 'chart'}`;
    }

    // Toggle max button & close button visibility based on cell count
    const maxBtn = bar.querySelector('.max-btn') as HTMLElement | null;
    if (maxBtn) {
      maxBtn.style.display = (cells.length > 1 || (ws as any).maximizedId != null) ? 'inline-flex' : 'none';
    }
    const closeBtn = bar.querySelector('.close-btn') as HTMLElement | null;
    if (closeBtn) {
      closeBtn.style.display = cells.length > 1 ? 'inline-flex' : 'none';
    }

    const oldCloseBtn = cell.host.querySelector('.vela-cell-close-btn');
    oldCloseBtn?.remove();
  });

  refreshAllColorBadges(ws);
  updateWorkspaceColorSync(ws);
}

// ---- Workspace persistence ------------------------------------------------

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

export function autoSaveWorkspace(ws?: VelaWorkspace | null): void {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }

  const targetWs = ws || workspace;
  if (!targetWs || (targetWs as any).destroyed) return;

  try {
    (targetWs as any).flushPendingState?.();
    (targetWs as any).persistNow?.();

    const activePersistKey = (targetWs as any).persistKey || PERSIST_KEY;
    if (activePersistKey && typeof (targetWs as any).getState === 'function') {
      const state = (targetWs as any).getState();
      if (state) {
        localStorage.setItem(activePersistKey, JSON.stringify(state));
      }
    }

    const activeCell = targetWs.active;
    if (activeCell?.symbol) {
      const rawSym = String(activeCell.symbol).replace(/^.*:/, '');
      if (rawSym) {
        const curPrefs = loadPrefs();
        if (curPrefs.defaultSymbol !== rawSym) {
          savePrefs({ ...curPrefs, defaultSymbol: rawSym });
        }
      }
    }
  } catch (err) {
    console.error('[omni] autoSaveWorkspace failed:', err);
  }
}

export function debouncedAutoSaveWorkspace(ws?: VelaWorkspace | null, delayMs = 800): void {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
  }
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    autoSaveWorkspace(ws);
  }, delayMs);
}

(window as any).__omniAutoSave = () => autoSaveWorkspace(workspace);
(window as any).__omniDebouncedAutoSave = (delayMs?: number) => debouncedAutoSaveWorkspace(workspace, delayMs);
(window as any).__duplicateIndicator = (id: string) => {
  if (workspace && id) duplicateIndicator(workspace, id, showToast);
};

// ---- Toast Notifications --------------------------------------------------

export function showToast(message: string, durationMs = 3000): void {
  const existing = document.querySelector('.vela-alert-toast');
  existing?.remove();

  const toast = document.createElement('div');
  toast.className = 'vela-alert-toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), durationMs);
}

// ---- Risk Disclaimer Modal (First Run) ---------------------------------

function checkRiskDisclaimer(): void {
  const accepted = localStorage.getItem('omni-risk-disclaimer-accepted');
  if (accepted === 'true') return;

  const modal = document.createElement('div');
  modal.className = 'ct-overlay omni-modal';
  modal.style.zIndex = '1000';

  modal.innerHTML = `
    <div class="ct-card" style="max-width: 520px; background: var(--vela-surface-elev, var(--ct-panel)); border: 1px solid var(--vela-border, var(--ct-border)); border-radius: 12px; padding: 24px; box-shadow: 0 25px 60px rgba(0,0,0,0.45);">
      <header style="display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--vela-border, var(--ct-border)); padding-bottom: 14px;">
        <div style="font-size: 24px;">⚖️</div>
        <div>
          <h2 style="margin: 0; font-size: 17px; color: var(--vela-fg-bright, var(--ct-text)); font-weight: 700;">Trading Risk Disclaimer</h2>
          <p style="margin: 2px 0 0; font-size: 12px; color: var(--vela-fg-muted, var(--ct-muted));">Please read carefully before using OmniTrading</p>
        </div>
      </header>

      <div style="margin: 16px 0; font-size: 13px; color: var(--vela-fg, var(--ct-text)); line-height: 1.5; display: flex; flex-direction: column; gap: 10px;">
        <p style="margin:0;">Trading financial instruments (forex, stocks, crypto, commodities, futures) involves substantial risk of loss and is not suitable for every investor. You may lose all or more of your initial capital.</p>
        <p style="margin:0;">OmniTrading is an open-source software tool provided on an <strong>"AS IS"</strong> basis without warranty of any kind. OmniTrading is <strong>not a broker</strong>, does not hold custody of funds, and does not provide financial or investment advice.</p>
        <p style="margin:0;">You are solely responsible for all orders, trades, and broker credentials. Always test your strategies using Paper Trading before considering live execution.</p>
      </div>

      <footer style="display: flex; justify-content: flex-end; margin-top: 18px;">
        <button type="button" class="btn-accept-risk" style="padding: 10px 22px; background: var(--vela-accent, #22d3a5); color: #0b0e11; border: none; border-radius: 6px; font-weight: 700; font-size: 13px; cursor: pointer;">
          I Understand &amp; Accept
        </button>
      </footer>
    </div>
  `;

  modal.querySelector('.btn-accept-risk')?.addEventListener('click', () => {
    localStorage.setItem('omni-risk-disclaimer-accepted', 'true');
    modal.remove();
  });

  document.body.appendChild(modal);
}

// ---- Application Mounting -------------------------------------------------

async function mountApp(initialSymbol?: string, initialTf?: string): Promise<void> {
  const app = document.getElementById('app') || document.body;
  if (!document.getElementById('chart')) {
    app.innerHTML = '<div id="chart" style="width:100%;height:100%;"></div>';
  }

  // Fetch CSRF session token and sync server-enforced safety state before mounting UI
  try {
    const session = await api.getSession();
    isKillSwitchActive = Boolean(session.killSwitchActive);
  } catch (err) {
    console.warn('[omni] Failed to fetch initial session token:', err);
  }

  const registry = BrokerRegistry.getInstance();
  await registry.restoreSavedConnection();
  const adapter = registry.getActiveAdapter();
  const activeAcc = registry.getActiveAccount();
  (window as any).omniBrokerRegistry = registry;

  const savedPrefs = loadPrefs();
  const sym = initialSymbol || savedPrefs.defaultSymbol || DEFAULT_SYMBOL;
  const tf = initialTf || DEFAULT_TIMEFRAME;

  registerAllThemes();
  const themePreset = getSavedThemePreset();

  const dataProvider = activeAcc ? adapter.createDataProvider(activeAcc) : adapter.createDataProvider(null as any);

  // Check if this is a first-time user (no saved workspace state in localStorage)
  const isFirstRun = !localStorage.getItem(PERSIST_KEY);

  // Initialize Vela Workspace with MANDATORY attribution and Pine engine enabled
  workspace = new VelaWorkspace('#chart', {
    layout: isFirstRun ? '4' : '1',
    symbol: sym,
    timeframe: tf,
    bars: DEFAULT_BARS,
    live: true,
    theme: themePreset || 'dark',
    watermark: true, // MANDATORY: Attribution watermark kept permanently visible
    providers: {
      default: () => dataProvider,
      [adapter.id]: () => dataProvider,
    },
    engines: {
      pine: () => {
        if (typeof (window as any).PineWorkerEngine === 'function') {
          return new (window as any).PineWorkerEngine();
        }
        return {
          language: 'pine',
          compile: async () => ({
            run: async () => ({ plots: [] }),
            destroy: () => {},
          }),
          execute: async () => ({ plots: [] }),
          destroy: () => {},
        };
      },
    },
    indicators: '/api/indicators',
    timeframes: [
      '50T', '100T', '250T', '500T', '1000T',
      '1S', '5S', '10S', '15S', '30S', '45S',
      '1', '2', '3', '5', '10', '12', '15', '30', '45',
      '60', '120', '180', '240', '360', '480', '720',
      'D', '2D', '3D', 'W', 'M', '3M', '12M',
      '5R', '10R', '20R'
    ],
    timeframeFavorites: ['100T', '500T', '1S', '15S', '1', '3', '5', '15', '60', '240', 'D'],
    sync: {
      viewport: false,
      crosshair: false,
      drawings: false,
      symbol: false,
      timeframe: false,
      style: false,
    },
    margins: {
      top: 10,
      bottom: 10,
      right: 12,
    },
    persist: PERSIST_KEY,
  });

  (window as any).omni = workspace;
  (window as any).vela = workspace;
  (window as any).omniWorkspace = workspace;
  (window as any).workspace = workspace;

  initSideMenuBar();
  initWorkspaceFeatures(workspace);

  // If new user (first visit), configure default 4-chart layout with the 4 distinct themes
  if (isFirstRun) {
    applyQuadThemePaletteLayout(workspace);
  }

  mountTopbarControls();
  checkRiskDisclaimer();
  initUpdateChecker(showToast);
}

function initWorkspaceFeatures(ws: VelaWorkspace): void {
  ws.sync.set('viewport', false);
  ws.sync.set('crosshair', false);
  ws.sync.set('style', false);
  updateWorkspaceColorSync(ws);

  watchlist.init();
  if (!favBarInstance) {
    favBarInstance = new FavoritesBarController(ws);
    favBarInstance.init();
  } else {
    favBarInstance.updateWorkspace(ws);
  }

  registerAllThemes();
  applyTheme(ws, getSavedThemeId());
  attachCellControls(ws);

  const configureCell = (cell: any) => {
    if (!cell || (cell as any)._configured) return;
    (cell as any)._configured = true;

    // Track crosshair price
    try {
      cell.chart.onCrosshairMove?.((e: any) => {
        if (e && typeof e.price === 'number') {
          cell._lastCrossPrice = e.price;
          (window as any)._lastCrosshairPrice = e.price;
        }
      });
    } catch {}

    // Auto-save listeners on chart changes (debounced to eliminate frame drops & drag lag)
    try {
      cell.chart?.renderer?.onConfigChanged?.(() => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('market:changed', () => {
        quickTrade.syncWithWorkspace(ws);
        chartPositionsOverlay.syncWithWorkspace(ws);
        debouncedAutoSaveWorkspace(ws);
      });
      cell.chart?.on?.('priceStyle:change', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('drawing:created', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('drawing:edited', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('drawing:removed', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('indicator:add', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('indicator:remove', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('indicator:change', () => debouncedAutoSaveWorkspace(ws));
      cell.chart?.on?.('theme:changed', () => debouncedAutoSaveWorkspace(ws));
    } catch {}

    wireCellAlerts(cell, (msg) => showToast(msg), ws);
    quickTrade.syncWithWorkspace(ws);
    chartPositionsOverlay.syncWithWorkspace(ws);
    if (ws.active?.id === cell.id || ws.cells().length === 1) {
      spreadVisualizer.attachToCell(cell);
      chartPositionsOverlay.attachToCell(cell);
    }
  };

  ws.cells().forEach(configureCell);
  quickTrade.syncWithWorkspace(ws);
  chartPositionsOverlay.syncWithWorkspace(ws);

  ws.on('cell:created', ({ id }) => {
    attachCellControls(ws);
    const cell = ws.cell(id);
    if (cell) configureCell(cell);
    quickTrade.syncWithWorkspace(ws);
    chartPositionsOverlay.syncWithWorkspace(ws);
    debouncedAutoSaveWorkspace(ws, 400);
  });

  ws.on('cell:active', ({ id }: any = {}) => {
    const cell = id ? ws.cell(id) : ws.active;
    if (cell) {
      quickTrade.syncWithWorkspace(ws);
      spreadVisualizer.attachToCell(cell);
      chartPositionsOverlay.attachToCell(cell);
      chartPositionsOverlay.syncWithWorkspace(ws);
    }
    debouncedAutoSaveWorkspace(ws, 600);
  });

  ws.on('layout:changed', () => {
    attachCellControls(ws);
    ws.cells().forEach(configureCell);
    watchlist.render();
    quickTrade.syncWithWorkspace(ws);
    chartPositionsOverlay.syncWithWorkspace(ws);
    if (ws.active) {
      spreadVisualizer.attachToCell(ws.active);
      chartPositionsOverlay.attachToCell(ws.active);
    }
    mountTopbarControls();
    debouncedAutoSaveWorkspace(ws, 400);
  });

  ws.on('cell:destroyed', () => {
    attachCellControls(ws);
    chartPositionsOverlay.syncWithWorkspace(ws);
    updateWorkspaceColorSync(ws);
    debouncedAutoSaveWorkspace(ws, 300);
  });

  ws.on('cell:maximized', () => {
    attachCellControls(ws);
  });

  // Global ESC key listener to exit full screen / maximized chart (TradingView ergonomics)
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Esc') {
      if ((ws as any).maximizedId != null) {
        (ws as any).maximizeCell(null);
        showToast('Restored multi-chart layout');
        e.preventDefault();
      }
    }
  });

  ws.on('state:changed', () => debouncedAutoSaveWorkspace(ws));
  window.addEventListener('beforeunload', () => autoSaveWorkspace(ws));
  window.addEventListener('pagehide', () => autoSaveWorkspace(ws));
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') autoSaveWorkspace(ws);
  });

  window.addEventListener('vela:price-tick', (e: any) => {
    const detail = e.detail;
    if (!detail?.price) return;
    if (workspace) {
      checkPriceAlerts(detail.symbol, Number(detail.price), (msg) => showToast(msg), workspace);
    }
    watchlist.updatePrice(detail.symbol, Number(detail.price));
  });

  updateTopbarAlertBadge();
  initAlertsWorkspaceWiring(ws);

  // Continuous real-time price tick synchronization loop (paused when tab is hidden)
  setInterval(() => {
    if (!workspace || document.visibilityState === 'hidden') return;
    const adapter = BrokerRegistry.getInstance().getActiveAdapter();
    workspace.cells().forEach((cell) => {
      const sym = cell.symbol;
      if (!sym) return;

      const chart = cell.chart;
      const renderer = (chart as any)?.rendererPort ?? (chart as any)?.orchestrator?.renderer ?? (chart as any)?.renderer;
      const readout = renderer?.dataWindowReadout?.() ?? chart?.dataWindowReadout?.();
      let curPrice = Number(readout?.ohlc?.close);
      if (!curPrice || isNaN(curPrice) || curPrice <= 0) {
        const bars = renderer?.bars ?? renderer?.scene?.bars ?? (chart as any)?.data?.bars;
        if (Array.isArray(bars) && bars.length > 0) {
          curPrice = Number(bars[bars.length - 1]?.close);
        }
      }
      if (!curPrice || isNaN(curPrice) || curPrice <= 0) {
        curPrice = Number((cell as any)._lastCrossPrice);
      }

      if (curPrice && !isNaN(curPrice) && curPrice > 0) {
        const spread = curPrice * 0.00015;
        const bid = curPrice - spread / 2;
        const ask = curPrice + spread / 2;

        // 1. Dispatch omni:price-tick
        window.dispatchEvent(
          new CustomEvent('omni:price-tick', {
            detail: { symbol: sym, price: curPrice, bid, ask },
          }),
        );

        // 2. Direct feed to active broker adapter
        if (typeof (adapter as any)?.updateLivePrice === 'function') {
          (adapter as any).updateLivePrice(sym, bid, ask);
        }

        // 3. Price alert checking
        checkPriceAlerts(sym, curPrice, (msg) => showToast(msg), workspace);
      }
    });
  }, 400);
}

// ---- Topbar Controls: Multi-Broker Chip, Kill Switch & Live Tick Counter ----

let tickCounterChip: HTMLElement | null = null;

function mountTickCounter(topbarRight: HTMLElement): void {
  if (!tickCounterChip) {
    tickCounterChip = document.createElement('div');
    tickCounterChip.id = 'omni-tick-counter';
    tickCounterChip.style.cssText = `
      display: none;
      align-items: center;
      gap: 5px;
      padding: 0 8px;
      height: 26px;
      line-height: 26px;
      border-radius: 4px;
      background: rgba(34, 211, 165, 0.12);
      border: 1px solid rgba(34, 211, 165, 0.3);
      color: #22d3a5;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      margin-right: 4px;
      user-select: none;
      transition: all 0.15s ease;
    `;
    tickCounterChip.innerHTML = `<span>⚡</span><span class="omni-tick-text">0 / 100 Ticks</span>`;

    window.addEventListener('omni:tick-progress', (e: any) => {
      const detail = e.detail;
      if (!detail || !tickCounterChip) return;
      const tf = (window as any).workspace?.active?.timeframe || '';
      if (tf.toUpperCase().endsWith('T')) {
        tickCounterChip.style.display = 'inline-flex';
        const txt = tickCounterChip.querySelector('.omni-tick-text');
        if (txt) txt.textContent = `${detail.current} / ${detail.target} Ticks`;
      } else {
        tickCounterChip.style.display = 'none';
      }
    });
  }
  if (tickCounterChip.parentElement !== topbarRight) {
    topbarRight.prepend(tickCounterChip);
  }
}

function mountTopbarControls(retries = 20): void {
  setTimeout(() => {
    const topbarRight = document.querySelector('.vela-topbar-right');
    if (!topbarRight) {
      if (retries > 0) mountTopbarControls(retries - 1);
      return;
    }

    // 1. Kill Switch Button
    if (!killSwitchBtn) {
      killSwitchBtn = document.createElement('button');
      killSwitchBtn.type = 'button';
      killSwitchBtn.className = 'omni-killswitch-btn';
      updateKillSwitchUI();

      killSwitchBtn.addEventListener('click', async () => {
        try {
          const next = !isKillSwitchActive;
          const res = await api.toggleKillSwitch(next);
          isKillSwitchActive = res.killSwitchActive;
          updateKillSwitchUI();
          showToast(isKillSwitchActive ? '🛑 Trading Kill Switch ACTIVATED' : '✅ Trading Kill Switch Deactivated');
        } catch (err: any) {
          showToast('Error toggling kill switch: ' + err.message);
        }
      });
    }

    // 2. Broker & Account Chip
    if (!brokerChip) {
      brokerChip = document.createElement('button');
      brokerChip.type = 'button';
      brokerChip.className = 'omni-broker-chip ct-chip';
      updateBrokerChipUI();

      brokerChip.addEventListener('click', () => {
        openBrokerModal((acc) => {
          updateBrokerChipUI();
          if (workspace && acc) {
            const registry = BrokerRegistry.getInstance();
            const adapter = registry.getActiveAdapter();
            const dp = adapter.createDataProvider(acc);
            (workspace as any).providers = {
              default: () => dp,
              [adapter.id]: () => dp,
            };
          }
        });
      });
    }

    if (killSwitchBtn.parentElement !== topbarRight) topbarRight.prepend(killSwitchBtn);
    if (brokerChip.parentElement !== topbarRight) topbarRight.prepend(brokerChip);
    mountTickCounter(topbarRight);

    spreadVisualizer.mountToTopbar();
  }, 120);
}

function updateKillSwitchUI(): void {
  if (!killSwitchBtn) return;
  killSwitchBtn.style.cssText = `
    all: unset;
    cursor: pointer;
    box-sizing: border-box;
    height: 26px;
    line-height: 26px;
    padding: 0 8px;
    border-radius: 4px;
    margin-right: 4px;
    background: ${isKillSwitchActive ? 'rgba(242, 54, 69, 0.12)' : 'rgba(255, 255, 255, 0.03)'};
    color: ${isKillSwitchActive ? '#fca5a5' : 'var(--vela-fg, #d1d4dc)'};
    border: 1px solid ${isKillSwitchActive ? 'rgba(242, 54, 69, 0.4)' : 'var(--vela-border, #2a2b30)'};
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    font-size: 11px;
    font-weight: 500;
    transition: all 0.15s ease;
    user-select: none;
    flex: none;
  `;
  killSwitchBtn.onmouseenter = () => {
    killSwitchBtn!.style.background = isKillSwitchActive ? 'rgba(242, 54, 69, 0.18)' : 'var(--vela-hover, rgba(255, 255, 255, 0.06))';
    killSwitchBtn!.style.borderColor = isKillSwitchActive ? 'rgba(242, 54, 69, 0.6)' : 'rgba(255, 255, 255, 0.16)';
  };
  killSwitchBtn.onmouseleave = () => {
    killSwitchBtn!.style.background = isKillSwitchActive ? 'rgba(242, 54, 69, 0.12)' : 'rgba(255, 255, 255, 0.03)';
    killSwitchBtn!.style.borderColor = isKillSwitchActive ? 'rgba(242, 54, 69, 0.4)' : 'var(--vela-border, #2a2b30)';
  };

  if (isKillSwitchActive) {
    killSwitchBtn.innerHTML = `
      <span style="width:6px; height:6px; border-radius:50%; background:#f23645; display:inline-block; flex:none;"></span>
      <span style="color:#f87171; font-weight:600;">Kill Switch Active</span>
    `;
    killSwitchBtn.title = 'Trading is HALTED by Kill Switch. Click to resume trading.';
  } else {
    killSwitchBtn.innerHTML = `
      <span style="width:6px; height:6px; border-radius:50%; background:#10b981; display:inline-block; flex:none;"></span>
      <span style="color:var(--vela-fg-muted, #868a96);">Trading</span>
      <span style="color:var(--vela-fg, #d1d4dc); font-weight:600;">Active</span>
    `;
    killSwitchBtn.title = 'Trading Guardrails Active. Click to trigger emergency Kill Switch.';
  }
}

function updateBrokerChipUI(): void {
  if (!brokerChip) return;
  const registry = BrokerRegistry.getInstance();
  const adapter = registry.getActiveAdapter();
  const account = registry.getActiveAccount();

  const env = account?.environment || 'paper';
  const envColor = env === 'live' ? '#ef4444' : env === 'demo' ? '#f59e0b' : '#38bdf8';

  const brokerName = adapter.name.split('(')[0].trim();
  const accNum = account ? `#${account.accountNumber}` : 'Demo';

  brokerChip.style.cssText = `
    all: unset;
    cursor: pointer;
    box-sizing: border-box;
    height: 26px;
    line-height: 26px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--vela-border, #2a2b30);
    font-size: 11px;
    color: var(--vela-fg, #d1d4dc);
    margin-right: 4px;
    white-space: nowrap;
    transition: all 0.15s ease;
    user-select: none;
    flex: none;
  `;
  brokerChip.onmouseenter = () => {
    brokerChip!.style.background = 'var(--vela-hover, rgba(255, 255, 255, 0.06))';
    brokerChip!.style.borderColor = 'rgba(255, 255, 255, 0.16)';
  };
  brokerChip.onmouseleave = () => {
    brokerChip!.style.background = 'rgba(255, 255, 255, 0.03)';
    brokerChip!.style.borderColor = 'var(--vela-border, #2a2b30)';
  };

  brokerChip.innerHTML = `
    <span class="ct-chip-dot" style="background:${envColor}; width:6px; height:6px; border-radius:50%; display:inline-block; flex:none;"></span>
    <span style="color:var(--vela-fg, #d1d4dc); font-weight:550;">${escapeHtml(brokerName)}</span>
    <span style="color:var(--vela-fg-muted, #868a96); font-weight:400;">${escapeHtml(accNum)}</span>
    <span class="ct-chip-env" style="background:rgba(255,255,255,0.06); color:var(--vela-fg-muted, #868a96); font-size:9.5px; font-weight:600; padding:1px 4px; border-radius:3px; letter-spacing:0.03em;">${env.toUpperCase()}</span>
  `;
}

function escapeHtml(t: string): string {
  return String(t ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

// ---- Standard Keyboard Shortcuts & Quick Timeframe Switcher --------------

const TIMEFRAMES_STEP = [
  '50T', '100T', '250T', '500T', '1000T',
  '1S', '5S', '10S', '15S', '30S', '45S',
  '1', '2', '3', '5', '10', '12', '15', '30', '45',
  '60', '120', '180', '240', '360', '480', '720',
  '1440', '2880', '4320', '10080', '43200', '129600', '518400',
  '5R', '10R', '20R'
];

function normalizeTf(tf: string): string {
  const upper = String(tf || '').trim().toUpperCase();
  if (upper.endsWith('T') || upper.endsWith('R') || upper.endsWith('V')) return upper;
  if (upper.endsWith('S')) return upper;
  const map: Record<string, string> = {
    '1m': '1', '2m': '2', '3m': '3', '4m': '4', '5m': '5', '10m': '10', '12m': '12',
    '15m': '15', '30m': '30', '45m': '45', '1h': '60', '2h': '120', '3h': '180', '4h': '240',
    '6h': '360', '8h': '480', '12h': '720',
    '1d': '1440', '1D': '1440', 'D': '1440',
    '2d': '2880', '2D': '2880', '3d': '4320', '3D': '4320',
    '1w': '10080', '1W': '10080', 'W': '10080',
    '1M': '43200', '1mo': '43200', 'M': '43200',
    '3M': '129600', '3mo': '129600',
    '12M': '518400', '1y': '518400', '1Y': '518400', 'Y': '518400',
  };
  return map[tf] || map[upper] || tf;
}

function formatTfDisplay(tf: string): string {
  const upper = String(tf || '').trim().toUpperCase();
  if (upper.endsWith('T') || upper.endsWith('R') || upper.endsWith('V')) return upper;
  if (upper.endsWith('S')) return upper.toLowerCase();
  const n = parseInt(tf, 10);
  if (isNaN(n)) return tf;
  if (n < 60) return `${n}m`;
  if (n % 43200 === 0) return `${n / 43200}M`;
  if (n % 10080 === 0) return `${n / 10080}W`;
  if (n % 1440 === 0) return `${n / 1440}D`;
  if (n % 60 === 0) return `${n / 60}h`;
  return `${n}m`;
}

function showQuickTimeframeSwitcher(initialChar: string): void {
  const existing = document.getElementById('tv-quick-tf-modal');
  existing?.remove();

  const modal = document.createElement('div');
  modal.id = 'tv-quick-tf-modal';
  modal.className = 'tv-quick-tf-modal';
  modal.innerHTML = `
    <div class="tv-quick-tf-title">Change Interval</div>
    <input type="text" class="tv-quick-tf-input" value="${initialChar}" maxlength="6" autofocus />
    <div class="tv-quick-tf-hint">Press Enter to change interval (1, 5, 15, 60, 240, D, W, M)</div>
  `;

  document.body.appendChild(modal);

  const input = modal.querySelector('.tv-quick-tf-input') as HTMLInputElement;
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);

  const close = () => modal.remove();

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      close();
    } else if (e.key === 'Enter') {
      const val = input.value.trim().toUpperCase();
      if (!val) {
        close();
        return;
      }
      const tf = normalizeTf(val);
      if (workspace && workspace.active) {
        try {
          workspace.active.setTimeframe(tf);
          showToast(`Interval changed to ${formatTfDisplay(tf)}`);
        } catch (err) {
          console.error('[omni] Failed to set interval', err);
        }
      }
      close();
    }
  });

  const onDocClick = (e: MouseEvent) => {
    if (!modal.contains(e.target as Node)) {
      close();
      document.removeEventListener('pointerdown', onDocClick);
    }
  };
  setTimeout(() => {
    document.addEventListener('pointerdown', onDocClick);
  }, 50);
}

document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  const isInput =
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable);
  if (isInput) return;

  // Alt+A -> Add alert at cursor / price
  if (event.altKey && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    const activeCell = workspace?.active;
    const activeChart = activeCell?.chart;
    if (activeChart && activeCell) {
      const price =
        (activeCell as any)?._lastCrossPrice ??
        (window as any)._lastCrosshairPrice ??
        activeChart.getVisibleRange()?.to;
      if (price && !isNaN(price)) {
        const symbol = activeCell.symbol || DEFAULT_SYMBOL;
        const drawing = createOmniAlertDrawing(activeChart, symbol, price);
        addAlert(symbol, price, price, drawing?.id, activeCell.id);
        playOmniAlertSound();
        showToast(`⏰ Alert set on ${symbol} at ${price.toFixed(5)} (Alt+A)`);
      }
    }
    return;
  }

  // Alt+H -> Add horizontal line at cursor / price
  if (event.altKey && event.key.toLowerCase() === 'h') {
    event.preventDefault();
    const activeCell = workspace?.active;
    const activeChart = activeCell?.chart;
    if (activeChart && activeCell) {
      const price =
        (activeCell as any)?._lastCrossPrice ??
        (window as any)._lastCrosshairPrice ??
        activeChart.getVisibleRange()?.to;
      if (price && !isNaN(price)) {
        activeChart.drawings.add('hline', {
          anchors: [{ time: Date.now(), price }],
          style: { lineColor: '#ffffff', lineWidth: 1, lineStyle: 'solid' },
        });
        showToast(`― Horizontal line at ${price.toFixed(5)} (Alt+H)`);
      }
    }
    return;
  }

  // Alt+R -> Reset chart view
  if (event.altKey && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    if (workspace && workspace.active) {
      applyCleanView(workspace, 'active');
      showToast('Chart view reset (Alt+R)');
    }
    return;
  }

  // ArrowUp / ArrowDown timeframe stepping (only when not interacting with open menus/modals)
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const isMenuOrModalOpen = !!document.querySelector(
      '[role="menu"], [data-scope="menu"], [data-part="content"], [data-part="positioner"], .vela-dropdown-menu, .vela-widget-tf-menu, .vela-popover, .omni-modal, .ct-modal, .ct-overlay, dialog[open], #tv-quick-tf-modal, #omni-broker-modal, #omni-about-modal, #omni-update-modal, #omni-custom-tf-modal'
    );
    if (isMenuOrModalOpen) {
      return;
    }

    if (workspace && workspace.active) {
      const current = normalizeTf(workspace.active.timeframe || DEFAULT_TIMEFRAME);
      let idx = TIMEFRAMES_STEP.indexOf(current);
      if (idx === -1) {
        const curNum = parseInt(current, 10) || 240;
        idx = TIMEFRAMES_STEP.findIndex((t) => parseInt(t, 10) >= curNum);
        if (idx === -1) idx = 9;
      }

      if (event.key === 'ArrowUp' && idx < TIMEFRAMES_STEP.length - 1) {
        event.preventDefault();
        const next = TIMEFRAMES_STEP[idx + 1];
        workspace.active.setTimeframe(next);
        showToast(`Timeframe: ${formatTfDisplay(next)}`);
      } else if (event.key === 'ArrowDown' && idx > 0) {
        event.preventDefault();
        const prev = TIMEFRAMES_STEP[idx - 1];
        workspace.active.setTimeframe(prev);
        showToast(`Timeframe: ${formatTfDisplay(prev)}`);
      }
    }
    return;
  }

  // Direct numeric / letter timeframe switcher (TradingView style)
  if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
    const isMenuOrModalOpen = !!document.querySelector(
      '[role="menu"], [data-scope="menu"], [data-part="content"], [data-part="positioner"], .vela-dropdown-menu, .vela-widget-tf-menu, .vela-popover, .omni-modal, .ct-modal, .ct-overlay, dialog[open], #tv-quick-tf-modal, #omni-broker-modal, #omni-about-modal, #omni-update-modal, #omni-custom-tf-modal'
    );
    if (!isMenuOrModalOpen) {
      if (
        (event.key >= '0' && event.key <= '9') ||
        ['d', 'w', 'm'].includes(event.key.toLowerCase())
      ) {
        event.preventDefault();
        showQuickTimeframeSwitcher(event.key);
        return;
      }
    }
  }
});

// Start application
void mountApp();
