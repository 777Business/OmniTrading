/**
 * OmniTrading - Left Side Menu Bar Integration
 *
 * Relocates action features from the overcrowded top navigation bar to the
 * left-hand side toolbar rail, rendering them as clean native icons that
 * perfectly match Vela's theme, colors, sizing, fonts, and hover ergonomics.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

import type { VelaWorkspace } from '@luxalgo/vela/workspace';

export interface SideMenuAction {
  id: string;
  title: string;
  iconSvg: string;
  run: () => void;
  isActive?: () => boolean;
}

export class SideMenuBar {
  private actions: SideMenuAction[] = [];
  private attachedContainer: HTMLElement | null = null;
  private observer: MutationObserver | null = null;
  private checkRaf: number | null = null;
  private panelListener: () => void;

  constructor(
    _getWorkspace: () => VelaWorkspace | null,
    _onToast: (msg: string) => void,
    actions: SideMenuAction[]
  ) {
    this.actions = actions;
    this.panelListener = () => this.updateActiveStates();

    if (typeof window !== 'undefined') {
      window.addEventListener('omni:panel-state-changed', this.panelListener);
    }
    this.initObserver();
  }

  private scheduleMountCheck(): void {
    if (this.checkRaf !== null) return;
    this.checkRaf = requestAnimationFrame(() => {
      this.checkRaf = null;
      const dtb = document.querySelector('.vela-dtb') as HTMLElement | null;
      if (!dtb) return;
      if (dtb !== this.attachedContainer || !dtb.querySelector('.omni-side-actions-group')) {
        this.mount(dtb);
      }
    });
  }

  private initObserver(): void {
    if (typeof window === 'undefined') return;

    this.scheduleMountCheck();
    this.observer = new MutationObserver(() => {
      // Fast bailout if already mounted and intact
      if (
        this.attachedContainer &&
        this.attachedContainer.isConnected &&
        this.attachedContainer.querySelector('.omni-side-actions-group')
      ) {
        return;
      }
      this.scheduleMountCheck();
    });
    this.observer.observe(document.body, { childList: true, subtree: true });

    setTimeout(() => this.scheduleMountCheck(), 300);
    setTimeout(() => this.scheduleMountCheck(), 1200);
    setTimeout(() => this.scheduleMountCheck(), 2500);
  }

  public mount(dtb: HTMLElement): void {
    if (!dtb) return;

    const existing = dtb.querySelector('.omni-side-actions-group');
    if (existing) existing.remove();

    this.attachedContainer = dtb;

    const group = document.createElement('div');
    group.className = 'omni-side-actions-group';
    group.style.cssText = `
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
      margin-top: 4px;
      padding-top: 4px;
    `;

    const sep = document.createElement('div');
    sep.className = 'omni-dtb-sep';
    sep.style.cssText = `
      width: 22px;
      height: 1px;
      margin: 4px auto 6px auto;
      background: var(--vela-border, rgba(255, 255, 255, 0.12));
      flex: none;
    `;
    group.appendChild(sep);

    for (const act of this.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vela-dtb-btn omni-sidebar-action-btn';
      btn.dataset.actionId = act.id;
      btn.title = act.title;
      btn.setAttribute('aria-label', act.title);

      const hit = document.createElement('div');
      hit.className = 'vela-dtb-hit';
      hit.innerHTML = act.iconSvg;

      btn.appendChild(hit);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        try {
          act.run();
          this.updateActiveStates();
        } catch (err) {
          console.error(`[SideMenuBar] Failed running action ${act.id}:`, err);
        }
      });

      group.appendChild(btn);
    }

    dtb.appendChild(group);
    this.updateActiveStates();
  }

  public updateActiveStates(): void {
    if (!this.attachedContainer) return;
    const btns = this.attachedContainer.querySelectorAll<HTMLButtonElement>('.omni-sidebar-action-btn');
    btns.forEach((btn) => {
      const actId = btn.dataset.actionId;
      const act = this.actions.find((a) => a.id === actId);
      if (act && act.isActive) {
        try {
          const active = Boolean(act.isActive());
          btn.dataset.active = active ? '1' : '';
          const hit = btn.querySelector('.vela-dtb-hit') as HTMLElement | null;
          if (hit) {
            hit.style.background = active ? 'var(--vela-hover, rgba(255, 255, 255, 0.12))' : '';
            hit.style.color = active ? 'var(--vela-fg-bright, #f8fafc)' : '';
          }
        } catch {
          /* ignore inactive widget query errors */
        }
      }
    });
  }

  public refresh(): void {
    this.scheduleMountCheck();
  }

  public destroy(): void {
    if (this.checkRaf !== null) {
      cancelAnimationFrame(this.checkRaf);
      this.checkRaf = null;
    }
    this.observer?.disconnect();
    this.observer = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('omni:panel-state-changed', this.panelListener);
    }
    this.attachedContainer?.querySelector('.omni-side-actions-group')?.remove();
    this.attachedContainer = null;
  }
}
