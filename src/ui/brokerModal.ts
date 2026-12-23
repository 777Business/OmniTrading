/**
 * OmniTrading - Universal Broker & Account Management UI
 *
 * Renders broker picker (Universal Paper Trading default, followed by top global brokers),
 * dynamically generates credential forms from adapter schemas, and provides multi-account switching.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

import { BrokerRegistry } from '../brokers/registry';
import type { BrokerAdapter, BrokerAccount } from '../brokers/types';
import * as api from '../api';

function escapeHtml(text: string): string {
  return String(text ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function safeDocsUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    /* ignore invalid URL */
  }
  return null;
}

function getBrokerCategory(id: string): string {
  switch (id) {
    case 'paper': return 'Multi-Asset';
    case 'ibkr': return 'Multi-Asset';
    case 'ctrader': return 'Forex / CFDs';
    case 'oanda': return 'Forex / CFDs';
    case 'metatrader5': return 'Forex / CFDs';
    case 'binance': return 'Crypto';
    case 'alpaca': return 'US Stocks / Crypto';
    default: return 'Broker';
  }
}

function getStatusBadge(adapter: BrokerAdapter, isConnected: boolean): string {
  if (adapter.id === 'paper') {
    return '<span style="font-size: 10px; background: rgba(34, 211, 165, 0.15); color: var(--vela-accent, #22d3a5); padding: 2px 6px; border-radius: 4px; font-weight: 700; letter-spacing: 0.3px;">BUILT-IN</span>';
  }
  if (isConnected) {
    if (adapter.status === 'in-development') {
      return '<span style="font-size: 10px; background: rgba(234, 179, 8, 0.18); color: #d97706; padding: 2px 6px; border-radius: 4px; font-weight: 700; letter-spacing: 0.3px;">SIMULATED</span>';
    }
    return '<span style="font-size: 10px; background: rgba(34, 197, 94, 0.2); color: #16a34a; padding: 2px 6px; border-radius: 4px; font-weight: 700; letter-spacing: 0.3px;">CONNECTED</span>';
  }
  if (adapter.id === 'ctrader') {
    return '<span style="font-size: 10px; background: rgba(79, 139, 255, 0.16); color: #4f8bff; padding: 2px 6px; border-radius: 4px; font-weight: 600;">BETA</span>';
  }
  if (adapter.status === 'in-development') {
    return '<span style="font-size: 10px; background: rgba(234, 179, 8, 0.15); color: #d97706; padding: 2px 6px; border-radius: 4px; font-weight: 600;">IN DEV</span>';
  }
  return '<span style="font-size: 10px; background: rgba(148, 163, 184, 0.15); color: var(--vela-fg-muted, #8b98a5); padding: 2px 6px; border-radius: 4px; font-weight: 600;">EXPERIMENTAL</span>';
}

