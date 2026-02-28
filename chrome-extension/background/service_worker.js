/**
 * Background Service Worker
 * ==========================
 * Handles messaging between content scripts, popup, and the backend API.
 * Manages extension badge state and scan result caching.
 */

// ─── Default Settings ───────────────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  apiUrl: 'http://localhost:8000',
  enableRegex: true,
  enableKeywords: true,
  enableNER: true,
  enableOCR: true,
  enableLLM: false,
  sensitivity: 'medium', // low, medium, high
  enableGmail: true,
  enableForms: true,
  enableWhatsApp: true,
};

// ─── State ───────────────────────────────────────────────────────────────────

let scanLog = [];
const MAX_LOG_SIZE = 100;

// ─── Initialization ──────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get('settings');
  if (!stored.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  await chrome.storage.local.set({ scanLog: [] });
  console.log('[Firewall] Extension installed. Default settings applied.');
});

// ─── Message Handler ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SCAN_TEXT') {
    handleTextScan(message.payload, message.source)
      .then(sendResponse)
      .catch(err => sendResponse({ error: err.message }));
    return true; // async response
  }

  if (message.type === 'SCAN_FILE') {
    handleFileScan(message.payload, message.source)
      .then(sendResponse)
      .catch(err => sendResponse({ error: err.message }));
    return true;
  }

  if (message.type === 'GET_SETTINGS') {
    chrome.storage.local.get('settings').then(data => {
      sendResponse(data.settings || DEFAULT_SETTINGS);
    });
    return true;
  }

  if (message.type === 'SAVE_SETTINGS') {
    chrome.storage.local.set({ settings: message.payload }).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === 'GET_SCAN_LOG') {
    chrome.storage.local.get('scanLog').then(data => {
      sendResponse(data.scanLog || []);
    });
    return true;
  }

  if (message.type === 'CLEAR_SCAN_LOG') {
    chrome.storage.local.set({ scanLog: [] }).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }
});

// ─── Text Scan Handler ──────────────────────────────────────────────────────

async function handleTextScan(payload, source) {
  const { settings } = await chrome.storage.local.get('settings');
  const config = settings || DEFAULT_SETTINGS;
  const apiUrl = config.apiUrl || 'http://localhost:8000';

  try {
    const response = await fetch(`${apiUrl}/api/scan/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload.text,
        use_ner: config.enableNER,
        use_llm: config.enableLLM,
        source: source || 'unknown',
      }),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const result = await response.json();

    // Update badge
    updateBadge(result.risk_level);

    // Log the scan
    await logScan(source, 'text', result);

    return result;
  } catch (err) {
    console.error('[Firewall] Text scan failed:', err);
    throw err;
  }
}

// ─── File Scan Handler ──────────────────────────────────────────────────────

async function handleFileScan(payload, source) {
  const { settings } = await chrome.storage.local.get('settings');
  const config = settings || DEFAULT_SETTINGS;
  const apiUrl = config.apiUrl || 'http://localhost:8000';

  try {
    const formData = new FormData();

    // Convert base64 back to blob
    const byteString = atob(payload.fileBase64);
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    const blob = new Blob([ab], { type: payload.contentType });
    formData.append('file', blob, payload.fileName);
    formData.append('use_ner', config.enableNER);
    formData.append('use_llm', config.enableLLM);
    formData.append('source', source || 'unknown');

    const response = await fetch(`${apiUrl}/api/scan/file`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const result = await response.json();
    updateBadge(result.risk_level);
    await logScan(source, 'file', result);
    return result;
  } catch (err) {
    console.error('[Firewall] File scan failed:', err);
    throw err;
  }
}

// ─── Badge Update ────────────────────────────────────────────────────────────

function updateBadge(riskLevel) {
  const colors = {
    HIGH: '#EF4444',
    MEDIUM: '#F59E0B',
    LOW: '#10B981',
  };
  const text = riskLevel === 'LOW' ? '' : riskLevel === 'MEDIUM' ? '!' : '!!';

  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({
    color: colors[riskLevel] || '#6B7280',
  });
}

// ─── Scan Logging ────────────────────────────────────────────────────────────

async function logScan(source, scanType, result) {
  const { scanLog: existing } = await chrome.storage.local.get('scanLog');
  const log = existing || [];

  log.unshift({
    timestamp: new Date().toISOString(),
    source,
    type: scanType,
    risk_level: result.risk_level,
    risk_score: result.risk_score,
    findings_count: result.total_findings,
    recommendation: result.recommendation,
  });

  // Keep only last MAX_LOG_SIZE entries
  if (log.length > MAX_LOG_SIZE) {
    log.length = MAX_LOG_SIZE;
  }

  await chrome.storage.local.set({ scanLog: log });
}
