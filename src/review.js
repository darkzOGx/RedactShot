import { detectSensitive } from './detector.js';
import { extractOcrWords } from './ocrWords.js';
import { renderRedactedCanvas } from './redactor.js';
import { buildTypeGroups, formatTypeLabel, setGroupSelection } from './reviewGroups.js';
import { getCapture } from './sessionStore.js';
import { loadSettings } from './settings.js';

const state = {
  capture: null,
  image: null,
  boxes: [],
  settings: loadSettings(),
  addMode: false,
  dragStart: null,
  defaultActionDone: false,
  zoom: null,
  layersVisible: true,
  collapsedGroups: new Set(),
  expandedGroups: new Set(),
  searchQuery: '',
  categoryFilter: '',
  confidenceFilter: 0
};

const canvas = document.getElementById('redactionCanvas');
const canvasWrap = document.getElementById('canvasWrap');
const canvasScroll = document.getElementById('canvasScroll');
const overlay = document.getElementById('overlay');
const list = document.getElementById('detectedList');
const topCount = document.getElementById('topCount');
const scanStatus = document.getElementById('scanStatus');
const detectionsSummary = document.getElementById('detectionsSummary');
const bottomStatus = document.getElementById('bottomStatus');
const styleSelect = document.getElementById('styleSelect');
const searchInput = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const confidenceFilter = document.getElementById('confidenceFilter');
const selectAllBtn = document.getElementById('selectAllBtn');
const deselectAllBtn = document.getElementById('deselectAllBtn');
const addBoxButton = document.getElementById('addBoxButton');
const copyButton = document.getElementById('copyButton');
const downloadButton = document.getElementById('downloadButton');
const layersToggle = document.getElementById('layersToggle');
const zoomIn = document.getElementById('zoomIn');
const zoomOut = document.getElementById('zoomOut');
const zoomFit = document.getElementById('zoomFit');
const zoomFull = document.getElementById('zoomFull');
const zoomLevel = document.getElementById('zoomLevel');
const toast = document.getElementById('toast');

styleSelect.value = state.settings.redactionStyle;
styleSelect.addEventListener('change', () => {
  state.settings.redactionStyle = styleSelect.value;
  render();
});

searchInput.addEventListener('input', () => {
  state.searchQuery = searchInput.value.trim().toLowerCase();
  renderList();
});

categoryFilter.addEventListener('change', () => {
  state.categoryFilter = categoryFilter.value;
  renderList();
});

confidenceFilter.addEventListener('change', () => {
  state.confidenceFilter = Number(confidenceFilter.value) / 100;
  renderList();
});

selectAllBtn.addEventListener('click', () => {
  for (const box of state.boxes) box.selected = true;
  render();
});

deselectAllBtn.addEventListener('click', () => {
  for (const box of state.boxes) box.selected = false;
  render();
});

addBoxButton.addEventListener('click', () => {
  state.addMode = !state.addMode;
  addBoxButton.classList.toggle('active', state.addMode);
  addBoxButton.textContent = state.addMode ? 'Drag on Preview' : '+ Add Box';
  renderOverlay();
  showToast(state.addMode ? 'Drag over the preview to add a manual box.' : 'Manual add mode off.');
});

copyButton.addEventListener('click', () => copyCurrentPng());
downloadButton.addEventListener('click', () => downloadCurrentPng());

layersToggle.addEventListener('click', () => {
  state.layersVisible = !state.layersVisible;
  overlay.classList.toggle('hidden', !state.layersVisible);
  layersToggle.classList.toggle('off', !state.layersVisible);
});

zoomIn.addEventListener('click', () => changeZoom(10));
zoomOut.addEventListener('click', () => changeZoom(-10));
zoomFit.addEventListener('click', () => setZoom(null));
zoomFull.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else canvasScroll.requestFullscreen?.().catch(() => {});
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    searchInput.focus();
  }
});

window.addEventListener('resize', () => {
  applyZoom();
  renderOverlay();
});

