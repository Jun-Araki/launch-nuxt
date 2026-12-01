#!/usr/bin/env node
'use strict';
// Real Nuxt routes and layout; only API data and WebSocket traffic are mocked.
const path = require('node:path');
const fs = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { spawn } = require('node:child_process');
const fixtures = require('./fixtures/scripts-capture.cjs');

function checkFixtures() {
  const assert = require('node:assert/strict');
  assert.equal(fixtures.responseFor('/mock-api/auth/user').data.current_team.is_subscribed, true);
  assert.equal(fixtures.responseFor('/auth/user').data.role, 'owner');
  assert.equal(fixtures.responseFor('/scripts').data.length, 4);
  assert.equal(fixtures.responseFor('/servers/demo-server').data.status, 'running');
  assert.equal(fixtures.responseFor('/servers/create-options').data.canCreateServer, true);
  assert.equal(fixtures.responseFor('/unmocked-request'), undefined);
  assert.equal(fixtures.cookiesFor('http://127.0.0.1:47831').length, 5);
  for (const script of fixtures.scripts) {
    assert.equal(script.user_id, fixtures.user.id);
    assert.match(script.content, /^#!\/usr\/bin\/env bash\n/);
    assert.ok(['root', 'local'].includes(script.run_as));
  }
  const session = fixtures.createSession();
  assert.equal(session.responseFor('/mock-api/scripts/install-tools/executions').data.length, 2);
  assert.equal(session.responseFor('/mock-api/scripts/install-tools/execute', 'DELETE'), undefined);
  assert.equal(session.responseFor('/mock-api/scripts/install-tools/execute', 'POST', { server_ids: [fixtures.server.id], run_as: 'root' }).data.batch_id, 'demo-batch');
  assert.equal(session.responseFor('/mock-api/script-executions/101').data.status, 'running');
  session.finishExecution();
  assert.equal(session.responseFor('/mock-api/script-executions/101').data.exit_code, 0);
  assert.equal(fixtures.responseFor('/servers/demo-server/crons').data.length, 3);
  console.log('Capture fixtures passed; no browser or server was started.');
}

function loadPlaywright() {
  for (const candidate of [process.env.LAUNCHCTL_PLAYWRIGHT_PATH, 'playwright', 'playwright-core', '/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright'].filter(Boolean)) {
    try { return require(candidate); } catch { /* Try next installed runtime. */ }
  }
  throw new Error('Set LAUNCHCTL_PLAYWRIGHT_PATH to an installed Playwright module.');
}

async function startApp(appDir, baseURL) {
  const entry = path.join(appDir, '.output/server/index.mjs');
  if (!existsSync(entry)) throw new Error(`Build Nuxt first; missing ${entry}`);
  const url = new URL(baseURL);
  let output = '', spawnError;
  const child = spawn(process.execPath, [entry], {
    cwd: appDir, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOST: url.hostname, NITRO_HOST: url.hostname, PORT: url.port, NITRO_PORT: url.port,
      NUXT_PUBLIC_API_BASE: `${url.origin}/mock-api`, NUXT_PUBLIC_WS_BASE: `${url.origin.replace(/^http/, 'ws')}/mock-api` },
  });
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-8000); });
  child.stderr.on('data', chunk => { output = (output + chunk).slice(-8000); });
  child.on('error', error => { spawnError = error; });
  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) throw new Error(`Nuxt exited (${child.exitCode}): ${output}`);
      try {
        const response = await fetch(`${url.origin}/scripts`, { headers: { Cookie: 'auth_token=preview-token' }, signal: AbortSignal.timeout(1000) });
        if (response.ok) return child;
      } catch { /* Server is still starting. */ }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error(`Nuxt did not become ready: ${output}`);
  } catch (error) { child.kill('SIGTERM'); throw error; }
}