export function openBrokerModal(onAccountSelected?: (account: BrokerAccount) => void): void {
  const existing = document.getElementById('omni-broker-modal');
  if (existing) existing.remove();

  const registry = BrokerRegistry.getInstance();
  const adapters = registry.getAdapters();
  const currentAdapter = registry.getActiveAdapter();
  const currentAccount = registry.getActiveAccount();

  let oauthPollTimer: ReturnType<typeof setInterval> | null = null;
  let serverRedirectUri = `${window.location.origin}/api/auth/callback`;
  let serverKillSwitch = false;
  let serverMaxVol = 20;

  const backdrop = document.createElement('div');
  backdrop.id = 'omni-broker-modal';
  backdrop.className = 'ct-overlay omni-modal';

  const closeModal = () => {
    if (oauthPollTimer !== null) {
      clearInterval(oauthPollTimer);
      oauthPollTimer = null;
    }
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  backdrop.innerHTML = `
    <div class="ct-card omni-broker-card" style="max-width: 780px; width: 94vw; max-height: 88vh; display: flex; flex-direction: column; padding: 0; overflow: hidden; border-radius: 14px; background: var(--vela-surface-elev, var(--ct-panel)); border: 1px solid var(--vela-border, var(--ct-border)); box-shadow: 0 30px 80px rgba(0,0,0,0.45); font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: var(--vela-fg, var(--ct-text));">

      <!-- Modal Header -->
      <div style="padding: 18px 24px; border-bottom: 1px solid var(--vela-border, var(--ct-border)); display: flex; justify-content: space-between; align-items: center; background: var(--vela-surface, var(--ct-panel));">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="width: 36px; height: 36px; border-radius: 8px; background: linear-gradient(135deg, #22d3a5, #089981); color: #0b0e11; display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 800;">
            ⚡
          </div>
          <div>
            <h2 style="margin: 0; font-size: 17px; font-weight: 700; color: var(--vela-fg-bright, var(--ct-text)); letter-spacing: -0.2px;">Connect Broker or Platform</h2>
            <p style="margin: 2px 0 0 0; font-size: 12px; color: var(--vela-fg-muted, var(--ct-muted));">Credentials stay strictly on your local computer. Never uploaded or stored in browser storage.</p>
          </div>
        </div>
        <button type="button" class="btn-close" aria-label="Close broker modal" style="background: none; border: none; color: var(--vela-fg-muted, var(--ct-muted)); font-size: 20px; cursor: pointer; padding: 6px; line-height: 1; border-radius: 6px;">✕</button>
      </div>

      <!-- Main Body Container -->
      <div class="omni-broker-body" style="display: flex; flex: 1; min-height: 440px; overflow: hidden;">

        <!-- Left Sidebar: Broker Picker -->
        <div class="omni-broker-sidebar" style="width: 260px; border-right: 1px solid var(--vela-border, var(--ct-border)); background: var(--vela-surface-sunken, var(--ct-bg)); padding: 12px 10px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto;">
          <div style="font-size: 10px; font-weight: 700; color: var(--vela-fg-muted, var(--ct-muted)); text-transform: uppercase; padding: 4px 10px; letter-spacing: 0.6px;">Supported Brokers &amp; Feeds</div>

          <div class="broker-list-items" style="display: flex; flex-direction: column; gap: 4px;">
            ${adapters
              .map((adapter) => {
                const isActive = adapter.id === currentAdapter.id;
                const isConn = adapter.isConnected();
                const badge = getStatusBadge(adapter, isConn);
                const category = getBrokerCategory(adapter.id);

                return `
                  <button type="button" class="btn-broker-item" data-id="${escapeHtml(adapter.id)}" style="width: 100%; text-align: left; padding: 10px 12px; border-radius: 8px; border: 1px solid ${isActive ? 'var(--vela-accent, #22d3a5)' : 'transparent'}; background: ${isActive ? 'rgba(34, 211, 165, 0.12)' : 'transparent'}; color: var(--vela-fg, var(--ct-text)); cursor: pointer; display: flex; flex-direction: column; gap: 4px; transition: all 0.15s ease;">
                    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 6px;">
                      <strong style="font-size: 13px; font-weight: 600;">${escapeHtml(adapter.name.split('(')[0].trim())}</strong>
                      ${badge}
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                      <span style="font-size: 11px; color: var(--vela-fg-muted, var(--ct-muted));">${escapeHtml(category)}</span>
                      ${isActive ? '<span class="broker-active-dot" style="font-size: 11px; color: var(--vela-accent, #22d3a5); font-weight: 700;">● Active</span>' : ''}
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>

          <div style="margin-top: auto; padding: 10px; border-top: 1px solid var(--vela-border, var(--ct-border)); font-size: 11px; color: var(--vela-fg-muted, var(--ct-muted)); line-height: 1.45;">
            <div style="display: flex; align-items: center; gap: 6px; color: var(--vela-accent, #22d3a5); font-weight: 600; margin-bottom: 4px;">
              <span>🛡️ Safety Guardrails</span>
            </div>
            <div class="omni-guardrail-summary">Loading server limits…</div>
          </div>
        </div>

        <!-- Right Content Pane: Details & Form -->
        <div class="omni-adapter-detail" style="flex: 1; padding: 22px 28px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; background: var(--vela-surface-elev, var(--ct-panel));"></div>
      </div>

      <!-- Modal Footer -->
      <div class="omni-broker-footer" style="padding: 12px 24px; border-top: 1px solid var(--vela-border, var(--ct-border)); background: var(--vela-surface, var(--ct-panel)); display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
        <div class="omni-clear-wrap" style="display: flex; align-items: center; gap: 8px;">
          <button type="button" class="btn-delete-all" style="background: none; border: none; color: #ef4444; font-size: 12px; cursor: pointer; text-decoration: underline; padding: 4px;">
            Clear saved broker credentials
          </button>
        </div>
        <button type="button" class="btn-cancel" style="background: var(--vela-surface-sunken, var(--ct-bg)); border: 1px solid var(--vela-border, var(--ct-border)); color: var(--vela-fg, var(--ct-text)); padding: 8px 18px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer;">
          Close
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  const detailContainer = backdrop.querySelector('.omni-adapter-detail') as HTMLElement;
  const guardrailEl = backdrop.querySelector('.omni-guardrail-summary') as HTMLElement;
  let selectedId = currentAdapter.id;

  const updateSidebarSelection = (id: string) => {
    backdrop.querySelectorAll<HTMLButtonElement>('.btn-broker-item').forEach((btn) => {
      const btnId = btn.getAttribute('data-id');
      const isSelected = btnId === id;
      btn.style.borderColor = isSelected ? 'var(--vela-accent, #22d3a5)' : 'transparent';
      btn.style.backgroundColor = isSelected ? 'rgba(34, 211, 165, 0.12)' : 'transparent';
    });
  };

  // Load live server status (session token, redirect URI, guardrails)
  void Promise.all([api.getSession().catch(() => null), api.getStatus().catch(() => null)]).then(
    ([sess, status]) => {
      if (sess) {
        serverKillSwitch = Boolean(sess.killSwitchActive);
        serverMaxVol = Number(sess.maxOrderVolume || 20);
        if (guardrailEl) {
          guardrailEl.textContent = `Kill Switch: ${serverKillSwitch ? 'ON (Blocked)' : 'Ready'} • Max order: ${serverMaxVol} lots`;
        }
      } else if (guardrailEl) {
        guardrailEl.textContent = 'Local server status unavailable.';
      }
      if (status?.redirectUri) {
        serverRedirectUri = status.redirectUri;
        const uriEl = detailContainer.querySelector('.omni-redirect-uri');
        if (uriEl) uriEl.textContent = serverRedirectUri;
      }
    },
  );

  const renderDetail = async (adapterId: string) => {
    if (oauthPollTimer !== null) {
      clearInterval(oauthPollTimer);
      oauthPollTimer = null;
    }

    const adapter = registry.getAdapter(adapterId);
    if (!adapter) return;

    const isConnected = adapter.isConnected();
    const docsHref = safeDocsUrl(adapter.credentialSchema.docsUrl);

    detailContainer.innerHTML = `
      <!-- Broker Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <h3 style="margin: 0; font-size: 18px; font-weight: 700; color: var(--vela-fg-bright, var(--ct-text));">${escapeHtml(adapter.name)}</h3>
            ${getStatusBadge(adapter, isConnected)}
          </div>
          <p style="margin: 4px 0 0 0; font-size: 13px; color: var(--vela-fg-muted, var(--ct-muted)); line-height: 1.4;">${escapeHtml(adapter.description)}</p>
        </div>
        ${
          docsHref
            ? `
          <a href="${escapeHtml(docsHref)}" target="_blank" rel="noopener noreferrer" style="font-size: 12px; color: var(--vela-accent, #22d3a5); text-decoration: none; border: 1px solid var(--vela-border, var(--ct-border)); background: var(--vela-surface-sunken, var(--ct-bg)); padding: 5px 10px; border-radius: 6px; font-weight: 600; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;">
            Docs ↗
          </a>
        `
            : ''
        }
      </div>

      <!-- In-Development Safety Notice -->
      ${
        adapter.status === 'in-development'
          ? `
        <div style="padding: 12px 14px; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 8px; font-size: 12px; color: var(--vela-fg, var(--ct-text)); line-height: 1.5;">
          <strong style="color: #d97706;">In Development:</strong> Live order routing for this broker is not finished yet. Orders are simulated locally and balances shown are <strong>simulated previews</strong>. Do not enter live production keys here.
        </div>
      `
          : ''
      }

      <!-- Instructions banner -->
      ${
        adapter.credentialSchema.instructions
          ? `
        <div style="padding: 12px 14px; background: rgba(34, 211, 165, 0.08); border: 1px solid rgba(34, 211, 165, 0.25); border-radius: 8px; font-size: 12px; color: var(--vela-fg-muted, var(--ct-muted)); line-height: 1.5;">
          <strong style="color: var(--vela-accent, #22d3a5);">Setup Guide:</strong> ${escapeHtml(adapter.credentialSchema.instructions)}
          ${
            adapter.credentialSchema.authType === 'oauth'
              ? `<div style="margin-top:6px;">Redirect URI: <code class="omni-redirect-uri" style="user-select:all; color: var(--vela-fg-bright, var(--ct-text)); font-family: monospace;">${escapeHtml(serverRedirectUri)}</code></div>`
              : ''
          }
        </div>
      `
          : ''
      }

      <!-- Accounts Section -->
      <div class="omni-accounts-section" style="display: flex; flex-direction: column; gap: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 11px; font-weight: 700; color: var(--vela-fg, var(--ct-text)); text-transform: uppercase; letter-spacing: 0.5px;">
            ${adapter.id === 'paper' ? 'Available Paper Trading Platforms' : 'Configured Accounts'}
          </span>
          ${
            isConnected && adapter.id !== 'paper'
              ? `<span class="omni-disconnect-wrap"><button type="button" class="btn-disconnect-adapter" style="background: none; border: none; color: #ef4444; font-size: 12px; cursor: pointer; text-decoration: underline;">Disconnect</button></span>`
              : ''
          }
        </div>
        <div class="omni-accounts-list" style="display: flex; flex-direction: column; gap: 8px;">
          <div style="color: var(--vela-fg-muted, var(--ct-muted)); font-size: 12px;">Loading accounts…</div>
        </div>
      </div>

      <!-- Credential Form for external brokers -->
      ${
        adapter.credentialSchema.fields.length > 0 && adapter.credentialSchema.authType !== 'none'
          ? `
        <form class="omni-cred-form" autocomplete="off" style="display: flex; flex-direction: column; gap: 14px; border-top: 1px solid var(--vela-border, var(--ct-border)); padding-top: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span style="font-size: 11px; font-weight: 700; color: var(--vela-fg, var(--ct-text)); text-transform: uppercase; letter-spacing: 0.5px;">
              ${isConnected ? 'Update Credentials' : 'Connect Account'}
            </span>
            <span style="font-size: 11px; color: var(--vela-fg-muted, var(--ct-muted));">Saved locally on this computer (restricted OS permissions)</span>
          </div>

          <div style="display: grid; grid-template-columns: 1fr; gap: 12px;">
            ${adapter.credentialSchema.fields
              .map((f) => {
                const safeName = escapeHtml(f.name);
                const safeLabel = escapeHtml(f.label);
                const safeHelp = f.helpText ? escapeHtml(f.helpText) : '';
                if (f.type === 'select' && f.options) {
                  return `
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                      <label style="font-size: 12px; font-weight: 600; color: var(--vela-fg-muted, var(--ct-muted));">${safeLabel}${f.required ? ' <span style="color:#ef4444;">*</span>' : ''}</label>
                      <select name="${safeName}" style="padding: 9px 12px; background: var(--vela-surface-sunken, var(--ct-bg)); border: 1px solid var(--vela-border, var(--ct-border)); border-radius: 6px; color: var(--vela-fg-bright, var(--ct-text)); font-size: 13px; outline: none;">
                        ${f.options
                          .map(
                            (opt) =>
                              `<option value="${escapeHtml(opt.value)}" ${String(opt.value) === String(f.defaultValue ?? '') ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`,
                          )
                          .join('')}
                      </select>
                      ${safeHelp ? `<span style="font-size: 11px; color: var(--vela-fg-muted, var(--ct-muted));">${safeHelp}</span>` : ''}
                    </div>
                  `;
                }

                const inputType = f.type === 'password' ? 'password' : 'text';
                const safeDefault = inputType === 'password' ? '' : escapeHtml(String(f.defaultValue ?? ''));
                return `
                  <div style="display: flex; flex-direction: column; gap: 4px;">
                    <label style="font-size: 12px; font-weight: 600; color: var(--vela-fg-muted, var(--ct-muted));">${safeLabel}${f.required ? ' <span style="color:#ef4444;">*</span>' : ''}</label>
                    <input type="${inputType}" name="${safeName}" value="${safeDefault}" autocomplete="off" placeholder="${escapeHtml(f.placeholder || '')}" style="padding: 9px 12px; background: var(--vela-surface-sunken, var(--ct-bg)); border: 1px solid var(--vela-border, var(--ct-border)); border-radius: 6px; color: var(--vela-fg-bright, var(--ct-text)); font-size: 13px; outline: none;" ${f.required ? 'required' : ''} />
                    ${safeHelp ? `<span style="font-size: 11px; color: var(--vela-fg-muted, var(--ct-muted));">${safeHelp}</span>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="omni-cred-status" role="status" style="font-size: 12px; min-height: 16px;"></div>

          <div class="omni-cred-actions" style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
            <button type="submit" style="padding: 9px 20px; background: var(--vela-accent, #22d3a5); color: #0b0e11; border: none; border-radius: 6px; font-weight: 700; font-size: 13px; cursor: pointer;">
              ${adapter.credentialSchema.authType === 'oauth' ? 'Continue with ' + escapeHtml(adapter.name.split('(')[0].trim()) : isConnected ? 'Save Changes' : 'Connect Broker'}
            </button>
          </div>
        </form>
      `
          : ''
      }
    `;

    // Populate accounts list
    const accListEl = detailContainer.querySelector('.omni-accounts-list') as HTMLElement;
    const renderAccountsList = async () => {
      try {
        const accounts = await adapter.getAccounts();
        if (accounts.length === 0) {
          accListEl.innerHTML = `
            <div style="padding: 18px; background: var(--vela-surface-sunken, var(--ct-bg)); border: 1px dashed var(--vela-border, var(--ct-border)); border-radius: 8px; font-size: 12px; color: var(--vela-fg-muted, var(--ct-muted)); text-align: center; line-height: 1.5;">
              No accounts connected for this broker yet.<br />
              Enter your credentials below to connect.
            </div>
          `;
          return;
        }

        accListEl.innerHTML = accounts
          .map((acc) => {
            const isAccActive = currentAccount?.id === acc.id && currentAdapter.id === adapter.id;
            const envTag =
              acc.environment === 'live'
                ? '<span style="background: rgba(239, 68, 68, 0.2); color: #dc2626; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">LIVE</span>'
                : acc.environment === 'demo'
                ? '<span style="background: rgba(245, 158, 11, 0.2); color: #d97706; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">DEMO</span>'
                : '<span style="background: rgba(34, 211, 165, 0.15); color: var(--vela-accent, #22d3a5); font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">PAPER</span>';

            return `
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; background: ${isAccActive ? 'rgba(34, 211, 165, 0.08)' : 'var(--vela-surface-sunken, var(--ct-bg))'}; border: 1px solid ${isAccActive ? 'var(--vela-accent, #22d3a5)' : 'var(--vela-border, var(--ct-border))'}; border-radius: 8px;">
                <div style="display: flex; flex-direction: column; gap: 3px;">
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <strong style="font-size: 13px; color: var(--vela-fg-bright, var(--ct-text));">${escapeHtml(acc.name)}</strong>
                    ${envTag}
                  </div>
                  <div style="display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--vela-fg-muted, var(--ct-muted)); flex-wrap: wrap;">
                    <span>Account: <code style="color: var(--vela-fg, var(--ct-text)); font-family: monospace;">${escapeHtml(String(acc.accountNumber))}</code></span>
                    <span>•</span>
                    <span>Balance: <strong style="color: var(--vela-accent, #22d3a5);">${escapeHtml(acc.balanceFormatted || `${acc.currency} ${acc.balance.toFixed(2)}`)}</strong></span>
                  </div>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                  ${
                    acc.environment === 'live' && !acc.tradingEnabled
                      ? `<button type="button" class="btn-enable-live" data-handle="${escapeHtml(acc.handle)}" style="padding: 6px 10px; background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(239, 68, 68, 0.45); color: #dc2626; border-radius: 6px; font-size: 11px; font-weight: 700; cursor: pointer;">Enable Live</button>`
                      : ''
                  }
                  <button type="button" class="btn-select-acc" data-acc-id="${escapeHtml(acc.id)}" style="padding: 7px 16px; background: ${isAccActive ? '#089981' : 'var(--vela-accent, #22d3a5)'}; color: ${isAccActive ? '#fff' : '#0b0e11'}; border: none; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">
                    ${isAccActive ? '✓ Active' : 'Switch to Account'}
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

        accListEl.querySelectorAll('.btn-select-acc').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const accId = btn.getAttribute('data-acc-id');
            if (!accId) return;
            try {
              await registry.setActiveAdapter(adapterId);
              const selected = await adapter.selectAccount(accId);
              registry.setActiveAccount(selected);
              closeModal();
              onAccountSelected?.(selected);
            } catch (err: any) {
              accListEl.insertAdjacentHTML(
                'afterbegin',
                `<div style="color:#ef4444;font-size:12px;padding:6px 0;">Failed to switch account: ${escapeHtml(err?.message || String(err))}</div>`,
              );
            }
          });
        });

        accListEl.querySelectorAll('.btn-enable-live').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const handle = btn.getAttribute('data-handle');
            if (!handle) return;
            try {
              await api.enableLiveAccountTrading(handle);
              btn.textContent = 'Live Enabled';
              (btn as HTMLButtonElement).disabled = true;
            } catch (err: any) {
              btn.textContent = `Error: ${err?.message || 'Failed'}`;
            }
          });
        });
      } catch (e: any) {
        accListEl.innerHTML = `<div style="color: #ef4444; font-size: 12px;">Error loading accounts: ${escapeHtml(e?.message || String(e))}</div>`;
      }
    };

    await renderAccountsList();

    // Wire inline disconnect confirmation (no blocking browser confirm())
    const disconnectWrap = detailContainer.querySelector('.omni-disconnect-wrap') as HTMLElement | null;
    if (disconnectWrap) {
      disconnectWrap.querySelector('.btn-disconnect-adapter')?.addEventListener('click', () => {
        disconnectWrap.innerHTML = `
          <span style="font-size:11px;color:#ef4444;margin-right:6px;">Disconnect?</span>
          <button type="button" class="btn-confirm-disconnect" style="background:#ef4444;color:#fff;border:none;border-radius:4px;padding:2px 8px;font-size:11px;font-weight:600;cursor:pointer;">Yes</button>
          <button type="button" class="btn-abort-disconnect" style="background:none;border:1px solid var(--vela-border, var(--ct-border));color:var(--vela-fg-muted, var(--ct-muted));border-radius:4px;padding:2px 8px;font-size:11px;cursor:pointer;">No</button>
        `;
        disconnectWrap.querySelector('.btn-abort-disconnect')?.addEventListener('click', () => void renderDetail(adapterId));
        disconnectWrap.querySelector('.btn-confirm-disconnect')?.addEventListener('click', async () => {
          try {
            await adapter.disconnect();
            await registry.setActiveAdapter('paper');
            closeModal();
            const paperAcc = registry.getActiveAccount();
            if (paperAcc) onAccountSelected?.(paperAcc);
          } catch (err: any) {
            disconnectWrap.textContent = `Error: ${err?.message || 'Disconnect failed'}`;
          }
        });
      });
    }

    // Wire form submit
    const form = detailContainer.querySelector('.omni-cred-form') as HTMLFormElement | null;
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const statusEl = form.querySelector('.omni-cred-status') as HTMLElement;
        const actionsEl = form.querySelector('.omni-cred-actions') as HTMLElement;
        statusEl.textContent = 'Saving and verifying locally…';
        statusEl.style.color = 'var(--vela-accent, #22d3a5)';

        const formData = new FormData(form);
        const credentials: Record<string, any> = {};
        formData.forEach((val, key) => {
          credentials[key] = typeof val === 'string' ? val.trim() : val;
        });

        try {
          if (adapter.credentialSchema.authType === 'oauth') {
            if (!window || !(window as any).__OMNI_SESSION_TOKEN) {
              await api.getSession();
            }
            const res = await fetch('/api/auth/app', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-omni-session': (window as any).__OMNI_SESSION_TOKEN || '',
              },
              body: JSON.stringify(credentials),
            });
            const appData = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(appData.error || `Failed to save app credentials (${res.status})`);

            const urlRes = await fetch('/api/auth/url', { cache: 'no-store' });
            const urlData = await urlRes.json().catch(() => ({}));
            if (!urlRes.ok || !urlData.url) {
              throw new Error(urlData.error || 'Could not generate OAuth authorization URL.');
            }
            const parsedAuthUrl = new URL(urlData.url);
            if (parsedAuthUrl.protocol !== 'https:') {
              throw new Error('Refusing to open non-HTTPS authorization URL.');
            }

            // Provide explicit clickable link (immune to popup blockers) + attempt window.open
            const existingLink = actionsEl.querySelector('.omni-oauth-link');
            existingLink?.remove();
            const link = document.createElement('a');
            link.className = 'omni-oauth-link';
            link.href = parsedAuthUrl.toString();
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'Open Authorization Page ↗';
            link.style.cssText =
              'padding: 9px 14px; border-radius: 6px; border: 1px solid var(--vela-accent, #22d3a5); color: var(--vela-accent, #22d3a5); text-decoration: none; font-size: 12px; font-weight: 600;';
            actionsEl.appendChild(link);

            const popup = window.open(parsedAuthUrl.toString(), '_blank', 'noopener,noreferrer');
            statusEl.textContent = popup
              ? 'Waiting for authorization in the opened tab…'
              : 'Popup blocked — click "Open Authorization Page ↗" to finish connecting.';

            if (oauthPollTimer !== null) clearInterval(oauthPollTimer);
            let ticks = 0;
            oauthPollTimer = setInterval(async () => {
              ticks++;
              if (ticks > 90) {
                if (oauthPollTimer !== null) clearInterval(oauthPollTimer);
                oauthPollTimer = null;
                return;
              }
              try {
                const st = await api.getStatus();
                if (st.authError) {
                  statusEl.textContent = `Authorization error: ${st.authError}`;
                  statusEl.style.color = '#ef4444';
                  if (oauthPollTimer !== null) clearInterval(oauthPollTimer);
                  oauthPollTimer = null;
                } else if (st.loggedIn) {
                  if (oauthPollTimer !== null) clearInterval(oauthPollTimer);
                  oauthPollTimer = null;
                  statusEl.textContent = 'Authorized! Accounts loaded below.';
                  statusEl.style.color = '#16a34a';
                  await renderAccountsList();
                }
              } catch {
                /* keep polling briefly */
              }
            }, 2000);
          } else {
            if (!(window as any).__OMNI_SESSION_TOKEN) {
              await api.getSession();
            }
            const env = credentials.environment || 'demo';
            await adapter.connect(credentials, env);
            await registry.setActiveAdapter(adapterId);
            const accounts = await adapter.getAccounts();
            if (accounts.length > 0) {
              registry.setActiveAccount(accounts[0]);
              onAccountSelected?.(accounts[0]);
            }
            statusEl.textContent = 'Saved locally on this computer.';
            statusEl.style.color = '#16a34a';
            await renderAccountsList();
          }
        } catch (err: any) {
          statusEl.textContent = err?.message || String(err);
          statusEl.style.color = '#ef4444';
        }
      });
    }
  };

  // Wire sidebar broker selection
  backdrop.querySelectorAll('.btn-broker-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id') || 'paper';
      selectedId = id;
      updateSidebarSelection(id);
      void renderDetail(id);
    });
  });

  // Wire close buttons
  backdrop.querySelector('.btn-close')?.addEventListener('click', closeModal);
  backdrop.querySelector('.btn-cancel')?.addEventListener('click', closeModal);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) closeModal();
  });

  // Inline confirmation for deleting ONLY broker credentials (never wiping layouts/themes/alerts!)
  const clearWrap = backdrop.querySelector('.omni-clear-wrap') as HTMLElement;
  const resetClearButton = () => {
    clearWrap.innerHTML = `<button type="button" class="btn-delete-all" style="background: none; border: none; color: #ef4444; font-size: 12px; cursor: pointer; text-decoration: underline; padding: 4px;">Clear saved broker credentials</button>`;
    clearWrap.querySelector('.btn-delete-all')?.addEventListener('click', () => {
      clearWrap.innerHTML = `
        <span style="font-size:12px;color:#ef4444;">Delete local auth.json credentials?</span>
        <button type="button" class="btn-confirm-clear" style="background:#ef4444;color:#fff;border:none;border-radius:4px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;">Delete</button>
        <button type="button" class="btn-abort-clear" style="background:none;border:1px solid var(--vela-border, var(--ct-border));color:var(--vela-fg-muted, var(--ct-muted));border-radius:4px;padding:4px 10px;font-size:12px;cursor:pointer;">Cancel</button>
      `;
      clearWrap.querySelector('.btn-abort-clear')?.addEventListener('click', resetClearButton);
      clearWrap.querySelector('.btn-confirm-clear')?.addEventListener('click', async () => {
        try {
          if (!(window as any).__OMNI_SESSION_TOKEN) await api.getSession();
          await api.deleteAllData();
          localStorage.removeItem('omni-broker-preferences');
          // Clean up any legacy pre-fix keys if present
          for (const legacyKey of ['omni-broker-ibkr', 'omni-broker-binance', 'omni-broker-alpaca', 'omni-broker-oanda', 'omni-broker-mt5']) {
            localStorage.removeItem(legacyKey);
          }
          await registry.setActiveAdapter('paper');
          clearWrap.innerHTML = `<span style="font-size:12px;color:#16a34a;">All saved broker credentials deleted.</span>`;
          void renderDetail(selectedId);
        } catch (err: any) {
          clearWrap.innerHTML = `<span style="font-size:12px;color:#ef4444;">Error: ${escapeHtml(err?.message || String(err))}</span>`;
        }
      });
    });
  };
  resetClearButton();

  void renderDetail(selectedId);
}