overlay.addEventListener('pointerdown', onOverlayPointerDown);

init().catch((error) => {
  setScanStatus('Load failed', error?.message || String(error), false);
  list.innerHTML = `<div class="empty-state">${escapeHtml(error?.message || String(error))}</div>`;
});

async function init() {
  const id = new URL(location.href).searchParams.get('id');
  if (!id) throw new Error('Missing capture id. Capture a tab from the extension popup first.');
  state.capture = await getCapture(id);
  if (!state.capture) throw new Error('Capture expired. Please capture the tab again.');
  state.image = await loadImage(state.capture.dataUrl);
  renderRedactedCanvas(canvas, state.image, state.boxes, state.settings.redactionStyle);
  applyZoom();

  setScanStatus('Scanning', 'DOM text scan...');
  const domBoxes = detectDomWords();
  mergeBoxes(domBoxes);
  render();
  if (state.capture.meta?.truncated) {
    showToast('Page was longer than the capture limit; the top portion was captured.');
  }

  await runAsyncScans();
  populateCategoryFilter();
  maybeRunDefaultAction();
}

function detectDomWords() {
  const words = mapDomWordsToImage(state.capture.domWords || []);
  return detectSensitive(words, {
    categories: state.settings.categories,
    aggressiveOcr: true
  });
}

function mapDomWordsToImage(words) {
  const viewport = state.capture.viewport;
  if (!viewport || !viewport.width || !viewport.height) return [];
  const sx = state.image.naturalWidth / viewport.width;
  const sy = state.image.naturalHeight / viewport.height;
  return words.map((word) => ({
    ...word,
    x: word.x * sx,
    y: word.y * sy,
    w: word.w * sx,
    h: word.h * sy,
    source: word.source || 'dom'
  }));
}

async function runAsyncScans() {
  const tasks = [];
  const ocrTooLarge = state.settings.ocrEnabled !== false && isImageTooLargeForOcr();
  if (ocrTooLarge) {
    setOcrTooLargeStatus();
  } else if (state.settings.ocrEnabled !== false) {
    tasks.push(runOcrScan());
  }
  if (state.settings.categories.faces !== false) tasks.push(runFaceScan());
  if (!tasks.length) {
    if (!ocrTooLarge) setScanStatus('Ready', 'Manual review enabled.');
    return;
  }
  await Promise.allSettled(tasks);
  if (ocrTooLarge) {
    setOcrTooLargeStatus();
    return;
  }
  const selected = state.boxes.filter((box) => box.selected !== false).length;
  setScanStatus('Ready', `${selected} items selected.`);
}

