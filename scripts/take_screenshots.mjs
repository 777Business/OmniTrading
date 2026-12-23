import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocket } from 'ws';

const PORT = Number(process.env.OMNI_CDP_PORT || 9222);
const APP_URL = process.env.OMNI_APP_URL || 'http://127.0.0.1:8787';
const OUTPUT_DIR = path.resolve(process.env.OMNI_SCREENSHOT_DIR || path.join('docs', 'images'));

function findChromium() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'microsoft-edge']) {
    const res = spawnSync('which', [bin], { encoding: 'utf8' });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  for (const candidate of ['/usr/bin/chromium', '/usr/bin/google-chrome', '/snap/bin/chromium']) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not find Chromium/Chrome binary. Set CHROMIUM_PATH env var.');
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  const res = await fetch(url);
  const text = await res.text();
  return JSON.parse(text);
}

async function run() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const chromiumPath = findChromium();
  console.log(`[screenshot] Using browser: ${chromiumPath}`);
  console.log(`[screenshot] Target URL: ${APP_URL}`);
  console.log(`[screenshot] Output dir: ${OUTPUT_DIR}`);

  const browserProc = spawn(
    chromiumPath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${PORT}`,
      '--window-size=1920,1080',
      APP_URL,
    ],
    { stdio: 'ignore' },
  );

  let ws;
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        targets = await fetchJson(`http://127.0.0.1:${PORT}/json/list`);
        if (Array.isArray(targets) && targets.length > 0) break;
      } catch {
        /* waiting for CDP */
      }
    }

    if (!Array.isArray(targets) || targets.length === 0) {
      throw new Error('Failed to find page target in headless Chromium');
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    let reqId = 1;
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = reqId++;
        const handler = (msg) => {
          const data = JSON.parse(msg.toString());
          if (data.id === id) {
            ws.off('message', handler);
            if (data.error) reject(new Error(JSON.stringify(data.error)));
            else resolve(data.result);
          }
        };
        ws.on('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });

    const capture = async (filename) => {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const outPath = path.join(OUTPUT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
      console.log(`[screenshot] Saved ${outPath}`);
    };

    const evalJs = async (expression) => {
      await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await sleep(5000);

    // Dismiss first-run risk disclaimer cleanly so screenshots show the workspace
    await evalJs(`
      localStorage.setItem('omni-risk-disclaimer-accepted', 'true');
      document.querySelector('.btn-accept-risk')?.click();
    `);
    await sleep(800);

    // 1. Hero: Default 4-chart quad layout (Paper Trading only)
    await capture('omni-trading-4charts.png');

    // 2. Order Flow Quad Layout
    await evalJs(`window.layoutManager?.applyOrderFlowQuadLayout?.(window.workspace);`);
    await sleep(3000);
    await capture('omni-trading-orderflow-quad.png');

    // 3. Footprint Settings Modal
    await evalJs(`window.__openFootprintSettings?.();`);
    await sleep(800);
    await capture('omni-trading-footprint-settings.png');
    await evalJs(`document.getElementById('omni-footprint-settings-modal')?.remove(); document.querySelectorAll('.ct-overlay').forEach(el => el.remove());`);

    // 4. Broker Connection Modal (Paper Trading + Neutral Broker Catalog)
    await evalJs(`document.querySelector('.omni-broker-chip')?.click();`);
    await sleep(1000);
    await capture('omni-trading-broker-modal.png');
    await evalJs(`document.getElementById('omni-broker-modal')?.remove();`);

    // 5. Pine Script Editor Modal
    await evalJs(`window.__openPineEditor?.();`);
    await sleep(800);
    await capture('omni-trading-pine-editor.png');
    await evalJs(`document.querySelector('.vela-pine-editor-overlay')?.remove();`);

    // 6. Alerts Modal
    await evalJs(`document.querySelector('[data-action-id="alerts"]')?.click();`);
    await sleep(800);
    await capture('omni-trading-alerts.png');
    await evalJs(`document.querySelectorAll('.ct-overlay').forEach(el => el.remove());`);

    console.log('[screenshot] All Paper-Trading screenshots captured.');
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    try { browserProc.kill(); } catch { /* ignore */ }
  }
}

run().catch((err) => {
  console.error('[screenshot] Error:', err);
  process.exit(1);
});
