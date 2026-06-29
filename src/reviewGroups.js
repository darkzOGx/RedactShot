export function buildTypeGroups(boxes = []) {
  const byType = new Map();
  for (const box of boxes) {
    const type = String(box.type || 'UNKNOWN');
    if (!byType.has(type)) byType.set(type, { type, total: 0, selected: 0, items: [] });
    const group = byType.get(type);
    group.total += 1;
    if (box.selected !== false) group.selected += 1;
    group.items.push(box);
  }
  return [...byType.values()].sort((a, b) => formatTypeLabel(a.type).localeCompare(formatTypeLabel(b.type)));
}

export function setGroupSelection(boxes = [], type, selected) {
  for (const box of boxes) {
    if (box.type === type) box.selected = selected;
  }
}

export function formatTypeLabel(type) {
  return String(type || 'UNKNOWN').replaceAll('_', ' ');
}
