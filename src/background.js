import { putCapture } from './sessionStore.js';

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'capture') {
    captureCurrentTab().catch((error) => console.error('[RedactShot] command capture failed', error));
  }
  if (command === 'snip') {
    snipCaptureCurrentTab().catch((error) => console.error('[RedactShot] command snip failed', error));
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'CAPTURE_CURRENT_TAB') {
    captureCurrentTab()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'SNIP_CAPTURE_TAB') {
    snipCaptureCurrentTab()
      .then((result) => sendResponse(result ? { ok: true, ...result } : { ok: false, error: 'Selection cancelled.' }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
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

async function snipCaptureCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id == null) throw new Error('No active tab is available to capture.');

  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  const domScan = await collectVisibleTextBoxes(tab.id);

  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: snipperOverlay,
    args: [dataUrl]
  });

  const snip = result?.result;
  if (!snip) return null;

  const filteredWords = filterDomWordsToRegion(domScan.words || [], snip.region);

  const id = crypto.randomUUID();
  await putCapture({
    id,
    dataUrl: snip.croppedDataUrl,
    createdAt: Date.now(),
    domWords: filteredWords,
    viewport: {
      width: snip.region.w,
      height: snip.region.h,
      devicePixelRatio: domScan.viewport?.devicePixelRatio || 1,
      scrollX: (domScan.viewport?.scrollX || 0) + snip.region.x,
      scrollY: (domScan.viewport?.scrollY || 0) + snip.region.y
    },
    source: {
      tabId: tab.id,
      windowId: tab.windowId
    }
  });

  await chrome.tabs.create({ url: chrome.runtime.getURL(`review.html?id=${encodeURIComponent(id)}`) });
  return { id };
}

function filterDomWordsToRegion(words, region) {
  return words
    .filter((w) => w.x + w.w > region.x && w.x < region.x + region.w && w.y + w.h > region.y && w.y < region.y + region.h)
    .map((w) => ({
      ...w,
      x: w.x - region.x,
      y: w.y - region.y
    }));
}

function snipperOverlay(screenshotDataUrl) {
  return new Promise((resolve) => {
    const container = document.createElement('div');
    Object.assign(container.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      cursor: 'crosshair',
      userSelect: 'none',
      WebkitUserSelect: 'none',
      backgroundImage: `url("${screenshotDataUrl}")`,
      backgroundSize: '100% 100%',
      backgroundRepeat: 'no-repeat'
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

    function cleanup() {
      container.remove();
      document.removeEventListener('keydown', onKeyDown, true);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
        resolve(null);
      }
    }
    document.addEventListener('keydown', onKeyDown, true);

    container.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      container.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      tint.style.opacity = '0';
      hint.style.display = 'none';
      sel.style.display = 'block';
      dims.style.display = 'block';
    });

    container.addEventListener('pointermove', (e) => {
      if (!start) return;
      const rect = normRect(start.x, start.y, e.clientX, e.clientY);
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
    });

    container.addEventListener('pointerup', (e) => {
      if (!start) return;
      const rect = normRect(start.x, start.y, e.clientX, e.clientY);
      start = null;
      cleanup();

      if (rect.w < 10 || rect.h < 10) {
        resolve(null);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const sx = img.naturalWidth / window.innerWidth;
        const sy = img.naturalHeight / window.innerHeight;
        const cx = Math.round(rect.x * sx);
        const cy = Math.round(rect.y * sy);
        const cw = Math.round(rect.w * sx);
        const ch = Math.round(rect.h * sy);

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);

        resolve({
          croppedDataUrl: canvas.toDataURL('image/png'),
          region: rect
        });
      };
      img.onerror = () => resolve(null);
      img.src = screenshotDataUrl;
    });

    function normRect(x1, y1, x2, y2) {
      return {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1)
      };
    }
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
