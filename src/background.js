import { putCapture } from './sessionStore.js';
import { dedupeWords, maxCapturedCssHeight, planScrollSteps } from './fullPage.js';
import { computeCropRect, filterDomWordsToRegion } from './snip.js';

let badgeClearTimer = null;

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'capture') {
    captureCurrentTab().catch((error) => reportCaptureFailure('[RedactShot] command capture failed', error));
  }
  if (command === 'snip') {
    snipCaptureCurrentTab().catch((error) => reportCaptureFailure('[RedactShot] command snip failed', error));
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'CAPTURE_CURRENT_TAB') {
    captureCurrentTab()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'CAPTURE_FULL_PAGE') {
    captureFullPage()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'SNIP_CAPTURE_TAB') {
    preflightActiveTabScript()
      .then(() => {
        sendResponse({ ok: true, started: true });
        snipCaptureCurrentTab().catch((error) => reportCaptureFailure('[RedactShot] detached snip failed', error));
      })
      .catch((error) => sendResponse({ ok: false, error: formatPreflightError(error) }));
    return true;
  }
  return false;
});

async function captureCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id == null) throw new Error('No active tab is available to capture.');

  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  const domScan = await collectVisibleTextBoxes(tab.id);

  const id = crypto.randomUUID();
  await putCapture({
    id,
    dataUrl,
    createdAt: Date.now(),
    domWords: domScan.words,
    viewport: domScan.viewport,
    source: {
      tabId: tab.id,
      windowId: tab.windowId
    }
  });

  await chrome.tabs.create({ url: chrome.runtime.getURL(`review.html?id=${encodeURIComponent(id)}`) });
  return { id };
}

async function captureFullPage() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id == null) throw new Error('No active tab is available to capture.');

  const probe = await probeFullPage(tab.id);
  const cap = Math.max(probe.innerHeight, maxCapturedCssHeight(probe.innerWidth, probe.dpr));
  const steps = planScrollSteps(probe.totalHeight, probe.innerHeight, cap);
  const truncated = cap < probe.totalHeight;
  const segments = [];

  try {
    for (let i = 0; i < steps.length; i += 1) {
      const step = await scrollFullPageStep(tab.id, steps[i], i > 0);
      await delay(600);
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const domScan = await collectVisibleTextBoxes(tab.id);
      const scrollY = step.scrollY;
      const words = (domScan.words || []).map((word) => ({ ...word, y: word.y + scrollY }));
      segments.push({ dataUrl, scrollY, words });
    }
  } finally {
    await cleanupFullPageCapture(tab.id, probe.originalScrollY).catch((error) => console.warn('[RedactShot] full-page cleanup skipped', error));
  }

  if (!segments.length) throw new Error('No full-page segments were captured.');
  const lastStep = steps[steps.length - 1] || 0;
  const capturedCssHeight = Math.min(probe.totalHeight, cap, lastStep + probe.innerHeight);
  const dataUrl = await stitchFullPageSegments(segments, probe, capturedCssHeight);
  const domWords = dedupeWords(segments.flatMap((segment) => segment.words));

  const id = crypto.randomUUID();
  await putCapture({
    id,
    dataUrl,
    createdAt: Date.now(),
    domWords,
    viewport: {
      width: probe.innerWidth,
      height: capturedCssHeight,
      devicePixelRatio: probe.dpr,
      scrollX: 0,
      scrollY: 0
    },
    meta: {
      fullPage: true,
      truncated
    },
    source: {
      tabId: tab.id,
      windowId: tab.windowId
    }
  });

  await chrome.tabs.create({ url: chrome.runtime.getURL(`review.html?id=${encodeURIComponent(id)}`) });
  return { id };
}