async function runOcrScan() {
  if (isImageTooLargeForOcr()) {
    setOcrTooLargeStatus();
    return;
  }
  if (!window.Tesseract?.createWorker) {
    setScanStatus('OCR skipped', 'Tesseract runtime unavailable.', false);
    return;
  }

  let worker;
  try {
    const local = (path) => chrome.runtime.getURL(path);
    worker = await window.Tesseract.createWorker(state.settings.ocrLanguage || 'eng', 1, {
      workerPath: local('vendor/tesseract/worker.min.js'),
      corePath: local('vendor/tesseract/core/'),
      langPath: local('vendor/tesseract/lang/'),
      workerBlobURL: false,
      logger: (message) => {
        if (message.status) {
          const pct = Number.isFinite(message.progress) ? ` ${Math.round(message.progress * 100)}%` : '';
          setScanStatus('OCR', `${message.status}${pct}`);
        }
      }
    });

    await worker.setParameters({ preserve_interword_spaces: '1' });

    const blob = await dataUrlToBlob(state.capture.dataUrl);
    const result = await worker.recognize(blob, {}, { text: true, tsv: true });
    const ocrWords = extractOcrWords(result);
    const ocrBoxes = detectSensitive(ocrWords, {
      categories: state.settings.categories,
      aggressiveOcr: true
    });
    mergeBoxes(ocrBoxes.map((box) => ({ ...box, source: 'ocr' })));
    render();
    populateCategoryFilter();
  } catch (error) {
    console.warn('[RedactShot] OCR scan failed', error);
    setScanStatus('OCR unavailable', 'DOM scan and manual boxes are still available.', false);
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
}

function isImageTooLargeForOcr() {
  return state.image && state.image.naturalWidth * state.image.naturalHeight > 30_000_000;
}

function setOcrTooLargeStatus() {
  setScanStatus('OCR skipped', 'Image too large for OCR; DOM scan and manual boxes are available.', false);
}

async function runFaceScan() {
  if (!('FaceDetector' in window)) return;
  try {
    setScanStatus('Scanning', 'Face pass...');
    const detector = new FaceDetector({ fastMode: true, maxDetectedFaces: 20 });
    const blob = await dataUrlToBlob(state.capture.dataUrl);
    const bitmap = await createImageBitmap(blob);
    const faces = await detector.detect(bitmap);
    const faceBoxes = faces.map((face, index) => {
      const rect = face.boundingBox;
      return {
        id: `face-${index}-${Math.round(rect.x)}-${Math.round(rect.y)}`,
        x: rect.x, y: rect.y, w: rect.width, h: rect.height,
        type: 'FACE', confidence: 0.92, text: 'face',
        selected: true, source: 'browser-face-detector'
      };
    });
    mergeBoxes(faceBoxes);
    render();
  } catch (error) {
    console.warn('[RedactShot] face scan failed', error);
  }
}

function mergeBoxes(nextBoxes) {
  for (const box of nextBoxes) {
    const incoming = { ...box, id: box.id || crypto.randomUUID(), selected: box.selected !== false };
    const duplicate = state.boxes.find((existing) => existing.type === incoming.type && shouldMergeBoxes(existing, incoming));
    if (!duplicate) {
      state.boxes.push(incoming);
    } else {
      mergeBoxGeometry(duplicate, incoming);
    }
  }
}

function shouldMergeBoxes(existing, incoming) {
  return boxIoU(existing, incoming) > 0.45;
}

function mergeBoxGeometry(existing, incoming) {
  const selected = existing.selected;
  const x0 = Math.min(existing.x, incoming.x);
  const y0 = Math.min(existing.y, incoming.y);
  const x1 = Math.max(existing.x + existing.w, incoming.x + incoming.w);
  const y1 = Math.max(existing.y + existing.h, incoming.y + incoming.h);
  const incomingIsStronger = incoming.confidence > existing.confidence;
  existing.x = x0;
  existing.y = y0;
  existing.w = x1 - x0;
  existing.h = y1 - y0;
  existing.confidence = Math.max(existing.confidence, incoming.confidence);
  if (incomingIsStronger || String(incoming.text || '').length > String(existing.text || '').length) existing.text = incoming.text;
  if (incomingIsStronger && incoming.source) existing.source = incoming.source;
  existing.selected = selected;
}

/* ── Zoom ── */

function calculateFitZoom() {
  if (!state.image) return 100;
  const pad = 40;
  const availW = canvasScroll.clientWidth - pad;
  const availH = canvasScroll.clientHeight - pad;
  if (availW <= 0 || availH <= 0) return 100;
  const ratio = Math.min(availW / state.image.naturalWidth, availH / state.image.naturalHeight, 1);
  return Math.round(ratio * 100);
}

function getCurrentZoom() {
  if (state.zoom !== null) return state.zoom;
  return calculateFitZoom();
}

function setZoom(level) {
  state.zoom = level;
  applyZoom();
  renderOverlay();
}

function changeZoom(delta) {
  const current = getCurrentZoom();
  const next = clamp(current + delta, 10, 300);
  setZoom(next);
}

function applyZoom() {
  if (!state.image) return;
  const level = getCurrentZoom();
  zoomLevel.textContent = `${level}%`;

  if (state.zoom === null) {
    canvas.classList.remove('explicit-zoom');
    canvas.style.removeProperty('--zoom-width');
    canvasWrap.style.maxWidth = '100%';
    canvasWrap.style.maxHeight = '100%';
  } else {
    const w = state.image.naturalWidth * (state.zoom / 100);
    canvas.classList.add('explicit-zoom');
    canvas.style.setProperty('--zoom-width', `${w}px`);
    canvasWrap.style.maxWidth = 'none';
    canvasWrap.style.maxHeight = 'none';
  }
}

/* ── Rendering ── */

function render() {
  if (!state.image) return;
  renderRedactedCanvas(canvas, state.image, state.boxes, state.settings.redactionStyle);
  applyZoom();
  renderOverlay();
  renderList();
  updateCounts();
}

function renderOverlay() {
  overlay.replaceChildren();
  if (!state.image || !canvas.clientWidth || !canvas.clientHeight) return;
  const sx = canvas.clientWidth / state.image.naturalWidth;
  const sy = canvas.clientHeight / state.image.naturalHeight;
  for (const box of state.boxes) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `box-overlay ${box.type === 'MANUAL' ? 'manual' : ''} ${box.selected === false ? 'excluded' : ''} ${state.addMode ? 'manipulation-disabled' : ''}`.trim();
    el.style.left = `${box.x * sx}px`;
    el.style.top = `${box.y * sy}px`;
    el.style.width = `${box.w * sx}px`;
    el.style.height = `${box.h * sy}px`;
    el.title = `${box.type} ${Math.round(box.confidence * 100)}%`;
    const tag = document.createElement('span');
    tag.className = 'box-tag';
    tag.textContent = formatTypeLabel(box.type);
    el.append(tag, ...createResizeHandles());

    let suppressClick = false;
    el.addEventListener('pointerdown', (event) => {
      onBoxPointerDown(event, box, el, () => { suppressClick = true; });
    });
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (state.addMode) return;
      box.selected = box.selected === false;
      render();
    });
    overlay.append(el);
  }
}

