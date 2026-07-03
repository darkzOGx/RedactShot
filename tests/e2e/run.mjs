import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const TEST_TIMEOUT_MS = 120_000;
const VIEWPORT = Object.freeze({ width: 900, height: 700, deviceScaleFactor: 1 });
const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const fixtureDir = dirname(fileURLToPath(import.meta.url));
const extensionAllowlist = Object.freeze([
  'manifest.json',
  'popup.html',
  'options.html',
  'onboarding.html',
  'review.html',
  'src',
  'styles',
  'vendor',
  'assets/icons'
]);
let browser;
let server;
let stagedExtensionRoot;
let timeoutId;

const timeout = new Promise((_, reject) => {
  timeoutId = setTimeout(() => reject(new Error(`e2e timed out after ${TEST_TIMEOUT_MS}ms`)), TEST_TIMEOUT_MS);
});

try {
  await Promise.race([run(), timeout]);
} catch (error) {
  process.exitCode = 1;
  console.error(error?.stack || error);
} finally {
  if (timeoutId) clearTimeout(timeoutId);
  if (browser) await browser.close().catch(() => {});
  if (server) await closeServer(server).catch(() => {});
  if (stagedExtensionRoot) await rm(stagedExtensionRoot, { recursive: true, force: true }).catch(() => {});
}

async function run() {
  const port = await startServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  stagedExtensionRoot = await stageExtensionForE2e();
  browser = await launchBrowser(stagedExtensionRoot);
  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === 'service_worker' && target.url().endsWith('background.js'),
    { timeout: 20_000 }
  );
  const worker = await workerTarget.worker();
  assert.ok(worker, 'extension service worker should be available');
  const extensionId = new URL(worker.url()).host;
  await assertLoadedStagedManifest(worker);

  await seedReviewSettings(extensionId);
  await closeAboutBlankPages();

  await scenarioCapture(baseUrl, extensionId, worker);
  await scenarioSnip(baseUrl, extensionId, worker);
  await scenarioFullPage(baseUrl, extensionId, worker);
}

async function startServer() {
  server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
      const pathname = requestUrl.pathname === '/tall.html' ? '/tall.html' : '/fixture.html';
      const body = await readFile(join(fixtureDir, pathname.slice(1)));
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(body);
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(error?.stack || String(error));
    }
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  return server.address().port;
}

async function stageExtensionForE2e() {
  const stageRoot = await mkdtemp(join(tmpdir(), 'redactshot-e2e-extension-'));
  for (const entry of extensionAllowlist) {
    const from = join(repoRoot, entry);
    const to = join(stageRoot, entry);
    await mkdir(dirname(to), { recursive: true });
    await cp(from, to, { recursive: true });
  }

  // captureVisibleTab requires activeTab from a real gesture or <all_urls>; this staged copy never ships.
  const manifestPath = join(stageRoot, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}
`);
  return stageRoot;
}

function launchBrowser(extensionRoot) {
  return puppeteer.launch({
    headless: true,
    defaultViewport: VIEWPORT,
    args: [
      `--disable-extensions-except=${extensionRoot}`,
      `--load-extension=${extensionRoot}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-features=DisableLoadExtensionCommandLineSwitch'
    ]
  });
}

async function assertLoadedStagedManifest(worker) {
  const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
  assert.deepEqual(
    manifest.host_permissions,
    ['<all_urls>'],
    'e2e should load the staged manifest with test-only capture permission'
  );
}

