/**
 * Popup Logic
 * =============
 * Loads settings, scan log, and displays dashboard data.
 */

document.addEventListener('DOMContentLoaded', async () => {
    await loadSettings();
    await loadScanLog();
    setupEventListeners();
});

// ─── Load Settings ──────────────────────────────────────────────────────

async function loadSettings() {
    try {
        const settings = await sendMessage({ type: 'GET_SETTINGS' });
        if (!settings) return;

        // Update module status indicators
        updateModuleStatus('mod-regex', settings.enableRegex);
        updateModuleStatus('mod-keywords', settings.enableKeywords);
        updateModuleStatus('mod-ner', settings.enableNER);
        updateModuleStatus('mod-ocr', settings.enableOCR);
        updateModuleStatus('mod-llm', settings.enableLLM);

        // Update agent status
        updateAgentStatus('agent-gmail', settings.enableGmail);
        updateAgentStatus('agent-forms', settings.enableForms);
        updateAgentStatus('agent-whatsapp', settings.enableWhatsApp);
    } catch (err) {
        console.error('Failed to load settings:', err);
    }
}

// ─── Load Scan Log ──────────────────────────────────────────────────────

async function loadScanLog() {
    try {
        const log = await sendMessage({ type: 'GET_SCAN_LOG' });
        if (!log || !Array.isArray(log)) return;

        // Update stats
        const totalScans = log.length;
        const totalBlocked = log.filter(e => e.recommendation === 'BLOCK').length;
        const totalWarnings = log.filter(e => e.risk_level === 'MEDIUM').length;

        document.getElementById('total-scans').textContent = totalScans;
        document.getElementById('total-blocked').textContent = totalBlocked;
        document.getElementById('total-warnings').textContent = totalWarnings;

        // Render activity list
        const activityList = document.getElementById('activity-list');

        if (log.length === 0) {
            activityList.innerHTML = '<div class="activity-empty">No scan activity yet</div>';
            return;
        }

        activityList.innerHTML = log.slice(0, 10).map(entry => {
            const time = formatTime(entry.timestamp);
            const riskClass = `risk-${entry.risk_level.toLowerCase()}`;
            const sourceLabel = entry.source
                ? entry.source.charAt(0).toUpperCase() + entry.source.slice(1)
                : 'Unknown';

            return `
        <div class="activity-item">
          <span class="activity-risk ${riskClass}">${entry.risk_level}</span>
          <div class="activity-details">
            <div class="activity-source">${sourceLabel} · ${entry.type}</div>
            <div class="activity-time">${time}</div>
          </div>
          <span class="activity-findings">${entry.findings_count} findings</span>
        </div>
      `;
        }).join('');
    } catch (err) {
        console.error('Failed to load scan log:', err);
    }
}

// ─── Event Listeners ────────────────────────────────────────────────────

function setupEventListeners() {
    // Settings link
    document.getElementById('settings-link').addEventListener('click', (e) => {
        e.preventDefault();
        chrome.runtime.openOptionsPage();
    });

    // Clear log
    document.getElementById('clear-log-btn').addEventListener('click', async () => {
        await sendMessage({ type: 'CLEAR_SCAN_LOG' });
        await loadScanLog();
    });
}

// ─── Helpers ────────────────────────────────────────────────────────────

function updateModuleStatus(elementId, isEnabled) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const statusEl = el.querySelector('.module-status');
    if (statusEl) {
        statusEl.textContent = isEnabled ? 'ON' : 'OFF';
        statusEl.className = `module-status ${isEnabled ? 'on' : 'off'}`;
    }
}

function updateAgentStatus(elementId, isEnabled) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.textContent = isEnabled ? 'Active' : 'Disabled';
    el.className = `agent-status ${isEnabled ? '' : 'disabled'}`;
}

function formatTime(isoString) {
    try {
        const date = new Date(isoString);
        const now = new Date();
        const diff = now - date;

        if (diff < 60000) return 'Just now';
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
        return date.toLocaleDateString();
    } catch {
        return '';
    }
}

function sendMessage(message) {
    return new Promise((resolve) => {
        chrome.runtime.sendMessage(message, (response) => {
            resolve(response);
        });
    });
}