function createResizeHandles() {
  return ['nw', 'ne', 'sw', 'se'].map((corner) => {
    const handle = document.createElement('span');
    handle.className = `resize-handle ${corner}`;
    handle.dataset.handle = corner;
    handle.setAttribute('aria-hidden', 'true');
    return handle;
  });
}

function onBoxPointerDown(event, box, el, suppressClick) {
  if (state.addMode || !state.image || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();

  const handle = event.target instanceof Element ? event.target.closest('.resize-handle') : null;
  const mode = handle?.dataset.handle || 'move';
  const startClient = { x: event.clientX, y: event.clientY };
  const startPoint = eventToImagePoint(event);
  const startBox = { x: box.x, y: box.y, w: box.w, h: box.h };
  let dragged = false;

  el.setPointerCapture(event.pointerId);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);

  function onMove(moveEvent) {
    moveEvent.preventDefault();
    moveEvent.stopPropagation();
    if (!dragged && pointerTravel(startClient, moveEvent) < 4) return;
    dragged = true;
    applyPointerEdit(moveEvent);
  }

  function onUp(upEvent) {
    upEvent.preventDefault();
    upEvent.stopPropagation();
    cleanup(upEvent.pointerId);
    if (!dragged && pointerTravel(startClient, upEvent) < 4) {
      suppressClick();
      box.selected = box.selected === false;
      render();
      return;
    }
    suppressClick();
    applyPointerEdit(upEvent);
    render();
  }

  function onCancel(cancelEvent) {
    cancelEvent.preventDefault();
    cancelEvent.stopPropagation();
    cleanup(cancelEvent.pointerId);
    suppressClick();
    if (dragged) {
      Object.assign(box, startBox);
      render();
    }
  }

  function applyPointerEdit(pointerEvent) {
    const point = eventToImagePoint(pointerEvent);
    const nextBox = mode === 'move'
      ? moveBoxFromPointer(startBox, startPoint, point)
      : resizeBoxFromHandle(startBox, mode, point);
    Object.assign(box, nextBox);
    updateBoxElement(el, box);
  }

  function cleanup(pointerId) {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    try {
      el.releasePointerCapture(pointerId);
    } catch (_error) {}
  }
}

