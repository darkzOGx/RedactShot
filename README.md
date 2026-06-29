# RedactShot

Privacy-first screenshot redaction for Chrome.

RedactShot captures the visible tab, scans the screenshot locally for sensitive text, lets you review or correct every redaction box, then copies or downloads a redacted PNG. It is built as a Manifest V3 Chrome extension with no backend, no API keys, no host permissions, and no runtime CDN dependency.

## What works in this MVP

- Capture visible tab via `chrome.tabs.captureVisibleTab()`.
- Open a review interface after capture.
- Detect sensitive data using two client-side passes:
  - Fast DOM text pass using temporary `activeTab` access.
  - OCR pass using bundled Tesseract.js WASM and bundled English language data.
- Detect emails, phone numbers, credit cards with Luhn validation, SSNs, API keys, JWTs, GitHub/OpenAI/AWS/Google-style keys, AWS ARNs, IP addresses, and MAC addresses.
- Optional browser-native FaceDetector pass when Chrome exposes the API. If unavailable, faces can still be redacted manually.
- Toggle detected items on or off before export.
- Add manual redaction boxes by dragging on the preview.
- Export as PNG using Copy or Download PNG.
- Options page for redaction style, detection categories, and default post-capture action.

## Privacy model

All processing happens on-device.

RedactShot does not send screenshots, OCR text, detections, or settings to a server. It has no backend and requests no host permissions. Captures are kept in extension-local IndexedDB so the review page can load them, then old captures are pruned automatically.

The extension package includes Tesseract.js, WASM core files, and the English OCR language data under `vendor/tesseract/`, so OCR does not fetch from a CDN at runtime. The extension Content Security Policy also restricts extension-page connections to `self`.

## Permissions

The manifest uses only:

```json
["activeTab", "scripting", "clipboardWrite"]
```

No `host_permissions`. No `<all_urls>`. No `tabs` permission.

Why each permission exists:

- `activeTab`: allows the user-invoked capture and temporary access to the current tab.
- `scripting`: lets RedactShot run a temporary visible-text collector on the active tab after the user invokes capture.
- `clipboardWrite`: enables the Copy PNG action from the review screen.

## Install locally

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click **Load unpacked**.
4. Select this project folder.
5. Pin RedactShot.
6. Click **Capture Tab** or press `Ctrl+Shift+R`.

## Test

```bash
npm test
npm run audit:manifest
```

The detector tests cover OCR-style misreads, unformatted cards, Luhn rejection, secret patterns, IP/MAC detection, split card groups, and category disabling.

## Chrome Web Store package

Use the generated ZIP at the root of the build output:

```text
redactshot-chrome-store-ready.zip
```

Store listing assets are in `store-assets/`:

- `icon-128.png`
- `small-promo-440x280.png`
- `marquee-1400x560.png`
- `screenshot-1-review-1280x800.png`
- `screenshot-2-options-1280x800.png`
- `screenshot-3-popup-1280x800.png`
- `screenshot-4-onboarding-1280x800.png`

## Known limitations

- OCR quality depends on screenshot scale, font size, contrast, and language. Manual boxes are intentionally part of the workflow because auto-detection can miss data.
- Face detection uses the browser-native `FaceDetector` API if available. It is not guaranteed in every Chrome environment. Manual boxes cover the fallback.
- The DOM text pass detects visible page text quickly, but cannot see text inside images, videos, remote canvases, or cross-origin embedded content. OCR is the fallback for those cases.
- This MVP redacts the visible viewport only. It does not capture full-page scrolling screenshots or screen recordings.

## Why I built this

Screenshots leak more than people think: emails, keys, tokens, customer data, internal URLs, and metadata all slip into posts and support chats. RedactShot is a small, inspectable tool designed around one rule: do the redaction locally before the screenshot leaves your browser.