async function main() {
  if (process.argv.includes('--check')) return checkFixtures();
  const theme = process.env.LAUNCHCTL_CAPTURE_THEME || 'light';
  if (!['light', 'dark'].includes(theme)) throw new Error('Unsupported capture theme');
  const playwright = loadPlaywright();
  const appDir = path.resolve(process.env.LAUNCHCTL_CAPTURE_APP_DIR || path.join(__dirname, '..'));
  const baseURL = process.env.LAUNCHCTL_CAPTURE_URL || 'http://127.0.0.1:47831';
  const appOrigin = new URL(baseURL).origin;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)) throw new Error('Capture requires a local Nuxt URL.');
  const outputDir = path.resolve(process.env.LAUNCHCTL_CAPTURE_OUTPUT || path.join(__dirname, '../../artifacts/scripts-preview/screenshots'));
  await fs.mkdir(outputDir, { recursive: true });
  const report = { theme, appDir, baseURL, sampleData: true, captures: [], mockedMutations: [], blockedMutations: [], unknownAPI: [], pageErrors: [] };
  const session = fixtures.createSession();
  let app, browser, page;
  try {
    if (!process.env.LAUNCHCTL_CAPTURE_URL) app = await startApp(appDir, baseURL);
    const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const executablePath = process.env.CHROME_BIN || (existsSync(chrome) ? chrome : undefined);
    browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addCookies(fixtures.cookiesFor(baseURL));
    await context.addInitScript(theme => {
      localStorage.setItem('nuxt-color-mode', theme);
      class PreviewSocket extends EventTarget {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
        readyState = 0; bufferedAmount = 0; protocol = ''; extensions = ''; binaryType = 'blob';
        constructor(url) { super(); this.url = String(url); setTimeout(() => { this.readyState = 1; const event = new Event('open'); this.dispatchEvent(event); this.onopen?.(event); }, 0); }
        send() {}
        close() { this.readyState = 3; const event = new CloseEvent('close', { code: 1000, wasClean: true }); this.dispatchEvent(event); this.onclose?.(event); }
      }
      window.WebSocket = PreviewSocket;
    }, theme);
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      const method = request.method();
      // This one in-memory response opens the real execution monitor. No write
      // request is ever forwarded to an API or a server.
      if (url.origin === appOrigin && method === 'POST' && url.pathname === '/mock-api/scripts/install-tools/execute') {
        const mocked = session.responseFor(url.pathname, method, request.postDataJSON());
        report.mockedMutations.push(`${method} ${url.pathname}`);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mocked) });
      }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        report.blockedMutations.push(`${method} ${url.pathname}`);
        return route.abort('blockedbyclient');
      }
      const response = session.responseFor(url.pathname, method, undefined, url.searchParams);
      const isAPI = url.pathname.startsWith('/mock-api/') || (['fetch', 'xhr'].includes(request.resourceType()) && response !== undefined) || (['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '8080');
      if (isAPI) {
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': appOrigin, 'access-control-allow-headers': '*' } });
        if (!response) { report.unknownAPI.push(url.pathname); return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'No screenshot fixture' }) }); }
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': appOrigin }, body: JSON.stringify(response) });
      }
      if (url.origin === appOrigin || url.protocol === 'data:') return route.continue();
      return route.abort('blockedbyclient');
    });
    page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date('2026-12-01T09:00:00Z'));
    page.on('pageerror', error => report.pageErrors.push(error.message));
    const navigate = async route => { await page.goto(new URL(route, baseURL).href, { waitUntil: 'domcontentloaded' }); };
    const capture = async (file, fullPage = true) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
      if (report.unknownAPI.length || report.blockedMutations.length || report.pageErrors.length) throw new Error(`Capture checks failed: ${JSON.stringify(report)}`);
      const target = path.join(outputDir, file);
      await page.screenshot({ path: target, fullPage, animations: 'disabled' });
      report.captures.push({ file, route: new URL(page.url()).pathname + new URL(page.url()).search, viewport: page.viewportSize() });
      console.log(target);
    };
    await navigate('/scripts');
    await page.getByRole('heading', { name: fixtures.scripts[0].name, exact: true }).waitFor();
    await capture('01-script-library.png');
    await page.locator('article').filter({ hasText: fixtures.scripts[0].name }).getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('dialog').locator('.cm-content').waitFor();
    await capture('02-shell-script-editor.png', false);
    await page.keyboard.press('Escape');
    const firstScript = page.locator('article').filter({ hasText: fixtures.scripts[0].name });
    await firstScript.getByRole('button', { name: 'Run Script', exact: true }).click();
    await page.getByRole('dialog').getByRole('checkbox', { name: `Select ${fixtures.server.name}`, exact: true }).check();
    await capture('03-run-script.png', false);
    await page.getByRole('dialog').getByRole('button', { name: 'Run on 1 Server', exact: true }).click();
    await page.getByRole('dialog').locator('pre').filter({ hasText: 'Installing htop, jq and ncdu...' }).waitFor();
    await capture('04-live-execution-output.png', false);
    session.finishExecution();
    await page.getByRole('dialog').getByText('Exit code: 0', { exact: true }).waitFor();
    await capture('05-completed-execution.png', false);
    await page.keyboard.press('Escape');
    await page.route('**/mock-api/scripts/install-tools/executions?*summary=true*', route => route.fulfill({ status: 422, contentType: 'application/json', body: '{"success":false}' }), { times: 1 });
    await firstScript.getByRole('button', { name: 'History', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).waitFor();
    await capture('16-history-retry.png', false);
    await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('dialog').getByText('Exit: 100', { exact: true }).waitFor();
    await capture('06-execution-history.png', false);
    await page.getByRole('dialog').getByText(fixtures.server.name, { exact: true }).first().click();
    await page.getByRole('dialog').locator('pre').filter({ hasText: 'Monitoring tools are ready' }).waitFor();
    await capture('07-history-output.png', false);
    await page.keyboard.press('Escape');
    await navigate('/servers/demo-server?tab=scripts');
    await page.getByRole('button', { name: 'Schedule', exact: true }).first().waitFor();
    await capture('08-server-scripts.png');
    await page.getByRole('button', { name: 'Schedule', exact: true }).nth(1).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Edit as inline script', exact: true }).waitFor();
    await dialog.getByLabel('Daily', { exact: true }).click();
    await capture('09-saved-script-cron.png', false);
    await dialog.getByRole('button', { name: 'Edit as inline script', exact: true }).click();
    await dialog.locator('.cm-content[contenteditable="true"]').waitFor();
    await capture('10-inline-cron-script.png', false);
    await page.keyboard.press('Escape');
    await navigate('/servers/demo-server?tab=schedulers');
    await page.getByRole('row').filter({ hasText: fixtures.scripts[1].name }).waitFor();
    await capture('11-scheduler-list.png');
    await page.getByRole('row').filter({ hasText: fixtures.scripts[1].name }).getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Use latest library version', exact: true }).waitFor();
    await capture('12-edit-saved-cron-copy.png', false);
    await page.keyboard.press('Escape');
    await navigate('/servers/create');
    await page.getByRole('button', { name: 'Add saved script', exact: true }).waitFor();
    await page.locator('input#name').fill('production-web-02');
    await page.getByRole('button', { name: 'Add saved script', exact: true }).click();
    await page.getByRole('combobox', { name: 'Select a saved script', exact: true }).click();
    await page.getByRole('option', { name: fixtures.scripts[0].name, exact: true }).click();
    await page.getByRole('button', { name: 'Write a script', exact: true }).click();
    await page.locator('#setup-script-name-1').fill('Prepare shared application storage');
    const editor = page.locator('fieldset').nth(1).locator('.cm-content[contenteditable="true"]');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText('#!/usr/bin/env bash\nset -euo pipefail\n\ninstall -d -o captain -g captain /home/captain/shared\necho "Shared storage is ready"\n');
    await editor.blur();
    await capture('13-provisioning-scripts.png');
    const setupSection = page.locator('section').filter({ has: page.getByRole('button', { name: 'Write a script', exact: true }) });
    await setupSection.screenshot({ path: path.join(outputDir, '14-setup-script-details.png'), animations: 'disabled' });
    report.captures.push({ file: '14-setup-script-details.png', route: '/servers/create', detail: 'Setup scripts section', viewport: page.viewportSize() });
    await page.setViewportSize({ width: 390, height: 844 });
    await navigate('/scripts');
    await page.getByRole('heading', { name: fixtures.scripts[0].name, exact: true }).waitFor();
    await capture('15-script-library-mobile.png');
    await context.close();
  } catch (error) {
    report.failure = error instanceof Error ? error.message : String(error);
    if (page && !page.isClosed()) {
      await page.screenshot({ path: path.join(outputDir, 'capture-failure.png'), fullPage: true }).catch(() => {});
    }
    throw error;
  } finally {
    await fs.writeFile(path.join(outputDir, 'capture-report.json'), JSON.stringify(report, null, 2) + '\n');
    if (browser) await browser.close();
    if (app) app.kill('SIGTERM');
  }
}
module.exports = { main, checkFixtures };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
