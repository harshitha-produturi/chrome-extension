/**
 * WhatsApp Web Agent
 * ====================
 * Content script for WhatsApp Web (web.whatsapp.com).
 * Monitors message input, intercepts send, shows warning popup.
 */

(function WhatsAppAgent() {
    'use strict';

    const AGENT_NAME = 'whatsapp';
    let isScanning = false;
    let allowSendOnce = false;
    let pendingSendButton = null;
    let fileRiskBlocked = false;
    let pendingFileResult = null;
    let isFileScanning = false;
    let settingsCache = null;

    console.log('[Firewall] WhatsApp Web Agent loaded');

    // ─── Initialization ──────────────────────────────────────────────────

    function init() {
        console.log('[Firewall] WhatsApp Agent initializing...');
        monitorMessageInput();
        monitorFileUploads();
        interceptSend();
    }

    // ─── Monitor Message Input ────────────────────────────────────────

    function monitorMessageInput() {
        // Continuously watch for new input boxes (WhatsApp recreates them)
        const observer = new MutationObserver(() => {
            const inputBox = getMessageInput();
            if (inputBox && !inputBox.dataset.firewallMonitored) {
                inputBox.dataset.firewallMonitored = 'true';
                attachInputListener(inputBox);
                console.log('[Firewall] Found WhatsApp input box');
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });

        // Also retry periodically since WhatsApp loads dynamically
        setInterval(() => {
            const inputBox = getMessageInput();
            if (inputBox && !inputBox.dataset.firewallMonitored) {
                inputBox.dataset.firewallMonitored = 'true';
                attachInputListener(inputBox);
                console.log('[Firewall] Found WhatsApp input box (periodic)');
            }
        }, 3000);
    }

    function getMessageInput() {
        // Try every known selector for WhatsApp Web's message input
        const selectors = [
            'div[contenteditable="true"][data-tab="10"]',
            '#main footer div[contenteditable="true"]',
            'footer div[contenteditable="true"][role="textbox"]',
            'div[contenteditable="true"][title="Type a message"]',
            'div[contenteditable="true"][data-lexical-editor="true"]',
            '#main div[contenteditable="true"][role="textbox"]',
            'div[contenteditable="true"][aria-placeholder*="message"]',
            'div[contenteditable="true"][aria-placeholder*="Message"]',
            'div[contenteditable="true"][aria-label*="message"]',
            'div[contenteditable="true"][aria-label*="Message"]',
        ];

        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) return el;
        }

        // Absolute fallback: find any contenteditable in the main chat area
        const main = document.querySelector('#main') || document.querySelector('[data-testid="conversation-panel-wrapper"]');
        if (main) {
            const editables = main.querySelectorAll('div[contenteditable="true"]');
            for (const el of editables) {
                // Skip small elements that might be other things
                if (el.offsetHeight > 20) return el;
            }
        }

        return null;
    }

    function getMessageText() {
        const inputBox = getMessageInput();
        if (!inputBox) return '';
        // WhatsApp uses <p> and <span> elements inside contenteditable
        return inputBox.innerText || inputBox.textContent || '';
    }

    function attachInputListener(inputBox) {
        let debounce = null;

        inputBox.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => {
                const text = getMessageText();
                if (text.trim().length > 3) {
                    quickLocalScan(text, inputBox);
                }
            }, 1000);
        });

        console.log('[Firewall] Monitoring WhatsApp message input');
    }

    // ─── Monitor File Uploads ──────────────────────────────────────────

    function monitorFileUploads() {
        document.addEventListener('change', (e) => {
            const target = e.target;
            if (!isFileInput(target)) return;
            if (!target.files || target.files.length === 0) return;
            scanSelectedFiles(target.files);
        }, true);

        document.addEventListener('drop', (e) => {
            const files = e.dataTransfer?.files;
            if (!files || files.length === 0) return;
            scanSelectedFiles(files);
        }, true);

        document.addEventListener('paste', (e) => {
            const files = e.clipboardData?.files;
            if (!files || files.length === 0) return;
            scanSelectedFiles(files);
        }, true);

        observeFileInputs();
    }

    function observeFileInputs() {
        const attachListener = (input) => {
            if (!input || input.dataset.firewallMonitored) return;
            input.dataset.firewallMonitored = 'true';
            input.addEventListener('change', () => {
                if (input.files && input.files.length > 0) {
                    scanSelectedFiles(input.files);
                }
            }, true);
        };

        const observer = new MutationObserver(() => {
            document.querySelectorAll('input[type="file"]').forEach(attachListener);
        });

        observer.observe(document.body, { childList: true, subtree: true });

        // Initial scan
        document.querySelectorAll('input[type="file"]').forEach(attachListener);
    }

    function isFileInput(element) {
        if (!element) return false;
        const tag = element.tagName?.toLowerCase();
        return tag === 'input' && element.type === 'file';
    }

    // ─── Quick Local Scan ─────────────────────────────────────────────

    function quickLocalScan(text, inputBox) {
        if (typeof RegexDetector === 'undefined') return;
        const findings = RegexDetector.detect(text);
        if (findings.length > 0) {
            inputBox.style.boxShadow = '0 0 0 2px #F59E0B';
            inputBox.style.transition = 'box-shadow 0.3s ease';
            setTimeout(() => { inputBox.style.boxShadow = ''; }, 3000);
            console.log(`[Firewall] WhatsApp local scan: ${findings.length} findings`);
        }
    }

    // ─── Build Local Scan Result ──────────────────────────────────────

    function buildLocalScanResult(text) {
        const regexFindings = typeof RegexDetector !== 'undefined'
            ? RegexDetector.detect(text) : [];
        const keywordFindings = typeof KeywordDetector !== 'undefined'
            ? KeywordDetector.detect(text) : [];

        const allFindings = [...regexFindings, ...keywordFindings];
        const maskedFindings = typeof MaskingUtil !== 'undefined'
            ? MaskingUtil.maskFindings(allFindings) : allFindings;

        const maxRisk = allFindings.reduce((max, f) => Math.max(max, f.risk || 0), 0);
        let riskLevel = 'LOW';
        if (maxRisk >= 70) { riskLevel = 'HIGH'; }
        else if (maxRisk >= 40) { riskLevel = 'MEDIUM'; }

        const redactionSuggestions = regexFindings
            .filter(f => f.type !== 'keyword')
            .map(f => ({
                original: f.value,
                masked: typeof MaskingUtil !== 'undefined'
                    ? MaskingUtil.mask(f.type, f.value) : '***',
                type: f.type,
            }));

        return {
            risk_score: maxRisk,
            risk_level: riskLevel,
            total_findings: maskedFindings.length,
            findings: maskedFindings,
            redaction_suggestions: redactionSuggestions,
            recommendation: 'BLOCK',
        };
    }

    // ─── Intercept Send ───────────────────────────────────────────────

    function interceptSend() {
        // Capture phase — intercept before WhatsApp sees it
        document.addEventListener('click', handleClick, true);
        document.addEventListener('mousedown', handleMousedown, true);
        document.addEventListener('keydown', handleKeydown, true);
        console.log('[Firewall] WhatsApp send interception active');
    }

    function handleMousedown(e) {
        if (e.target.closest && e.target.closest('#firewall-overlay')) return;
        if (!isScanning) return;

        if (isSendButton(e.target)) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        }
    }

    function handleClick(e) {
        // Let overlay clicks through
        if (e.target.closest && e.target.closest('#firewall-overlay')) return;

        if (allowSendOnce) {
            allowSendOnce = false;
            return;
        }

        // Block everything while scanning
        if (isScanning) {
            if (isSendButton(e.target)) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
            return;
        }

        // Check if it's the send button
        if (!isSendButton(e.target)) return;

        if (fileRiskBlocked && pendingFileResult) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            console.log('[Firewall] WhatsApp send blocked (file risk)');
            pendingSendButton = getSendButtonElement(e.target) || findSendButton();
            showOverlayResult(pendingFileResult, () => {
                fileRiskBlocked = false;
                pendingFileResult = null;
                triggerPendingSend();
            });
            return;
        }

        const text = getMessageText();
        if (text.trim().length < 3) return;

        const localResult = buildLocalScanResult(text);
        if (localResult.total_findings === 0) return;

        // BLOCK
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        console.log('[Firewall] WhatsApp send blocked (click)');
        pendingSendButton = getSendButtonElement(e.target);
        showWarningPopup(text, localResult);
    }

    function handleKeydown(e) {
        if (e.target.closest && e.target.closest('#firewall-overlay')) return;
        if (allowSendOnce) {
            allowSendOnce = false;
            return;
        }
        if (isScanning) return;

        // Enter key sends in WhatsApp (without Shift)
        if (e.key !== 'Enter' || e.shiftKey) return;

        const inputBox = getMessageInput();
        if (!inputBox) return;

        // Check if we're focused in the input box
        const active = document.activeElement;
        if (active !== inputBox && !inputBox.contains(active)) return;

        const text = getMessageText();
        if (text.trim().length < 3) return;

        if (fileRiskBlocked && pendingFileResult) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            console.log('[Firewall] WhatsApp send blocked (file risk)');
            pendingSendButton = findSendButton();
            showOverlayResult(pendingFileResult, () => {
                fileRiskBlocked = false;
                pendingFileResult = null;
                triggerPendingSend();
            });
            return;
        }

        if (typeof RegexDetector === 'undefined') return;
        const findings = RegexDetector.detect(text);
        if (findings.length === 0) return;

        // BLOCK
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        console.log('[Firewall] WhatsApp send blocked (Enter key)');
        const localResult = buildLocalScanResult(text);
        pendingSendButton = findSendButton();
        showWarningPopup(text, localResult);
    }

    function isSendButton(element) {
        if (!element) return false;

        // Direct checks on the element and its parents
        const selectors = [
            '[data-testid="compose-btn-send"]',
            '[data-testid="send"]',
            '[data-tab="11"]',
            '[aria-label="Send"]',
            'button[aria-label="Send"]',
            '[data-icon="send"]',
        ];

        for (const sel of selectors) {
            if (element.matches && element.matches(sel)) return true;
            if (element.closest && element.closest(sel)) return true;
        }

        // Check parents up to 5 levels
        let current = element;
        for (let i = 0; i < 5; i++) {
            if (!current) break;
            const testId = current.getAttribute('data-testid') || '';
            const icon = current.getAttribute('data-icon') || '';
            const label = (current.getAttribute('aria-label') || '').toLowerCase();
            const tab = current.getAttribute('data-tab') || '';

            if (
                testId === 'compose-btn-send' ||
                testId === 'send' ||
                icon === 'send' ||
                label === 'send' ||
                tab === '11'
            ) {
                return true;
            }
            current = current.parentElement;
        }

        return false;
    }

    function getSendButtonElement(element) {
        if (!element) return null;

        const selectors = [
            '[data-testid="compose-btn-send"]',
            '[data-testid="send"]',
            '[data-tab="11"]',
            '[aria-label="Send"]',
            'button[aria-label="Send"]',
            '[data-icon="send"]',
        ];

        for (const sel of selectors) {
            if (element.matches && element.matches(sel)) return element;
            if (element.closest) {
                const match = element.closest(sel);
                if (match) return match;
            }
        }

        return null;
    }

    function findSendButton() {
        const selectors = [
            '[data-testid="compose-btn-send"]',
            '[data-testid="send"]',
            '[data-tab="11"]',
            '[aria-label="Send"]',
            'button[aria-label="Send"]',
            '[data-icon="send"]',
        ];

        for (const sel of selectors) {
            const btn = document.querySelector(sel);
            if (btn) return btn;
        }

        return null;
    }

    // ─── Show Warning Popup ───────────────────────────────────────────

    async function showWarningPopup(text, localResult) {
        isScanning = true;
        let result = localResult;

        // Try backend with short timeout
        try {
            if (typeof FirewallAPI !== 'undefined') {
                const backendResult = await Promise.race([
                    FirewallAPI.scanText(text, AGENT_NAME),
                    new Promise((_, reject) => setTimeout(() => reject('timeout'), 3000)),
                ]);
                if (backendResult && backendResult.risk_score !== undefined) {
                    result = backendResult;
                }
            }
        } catch (_) { }

        if (typeof FirewallOverlay !== 'undefined') {
            showOverlayResult(result, () => {
                isScanning = false;
                triggerPendingSend();
            });
        } else {
            alert(
                `⚠️ SENSITIVE DATA DETECTED\n\n` +
                `Risk: ${result.risk_level} (${result.risk_score}/100)\n` +
                `Findings: ${result.total_findings}\n\n` +
                `Message blocked. Remove sensitive data before sending.`
            );
            isScanning = false;
        }
    }

    // ─── File Scanning ─────────────────────────────────────────────────

    async function scanSelectedFiles(fileList) {
        if (isFileScanning) return;
        if (typeof FirewallAPI === 'undefined') return;

        const settings = await getSettings();
        if (settings && settings.enableOCR === false) return;

        isFileScanning = true;
        try {
            for (const file of Array.from(fileList)) {
                if (!shouldScanFile(file)) continue;
                const result = await scanFileForFindings(file);
                if (result && result.total_findings > 0) {
                    fileRiskBlocked = true;
                    pendingFileResult = result;
                    showOverlayResult(result, () => {
                        fileRiskBlocked = false;
                        pendingFileResult = null;
                    });
                    break;
                }
            }
        } catch (err) {
            console.error('[Firewall] WhatsApp file scan error:', err);
        } finally {
            isFileScanning = false;
        }
    }

    async function scanFileForFindings(file) {
        const type = (file.type || '').toLowerCase();
        const isImage = type.startsWith('image/');

        if (isImage && typeof OCRUtil !== 'undefined') {
            try {
                const text = await OCRUtil.extractFromFile(file);
                if (text && text.trim().length > 0) {
                    return FirewallAPI.scanText(text, AGENT_NAME);
                }
            } catch (err) {
                console.warn('[Firewall] WhatsApp OCR failed, falling back to backend:', err);
            }
        }

        return FirewallAPI.scanFile(file, AGENT_NAME);
    }

    function shouldScanFile(file) {
        const type = (file.type || '').toLowerCase();
        return type.startsWith('image/') || type.includes('pdf');
    }

    async function getSettings() {
        if (settingsCache) return settingsCache;
        try {
            if (typeof FirewallAPI !== 'undefined') {
                settingsCache = await FirewallAPI.getSettings();
            }
        } catch (_) {
            settingsCache = null;
        }
        return settingsCache || {};
    }

    function showOverlayResult(result, onProceed) {
        if (typeof FirewallOverlay === 'undefined') return;
        FirewallOverlay.show(result, (decision) => {
            if (decision === 'proceed' && typeof onProceed === 'function') {
                onProceed();
            } else if (decision !== 'proceed') {
                isScanning = false;
            }
        });
    }

    function triggerPendingSend() {
        const btn = pendingSendButton || findSendButton();
        if (!btn) return;
        allowSendOnce = true;
        setTimeout(() => {
            btn.click();
        }, 50);
    }

    // ─── Start ────────────────────────────────────────────────────────

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
