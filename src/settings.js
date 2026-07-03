export const DEFAULT_SETTINGS = Object.freeze({
  redactionStyle: 'pixelate',
  defaultAction: 'review',
  categories: {
    emails: true,
    phones: true,
    cards: true,
    ssns: true,
    apiKeys: true,
    ips: true,
    macs: true,
    faces: true
  },
  ocrEnabled: true,
  ocrLanguage: 'eng'
});

const SETTINGS_KEY = 'redactshot.settings.v1';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    return mergeSettings(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings) {
  const merged = mergeSettings(settings);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
}

export function mergeSettings(value) {
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    ...(value || {}),
    categories: {
      ...DEFAULT_SETTINGS.categories,
      ...((value && value.categories) || {})
    }
  };
}

export const CATEGORY_DEFS = Object.freeze([
  { key: 'emails', label: 'Emails', icon: '✉', note: 'Visible email addresses' },
  { key: 'phones', label: 'Phone Numbers', icon: '☎', note: 'US and international formats' },
  { key: 'cards', label: 'Cards', icon: '▭', note: 'Luhn checked card-like numbers' },
  { key: 'ssns', label: 'SSNs', icon: '◇', note: 'US social security number pattern' },
  { key: 'apiKeys', label: 'API Keys', icon: '⚿', note: 'Tokens, keys, JWTs, and private-key headers' },
  { key: 'ips', label: 'IPs', icon: '◎', note: 'IPv4 and common IPv6 forms' },
  { key: 'macs', label: 'MACs', icon: '⌘', note: 'Hardware address pattern' },
  { key: 'faces', label: 'Faces', icon: '◌', note: 'Uses browser FaceDetector where available' }
]);

export const ACTION_DEFS = Object.freeze([
  { key: 'review', label: 'Open review screen', icon: '◉' },
  { key: 'copy', label: 'Copy image', icon: '▣' },
  { key: 'download', label: 'Download PNG', icon: '⇩' }
]);

export const OCR_LANGUAGE_DEFS = Object.freeze([
  { key: 'eng', label: 'English' },
  { key: 'eng+spa', label: 'English + Spanish' },
  { key: 'eng+fra', label: 'English + French' },
  { key: 'eng+deu', label: 'English + German' },
  { key: 'eng+por', label: 'English + Portuguese' }
]);
