import { pixelateMaskAlpha, shouldSolidMaskPixelateBox } from './redactionPolicy.js';

export function renderRedactedCanvas(canvas, image, boxes = [], style = 'pixelate') {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const rawBox of boxes.filter((box) => box.selected !== false)) {
    const box = clampBox(expandBox(rawBox, 2), canvas.width, canvas.height);
    if (box.w <= 0 || box.h <= 0) continue;
    if (style === 'solid') fillBox(ctx, box);
    else if (style === 'blur') blurBox(ctx, image, box);
    else pixelateBox(ctx, box);
  }
  ctx.restore();
}

export function drawSourceCanvas(canvas, image) {
  const ctx = canvas.getContext('2d');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
}

function expandBox(box, amount) {
  return {
    ...box,
    x: box.x - amount,
    y: box.y - amount,
    w: box.w + amount * 2,
    h: box.h + amount * 2
  };
}

function clampBox(box, width, height) {
  const x = Math.max(0, Math.min(width, Math.round(box.x)));
  const y = Math.max(0, Math.min(height, Math.round(box.y)));
  const x1 = Math.max(0, Math.min(width, Math.round(box.x + box.w)));
  const y1 = Math.max(0, Math.min(height, Math.round(box.y + box.h)));
  return { x, y, w: x1 - x, h: y1 - y };
}

function fillBox(ctx, box) {
  ctx.fillStyle = '#020305';
  ctx.fillRect(box.x, box.y, box.w, box.h);
}

function pixelateBox(ctx, box) {
  if (shouldSolidMaskPixelateBox(box)) {
    fillBox(ctx, box);
    return;
  }
  const sample = Math.max(4, Math.min(18, Math.floor(Math.min(box.w, box.h) / 5) || 6));
  const sw = Math.max(1, Math.ceil(box.w / sample));
  const sh = Math.max(1, Math.ceil(box.h / sample));
  const offscreen = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(sw, sh)
    : document.createElement('canvas');
  offscreen.width = sw;
  offscreen.height = sh;
  const octx = offscreen.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(ctx.canvas, box.x, box.y, box.w, box.h, 0, 0, sw, sh);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(offscreen, 0, 0, sw, sh, box.x, box.y, box.w, box.h);
  ctx.fillStyle = `rgba(2, 3, 5, ${pixelateMaskAlpha(box)})`;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

function blurBox(ctx, image, box) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.filter = 'blur(8px)';
  const bleed = 16;
  ctx.drawImage(
    image,
    box.x - bleed,
    box.y - bleed,
    box.w + bleed * 2,
    box.h + bleed * 2,
    box.x - bleed,
    box.y - bleed,
    box.w + bleed * 2,
    box.h + bleed * 2
  );
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(2, 3, 5, 0.35)';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}
