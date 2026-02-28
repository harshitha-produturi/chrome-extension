/**
 * API Communication Utility
 * ===========================
 * Wrapper for communicating with the background service worker
 * which in turn calls the FastAPI backend.
 */

const FirewallAPI = (() => {
    const FALLBACK_API_URL = 'http://localhost:8000';

    function hasRuntimeMessaging() {
        return typeof chrome !== 'undefined'
            && chrome.runtime
            && typeof chrome.runtime.sendMessage === 'function';
    }

    function getFallbackApiUrl() {
        try {
            return (typeof window !== 'undefined' && window.__FIREWALL_API_URL)
                ? window.__FIREWALL_API_URL
                : FALLBACK_API_URL;
        } catch (_) {
            return FALLBACK_API_URL;
        }
    }

    async function scanTextDirect(text, source = 'unknown') {
        const apiUrl = getFallbackApiUrl();
        const response = await fetch(`${apiUrl}/api/scan/text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text,
                use_ner: true,
                use_llm: false,
                source,
            }),
        });
        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }
        return response.json();
    }

    async function scanFileDirect(file, source = 'unknown') {
        const apiUrl = getFallbackApiUrl();
        const formData = new FormData();
        formData.append('file', file, file.name || 'upload');
        formData.append('use_ner', 'true');
        formData.append('use_llm', 'false');
        formData.append('source', source);

        const response = await fetch(`${apiUrl}/api/scan/file`, {
            method: 'POST',
            body: formData,
        });
        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }
        return response.json();
    }
    /**
     * Send text for scanning via the background service worker.
     * @param {string} text - Text to scan
     * @param {string} source - Source agent identifier
     * @returns {Promise<Object>} Scan results
     */
    async function scanText(text, source = 'unknown') {
        if (!hasRuntimeMessaging()) {
            return scanTextDirect(text, source);
        }
        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage(
                {
                    type: 'SCAN_TEXT',
                    payload: { text },
                    source: source,
                },
                (response) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    if (response && response.error) {
                        reject(new Error(response.error));
                        return;
                    }
                    resolve(response);
                }
            );
        });
    }

    /**
     * Send a file for scanning via the background service worker.
     * @param {File} file - File to scan
     * @param {string} source - Source agent identifier
     * @returns {Promise<Object>} Scan results
     */
    async function scanFile(file, source = 'unknown') {
        if (!hasRuntimeMessaging()) {
            return scanFileDirect(file, source);
        }
        // Convert file to base64 for messaging
        const arrayBuffer = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        const base64 = btoa(binary);

        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage(
                {
                    type: 'SCAN_FILE',
                    payload: {
                        fileBase64: base64,
                        fileName: file.name,
                        contentType: file.type,
                    },
                    source: source,
                },
                (response) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    if (response && response.error) {
                        reject(new Error(response.error));
                        return;
                    }
                    resolve(response);
                }
            );
        });
    }

    /**
     * Get current settings.
     * @returns {Promise<Object>}
     */
    async function getSettings() {
        if (!hasRuntimeMessaging()) {
            return {
                apiUrl: getFallbackApiUrl(),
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
        }
        return new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, resolve);
        });
    }

    /**
     * Save settings.
     * @param {Object} settings
     * @returns {Promise<Object>}
     */
    async function saveSettings(settings) {
        if (!hasRuntimeMessaging()) {
            return { success: false, error: 'No extension messaging available' };
        }
        return new Promise((resolve) => {
            chrome.runtime.sendMessage(
                { type: 'SAVE_SETTINGS', payload: settings },
                resolve
            );
        });
    }

    /**
     * Get scan log.
     * @returns {Promise<Array>}
     */
    async function getScanLog() {
        if (!hasRuntimeMessaging()) {
            return [];
        }
        return new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'GET_SCAN_LOG' }, resolve);
        });
    }

    return { scanText, scanFile, getSettings, saveSettings, getScanLog };
})();

if (typeof window !== 'undefined') {
    window.FirewallAPI = FirewallAPI;
}
