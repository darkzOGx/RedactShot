# RedactShot Privacy Summary

RedactShot is designed around local processing.

## Data handled

- Current tab screenshot PNG, captured after user action.
- Visible text boxes from the active tab, collected after user action.
- OCR words detected from the screenshot.
- Redaction boxes created automatically or manually.
- Local settings such as redaction style and categories.

## Data not collected

- No account data.
- No analytics.
- No telemetry.
- No server logs.
- No remote model calls.
- No network transfer of screenshots or OCR text.

## Storage

Screenshots are stored temporarily in extension-local IndexedDB so the review page can display them after capture. Old captures are pruned automatically. Settings are stored in extension-local `localStorage`.

## Permissions

RedactShot requests only `activeTab`, `scripting`, and `clipboardWrite`. It does not request host permissions or broad site access.
