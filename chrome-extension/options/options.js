/**
 * Settings Page Logic
 * =====================
 * Handles loading, saving, and resetting extension settings.
 * Tests backend API connectivity.
 */

document.addEventListener('DOMContentLoaded', async () => {
    await loadSettings();
    setupEventListeners();
    testConnection();
});

const DEFAULT_SETTINGS = {
    apiUrl: 'http://localhost:8000',
    enableRegex: true,
    enableKeywords: true,
    enableNER: true,
    enableOCR: true,
    enableLLM: false,
    sensitivity: 'medium',
    enableGmail: true,
    enableForms: true,
    enableWhatsApp: true,
};

const SENSITIVITY_MAP = { 1: 'low', 2: 'medium', 3: 'high' };
const SENSITIVITY_DESC = {
    1: 'Minimal alerts — only high-confidence detections (Aadhaar, credit cards).',
    2: 'Balanced detection — recommended for most users.',
    3: 'Maximum protection — flags all potential sensitive data including names and dates.',
};

// ─── Load Settings ──────────────────────────────────────────────────────

async function loadSettings() {
    const data = await chrome.storage.local.get('settings');
    const settings = data.settings || DEFAULT_SETTINGS;

    document.getElementById('api-url').value = settings.apiUrl || DEFAULT_SETTINGS.apiUrl;
    document.getElementById('toggle-regex').checked = settings.enableRegex !== false;
    document.getElementById('toggle-keywords').checked = settings.enableKeywords !== false;
    document.getElementById('toggle-ner').checked = settings.enableNER !== false;
    document.getElementById('toggle-ocr').checked = settings.enableOCR !== false;
    document.getElementById('toggle-llm').checked = settings.enableLLM === true;
    document.getElementById('toggle-gmail').checked = settings.enableGmail !== false;
    document.getElementById('toggle-forms').checked = settings.enableForms !== false;
    document.getElementById('toggle-whatsapp').checked = settings.enableWhatsApp !== false;

    // Sensitivity
    const sensVal = settings.sensitivity === 'low' ? 1 : settings.sensitivity === 'high' ? 3 : 2;
    document.getElementById('sensitivity-slider').value = sensVal;
    document.getElementById('sensitivity-desc').textContent = SENSITIVITY_DESC[sensVal];
}

// ─── Event Listeners ────────────────────────────────────────────────────

function setupEventListeners() {
    // Save
    document.getElementById('save-btn').addEventListener('click', saveSettings);

    // Reset
    document.getElementById('reset-btn').addEventListener('click', async () => {
        await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
        await loadSettings();
        showStatus('Settings reset to defaults', 'success');
    });

    // Test connection
    document.getElementById('test-connection-btn').addEventListener('click', testConnection);

    // Sensitivity slider
    document.getElementById('sensitivity-slider').addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        document.getElementById('sensitivity-desc').textContent = SENSITIVITY_DESC[val];
    });
}

// ─── Save Settings ──────────────────────────────────────────────────────

async function saveSettings() {
    const settings = {
        apiUrl: document.getElementById('api-url').value.trim() || DEFAULT_SETTINGS.apiUrl,
        enableRegex: document.getElementById('toggle-regex').checked,
        enableKeywords: document.getElementById('toggle-keywords').checked,
        enableNER: document.getElementById('toggle-ner').checked,
        enableOCR: document.getElementById('toggle-ocr').checked,
        enableLLM: document.getElementById('toggle-llm').checked,
        sensitivity: SENSITIVITY_MAP[document.getElementById('sensitivity-slider').value] || 'medium',
        enableGmail: document.getElementById('toggle-gmail').checked,
        enableForms: document.getElementById('toggle-forms').checked,
        enableWhatsApp: document.getElementById('toggle-whatsapp').checked,
    };

    await chrome.storage.local.set({ settings });
    showStatus('✅ Settings saved successfully!', 'success');
}

// ─── Test Connection ────────────────────────────────────────────────────

async function testConnection() {
    const statusEl = document.getElementById('connection-status');
    const apiUrl = document.getElementById('api-url').value.trim() || DEFAULT_SETTINGS.apiUrl;

    statusEl.textContent = 'Checking...';
    statusEl.className = 'connection-status';

    try {
        const response = await fetch(`${apiUrl}/health`, { method: 'GET' });
        if (response.ok) {
            const data = await response.json();
            statusEl.textContent = `✅ Connected (v${data.version})`;
            statusEl.className = 'connection-status connected';
        } else {
            statusEl.textContent = `❌ Error: ${response.status}`;
            statusEl.className = 'connection-status disconnected';
        }
    } catch (err) {
        statusEl.textContent = '❌ Cannot connect';
        statusEl.className = 'connection-status disconnected';
    }
}

// ─── Status Display ─────────────────────────────────────────────────────

function showStatus(msg, type) {
    const el = document.getElementById('save-status');
    el.textContent = msg;
    el.className = `save-status ${type}`;
    setTimeout(() => {
        el.textContent = '';
        el.className = 'save-status';
    }, 3000);
}
