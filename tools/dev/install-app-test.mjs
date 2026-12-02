// The app installs like a desktop or phone app (own window and icon): Chrome's own installability check reports no
// problems, the manifest opens the app in its own window, and every icon it names exists at its stated size.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { start } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
// a normal profile: Chrome never offers to install from a private (incognito) window
const port = 8198; const srv = await start(port, {}); const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-install-'));
const browser = await chromium.launchPersistentContext(profile, { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
try {
  const p = await browser.newPage(); await p.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  const cdp = await browser.newCDPSession(p);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId), [], 'Chrome says the app cannot be installed');
  const m = JSON.parse(fs.readFileSync(new URL('../../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, './'); assert.equal(m.scope, './'); assert.ok(m.name && m.short_name);
  const png = (f) => { const b = fs.readFileSync(new URL('../../' + f, import.meta.url)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const ic of m.icons) { const [w, h] = png(ic.src); assert.equal(`${w}x${h}`, ic.sizes, ic.src); }
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && /maskable/.test(i.purpose || '')), 'no maskable icon');
  // iPhone home screen and Mac Safari "Add to Dock" read the apple-touch-icon
  const apple = await p.evaluate(() => { const l = document.querySelector('link[rel="apple-touch-icon"]'); return l && l.getAttribute('href'); });
  assert.deepEqual(png(apple), [180, 180]);
  console.log('install app: Chrome reports it installable, standalone window, icons at their stated sizes, iPhone home-screen icon');
} finally { await browser.close(); srv.close(); fs.rmSync(profile, { recursive: true, force: true }); }
