# RedactShot Submission Checklist

## Extension package

- [x] Manifest V3.
- [x] No host permissions.
- [x] No `<all_urls>`.
- [x] Minimal permissions: `activeTab`, `scripting`, `clipboardWrite`.
- [x] Local OCR runtime and language data bundled in the package.
- [x] CSP restricts extension-page connections to `self`.
- [x] Popup, review page, options page, onboarding page.
- [x] Detector unit tests.
- [x] Manifest audit script.

## Store assets

- [x] 128x128 extension icon: `store-assets/icon-128.png`.
- [x] Required 440x280 small promotional image: `store-assets/small-promo-440x280.png`.
- [x] Optional 1400x560 marquee image: `store-assets/marquee-1400x560.png`.
- [x] 1280x800 screenshots in `store-assets/`.

## Manual QA before submission

- [ ] Load unpacked in Chrome.
- [ ] Click Capture Tab on a normal HTTPS page.
- [ ] Confirm review page opens.
- [ ] Confirm OCR status completes or fails gracefully.
- [ ] Toggle at least one detected item off and on.
- [ ] Drag an Add Box rectangle.
- [ ] Verify Download PNG produces a redacted image.
- [ ] Verify Copy writes a PNG to clipboard on your OS.
- [ ] Open Options and change redaction style.
- [ ] Re-capture and verify the selected style is applied.
- [ ] Inspect DevTools Network panel on extension pages and verify no remote requests occur.
