export function planScrollSteps(totalHeight, viewportHeight, maxCssHeight = totalHeight) {
  if (!Number.isFinite(totalHeight) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) return [0];
  if (totalHeight <= viewportHeight) return [0];

  const cappedHeight = Math.max(viewportHeight, Math.min(totalHeight, maxCssHeight));
  const finalOffset = Math.max(0, cappedHeight - viewportHeight);
  const offsets = [];
  for (let y = 0; y <= finalOffset; y += viewportHeight) offsets.push(y);
  offsets.push(finalOffset);
  return [...new Set(offsets)].sort((a, b) => a - b);
}

// Callers clamp this with Math.max(viewportHeight, result) so one viewport is always captured.
export function maxCapturedCssHeight(viewportWidthCss, dpr, maxDevicePixelArea = 100_000_000) {
  const width = Math.max(1, Number(viewportWidthCss) || 1);
  const scale = Math.max(1, Number(dpr) || 1);
  return Math.max(1, Math.floor(maxDevicePixelArea / (width * scale) / scale));
}

export function dedupeWords(words = []) {
  const seen = new Set();
  return words.filter((word) => {
    const key = `${word.text}|${Math.round(word.x)}|${Math.round(word.y)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
