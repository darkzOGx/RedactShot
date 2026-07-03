export function computeCropRect(region, viewport, imageWidth, imageHeight) {
  if (!viewport?.width || !viewport?.height || !imageWidth || !imageHeight) {
    throw new Error('Cannot crop without viewport and image dimensions.');
  }

  const sx = imageWidth / viewport.width;
  const sy = imageHeight / viewport.height;
  const left = Math.round(region.x * sx);
  const top = Math.round(region.y * sy);
  const right = Math.round((region.x + region.w) * sx);
  const bottom = Math.round((region.y + region.h) * sy);
  const x = clamp(left, 0, Math.max(0, imageWidth - 1));
  const y = clamp(top, 0, Math.max(0, imageHeight - 1));
  const w = Math.max(1, clamp(right, x + 1, imageWidth) - x);
  const h = Math.max(1, clamp(bottom, y + 1, imageHeight) - y);

  return { x, y, w, h };
}

export function filterDomWordsToRegion(words, region) {
  return words
    .filter((w) => w.x + w.w > region.x && w.x < region.x + region.w && w.y + w.h > region.y && w.y < region.y + region.h)
    .map((w) => ({
      ...w,
      x: w.x - region.x,
      y: w.y - region.y
    }));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