async function snipCaptureCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id == null) throw new Error('No active tab is available to capture.');

  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: snipperOverlay
  });

  const snip = result?.result;
  if (!snip) return null;

  const region = snip.region;
  const overlayViewport = snip.viewport;
  const [domScan, dataUrl] = await Promise.all([
    collectVisibleTextBoxes(tab.id),
    chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })
  ]);
  const croppedDataUrl = await cropCapturedDataUrl(dataUrl, region, overlayViewport);
  const filteredWords = filterDomWordsToRegion(domScan.words || [], region);

  const id = crypto.randomUUID();
  await putCapture({
    id,
    dataUrl: croppedDataUrl,
    createdAt: Date.now(),
    domWords: filteredWords,
    viewport: {
      width: region.w,
      height: region.h,
      devicePixelRatio: overlayViewport?.devicePixelRatio || 1,
      scrollX: (overlayViewport?.scrollX || 0) + region.x,
      scrollY: (overlayViewport?.scrollY || 0) + region.y
    },
    source: {
      tabId: tab.id,
      windowId: tab.windowId
    }
  });

  await chrome.tabs.create({ url: chrome.runtime.getURL(`review.html?id=${encodeURIComponent(id)}`) });
  return { id };
}

async function probeFullPage(tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: fullPageProbe
  });
  return result?.result;
}

async function scrollFullPageStep(tabId, y, hideTagged) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: fullPageScrollStep,
    args: [y, hideTagged]
  });
  return result?.result || { scrollY: y };
}

async function cleanupFullPageCapture(tabId, originalScrollY) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: fullPageCleanup,
    args: [originalScrollY]
  });
}

async function stitchFullPageSegments(segments, probe, capturedCssHeight) {
  const [firstSegment, ...remainingSegments] = segments;
  if (!firstSegment) throw new Error('No full-page bitmaps were decoded.');
  const firstBitmap = await createImageBitmap(dataUrlToBlob(firstSegment.dataUrl));
  try {
    const scale = firstBitmap.width / probe.innerWidth;
    const canvas = new OffscreenCanvas(firstBitmap.width, Math.round(capturedCssHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare full-page canvas.');
    ctx.drawImage(firstBitmap, 0, Math.round(firstSegment.scrollY * scale));
    for (const segment of remainingSegments) {
      let bitmap;
      try {
        bitmap = await createImageBitmap(dataUrlToBlob(segment.dataUrl));
        ctx.drawImage(bitmap, 0, Math.round(segment.scrollY * scale));
      } finally {
        bitmap?.close?.();
      }
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return blobToDataUrl(blob);
  } finally {
    firstBitmap.close?.();
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fullPageProbe() {
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    originalScrollY: window.scrollY,
    totalHeight: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0)
  };
}

function fullPageScrollStep(y, hideTagged) {
  const attr = 'data-redactshot-hidden';
  if (hideTagged) {
    document.querySelectorAll(`[${attr}]`).forEach((element) => { element.style.visibility = 'hidden'; });
  } else {
    const elements = document.querySelectorAll('*');
    const limit = Math.min(elements.length, 4000);
    for (let i = 0; i < limit; i += 1) {
      const element = elements[i];
      if (element === document.documentElement) continue;
      const position = getComputedStyle(element).position;
      if (position === 'fixed' || position === 'sticky') element.setAttribute(attr, '1');
    }
  }
  window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  return { scrollY: window.scrollY };
}

function fullPageCleanup(originalScrollY) {
  const attr = 'data-redactshot-hidden';
  document.querySelectorAll(`[${attr}]`).forEach((element) => {
    element.style.visibility = '';
    element.removeAttribute(attr);
  });
  window.scrollTo({ top: originalScrollY, left: 0, behavior: 'instant' });
}

async function preflightActiveTabScript() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id == null) throw new Error('No active tab is available to capture.');
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => true
  });
}

function formatPreflightError(error) {
  const detail = error?.message || String(error || '');
  return detail ? `RedactShot can't run on this page. ${detail}` : "RedactShot can't run on this page.";
}

