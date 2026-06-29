# Chrome Web Store Listing Draft

## Name

RedactShot

## Short description

Redact secrets from screenshots before you share.

## Detailed description

RedactShot helps you safely share screenshots by detecting and redacting sensitive information before it leaves your browser.

Capture the current tab, review detected items, add or remove boxes, then copy or download a redacted PNG. RedactShot can detect emails, phone numbers, payment-card-like numbers, SSNs, API keys, tokens, IP addresses, MAC addresses, and other common secrets. It includes a manual review step because redaction tools should never ask you to blindly trust automation.

Privacy-first by design:

- Everything runs locally in your browser.
- No backend.
- No API keys.
- No analytics.
- No runtime CDN dependencies.
- No host permissions.

RedactShot is built for developers, support teams, founders, and anyone who shares product screenshots but does not want to leak credentials, customer data, or internal details.

## Category

Productivity

## Single purpose

Redact sensitive data from screenshots captured from the current browser tab.

## Permission justifications

### activeTab

Used only after the user clicks Capture Tab or presses the configured shortcut. It allows RedactShot to capture the visible area of the current tab and scan visible text boxes for local redaction.

### scripting

Used to run a temporary visible-text collector in the active tab after user invocation. No persistent content script is installed.

### clipboardWrite

Used when the user clicks Copy to place the redacted PNG on the clipboard.

## Privacy practices summary

RedactShot does not collect, transmit, sell, or share user data. Screenshots and OCR output are processed locally. Temporary capture data is stored only in extension-local IndexedDB for the review workflow.