function pointerTravel(startClient, event) {
  return Math.hypot(event.clientX - startClient.x, event.clientY - startClient.y);
}

function moveBoxFromPointer(startBox, startPoint, point) {
  const maxX = Math.max(0, state.image.naturalWidth - startBox.w);
  const maxY = Math.max(0, state.image.naturalHeight - startBox.h);
  return {
    ...startBox,
    x: clamp(startBox.x + point.x - startPoint.x, 0, maxX),
    y: clamp(startBox.y + point.y - startPoint.y, 0, maxY)
  };
}

function resizeBoxFromHandle(startBox, handle, point) {
  const minSize = 8;
  let left = startBox.x;
  let top = startBox.y;
  let right = startBox.x + startBox.w;
  let bottom = startBox.y + startBox.h;

  if (handle.includes('w')) left = clamp(point.x, 0, right - minSize);
  if (handle.includes('e')) right = clamp(point.x, left + minSize, state.image.naturalWidth);
  if (handle.includes('n')) top = clamp(point.y, 0, bottom - minSize);
  if (handle.includes('s')) bottom = clamp(point.y, top + minSize, state.image.naturalHeight);

  return { x: left, y: top, w: right - left, h: bottom - top };
}

function updateBoxElement(el, box) {
  const display = imageBoxToDisplayBox(box);
  Object.assign(el.style, {
    left: `${display.x}px`,
    top: `${display.y}px`,
    width: `${display.w}px`,
    height: `${display.h}px`
  });
}

function getFilteredBoxes() {
  return state.boxes.filter((box) => {
    if (state.categoryFilter && box.type !== state.categoryFilter) return false;
    if (state.confidenceFilter && (box.confidence || 0) < state.confidenceFilter) return false;
    if (state.searchQuery) {
      const haystack = `${box.type} ${box.text || ''} ${box.source || ''}`.toLowerCase();
      if (!haystack.includes(state.searchQuery)) return false;
    }
    return true;
  });
}

function renderList() {
  const filtered = getFilteredBoxes();

  if (!state.boxes.length) {
    list.innerHTML = '<div class="empty-state">No sensitive regions detected yet. OCR may still be running. You can add a manual box anytime.</div>';
    return;
  }

  if (!filtered.length && state.boxes.length) {
    list.innerHTML = '<div class="empty-state">No detections match the current filters.</div>';
    return;
  }

  const nodes = [];
  for (const group of buildTypeGroups(filtered)) {
    nodes.push(renderGroupHeader(group));
    if (!state.collapsedGroups.has(group.type)) {
      const maxShow = state.expandedGroups.has(group.type) ? Infinity : 4;
      const visible = group.items.slice(0, maxShow);
      const remaining = group.items.length - visible.length;
      nodes.push(...visible.map((box) => renderDetectedItem(box)));
      if (remaining > 0) {
        nodes.push(renderShowMore(group.type, remaining));
      }
    }
  }
  list.replaceChildren(...nodes);
  updateCounts();
}

