import type { VelaWorkspace } from '@luxalgo/vela/workspace';
import { registerLayout } from '@luxalgo/vela/workspace';
import {
  getCellColorGroup,
  setCellColorGroupDirect,
  removeCellFromColorLink,
  updateWorkspaceColorSync,
  syncExistingDrawings,
} from './colorLink';
import {
  applyTheme,
  getSavedThemeId,
  getAllThemes,
  BUILTIN_THEMES,
} from './theme';

// Register custom layouts so Vela natively handles 1, 2, 3, 4, 5, 6, 7, 8 charts
try {
  registerLayout({
    id: '3h',
    label: '3 side by side' as any,
    cols: [1, 1, 1],
    rows: [1],
    cells: Array.from({ length: 3 }, (_, i) => ({ id: `c${i + 1}` })),
  });
  registerLayout({
    id: '5',
    label: '5 grid' as any,
    cols: [1, 1, 1, 1, 1, 1],
    rows: [1, 1],
    cells: [
      { id: 'c1', area: '1 / 1 / 2 / 3' },
      { id: 'c2', area: '1 / 3 / 2 / 5' },
      { id: 'c3', area: '1 / 5 / 2 / 7' },
      { id: 'c4', area: '2 / 1 / 3 / 4' },
      { id: 'c5', area: '2 / 4 / 3 / 7' },
    ],
  });
  registerLayout({
    id: '6',
    label: '6 grid' as any,
    cols: [1, 1, 1],
    rows: [1, 1],
    cells: Array.from({ length: 6 }, (_, i) => ({ id: `c${i + 1}` })),
  });
  registerLayout({
    id: '7',
    label: '7 grid' as any,
    cols: Array(12).fill(1),
    rows: [1, 1],
    cells: [
      { id: 'c1', area: '1 / 1 / 2 / 4' },
      { id: 'c2', area: '1 / 4 / 2 / 7' },
      { id: 'c3', area: '1 / 7 / 2 / 10' },
      { id: 'c4', area: '1 / 10 / 2 / 13' },
      { id: 'c5', area: '2 / 1 / 3 / 5' },
      { id: 'c6', area: '2 / 5 / 3 / 9' },
      { id: 'c7', area: '2 / 9 / 3 / 13' },
    ],
  });
} catch (e) {
  console.warn('[vela] layout registration:', e);
}

const LAYOUTS_STORAGE_KEY = 'vela-saved-layouts';

export interface SavedLayoutEntry {
  name: string;
  type?: 'chart-style' | 'workspace-layout';
  createdAt: number;
  cellCount: number;
  state: any;
  activeChartState?: any;
}

