/**
 * OmniTrading - Security Hardening & Account Safety Regression Suite
 *
 * Verifies:
 * 1. Static file allowlist blocks .git, server/, package.json, .env, scripts/.
 * 2. Host header DNS-rebinding bypass (localhost.evil.com) and malformed Origin return 403 (never 500).
 * 3. Monthly timeframe tokens (1M, 3M, 12M) resolve to monthly bars rather than minutes.
 * 4. POST /api/brokers/save rejects invalid brokerId traversal characters.
 * 5. GET /api/auth/url returns 400 cleanly when app credentials are not configured.
 * 6. No in-development broker adapter persists credentials to localStorage.
 * 7. Zero legacy 777Business branding or personal /home/shadow paths remain in tracked files.
 * 8. Frontend boots CSRF session token via api.getSession() and treats watchlist.isOpen as boolean.
 *
 * Copyright (c) 2026 Vassity
 * Licensed under the MIT License.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_PORT = 8797;
let serverProc = null;
let tmpConfigDir = null;

function rawHttpGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET', headers }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

function rawHttpPost(port, reqPath, headers = {}, payload = '{}') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: reqPath,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('Security Hardening & Privacy Regression Suite', () => {
  before(async () => {
    tmpConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-sec-test-'));
    serverProc = spawn('node', ['server/omni-server.mjs'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(TEST_PORT), HOST: '127.0.0.1', OMNI_CONFIG_DIR: tmpConfigDir },
      stdio: 'pipe',
    });

    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${TEST_PORT}/api/health`);
        if (res.ok) break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  });

  after(() => {
    if (serverProc) serverProc.kill();
    if (tmpConfigDir) fs.rmSync(tmpConfigDir, { recursive: true, force: true });
  });

  test('1. Static allowlist blocks internal repo files, dotfiles, and traversal', async () => {
    for (const blocked of [
      '/.git/config',
      '/.env',
      '/server/omni-server.mjs',
      '/scripts/take_screenshots.mjs',
      '/package.json',
      '/tests/security_hardening.test.mjs',
      '/../package.json',
    ]) {
      const res = await rawHttpGet(TEST_PORT, blocked);
      assert.equal(res.status, 403, `Expected 403 for ${blocked}, got ${res.status}`);
    }
    const okRes = await rawHttpGet(TEST_PORT, '/omni-icon.svg');
    assert.equal(okRes.status, 200, 'Public asset omni-icon.svg must remain accessible');
  });

  test('2. Host header DNS-rebinding bypass and malformed Origin are rejected with 403', async () => {
    const evilHost = await rawHttpGet(TEST_PORT, '/api/health', { Host: 'localhost.evil.com' });
    assert.equal(evilHost.status, 403, 'Host localhost.evil.com must be rejected');

    const badOrigin = await rawHttpPost(TEST_PORT, '/api/trade/killswitch', { Origin: 'null' }, '{"active":false}');
    assert.equal(badOrigin.status, 403, 'Malformed/null Origin must return 403, not 500');
  });

  test('3. POST /api/brokers/save rejects invalid brokerId characters', async () => {
    const sessRes = await fetch(`http://127.0.0.1:${TEST_PORT}/api/session`);
    const { sessionToken } = await sessRes.json();
    const res = await rawHttpPost(
      TEST_PORT,
      '/api/brokers/save',
      { 'x-omni-session': sessionToken },
      JSON.stringify({ brokerId: '../evil', credentials: {} }),
    );
    assert.equal(res.status, 400);
  });

  test('4. GET /api/auth/url fails cleanly with 400 when cTrader app is unconfigured', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/api/auth/url`);
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.match(data.error, /Client ID/i);
  });

  test('5. Monthly timeframe tokens (1M, 3M, 12M) are handled before minute lowercasing', () => {
    const serverCode = fs.readFileSync(path.join(ROOT, 'server', 'omni-server.mjs'), 'utf8');
    const idxMonth = serverCode.indexOf("raw === 'M' || raw === '1M' || raw === '3M' || raw === '12M'");
    const idxLower = serverCode.indexOf('const s = raw.toLowerCase();');
    assert.ok(idxMonth > 0 && idxLower > idxMonth, 'Case-sensitive month check must precede toLowerCase()');
  });

  test('6. External broker adapters never persist credentials in browser localStorage', () => {
    for (const adapter of ['ibkr', 'binance', 'alpaca', 'oanda', 'metatrader']) {
      const code = fs.readFileSync(path.join(ROOT, 'src', 'brokers', 'adapters', adapter, 'adapter.ts'), 'utf8');
      assert.ok(!code.includes('localStorage.setItem'), `${adapter} adapter must NOT save credentials in localStorage`);
      assert.ok(!code.includes('localStorage.getItem'), `${adapter} adapter must NOT read credentials from localStorage`);
    }
  });

  test('7. Zero legacy 777Business or personal /home/shadow paths remain in tracked files', () => {
    const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
    for (const file of tracked) {
      if (/\.(png|jpg|jpeg|mp3|wav|svg|ico|woff2)$/i.test(file)) continue;
      if (file === 'tests/security_hardening.test.mjs') continue;
      const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.ok(!content.includes('777Business'), `Legacy 777Business found in ${file}`);
      assert.ok(!content.includes('/home/shadow'), `Personal path /home/shadow found in ${file}`);
      assert.ok(!content.includes('65cfee9b'), `Old artifact UUID found in ${file}`);
    }
  });

  test('8. main.ts initializes CSRF session token and uses watchlist.isOpen as boolean', () => {
    const mainCode = fs.readFileSync(path.join(ROOT, 'src', 'main.ts'), 'utf8');
    assert.ok(mainCode.includes('api.getSession()'), 'main.ts must call api.getSession() on boot');
    assert.ok(!mainCode.includes('watchlist.isOpen()'), 'main.ts must not call boolean watchlist.isOpen as a function');
    assert.ok(!mainCode.includes('toast.innerHTML'), 'showToast must use textContent to prevent XSS');
  });
});