function renderGroupHeader(group) {
  const label = formatTypeLabel(group.type);
  const avgConf = group.items.length
    ? Math.round(group.items.reduce((sum, b) => sum + (b.confidence || 0), 0) / group.items.length * 100)
    : 0;
  const collapsed = state.collapsedGroups.has(group.type);
  const allSelected = group.selected === group.total;

  const header = document.createElement('div');
  header.className = `group-header ${collapsed ? 'collapsed' : ''}`;

  const icon = document.createElement('span');
  icon.className = 'group-icon';
  icon.textContent = typeAbbrev(group.type);

  const info = document.createElement('span');
  info.className = 'group-info';
  info.innerHTML = `
    <span class="group-name">${escapeHtml(label)}</span>
    <span class="group-meta">${group.selected} selected &middot; Avg. ${avgConf}% confidence</span>
  `;

  const badge = document.createElement('span');
  badge.className = 'group-count-badge';
  badge.textContent = String(group.total);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'group-toggle';
  toggle.textContent = allSelected ? 'Deselect all' : 'Select all';
  toggle.title = toggle.textContent;
  toggle.setAttribute('aria-label', toggle.textContent);
  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setGroupSelection(state.boxes, group.type, !allSelected);
    render();
  });

  const chevron = createChevronSvg();
  chevron.classList.add('group-chevron');

  header.append(icon, info, badge, toggle, chevron);
  header.addEventListener('click', () => {
    if (collapsed) state.collapsedGroups.delete(group.type);
    else state.collapsedGroups.add(group.type);
    renderList();
  });

  return header;
}

function renderDetectedItem(box) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `detected-item ${box.selected === false ? 'excluded' : 'selected'}`;

  const checkHtml = box.selected === false
    ? ''
    : '<svg viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  item.innerHTML = `
    <span class="check-box">${checkHtml}</span>
    <span class="item-main">
      <span class="item-text"><span class="item-type-label">${escapeHtml(formatTypeLabel(box.type))}</span> ${escapeHtml(box.text || box.source || 'detected region')}</span>
    </span>
    <span class="item-confidence">${Math.round((box.confidence || 0.75) * 100)}%</span>
    <svg class="item-arrow" viewBox="0 0 14 14" fill="none"><path d="M5 3l4 4-4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
  `;
  item.addEventListener('click', () => {
    box.selected = box.selected === false;
    render();
  });
  return item;
}

function renderShowMore(type, remaining) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'show-more-btn';
  btn.textContent = `+ ${remaining} more`;
  btn.addEventListener('click', () => {
    state.expandedGroups.add(type);
    renderList();
  });
  return btn;
}

function updateCounts() {
  const total = state.boxes.length;
  const selected = state.boxes.filter((b) => b.selected !== false).length;
  const deselected = total - selected;

  topCount.innerHTML = `<strong>${selected} / ${total}</strong> selected<br>items selected`;
  detectionsSummary.textContent = `${selected} selected of ${total}`;
  bottomStatus.innerHTML = `${selected} of ${total} selected &nbsp;&nbsp; ${deselected} deselected`;
}

function populateCategoryFilter() {
  const types = [...new Set(state.boxes.map((b) => b.type))].sort();
  const current = categoryFilter.value;
  categoryFilter.innerHTML = '<option value="">All categories</option>';
  for (const type of types) {
    const opt = document.createElement('option');
    opt.value = type;
    opt.textContent = formatTypeLabel(type);
    categoryFilter.append(opt);
  }
  categoryFilter.value = current;
}

/* ── Manual Box Drawing ── */

function onOverlayPointerDown(event) {
  if (!state.addMode || !state.image) return;
  event.preventDefault();
  overlay.setPointerCapture(event.pointerId);
  const start = eventToImagePoint(event);
  state.dragStart = start;
  const dragEl = document.createElement('div');
  dragEl.className = 'drag-rect';
  overlay.append(dragEl);

  const onMove = (moveEvent) => {
    const current = eventToImagePoint(moveEvent);
    const box = normalizeDragBox(start, current);
    const display = imageBoxToDisplayBox(box);
    Object.assign(dragEl.style, {
      left: `${display.x}px`, top: `${display.y}px`,
      width: `${display.w}px`, height: `${display.h}px`
    });
  };

  const onUp = (upEvent) => {
    overlay.releasePointerCapture(event.pointerId);
    overlay.removeEventListener('pointermove', onMove);
    overlay.removeEventListener('pointerup', onUp);
    dragEl.remove();
    const end = eventToImagePoint(upEvent);
    const box = normalizeDragBox(start, end);
    if (box.w > 8 && box.h > 8) {
      state.boxes.push({
        id: `manual-${crypto.randomUUID()}`,
        ...box,
        type: 'MANUAL',
        confidence: 1,
        selected: true,
        text: 'manual box',
        source: 'manual'
      });
      state.addMode = false;
      addBoxButton.classList.remove('active');
      addBoxButton.textContent = '+ Add Box';
      render();
      populateCategoryFilter();
    }
    state.dragStart = null;
  };

  overlay.addEventListener('pointermove', onMove);
  overlay.addEventListener('pointerup', onUp);
}

function imageBoxToDisplayBox(box) {
  const sx = canvas.clientWidth / state.image.naturalWidth;
  const sy = canvas.clientHeight / state.image.naturalHeight;
  return { x: box.x * sx, y: box.y * sy, w: box.w * sx, h: box.h * sy };
}

function eventToImagePoint(event) {
  const rect = overlay.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (state.image.naturalWidth / rect.width);
  const y = (event.clientY - rect.top) * (state.image.naturalHeight / rect.height);
  return {
    x: clamp(x, 0, state.image.naturalWidth),
    y: clamp(y, 0, state.image.naturalHeight)
  };
}

function normalizeDragBox(a, b) {
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y)
  };
}

/* ── Export ── */

async function copyCurrentPng() {
  try {
    renderRedactedCanvas(canvas, state.image, state.boxes, state.settings.redactionStyle);
    const blob = await canvasToBlob(canvas);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showToast('Redacted PNG copied to clipboard.');
  } catch (error) {
    console.warn('[RedactShot] clipboard copy failed', error);
    showToast('Copy failed. Use Download PNG instead.');
  }
}

async function downloadCurrentPng() {
  renderRedactedCanvas(canvas, state.image, state.boxes, state.settings.redactionStyle);
  const blob = await canvasToBlob(canvas);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `redactshot-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Redacted PNG downloaded.');
}

