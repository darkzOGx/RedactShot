const captureButton = document.getElementById('captureButton');
const fullPageButton = document.getElementById('fullPageButton');
const snipButton = document.getElementById('snipButton');
const captureLabel = document.getElementById('captureLabel');
const statusEl = document.getElementById('status');
const statusText = document.getElementById('statusText');

captureButton.addEventListener('click', async () => {
  setBusy(true, 'Capturing current tab...');
  try {
    const response = await chrome.runtime.sendMessage({ type: 'CAPTURE_CURRENT_TAB' });
    if (!response?.ok) throw new Error(response?.error || 'Capture failed.');
    setBusy(false, 'Review opened', 'ready');
    window.close();
  } catch (error) {
    setBusy(false, error?.message || 'Capture failed.', 'error');
  }
});

fullPageButton.addEventListener('click', async () => {
  setBusy(true, 'Capturing full page...');
  try {
    const response = await chrome.runtime.sendMessage({ type: 'CAPTURE_FULL_PAGE' });
    if (!response?.ok) throw new Error(response?.error || 'Capture failed.');
    setBusy(false, 'Review opened', 'ready');
    window.close();
  } catch (error) {
    setBusy(false, error?.message || 'Capture failed.', 'error');
  }
});

snipButton.addEventListener('click', async () => {
  setBusy(true, 'Select a region...');
  try {
    const response = await chrome.runtime.sendMessage({ type: 'SNIP_CAPTURE_TAB' });
    if (!response?.ok) throw new Error(response?.error || 'Snip failed.');
    window.close();
  } catch (error) {
    setBusy(false, error?.message || 'Snip failed.', 'error');
  }
});

function setBusy(isBusy, message, state = '') {
  captureButton.disabled = isBusy;
  fullPageButton.disabled = isBusy;
  snipButton.disabled = isBusy;
  captureLabel.textContent = isBusy ? 'Capturing...' : 'Capture Tab';
  statusText.textContent = message;
  statusEl.className = `status ${state}`.trim();
}
