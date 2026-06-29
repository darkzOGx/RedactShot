export function shouldSolidMaskPixelateBox(box) {
  const width = Number(box?.w) || 0;
  const height = Number(box?.h) || 0;
  return Math.max(width, height) < 140 || Math.min(width, height) <= 22 || height <= 30;
}

export function pixelateMaskAlpha(box) {
  return shouldSolidMaskPixelateBox(box) ? 0.96 : 0.88;
}
