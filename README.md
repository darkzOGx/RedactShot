<p align="center">
  <img src="assets/icons/icon-128.png" alt="RedactShot icon" width="96" height="96">
</p>

<h1 align="center">RedactShot</h1>

<p align="center">
  Capture a tab, detect secrets on-device, and redact screenshots before sharing.
</p>

<p align="center">
  <em>Pending review on the Chrome Web Store</em>
  &nbsp;|&nbsp;
  <a href="PRIVACY.md">Privacy policy</a>
  &nbsp;|&nbsp;
  <a href="#install-locally">Developer setup</a>
</p>

> **Open source.** This is the complete source code for the RedactShot Google Chrome extension, currently pending approval on the Chrome Web Store. You can inspect every line, load it unpacked, or contribute.

RedactShot is a Manifest V3 Chrome extension that captures the visible tab, scans the screenshot locally for sensitive text, lets you review or correct every redaction box, then copies or downloads a redacted PNG. It has no backend, no API keys, no host permissions, and no runtime CDN dependency.

## Product tour

| Review screen | Options |
| --- | --- |
| ![RedactShot review screen](store/screenshot-1-review-1280x800.png) | ![RedactShot options](store/screenshot-2-options-1280x800.png) |

| Popup | Onboarding |
| --- | --- |
| ![RedactShot popup](store/screenshot-3-popup-1280x800.png) | ![RedactShot onboarding](store/screenshot-4-onboarding-1280x800.png) |

## Why it exists

Screenshots leak more than people think: emails, keys, tokens, customer data, internal URLs, and metadata all slip into posts, docs, and support chats. RedactShot is a small, inspectable tool designed around one rule: **do the redaction locally before the screenshot leaves your browser.**

## What it detects

- Emails, phone numbers, SSNs, credit cards (with Luhn validation).
- API keys, JWTs, GitHub/OpenAI/AWS/Google-style secrets, AWS ARNs.
- IP addresses and MAC addresses.
- Faces via browser-native `FaceDetector` API (when available).
- Two-pass detection: fast DOM text scan using temporary `activeTab` access, then OCR via bundled Tesseract.js WASM with bundled English language data.
- Manual redaction boxes for anything auto-detection misses.

## Privacy and safety

- All processing happens on-device. No screenshots, OCR text, detections, or settings are sent to a server.
- No backend. No API keys. No analytics. No host permissions.
- Tesseract.js, WASM cores, and English OCR data are bundled under `vendor/tesseract/` — no CDN fetch at runtime.
- Extension CSP restricts connections to `self`.
- Captures are stored in extension-local IndexedDB for the review workflow, then pruned automatically.

## Permissions

The manifest uses only:

```json
["activeTab", "scripting", "clipboardWrite"]
```

No `host_permissions`. No `<all_urls>`. No `tabs` permission.

| Permission | Why |
| --- | --- |
| `activeTab` | Allows the user-invoked capture and temporary access to the current tab. |
| `scripting` | Runs a temporary visible-text collector on the active tab after user invocation. No persistent content script. |
| `clipboardWrite` | Enables the Copy PNG action from the review screen. |

## Install locally

```bash
git clone https://github.com/darkzOGx/RedactShot.git
cd RedactShot
```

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

## Architecture

```text
redactshot/
  src/           Background worker, detector, OCR, redactor, policy, review, popup, options, settings
  vendor/        Bundled Tesseract.js WASM + English language data
  styles/        CSS for popup, options, review, onboarding
  assets/        Icons and brand images
  store/         Chrome Web Store listing assets and screenshots
  tests/         Unit tests for detector, policy, OCR, review UI
  tools/         Manifest audit script
```

## Files that matter

- `src/background.js`: Service worker — capture, snip, and tab messaging.
- `src/detector.js`: Regex-based sensitive data detection with Luhn, pattern, and category logic.
- `src/ocrWords.js`: Tesseract.js OCR integration for screenshot text extraction.
- `src/redactor.js`: Canvas-based redaction rendering.
- `src/redactionPolicy.js`: Policy engine for detection categories and toggles.
- `src/review.js`: Review screen UI — toggle, add, remove redaction boxes, export.
- `src/popup.js`: Popup UI for capture and snip actions.
- `src/options.js`: Options page for redaction style and detection preferences.

## Known limitations

- OCR quality depends on screenshot scale, font size, contrast, and language. Manual boxes are intentionally part of the workflow because auto-detection can miss data.
- Face detection uses the browser-native `FaceDetector` API if available. It is not guaranteed in every Chrome environment. Manual boxes cover the fallback.
- The DOM text pass detects visible page text quickly, but cannot see text inside images, videos, remote canvases, or cross-origin embedded content. OCR is the fallback for those cases.
- This version redacts the visible viewport only. It does not capture full-page scrolling screenshots or screen recordings.

## Chrome Web Store

RedactShot is currently **pending review** on the Chrome Web Store. Once approved, an install link will appear at the top of this README.

Store listing assets live in `store/`:

- `icon-128.png`
- `small-promo-440x280.png`
- `marquee-1400x560.png`
- `screenshot-{1..4}-*.png`

## License

[MIT](LICENSE)
