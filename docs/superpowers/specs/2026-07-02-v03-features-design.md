# RedactShot v0.3 features — design

Date: 2026-07-02. Covers the four features deferred from the v0.2.0 snip fix:
full-page scrolling capture, drag-to-resize detection boxes, multi-language
OCR, and a Puppeteer e2e harness.

Standing invariants (unchanged): permissions stay exactly
`["activeTab","scripting","clipboardWrite"]`; no host_permissions; CSP
`extension_pages` keeps `connect-src 'self'`; the service worker never calls
`fetch()` (static test enforces this); no build step; no runtime dependencies.

## 1. Full-page scrolling capture

**UX:** a third popup button — Capture Tab / Capture Full Page / Snip Region.
No keyboard command (the two existing commands stay).

**Approach:** scroll-and-stitch with `captureVisibleTab`. The alternative
(`chrome.debugger` + `Page.captureScreenshot(captureBeyondViewport)`) captures
in one shot but requires the `debugger` permission, which breaks the
minimal-permission invariant and triggers a scary user warning. Rejected.

**Flow (service worker orchestrates):**
1. Inject a probe that reports `{innerWidth, innerHeight, dpr, scrollY,
   maxScrollY}` and hides `position: fixed|sticky` elements (they would repeat
   in every segment); remember what was hidden so it can be restored.
   The first segment keeps fixed/sticky elements visible so the page header
   appears once, at the top.
2. Loop: inject `scrollTo(0, y)` steps of `innerHeight`, wait ~600 ms per step
   (paint settle + the 2-calls/second `captureVisibleTab` quota), capture the
   segment, and run the existing `pageTextCollector`, translating word `y` by
   the step's actual `scrollY`.
3. Stitch segments onto one `OffscreenCanvas` at `scrollY * dpr` offsets
   (overlapping strips overdraw identically). Decode segments with the
   fetch-free `dataUrlToBlob` + `createImageBitmap`.
4. Restore hidden elements and the original scroll position.
5. `putCapture` with `viewport = {width: innerWidth, height: capturedCssHeight,
   dpr, scrollX: 0, scrollY: 0}` so the review page's existing word-mapping
   math works unchanged. Dedupe words by `text + rounded x/y`.

**Limits:** captured height capped so the stitched bitmap stays under
~100 M device pixels (~400 MB RGBA transient); at least the first viewport is
always captured. If the page was truncated, the review scan-status line says
so. OCR is skipped (with a status note) when the stitched image exceeds
~30 M pixels; the DOM scan still covers the whole capture.

**Failure handling:** same paths as snip — popup shows the error; badge for
detached failures. Restore scroll/hidden elements in a `finally`.

## 2. Drag-to-resize detection boxes (review page)

Every box overlay (detected or manual) gains direct manipulation:
- **Corner handles** (nw/ne/sw/se) shown on hover/keyboard focus; dragging a
  handle resizes the box in image coordinates (existing `eventToImagePoint`),
  min size 8×8 image px, clamped to the image.
- **Drag the body** to move the box.
- **Plain click** (pointer travel < 4 px) keeps the current behavior: toggle
  include/exclude.
- Geometry edits mark the box `source: 'adjusted'` suffix-free — just update
  x/y/w/h; re-render after each pointermove for live feedback.

No delete affordance: excluding a box already removes it from the export, and
manual boxes can be shrunk or excluded the same way.

## 3. Multi-language OCR

Runtime download is impossible by design (network-silent extension), so
language packs are **bundled**: `spa`, `fra`, `deu`, `por` tessdata 4.0.0
packs (+28.5 MB, verified byte-for-byte source-compatible with the vendored
`eng` pack) now live in `vendor/tesseract/lang/`.

- New setting `ocrLanguage` (default `'eng'`), values like `'eng'` or
  `'eng+spa'` — English is always included so mixed-language screenshots keep
  working; Tesseract accepts combined langs natively.
- Options page: an "OCR language" radio-row group (same pattern as the
  default-action rows) listing English, +Spanish, +French, +German,
  +Portuguese.
- `review.js` passes `state.settings.ocrLanguage` to `createWorker`.
- Trimming the package later = delete pack files and remove the option row.

## 4. Puppeteer e2e harness

First devDependency (`puppeteer`), deliberately **outside `npm test`** —
`npm run e2e` runs `tests/e2e/run.mjs`. Static suites stay instant and
dependency-free.

- Launches Chromium with `--load-extension` pointing at the repo root, serves
  a local fixture page (node:http, `127.0.0.1`) containing known fake secrets
  (email, card number, API key).
- Scenarios: (a) capture tab → review opens → detections present in IDB and
  canvas rendered; (b) snip → drag a region with `page.mouse` → review opens
  with cropped dimensions (this is the exact class of bug — CSP, service
  worker — that static tests cannot catch); (c) full-page capture on a tall
  fixture → stitched image taller than one viewport.
- Asserts via the review page DOM (scan status, detection list) and capture
  records in IndexedDB.

## Sequencing

Three serial Codex rounds, each gated on review + green verification before
commit: (A) multi-language OCR + drag-to-resize (review/options surface),
(B) full-page capture (background/popup), (C) e2e harness (covers A and B).
Version bumps to 0.3.0 in round B.