async function seedReviewSettings(extensionId) {
  const page = await browser.newPage();
  try {
    await page.goto(`chrome-extension://${extensionId}/options.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.setItem('redactshot.settings.v1', JSON.stringify({
        ocrEnabled: false,
        categories: { faces: false }
      }));
    });
  } finally {
    await closePage(page);
  }
}

async function scenarioCapture(baseUrl, extensionId, worker) {
  const fixture = await openFixture(`${baseUrl}/fixture.html`);
  let review;
  try {
    const seen = currentReviewUrls(extensionId);
    const result = await worker.evaluate(() => self.__redactshotTest.captureCurrentTab());
    assert.ok(result?.id, 'capture should return a capture id');
    review = await waitForReviewPage(extensionId, seen);
    await assertReviewLoaded(review);
    const listText = await detectedListText(review);
    assert.match(listText, /email/i, `capture detections should include EMAIL, got: ${listText}`);
    assert.match(listText, /card/i, `capture detections should include CARD, got: ${listText}`);
    console.log('PASS capture');
  } catch (error) {
    throw withContext(error, 'capture scenario failed');
  } finally {
    await closePage(review);
    await closePage(fixture);
  }
}

async function scenarioSnip(baseUrl, extensionId, worker) {
  const fixture = await openFixture(`${baseUrl}/fixture.html`);
  let review;
  try {
    const dpr = await fixture.evaluate(() => window.devicePixelRatio || 1);
    const seen = currentReviewUrls(extensionId);
    await worker.evaluate(() => {
      self.__redactshotTestSnip = self.__redactshotTest.snipCaptureCurrentTab();
      return true;
    });
    await waitForSnipOverlay(fixture);
    await fixture.mouse.move(100, 100);
    await fixture.mouse.down();
    await fixture.mouse.move(500, 400, { steps: 12 });
    await fixture.mouse.up();
    const result = await worker.evaluate(() => self.__redactshotTestSnip);
    assert.ok(result?.id, 'snip should return a capture id');
    review = await waitForReviewPage(extensionId, seen);
    await assertReviewLoaded(review);
    const dims = await canvasDimensions(review);
    assertApprox(dims.width, 400 * dpr, 4, `snip canvas width should be about ${400 * dpr}px, got ${dims.width}`);
    assertApprox(dims.height, 300 * dpr, 4, `snip canvas height should be about ${300 * dpr}px, got ${dims.height}`);
    console.log('PASS snip');
  } catch (error) {
    throw withContext(error, 'snip scenario failed');
  } finally {
    await closePage(review);
    await closePage(fixture);
  }
}

async function scenarioFullPage(baseUrl, extensionId, worker) {
  const fixture = await openFixture(`${baseUrl}/tall.html`);
  let review;
  try {
    const metrics = await fixture.evaluate(() => ({
      viewportHeight: window.innerHeight,
      dpr: window.devicePixelRatio || 1
    }));
    const seen = currentReviewUrls(extensionId);
    const result = await worker.evaluate(() => self.__redactshotTest.captureFullPage());
    assert.ok(result?.id, 'full-page capture should return a capture id');
    review = await waitForReviewPage(extensionId, seen);
    await assertReviewLoaded(review);
    const dims = await canvasDimensions(review);
    assert.ok(dims.height > dims.width, `full-page canvas should be tall, got ${dims.width}x${dims.height}`);
    assert.ok(dims.height > metrics.viewportHeight * metrics.dpr, `full-page canvas should exceed one viewport, got ${dims.height}`);
    const listText = await detectedListText(review);
    assert.match(listText, /email/i, `full-page detections should include EMAIL, got: ${listText}`);
    console.log('PASS full-page');
  } catch (error) {
    throw withContext(error, 'full-page scenario failed');
  } finally {
    await closePage(review);
    await closePage(fixture);
  }
}

async function openFixture(url) {
  const page = await browser.newPage();
  await page.setViewport(VIEWPORT);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await page.evaluate(() => window.focus());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
  return page;
}

async function waitForReviewPage(extensionId, seen) {
  const prefix = `chrome-extension://${extensionId}/review.html`;
  const predicate = (target) => target.type() === 'page' && target.url().startsWith(prefix) && !seen.has(target.url());
  const target = browser.targets().find(predicate)
    || await browser.waitForTarget(predicate, { timeout: 25_000 });
  const page = await target.page();
  assert.ok(page, 'review target should resolve to a page');
  await page.bringToFront();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#redactionCanvas');
    return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
  }, { timeout: 20_000 });
  return page;
}

async function assertReviewLoaded(page) {
  await page.waitForFunction(() => !document.body.innerText.includes('Loading capture'), { timeout: 20_000 }).catch(() => {});
  const bodyText = await page.evaluate(() => document.body.innerText);
  assert.equal(bodyText.includes('Load failed'), false, `review page reported Load failed: ${bodyText}`);
}

async function detectedListText(page) {
  await page.waitForFunction(() => {
    const list = document.querySelector('#detectedList');
    return Boolean(list && list.innerText.trim() && !list.innerText.includes('No sensitive regions detected yet'));
  }, { timeout: 20_000 });
  return page.$eval('#detectedList', (list) => list.innerText);
}

async function waitForSnipOverlay(page) {
  await page.waitForFunction(() => Array.from(document.documentElement.children).some((element) => {
    const style = getComputedStyle(element);
    return style.position === 'fixed' && style.zIndex === '2147483647';
  }), { timeout: 10_000 });
}

async function canvasDimensions(page) {
  return page.$eval('#redactionCanvas', (canvas) => ({
    width: canvas.width,
    height: canvas.height
  }));
}

function currentReviewUrls(extensionId) {
  const prefix = `chrome-extension://${extensionId}/review.html`;
  return new Set(browser.targets()
    .filter((target) => target.type() === 'page' && target.url().startsWith(prefix))
    .map((target) => target.url()));
}

async function closeAboutBlankPages() {
  for (const page of await browser.pages()) {
    if (page.url() === 'about:blank') await closePage(page);
  }
}

async function closePage(page) {
  if (page && !page.isClosed()) await page.close().catch(() => {});
}

function closeServer(serverToClose) {
  return new Promise((resolveClose, rejectClose) => {
    serverToClose.close((error) => error ? rejectClose(error) : resolveClose());
  });
}

function assertApprox(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, message);
}

function withContext(error, message) {
  const wrapped = new Error(`${message}: ${error?.message || error}`);
  wrapped.stack = `${wrapped.message}\n${error?.stack || ''}`;
  return wrapped;
}