async function cropCapturedDataUrl(dataUrl, region, viewport) {
  const blob = dataUrlToBlob(dataUrl);
  const bitmap = await createImageBitmap(blob);
  try {
    const crop = computeCropRect(region, viewport, bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(crop.w, crop.h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare snip canvas.');
    ctx.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    const croppedBlob = await canvas.convertToBlob({ type: 'image/png' });
    return blobToDataUrl(croppedBlob);
  } finally {
    bitmap.close?.();
  }
}

function dataUrlToBlob(dataUrl) {
  const value = String(dataUrl);
  const commaIndex = value.indexOf(',');
  const header = commaIndex >= 0 ? value.slice(0, commaIndex) : '';
  const payload = commaIndex >= 0 ? value.slice(commaIndex + 1) : '';
  const mime = header.match(/^data:([^;]+);base64$/)?.[1] || 'image/png';
  const binary = atob(payload || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function blobToDataUrl(blob) {
  const base64 = arrayBufferToBase64(await blob.arrayBuffer());
  return `data:${blob.type || 'image/png'};base64,${base64}`;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function reportCaptureFailure(label, error) {
  console.error(label, error);
  showFailureBadge(error);
}

function showFailureBadge(error) {
  const message = error?.message || String(error || 'Capture failed.');
  clearTimeout(badgeClearTimer);
  safeAction(chrome.action.setBadgeText({ text: '!' }));
  safeAction(chrome.action.setBadgeBackgroundColor({ color: '#E5484D' }));
  safeAction(chrome.action.setTitle({ title: `RedactShot: ${message}` }));
  badgeClearTimer = setTimeout(() => {
    safeAction(chrome.action.setBadgeText({ text: '' }));
    safeAction(chrome.action.setBadgeBackgroundColor({ color: [0, 0, 0, 0] }));
    safeAction(chrome.action.setTitle({ title: 'RedactShot' }));
  }, 5000);
}

function safeAction(actionPromise) {
  Promise.resolve(actionPromise).catch(() => {});
}

function snipperOverlay() {
  return new Promise((resolve) => {
    const previous = window.__redactshotSnipActive;
    if (previous && typeof previous.cancel === 'function') previous.cancel();

    const container = document.createElement('div');
    Object.assign(container.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      cursor: 'crosshair',
      userSelect: 'none',
      WebkitUserSelect: 'none'
    });

    const tint = document.createElement('div');
    Object.assign(tint.style, {
      position: 'absolute',
      inset: '0',
      background: 'rgba(0, 0, 0, 0.5)',
      transition: 'opacity 0.15s ease'
    });

    const sel = document.createElement('div');
    Object.assign(sel.style, {
      position: 'absolute',
      display: 'none',
      border: '2px solid #3DDC84',
      boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
      zIndex: '1',
      pointerEvents: 'none'
    });

    const hint = document.createElement('div');
    Object.assign(hint.style, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      color: '#F4F6FA',
      fontSize: '15px',
      fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Code", Consolas, monospace',
      fontWeight: '600',
      letterSpacing: '-0.02em',
      textShadow: '0 2px 12px rgba(0,0,0,0.95)',
      pointerEvents: 'none',
      zIndex: '2',
      textAlign: 'center',
      whiteSpace: 'pre-line',
      lineHeight: '1.8'
    });
    hint.textContent = 'Drag to select region\nEsc to cancel';

    const dims = document.createElement('div');
    Object.assign(dims.style, {
      position: 'absolute',
      display: 'none',
      color: '#3DDC84',
      fontSize: '12px',
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      fontWeight: '600',
      textShadow: '0 1px 4px rgba(0,0,0,0.9)',
      pointerEvents: 'none',
      zIndex: '2',
      whiteSpace: 'nowrap'
    });

    container.append(tint, sel, hint, dims);
    document.documentElement.append(container);

    let start = null;
    let activePointerId = null;
    let settled = false;
    const scrollOptions = { passive: false, capture: true };
    const active = { cancel: () => finish(null) };
    window.__redactshotSnipActive = active;

    function cleanup() {
      releasePointer();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('wheel', preventScroll, scrollOptions);
      document.removeEventListener('touchmove', preventScroll, scrollOptions);
      if (window.__redactshotSnipActive === active) delete window.__redactshotSnipActive;
      container.remove();
    }

    function finish(value) {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    }

    function finishSelection(region) {
      if (settled) return;
      settled = true;
      cleanup();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve({
            region,
            viewport: {
              width: window.innerWidth,
              height: window.innerHeight,
              devicePixelRatio: window.devicePixelRatio || 1,
              scrollX: window.scrollX,
              scrollY: window.scrollY
            }
          });
        });
      });
    }

    function preventScroll(e) {
      e.preventDefault();
      e.stopPropagation();
    }

    function onKeyDown(e) {
      const scrollKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'PageUp', 'PageDown', 'Home', 'End'];
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
        return;
      }
      if (scrollKeys.includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }

    function onPointerDown(e) {
      e.preventDefault();
      e.stopPropagation();
      activePointerId = e.pointerId;
      container.setPointerCapture(e.pointerId);
      start = pointFromEvent(e);
      tint.style.opacity = '0';
      hint.style.display = 'none';
      sel.style.display = 'block';
      dims.style.display = 'block';
    }

    function onPointerMove(e) {
      if (!start) return;
      const point = pointFromEvent(e);
      const rect = normRect(start.x, start.y, point.x, point.y);
      Object.assign(sel.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`
      });
      dims.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)}`;
      Object.assign(dims.style, {
        left: `${rect.x}px`,
        top: `${rect.y + rect.h + 8}px`
      });
    }

    function onPointerUp(e) {
      if (!start) return;
      const point = pointFromEvent(e);
      const rect = normRect(start.x, start.y, point.x, point.y);
      start = null;
      releasePointer();

      if (rect.w < 10 || rect.h < 10) {
        finish(null);
        return;
      }

      finishSelection(rect);
    }

    function onPointerCancel() {
      start = null;
      releasePointer();
      finish(null);
    }

    function releasePointer() {
      if (activePointerId == null) return;
      try {
        container.releasePointerCapture(activePointerId);
      } catch (_error) {}
      activePointerId = null;
    }

    function pointFromEvent(e) {
      return {
        x: clamp(e.clientX, 0, window.innerWidth),
        y: clamp(e.clientY, 0, window.innerHeight)
      };
    }

    function normRect(x1, y1, x2, y2) {
      return {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1)
      };
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('wheel', preventScroll, scrollOptions);
    document.addEventListener('touchmove', preventScroll, scrollOptions);
  });
}