function maybeRunDefaultAction() {
  if (state.defaultActionDone) return;
  state.defaultActionDone = true;
  if (state.settings.defaultAction === 'copy') copyCurrentPng();
  if (state.settings.defaultAction === 'download') downloadCurrentPng();
}

/* ── Status & Toast ── */

function setScanStatus(label, detail, healthy = true) {
  scanStatus.innerHTML = `<span class="green-dot"></span><span><strong>${escapeHtml(label)}</strong> ${escapeHtml(detail || '')}</span>`;
  if (!healthy) scanStatus.querySelector('.green-dot').style.background = 'var(--warning)';
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 2200);
}

/* ── Utilities ── */

function typeAbbrev(type) {
  const map = {
    EMAIL: 'EM', PHONE: 'PH', CARD: 'CC', CVV: 'CV', SSN: 'SS',
    DOB: 'DB', NAME: 'NM', ADDRESS: 'AD', GOV_ID: 'ID', FACE: 'FC',
    IP: 'IP', MAC: 'MC', API_KEY: 'AK', SECRET: 'SK', TOKEN: 'TK',
    PRIVATE_KEY: 'PK', MANUAL: 'MN', SWIFT: 'SW', PLATE: 'PL',
    IBAN: 'IB', ITIN: 'IT', MEDICARE: 'MD', SALARY: 'SL'
  };
  return map[type] || type.slice(0, 2);
}

function createChevronSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 8l4 4 4-4');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.5');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load captured screenshot.'));
    img.src = src;
  });
}

async function dataUrlToBlob(dataUrl) {
  const [header, payload] = String(dataUrl).split(',');
  const mime = header.match(/^data:([^;]+);base64$/)?.[1] || 'application/octet-stream';
  const binary = atob(payload || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function canvasToBlob(targetCanvas) {
  return new Promise((resolve, reject) => {
    targetCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not export PNG.')), 'image/png');
  });
}

function boxIoU(a, b) {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[char]));
}