export function getSavedLayouts(): SavedLayoutEntry[] {
  try {
    const raw = localStorage.getItem(LAYOUTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLayout(
  name: string,
  workspace: VelaWorkspace,
  type: 'chart-style' | 'workspace-layout' = 'workspace-layout',
): void {
  const layouts = getSavedLayouts().filter((l) => l.name !== name);
  const state = workspace.getState();
  const cellCount = workspace.cells().length;
  const activeCell = workspace.active;
  const activeChartState = activeCell ? (activeCell as any).dehydrate() : null;

  layouts.unshift({
    name,
    type,
    createdAt: Date.now(),
    cellCount,
    state,
    activeChartState,
  });
  localStorage.setItem(LAYOUTS_STORAGE_KEY, JSON.stringify(layouts));
}

export function deleteLayout(name: string): void {
  const layouts = getSavedLayouts().filter((l) => l.name !== name);
  localStorage.setItem(LAYOUTS_STORAGE_KEY, JSON.stringify(layouts));
}

export function loadLayout(
  name: string,
  workspace: VelaWorkspace,
  preserveSymbols: boolean = true,
): boolean {
  const layouts = getSavedLayouts();
  const found = layouts.find((l) => l.name === name);
  if (!found) return false;

  try {
    const currentActiveId = workspace.active?.id;

    // If it's a chart-style template, apply it directly to the active chart
    if (found.type === 'chart-style' && found.activeChartState && workspace.active) {
      const { symbol, timeframe, ...rest } = found.activeChartState;
      (workspace.active as any)?.rehydrate?.(rest);
      if (rest.rendererConfig?.grid) {
        workspace.active.chart.renderer.applyConfig({ grid: rest.rendererConfig.grid });
      }
      return true;
    }

    const stateToApply = JSON.parse(JSON.stringify(found.state));

    // Never force focus to switch away
    if (currentActiveId && stateToApply.charts?.some((c: any) => c.id === currentActiveId)) {
      stateToApply.activeCellId = currentActiveId;
    }

    // Preserve each chart's existing symbol and timeframe
    if (preserveSymbols) {
      const currentCells = workspace.cells();
      const currentMap = new Map<number, { symbol?: string; timeframe?: string }>();
      currentCells.forEach((c, idx) => {
        currentMap.set(idx, { symbol: c.symbol, timeframe: c.timeframe });
      });

      if (stateToApply.charts && Array.isArray(stateToApply.charts)) {
        stateToApply.charts.forEach((chartState: any, idx: number) => {
          const cur = currentMap.get(idx);
          if (cur && cur.symbol) {
            chartState.symbol = cur.symbol;
            if (cur.timeframe) chartState.timeframe = cur.timeframe;
          }
        });
      }
    }

    workspace.applyState(stateToApply);

    if (currentActiveId && workspace.cell(currentActiveId)) {
      workspace.setActiveCell(currentActiveId);
    }

    try {
      (workspace as any).persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}

    return true;
  } catch (err) {
    console.error('[vela] Failed to load layout', err);
    return false;
  }
}

/**
 * Apply Clean View (No Grids, No Indicators, Clean Canvas) to chart(s).
 * Preserves the symbol and timeframe completely.
 */
export function applyCleanView(workspace: VelaWorkspace, target: 'active' | 'all' = 'active'): void {
  const targetCells = target === 'all' ? workspace.cells() : workspace.active ? [workspace.active] : [];

  targetCells.forEach((cell) => {
    try {
      const chart = cell.chart;
      // 1. Remove all drawings
      if (chart?.drawings) {
        const allDrawings = chart.drawings.all();
        if (allDrawings.length > 0) {
          chart.drawings.removeMany(allDrawings.map((d: any) => d.id));
        }
      }

      // 2. Clear all indicators
      (cell as any)?.rehydrate?.({
        indicators: { present: [], instanceEntries: [] },
      });

      // 3. Turn off gridlines in both renderer features and canvas config
      chart?.renderer?.set('gridlines', false);
      chart?.renderer?.applyConfig({
        grid: {
          vertLines: { visible: false },
          horzLines: { visible: false },
        },
      });

      // 4. Ensure Vela attribution mark stays permanently enabled
      chart?.renderer?.set('attribution', true);
    } catch (err) {
      console.error('[vela] Failed to apply clean view to cell', err);
    }
  });

  try {
    (workspace as any).persistNow?.();
    if (typeof (window as any).__velaAutoSave === 'function') {
      (window as any).__velaAutoSave();
    }
  } catch {}
}

/**
 * Toggle gridlines on the active chart.
 */
export function toggleGridlines(workspace: VelaWorkspace): boolean {
  const active = workspace.active;
  if (!active?.chart?.renderer) return false;
  try {
    const current = Boolean(active.chart.renderer.get('gridlines'));
    const next = !current;
    active.chart.renderer.set('gridlines', next);
    active.chart.renderer.applyConfig({
      grid: {
        vertLines: { visible: next },
        horzLines: { visible: next },
      },
    });
    try {
      (workspace as any).persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}
    return next;
  } catch {
    return false;
  }
}

/**
 * Pick a complementary timeframe for multi-timeframe analysis on the same pair.
 */
export function getComplimentaryTimeframe(currentTf: string): string {
  const norm = String(currentTf || '60').trim();
  switch (norm) {
    case '1':
      return '5';
    case '3':
      return '15';
    case '5':
      return '15';
    case '15':
      return '60';
    case '30':
      return '5';
    case '60':
      return '15';
    case '120':
    case '240':
      return '60';
    case '720':
    case '1440':
    case 'D':
      return '60';
    case 'W':
    case 'M':
      return '1440';
    default:
      return '15';
  }
}

/**
 * Add / Duplicate an individual chart cell into the layout with automatic grid readjustment.
 * Duplicates the active chart's exact theme, custom candle/canvas colors, price style,
 * and all active indicators, assigns a complementary timeframe for multi-timeframe view,
 * and links drawings and symbol sync via the color link group.
 */
export function addChartCell(
  workspace: VelaWorkspace,
  sourceCellId?: string,
  onToast?: (msg: string) => void,
): string | null {
  const ws = workspace as any;
  const currentCells = workspace.cells();
  const currentCount = currentCells.length;

  if (currentCount >= 8) {
    if (onToast) onToast('Maximum of 8 charts reached');
    return null;
  }

  try {
    // 1. Next layout progression (strictly 1 to 8 charts)
    let targetLayout = '2h';
    if (currentCount === 1) targetLayout = '2h';
    else if (currentCount === 2) targetLayout = '3h';
    else if (currentCount === 3) targetLayout = '4';
    else if (currentCount === 4) targetLayout = '5';
    else if (currentCount === 5) targetLayout = '6';
    else if (currentCount === 6) targetLayout = '7';
    else if (currentCount === 7) targetLayout = '8';
    else targetLayout = '8';

    // 2. Identify source cell
    const sourceCell =
      (sourceCellId ? ws.cell(sourceCellId) : null) || workspace.active || currentCells[0];
    const sourceSymbol = sourceCell?.symbol || 'BTCUSDT';
    const sourceTf = sourceCell?.timeframe || '240';

    // 3. Find unique new cell ID
    const usedIds = new Set([
      ...(ws.order || []),
      ...ws.cellsById.keys(),
      ...ws.pool.keys(),
    ]);
    let nextId = `c${currentCount + 1}`;
    let counter = currentCount + 1;
    while (usedIds.has(nextId)) {
      counter++;
      nextId = `c${counter}`;
    }

    // 4. Capture source chart's full state (theme, config, style, indicators)
    const activeState = (sourceCell as any)?.dehydrate?.();
    const sourceConfig = sourceCell?.chart?.renderer?.getConfig?.();
    const sourcePriceStyle = (sourceCell as any)?.priceStyle || sourceCell?.chart?.priceStyle || activeState?.priceStyle || 'candles';
    const sourceGridlines = sourceCell?.chart?.renderer?.get?.('gridlines');

    const seedIndicators = activeState?.indicators
      ? JSON.parse(JSON.stringify(activeState.indicators))
      : { natives: [], manifest: [] };

    // If no Pine engine is present, filter out pine indicators to avoid unhandled engine errors
    if (seedIndicators && Array.isArray(seedIndicators.manifest)) {
      if (typeof (window as any).PineWorkerEngine !== 'function') {
        seedIndicators.manifest = seedIndicators.manifest.filter(
          (m: any) => m.language !== 'pine' && !String(m.name || '').endsWith('.pine')
        );
      }
    }

    const sourceBars = Number((sourceCell as any)?.bars) || Number((sourceCell as any)?.state?.bars) || 1000;
    const newTf = getComplimentaryTimeframe(sourceTf);
    const seed = {
      symbol: sourceSymbol,
      timeframe: newTf,
      bars: Math.max(1000, sourceBars),
      chartStyle: sourcePriceStyle,
      priceStyle: sourcePriceStyle,
      rendererConfig: sourceConfig ?? activeState?.rendererConfig,
      indicators: seedIndicators,
    };
    ws.pool.set(nextId, seed);

    // 5. Add to ws.order
    if (!ws.order.includes(nextId)) {
      ws.order.push(nextId);
    }

    // 6. Inherit or assign color link group
    let sourceGroup = getCellColorGroup(sourceCell?.id);
    if (!sourceGroup || sourceGroup === 'none') {
      sourceGroup = 'blue';
      setCellColorGroupDirect(sourceCell.id, 'blue');
    }
    setCellColorGroupDirect(nextId, sourceGroup);

    // 7. Update workspace sync for color groups
    updateWorkspaceColorSync(workspace);

    // 8. Apply layout
    ws.setLayout(targetLayout);

    // 9. Get the newly mounted cell and fully duplicate source chart's theme, colors, and indicators
    const newCell = ws.cell(nextId);
    if (newCell) {
      ws.setActiveCell(nextId);

      // A. Duplicate active theme to workspace and the new chart
      const currentThemeId = getSavedThemeId();
      applyTheme(workspace, currentThemeId);
      const allThemes = getAllThemes();
      const currentThemePreset = allThemes.find((t) => t.id === currentThemeId) || BUILTIN_THEMES[0];
      if (newCell.chart?.setTheme) {
        newCell.chart.setTheme(currentThemePreset);
      }

      // B. Transfer exact renderer configuration (custom candle up/down colors, wicks, borders, grid)
      if (sourceConfig && newCell.chart?.renderer?.applyConfig) {
        newCell.chart.renderer.applyConfig(sourceConfig);
      }
      if (typeof sourceGridlines === 'boolean' && newCell.chart?.renderer?.set) {
        newCell.chart.renderer.set('gridlines', sourceGridlines);
      }

      // C. Transfer price style (e.g. candles, bars, area, heikinashi, footprint)
      if (sourcePriceStyle && newCell.chart?.setPriceStyle) {
        newCell.chart.setPriceStyle(sourcePriceStyle);
      }

      // D. Duplicate external / custom indicators from source chart onto new cell
      if (sourceCell?.chart && newCell.chart) {
        const sourceInds = sourceCell.chart.indicators?.() || [];
        const orch = (sourceCell.chart as any).orchestrator;

        for (const h of sourceInds) {
          // If already hydrated from seed (e.g. native indicators or same ID), skip
          if (newCell.chart.indicators().some((x: any) => x.id === h.id || (h.nativeType && x.nativeType === h.nativeType))) {
            continue;
          }
          const rec = orch?.registry?.get?.(h.id);
          if (rec) {
            try {
              if (rec.native?.type) {
                newCell.chart.addNativeIndicator(rec.native.type, {
                  inputs: { ...(rec.inputValues ?? {}) },
                  props: { ...(rec.propValues ?? {}) },
                });
              } else if (rec.source) {
                // If this is a Pine script and Pine engine is not installed, skip cloning to avoid error toast
                if (rec.options?.language === 'pine' && !(window as any).PineWorkerEngine) {
                  continue;
                }
                newCell.chart.addIndicator(rec.source, {
                  ...(rec.options ?? {}),
                  inputs: { ...(rec.inputValues ?? {}) },
                  props: { ...(rec.propValues ?? {}) },
                });
              }
            } catch (err) {
              console.warn('[vela] Could not clone indicator to new cell:', err);
            }
          }
        }
      }

      // E. Transfer drawings from source cell
      if (sourceCell) {
        syncExistingDrawings(ws, sourceCell, newCell);
      }

      // F. Transfer visible range
      const sourceRange = sourceCell?.chart?.getVisibleRange?.();
      if (sourceRange && newCell.chart?.setVisibleRange) {
        try {
          newCell.chart.setVisibleRange(sourceRange);
        } catch {}
      }
    }

    // 10. Readjust and refresh
    ws.syncCellPresentation?.();
    ws.refreshCellControls?.();
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 50);

    try {
      ws.persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}

    if (onToast) {
      onToast(`Duplicated ${sourceSymbol} (${sourceTf}) with all settings`);
    }

    return nextId;
  } catch (err) {
    console.error('[vela] Failed to duplicate chart cell:', err);
    return null;
  }
}

/**
 * Duplicate an indicator on a chart cell (by ID, or the active/topmost indicator).
 */
export function duplicateIndicator(
  workspace: VelaWorkspace,
  indicatorId?: string,
  onToast?: (msg: string) => void,
): boolean {
  const ws = workspace as any;
  const cells = workspace.cells();
  let foundCell: any = null;
  let foundHandle: any = null;

  // 1. Find which cell contains the indicator
  if (indicatorId) {
    if (workspace.active) {
      foundHandle = workspace.active.chart?.indicators?.().find((h: any) => h.id === indicatorId);
      if (foundHandle) foundCell = workspace.active;
    }
    if (!foundCell) {
      for (const cell of cells) {
        foundHandle = cell.chart?.indicators?.().find((h: any) => h.id === indicatorId);
        if (foundHandle) {
          foundCell = cell;
          break;
        }
      }
    }
  } else {
    foundCell = workspace.active || cells[0];
    const inds = foundCell?.chart?.indicators?.() || [];
    if (inds.length > 0) {
      foundHandle = inds[inds.length - 1];
    }
  }

  if (!foundCell || !foundCell.chart || !foundHandle) {
    if (onToast) onToast('No indicator to duplicate');
    return false;
  }

  const orch = (foundCell.chart as any).orchestrator;
  const record = orch?.registry?.get?.(foundHandle.id);
  const title = record?.title || foundHandle?.title || 'Indicator';

  try {
    if (record?.native?.type) {
      foundCell.chart.addNativeIndicator(record.native.type, {
        inputs: { ...(record.inputValues ?? {}) },
        props: { ...(record.propValues ?? {}) },
      });
    } else if (record?.source) {
      if ((record.options?.language === 'pine' || foundHandle?.language === 'pine') && !(window as any).PineWorkerEngine) {
        if (onToast) onToast('Install optional Pine add-on to run Pine indicators');
        return false;
      }
      foundCell.chart.addIndicator(record.source, {
        ...(record.options ?? {}),
        inputs: { ...(record.inputValues ?? {}) },
        props: { ...(record.propValues ?? {}) },
      });
    } else {
      return false;
    }

    if (onToast) onToast(`Duplicated ${title}`);

    // Auto-save state
    try {
      ws.persistNow?.();
    } catch {}

    return true;
  } catch (err) {
    console.error('[vela] Failed to duplicate indicator:', err);
    return false;
  }
}

/**
 * Remove an individual cell from a multi-chart layout and cleanly rebalance remaining cells
 * without resetting any chart's symbol, indicators, timeframe, or drawings.
 */
export function closeCell(
  workspace: VelaWorkspace,
  cellId: string,
  onToast?: (msg: string) => void,
): void {
  const ws = workspace as any;
  const cells = workspace.cells();
  if (cells.length <= 1) {
    if (onToast) onToast('Cannot close the only open chart');
    return;
  }

  try {
    const targetCell = ws.cellsById?.get(cellId) || cells.find((c: any) => c.id === cellId);
    const resolvedId = targetCell?.id || cellId;
    const targetSymbol = targetCell?.symbol || 'Chart';

    // 1. Remove from color links
    removeCellFromColorLink(resolvedId);

    // 2. Identify surviving cells
    let remainingIds = (ws.order || []).filter((id: string) => id !== resolvedId);
    if (remainingIds.length === 0) {
      remainingIds = cells.filter((c: any) => c.id !== resolvedId).map((c: any) => c.id);
    }

    // 3. If target cell was active, switch active to a surviving chart first
    if (ws.activeId === resolvedId && remainingIds.length > 0) {
      ws.setActiveCell(remainingIds[0]);
    }

    // 4. Update order to exclude target
    ws.order = remainingIds;

    // 5. Cleanly destroy target cell
    if (targetCell) {
      try {
        targetCell.destroy();
      } catch {}
      ws.cellsById?.delete(resolvedId);
      ws.pool?.delete(resolvedId);
      ws.events?.emit?.('cell:destroyed', { id: resolvedId });
    }

    // 6. Calculate new layout for surviving count (strictly 1 to 7)
    const survivingCount = Math.min(7, Math.max(1, remainingIds.length));
    let targetLayout = '1';
    if (survivingCount <= 1) targetLayout = '1';
    else if (survivingCount === 2) targetLayout = '2h';
    else if (survivingCount === 3) targetLayout = '3h';
    else if (survivingCount === 4) targetLayout = '4';
    else if (survivingCount === 5) targetLayout = '5';
    else if (survivingCount === 6) targetLayout = '6';
    else if (survivingCount === 7) targetLayout = '7';

    // 7. Apply layout
    ws.setLayout(targetLayout);

    // 8. Ensure active cell points to a surviving chart
    const survivingCells = ws.cells();
    if (survivingCells.length > 0) {
      const activeAlive = ws.activeId && ws.cellsById.has(ws.activeId);
      if (!activeAlive) {
        ws.setActiveCell(survivingCells[0].id);
      } else {
        ws.projectActiveCell?.();
      }
    }

    // 9. Update workspace sync
    updateWorkspaceColorSync(workspace);

    // 10. Readjust and refresh
    ws.syncCellPresentation?.();
    ws.refreshCellControls?.();
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 50);

    try {
      ws.persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}

    if (onToast) {
      onToast(`Closed ${targetSymbol} — Remaining charts active`);
    }
  } catch (err) {
    console.error('[vela] Failed to close cell cleanly:', err);
  }
}

/**
 * Apply the 4-Chart Quad Layout with 4 distinct theme colors (2 Light, 2 Dark):
 * Cell 0 (Top-Left): Slate Light (Slate Blue / Charcoal on Light Gray, 4h, Blue link group)
 * Cell 1 (Top-Right): Purple Light (Vivid Violet / Dark Graphite on Light Gray, 15m, Blue link group)
 * Cell 2 (Bottom-Left): Crimson Dark (Crimson / Deep Wine on Obsidian Black, 5m, Blue link group)
 * Cell 3 (Bottom-Right): Amber Dark (Warm Amber / Bronze on Obsidian Black, 1D, Blue link group)
 */
export function applyQuadThemePaletteLayout(
  workspace: VelaWorkspace,
  onNotify?: (msg: string) => void,
): boolean {
  try {
    const ws = workspace as any;
    const activeSymbol = workspace.active?.symbol || 'BTCUSDT';

    // 1. Set 4-grid layout
    ws.setLayout('4');

    // 2. Fetch cells
    const cells = workspace.cells();

    // The 4 distinct themes: 2 light themes and 2 dark themes
    const themes = [
      BUILTIN_THEMES.find((t) => t.id === 'slate-light') || BUILTIN_THEMES[0],
      BUILTIN_THEMES.find((t) => t.id === 'purple-light') || BUILTIN_THEMES[1],
      BUILTIN_THEMES.find((t) => t.id === 'crimson-dark') || BUILTIN_THEMES[2],
      BUILTIN_THEMES.find((t) => t.id === 'amber-dark') || BUILTIN_THEMES[3],
    ];

    // Timeframes matching the quad chart setup (4h, 15m, 5m, D)
    const timeframes = ['240', '15', '5', 'D'];

    // Temporarily disable workspace theme cascade so each chart cell holds its distinct theme
    ws.disableThemeCascade = true;

    // Link all 4 cells to Blue group for unified symbol switching and apply individual themes & configs
    cells.forEach((cell, idx) => {
      setCellColorGroupDirect(cell.id, 'blue');
      try {
        cell.setSymbol(activeSymbol);
      } catch {}

      if (timeframes[idx]) {
        try {
          cell.setTimeframe(timeframes[idx]);
        } catch {}
      }

      try {
        cell.chart?.setPriceStyle?.('candles');
      } catch {}

      const theme = themes[idx];
      if (theme && cell.chart?.setTheme) {
        try {
          cell.chart.setTheme(theme);
        } catch {}

        if (cell.chart?.renderer?.applyConfig) {
          try {
            cell.chart.renderer.applyConfig({
              layout: {
                background: theme.background,
                textColor: theme.textColor,
                fontFamily: theme.fontFamily,
              },
              candles: {
                upColor: theme.upColor,
                downColor: theme.downColor,
                borderUpColor: theme.upColor,
                borderDownColor: theme.downColor,
                wickUpColor: theme.upColor,
                wickDownColor: theme.downColor,
              },
              bars: {
                upColor: theme.upColor,
                downColor: theme.downColor,
              },
              line: {
                color: theme.upColor,
              },
              grid: {
                vertLines: { color: theme.gridColor },
                horzLines: { color: theme.gridColor },
              },
              priceScale: {
                borderColor: theme.borderColor,
              },
            });
          } catch {}
        }
      }
    });

    updateWorkspaceColorSync(workspace);

    ws.syncCellPresentation?.();
    ws.refreshCellControls?.();
    window.dispatchEvent(new Event('resize'));

    try {
      ws.persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}

    if (onNotify) {
      onNotify('Loaded Quad Layout (2 Light Themes, 2 Dark Themes)');
    }
    return true;
  } catch (err) {
    console.error('[omni] Failed to apply Quad Theme Palette layout', err);
    return false;
  }
}

/**
 * Apply the 4-Chart Order Flow Quad Layout:
 * Cell 0 (Top-Left): Normal Candlestick Chart (15m, Blue color group)
 * Cell 1 (Top-Right): Liquidity Heatmap Chart (5m, Blue color group)
 * Cell 2 (Bottom-Left): Footprint Chart with Bar Statistics (5m, Blue color group)
 * Cell 3 (Bottom-Right): Tick Chart (1000T, Blue color group)
 */
export function applyOrderFlowQuadLayout(
  workspace: VelaWorkspace,
  onNotify?: (msg: string) => void,
): boolean {
  try {
    const ws = workspace as any;
    const activeSymbol = workspace.active?.symbol || 'BTCUSDT';

    // 1. Set 4-grid layout
    ws.setLayout('4');

    // 2. Fetch cells
    const cells = workspace.cells();

    // Link all 4 cells to Blue group for unified symbol switching
    cells.forEach((cell) => {
      setCellColorGroupDirect(cell.id, 'blue');
      try {
        cell.setSymbol(activeSymbol);
      } catch {}
    });

    // 3. Configure cell roles:
    // Cell 0: Normal Candlestick Chart (15m)
    if (cells[0]) {
      try {
        cells[0].setTimeframe('15');
        cells[0].chart?.setPriceStyle?.('candles');
      } catch {}
    }

    // Cell 1: Liquidity Heatmap Chart (5m)
    if (cells[1]) {
      try {
        cells[1].setTimeframe('5');
        cells[1].chart?.setPriceStyle?.('candles');
      } catch {}
    }

    // Cell 2: Footprint Chart (5m)
    if (cells[2]) {
      try {
        cells[2].setTimeframe('5');
        cells[2].chart?.setPriceStyle?.('footprint');
      } catch {}
    }

    // Cell 3: Tick Chart (1000T)
    if (cells[3]) {
      try {
        cells[3].setTimeframe('1000T');
        cells[3].chart?.setPriceStyle?.('candles');
      } catch {}
    }

    updateWorkspaceColorSync(workspace);

    ws.syncCellPresentation?.();
    ws.refreshCellControls?.();
    window.dispatchEvent(new Event('resize'));

    try {
      ws.persistNow?.();
      if (typeof (window as any).__velaAutoSave === 'function') {
        (window as any).__velaAutoSave();
      }
    } catch {}

    if (onNotify) {
      onNotify('Loaded Order Flow Quad Layout (Candles, Heatmap, Footprint, Tick)');
    }
    return true;
  } catch (err) {
    console.error('[omni] Failed to apply Order Flow Quad layout', err);
    return false;
  }
}