async function collectVisibleTextBoxes(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: pageTextCollector
    });
    return result?.result || { words: [], viewport: null };
  } catch (error) {
    console.warn('[RedactShot] DOM text scan skipped', error);
    return { words: [], viewport: null, error: error?.message || String(error) };
  }
}

function pageTextCollector() {
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY
  };

  const words = [];
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (!isVisible(parent)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let node;
  while ((node = walker.nextNode())) {
    collectNodeWords(node, words);
    if (words.length > 2500) break;
  }

  collectFormFields(words);
  return { words, viewport };

  function isVisible(element) {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom >= 0 && rect.right >= 0 && rect.top <= window.innerHeight && rect.left <= window.innerWidth;
  }

  function collectNodeWords(textNode, out) {
    const text = textNode.nodeValue || '';
    const regex = /[^\s]+/g;
    let match;
    while ((match = regex.exec(text))) {
      const range = document.createRange();
      range.setStart(textNode, match.index);
      range.setEnd(textNode, match.index + match[0].length);
      const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);
      range.detach?.();
      for (const rect of rects) {
        if (!intersectsViewport(rect)) continue;
        out.push({
          text: match[0],
          x: rect.left,
          y: rect.top,
          w: rect.width,
          h: rect.height,
          confidence: 1,
          source: 'dom'
        });
      }
    }
  }

  function collectFormFields(out) {
    const fields = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"]'));
    for (const field of fields) {
      if (!isVisible(field)) continue;
      const rect = field.getBoundingClientRect();
      if (!intersectsViewport(rect)) continue;
      const tag = field.tagName?.toLowerCase();
      const type = String(field.getAttribute('type') || '').toLowerCase();
      const nameBits = [field.name, field.id, field.autocomplete, field.ariaLabel, field.placeholder, type].filter(Boolean).join(' ');
      const rawValue = tag === 'input' || tag === 'textarea' ? field.value : field.textContent;
      const value = type === 'password' ? 'password field' : String(rawValue || nameBits || '').trim();
      if (!value && !nameBits) continue;
      out.push({
        text: value || nameBits,
        x: rect.left,
        y: rect.top,
        w: rect.width,
        h: rect.height,
        confidence: 1,
        source: 'dom-field',
        hint: nameBits
      });
    }
  }

  function intersectsViewport(rect) {
    return rect.right >= 0 && rect.bottom >= 0 && rect.left <= window.innerWidth && rect.top <= window.innerHeight;
  }
}

// Test harness hook: only the extension service worker can read this global; web pages cannot reach SW globals.
self.__redactshotTest = { captureCurrentTab, snipCaptureCurrentTab, captureFullPage };
