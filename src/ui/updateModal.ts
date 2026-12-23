/**
 * OmniTrading - In-App Update Notification & 1-Click Auto-Updater
 *
 * Checks for updates from the official repository, notifies the user
 * with a sleek non-intrusive badge, and performs 1-click git pull and bundle recompilation.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

export interface UpdateStatus {
  updateAvailable: boolean;
  currentVersion: string;
  currentCommit: string;
  latestCommit: string;
  commitMessage: string;
  commitDate: string;
  isGitRepo: boolean;
  offline?: boolean;
}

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

export async function fetchUpdateStatus(): Promise<UpdateStatus> {
  try {
    const res = await fetch('/api/system/update-status', { cache: 'no-store' });
    if (!res.ok) throw new Error('Status failed');
    return await res.json();
  } catch {
    return {
      updateAvailable: false,
      currentVersion: '0.1.0',
      currentCommit: 'local',
      latestCommit: 'local',
      commitMessage: '',
      commitDate: '',
      isGitRepo: false,
      offline: true,
    };
  }
}

export function openUpdateModal(preloadedStatus?: UpdateStatus): void {
  const existing = document.getElementById('omni-update-modal');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'omni-update-modal';
  backdrop.className = 'ct-overlay omni-modal';
  backdrop.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 1000;
    background: rgba(4, 7, 10, 0.72);
    backdrop-filter: blur(5px);
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: var(--vela-fg, var(--ct-text));
  `;

  const modal = document.createElement('div');
  modal.style.cssText = `
    background: var(--vela-surface-elev, var(--ct-panel));
    border: 1px solid var(--vela-border, var(--ct-border));
    border-radius: 12px;
    width: 500px;
    max-width: 92vw;
    box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45);
    overflow: hidden;
    animation: omni-fade-in 0.15s ease-out;
  `;

  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--vela-border, var(--ct-border));background:var(--vela-surface, var(--ct-panel));">
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="width:28px;height:28px;border-radius:6px;background:linear-gradient(135deg,#22d3a5,#089981);display:flex;align-items:center;justify-content:center;font-size:15px;color:#0b0e11;font-weight:bold;">
          ⚡
        </div>
        <div style="font-size:16px;font-weight:700;color:var(--vela-fg-bright, var(--ct-text));letter-spacing:0.2px;">OmniTrading System Updates</div>
      </div>
      <button id="omni-update-close" aria-label="Close update dialog" style="background:none;border:none;color:var(--vela-fg-muted, var(--ct-muted));font-size:20px;cursor:pointer;padding:4px 8px;border-radius:4px;line-height:1;">&times;</button>
    </div>

    <div id="omni-update-body" style="padding:22px;display:flex;flex-direction:column;gap:16px;font-size:13px;line-height:1.5;color:var(--vela-fg, var(--ct-text));">
      <div style="display:flex;align-items:center;gap:8px;color:var(--vela-fg-muted, var(--ct-muted));">
        <span style="display:inline-block;width:12px;height:12px;border:2px solid var(--vela-accent, #22d3a5);border-top-color:transparent;border-radius:50%;animation:omni-spin 0.8s linear infinite;"></span>
        Checking for latest updates from GitHub...
      </div>
    </div>

    <div style="padding:12px 20px;background:var(--vela-surface, var(--ct-bg));border-top:1px solid var(--vela-border, var(--ct-border));display:flex;justify-content:flex-end;gap:10px;">
      <button id="omni-update-cancel" style="background:var(--vela-surface-elev, var(--ct-panel));border:1px solid var(--vela-border, var(--ct-border));color:var(--vela-fg, var(--ct-text));padding:7px 16px;border-radius:6px;font-size:13px;font-weight:500;cursor:pointer;">Close</button>
      <button id="omni-update-action" disabled style="background:var(--vela-accent, #22d3a5);border:none;color:#0b0e11;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:600;cursor:not-allowed;opacity:0.6;display:inline-flex;align-items:center;gap:6px;">
        Check for Updates
      </button>
    </div>
  `;

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const close = () => {
    window.removeEventListener('keydown', onKey);
    backdrop.remove();
  };
  window.addEventListener('keydown', onKey);

  modal.querySelector('#omni-update-close')?.addEventListener('click', close);
  modal.querySelector('#omni-update-cancel')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const renderStatus = (status: UpdateStatus) => {
    const bodyEl = modal.querySelector('#omni-update-body');
    const actionBtn = modal.querySelector('#omni-update-action') as HTMLButtonElement;
    if (!bodyEl || !actionBtn) return;

    if (status.offline) {
      bodyEl.innerHTML = `
        <div style="padding:12px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.28);border-radius:8px;color:#ef4444;">
          Unable to connect to GitHub remote. Check your internet connection or try again later.
        </div>
      `;
      actionBtn.textContent = 'Retry';
      actionBtn.disabled = false;
      actionBtn.style.opacity = '1';
      actionBtn.style.cursor = 'pointer';
      actionBtn.onclick = () => void doCheck();
      return;
    }

    if (!status.updateAvailable) {
      bodyEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;padding:14px;background:rgba(34,211,165,0.08);border:1px solid rgba(34,211,165,0.28);border-radius:8px;">
          <div style="font-size:24px;">✅</div>
          <div>
            <strong style="color:var(--vela-accent, #22d3a5);display:block;margin-bottom:2px;">OmniTrading is Up to Date</strong>
            <span style="font-size:12px;color:var(--vela-fg-muted, var(--ct-muted));">You are running version <strong>v${escapeHtml(status.currentVersion)}</strong> (commit: <code>${escapeHtml(status.currentCommit)}</code>).</span>
          </div>
        </div>
      `;
      actionBtn.textContent = 'Up to Date';
      actionBtn.disabled = true;
      actionBtn.style.opacity = '0.5';
      actionBtn.style.cursor = 'default';
      return;
    }

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;padding:14px;background:rgba(79,139,255,0.1);border:1px solid rgba(79,139,255,0.3);border-radius:8px;">
        <div style="font-size:24px;">🚀</div>
        <div>
          <strong style="color:#4f8bff;display:block;margin-bottom:4px;font-size:14px;">New Update Ready to Install!</strong>
          <div style="font-size:12px;color:var(--vela-fg, var(--ct-text));line-height:1.4;">
            Current: <code>${escapeHtml(status.currentCommit)}</code> &nbsp;➔&nbsp; Latest: <strong style="color:var(--vela-accent, #22d3a5);">${escapeHtml(status.latestCommit)}</strong>
          </div>
        </div>
      </div>

      <div style="background:var(--vela-surface, var(--ct-bg));border:1px solid var(--vela-border, var(--ct-border));border-radius:8px;padding:12px 14px;">
        <div style="font-size:11px;font-weight:700;color:var(--vela-fg-muted, var(--ct-muted));text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">What's New in This Update</div>
        <div style="font-size:13px;color:var(--vela-fg-bright, var(--ct-text));font-weight:500;">
          ${escapeHtml(status.commitMessage || 'Performance enhancements, platform bug fixes, and feature updates.')}
        </div>
        ${status.commitDate ? `<div style="font-size:11px;color:var(--vela-fg-muted, var(--ct-muted));margin-top:4px;">Published: ${escapeHtml(new Date(status.commitDate).toLocaleString())}</div>` : ''}
      </div>

      <div style="font-size:12px;color:var(--vela-fg-muted, var(--ct-muted));line-height:1.4;">
        Clicking <strong>Install Update (1-Click)</strong> will pull the newest improvements, rebuild the bundle, and refresh your workspace. Saved settings and broker preferences are preserved.
      </div>
    `;

    actionBtn.textContent = '⚡ Install Update (1-Click)';
    actionBtn.disabled = false;
    actionBtn.style.opacity = '1';
    actionBtn.style.cursor = 'pointer';

    actionBtn.onclick = async () => {
      actionBtn.disabled = true;
      actionBtn.style.opacity = '0.7';
      actionBtn.style.cursor = 'wait';
      actionBtn.innerHTML = `
        <span style="display:inline-block;width:12px;height:12px;border:2px solid #0b0e11;border-top-color:transparent;border-radius:50%;animation:omni-spin 0.8s linear infinite;"></span>
        Updating...
      `;

      bodyEl.innerHTML = `
        <div style="padding:20px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;">
          <div style="width:36px;height:36px;border:3px solid var(--vela-accent, #22d3a5);border-top-color:transparent;border-radius:50%;animation:omni-spin 0.8s linear infinite;"></div>
          <div style="font-size:14px;font-weight:600;color:var(--vela-fg-bright, var(--ct-text));">Updating OmniTrading...</div>
          <div style="font-size:12px;color:var(--vela-fg-muted, var(--ct-muted));max-width:320px;">
            Fetching changes from GitHub repository, applying patches, and compiling application bundle. Please wait...
          </div>
        </div>
      `;

      try {
        const token = (window as any).__OMNI_SESSION_TOKEN || '';
        const res = await fetch('/api/system/perform-update', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-omni-session': token,
          },
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Update failed');
        }

        bodyEl.innerHTML = `
          <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;text-align:center;">
            <div style="width:48px;height:48px;border-radius:50%;background:rgba(34,211,165,0.15);display:flex;align-items:center;justify-content:center;font-size:24px;color:var(--vela-accent, #22d3a5);">
              ✓
            </div>
            <div style="font-size:15px;font-weight:700;color:var(--vela-fg-bright, var(--ct-text));">Update Successfully Installed!</div>
            <div style="font-size:12px;color:var(--vela-fg-muted, var(--ct-muted));">
              OmniTrading has been updated to the latest version. Refreshing in 2 seconds...
            </div>
          </div>
        `;

        setTimeout(() => window.location.reload(), 2000);
      } catch (err: any) {
        bodyEl.innerHTML = `
          <div style="padding:14px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);border-radius:8px;color:#ef4444;">
            <strong style="display:block;margin-bottom:4px;">Update Failed:</strong>
            ${escapeHtml(err?.message || 'Error occurred while updating.')}
          </div>
          <div style="font-size:12px;color:var(--vela-fg-muted, var(--ct-muted));margin-top:8px;">
            You can manually update from your terminal by running:
            <code style="display:block;background:var(--vela-surface, var(--ct-bg));padding:6px;border-radius:4px;margin-top:4px;">git pull && npm run build</code>
          </div>
        `;
        actionBtn.disabled = false;
        actionBtn.style.opacity = '1';
        actionBtn.style.cursor = 'pointer';
        actionBtn.textContent = 'Close';
        actionBtn.onclick = close;
      }
    };
  };

  const doCheck = async () => {
    const status = await fetchUpdateStatus();
    renderStatus(status);
  };

  if (preloadedStatus) renderStatus(preloadedStatus);
  else void doCheck();
}

export function initUpdateChecker(toast: (msg: string) => void): void {
  const check = async () => {
    const status = await fetchUpdateStatus();
    if (status.updateAvailable) {
      showUpdateBadge(status, toast);
    }
  };

  setTimeout(check, 5000);
  setInterval(check, 30 * 60 * 1000);
}

function showUpdateBadge(status: UpdateStatus, toast: (msg: string) => void): void {
  const existing = document.getElementById('omni-update-badge');
  if (existing) return;

  const badge = document.createElement('button');
  badge.type = 'button';
  badge.id = 'omni-update-badge';
  badge.style.cssText = `
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 8px;
    margin-inline-end: 4px;
    background: rgba(34, 211, 165, 0.14);
    border: 1px solid var(--vela-accent, #22d3a5);
    border-radius: 4px;
    color: var(--vela-fg-bright, var(--ct-text));
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    animation: omni-pulse 2s infinite;
    user-select: none;
  `;

  badge.innerHTML = `
    <span>⚡</span>
    <span>Update</span>
    <span style="background: var(--vela-accent, #22d3a5); color: #0b0e11; padding: 1px 4px; border-radius: 3px; font-size: 9px; font-weight: 800;">NEW</span>
  `;

  badge.addEventListener('click', () => openUpdateModal(status));

  const topbarRight = document.querySelector('.vela-topbar-right');
  if (topbarRight) {
    topbarRight.prepend(badge);
  } else {
    badge.style.position = 'fixed';
    badge.style.bottom = '8px';
    badge.style.right = '12px';
    badge.style.zIndex = '900';
    document.body.appendChild(badge);
  }
  toast(`⚡ OmniTrading update available (${status.latestCommit}). Click the Update badge to install.`);
}
