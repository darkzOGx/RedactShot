import { ACTION_DEFS, CATEGORY_DEFS, OCR_LANGUAGE_DEFS, loadSettings, saveSettings } from './settings.js';

let settings = loadSettings();
const categoryList = document.getElementById('categoryList');
const actionSelect = document.getElementById('actionSelect');
const ocrLanguageSelect = document.getElementById('ocrLanguageSelect');
const saveState = document.getElementById('saveState');

renderStyleSegments();
renderCategories();
renderActions();
renderOcrLanguages();

function renderStyleSegments() {
  document.querySelectorAll('[data-style]').forEach((button) => {
    const selected = button.dataset.style === settings.redactionStyle;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-checked', String(selected));
    button.addEventListener('click', () => {
      settings.redactionStyle = button.dataset.style;
      persist();
      renderStyleSegments();
    }, { once: true });
  });
}

function renderCategories() {
  categoryList.replaceChildren(...CATEGORY_DEFS.map((category) => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const enabled = settings.categories[category.key] !== false;
    row.innerHTML = `
      <div class="setting-row-main">
        <span class="setting-icon" aria-hidden="true">${category.icon}</span>
        <span class="setting-copy">
          <span class="setting-label">${escapeHtml(category.label)}</span>
          <span class="setting-note">${escapeHtml(category.note)}</span>
        </span>
      </div>
      <button class="toggle" type="button" aria-label="Toggle ${escapeHtml(category.label)}" aria-pressed="${enabled}"></button>
    `;
    row.querySelector('button').addEventListener('click', () => {
      settings.categories[category.key] = !enabled;
      persist();
      renderCategories();
    });
    return row;
  }));
}

function renderActions() {
  actionSelect.replaceChildren(...ACTION_DEFS.map((action) => {
    const row = document.createElement('button');
    const selected = action.key === settings.defaultAction;
    row.className = `action-row ${selected ? 'selected' : ''}`.trim();
    row.type = 'button';
    row.role = 'radio';
    row.setAttribute('aria-checked', String(selected));
    row.innerHTML = `<span><span aria-hidden="true">${action.icon}</span>${escapeHtml(action.label)}</span><span>${selected ? '✓' : ''}</span>`;
    row.addEventListener('click', () => {
      settings.defaultAction = action.key;
      persist();
      renderActions();
    });
    return row;
  }));
}

function renderOcrLanguages() {
  ocrLanguageSelect.replaceChildren(...OCR_LANGUAGE_DEFS.map((language) => {
    const row = document.createElement('button');
    const selected = language.key === settings.ocrLanguage;
    row.className = `action-row ${selected ? 'selected' : ''}`.trim();
    row.type = 'button';
    row.role = 'radio';
    row.setAttribute('aria-checked', String(selected));
    row.innerHTML = `<span>${escapeHtml(language.label)}</span><span>${selected ? '✓' : ''}</span>`;
    row.addEventListener('click', () => {
      settings.ocrLanguage = language.key;
      persist();
      renderOcrLanguages();
    });
    return row;
  }));
}

function persist() {
  settings = saveSettings(settings);
  saveState.textContent = 'Saved locally';
  clearTimeout(persist.timer);
  persist.timer = setTimeout(() => { saveState.textContent = ''; }, 1200);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[char]));
}
