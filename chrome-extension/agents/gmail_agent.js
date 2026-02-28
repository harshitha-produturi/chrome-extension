/**
 * Gmail Agent
 * =============
 * Content script for Gmail (mail.google.com).
 * Monitors compose window text, intercepts send button clicks,
 * blocks the send when sensitive data is detected and shows a warning popup.
 */

(function GmailAgent() {
    'use strict';

    const AGENT_NAME = 'gmail';
    let isScanning = false;
    let allowSendOnce = false;
    let pendingSendButton = null;
    let pendingComposeContainer = null;
    let fileRiskBlocked = false;
    let pendingFileResult = null;
    let isFileScanning = false;
    let settingsCache = null;

    console.log('[Firewall] Gmail Agent loaded');

    // ─── Initialization ──────────────────────────────────────────────────

    function init() {
        console.log('[Firewall] Gmail Agent initializing...');
        monitorComposeWindows();
        monitorFileUploads();
        interceptSendButton();
    }

    // ─── Monitor Compose Windows ──────────────────────────────────────────

    function monitorComposeWindows() {
        const observer = new MutationObserver(() => {
            const composeBodies = document.querySelectorAll(
                'div[aria-label="Message Body"][role="textbox"], ' +
                'div[g_editable="true"], ' +
                'div.Am.Al.editable, ' +
                'div[contenteditable="true"][aria-label]'
            );

            composeBodies.forEach(composeBody => {
                if (composeBody.dataset.firewallMonitored) return;
                composeBody.dataset.firewallMonitored = 'true';
                attachComposeListener(composeBody);
            });
        });

        observer.observe(document.body, { childList: true, subtree: true });
    }

    // ─── Attach Compose Listener ──────────────────────────────────────────

    function attachComposeListener(composeBody) {
        let debounceTimer = null;

        composeBody.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                const text = composeBody.innerText || composeBody.textContent;
                if (text && text.trim().length > 5) {
                    quickLocalScan(text, composeBody);
                }
            }, 1500);
        });

        console.log('[Firewall] Monitoring compose window');
    }

    // ─── Monitor File Uploads ──────────────────────────────────────────

    function monitorFileUploads() {
        document.addEventListener('change', (e) => {
            const target = e.target;
            if (!isFileInput(target)) return;
            if (!target.files || target.files.length === 0) return;
            scanSelectedFiles(target.files);
        }, true);
    }

    function isFileInput(element) {
        if (!element) return false;
        const tag = element.tagName?.toLowerCase();
        return tag === 'input' && element.type === 'file';
    }

    // ─── Quick Local Scan ─────────────────────────────────────────────────

    function quickLocalScan(text, composeBody) {
        if (typeof RegexDetector === 'undefined') return;
        const regexFindings = RegexDetector.detect(text);
        if (regexFindings.length > 0) {
            composeBody.style.boxShadow = '0 0 0 2px #F59E0B';
            composeBody.style.transition = 'box-shadow 0.3s ease';
            setTimeout(() => { composeBody.style.boxShadow = ''; }, 4000);
        }
    }

    // ─── Build Local Scan Result ──────────────────────────────────────────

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
        let recommendation = 'BLOCK';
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
            recommendation: recommendation,
        };
    }

    // ─── Intercept Send ───────────────────────────────────────────────────

    function interceptSendButton() {
        document.addEventListener('mousedown', handleSendEvent, true);
        document.addEventListener('click', handleSendEvent, true);
        document.addEventListener('keydown', handleKeyDown, true);
        console.log('[Firewall] Send interception active');
    }

    function handleKeyDown(e) {
        if (allowSendOnce) {
            allowSendOnce = false;
            return;
        }
        if (isScanning) return;
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            const activeEl = document.activeElement;
            if (!activeEl) return;
            const compose = activeEl.closest('[role="dialog"]') || activeEl.closest('.aO');
            if (!compose) return;

            if (fileRiskBlocked && pendingFileResult) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                pendingComposeContainer = compose;
                pendingSendButton = getSendButtonFromCompose(compose);
                showOverlayResult(pendingFileResult, () => {
                    fileRiskBlocked = false;
                    pendingFileResult = null;
                    triggerPendingSend();
                });
                return;
            }

            const text = getComposeText(compose);
            if (!text || text.trim().length < 3) return;

            const localResult = buildLocalScanResult(text);
            if (localResult.total_findings === 0) return;

            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            pendingComposeContainer = compose;
            pendingSendButton = getSendButtonFromCompose(compose);
            showWarningPopup(text, localResult);
        }
    }

    function handleSendEvent(e) {
        // Don't intercept clicks inside our own overlay
        if (e.target.closest && e.target.closest('#firewall-overlay')) return;

        if (allowSendOnce) {
            allowSendOnce = false;
            return;
        }

        if (isScanning) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            return;
        }

        const sendBtn = findSendButton(e.target);
        if (!sendBtn) return;

        if (fileRiskBlocked && pendingFileResult) {
            // BLOCK the send due to risky file attachment
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (e.type === 'mousedown') return;
            pendingComposeContainer = sendBtn.closest('[role="dialog"]')
                || sendBtn.closest('.nH .iN')
                || sendBtn.closest('.aO')
                || sendBtn.closest('.aoP');
            pendingSendButton = sendBtn;
            showOverlayResult(pendingFileResult, () => {
                fileRiskBlocked = false;
                pendingFileResult = null;
                triggerPendingSend();
            });
            return;
        }

        const composeContainer = sendBtn.closest('[role="dialog"]')
            || sendBtn.closest('.nH .iN')
            || sendBtn.closest('.aO')
            || sendBtn.closest('.aoP');

        const text = getComposeText(composeContainer || document);
        if (!text || text.trim().length < 3) return;

        const localResult = buildLocalScanResult(text);
        if (localResult.total_findings === 0) return;

        // BLOCK the send
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        // Only show popup once (on click, not on mousedown)
        if (e.type === 'mousedown') return;

        console.log('[Firewall] Send blocked — sensitive data detected');
        pendingComposeContainer = composeContainer || document;
        pendingSendButton = sendBtn || getSendButtonFromCompose(composeContainer || document);
        showWarningPopup(text, localResult);
    }

    function findSendButton(element) {
        if (!element) return null;

        const selectors = [
            '[data-tooltip*="Send"]',
            '[data-tooltip*="send"]',
            '[aria-label*="Send"]',
            '[aria-label*="send"]',
            '[command="compose_send"]',
        ];

        for (const sel of selectors) {
            const btn = element.closest(sel);
            if (btn) return btn;
        }

        let current = element;
        for (let i = 0; i < 6; i++) {
            if (!current) break;
            const tooltip = (current.getAttribute('data-tooltip') || '').toLowerCase();
            const ariaLabel = (current.getAttribute('aria-label') || '').toLowerCase();
            const role = current.getAttribute('role');
            const innerText = (current.innerText || '').trim().toLowerCase();

            if (
                (role === 'button' || current.tagName === 'BUTTON' || current.classList?.contains('T-I')) &&
                (tooltip.includes('send') || ariaLabel.includes('send') || innerText === 'send')
            ) {
                return current;
            }
            current = current.parentElement;
        }

        return null;
    }

    function getSendButtonFromCompose(container) {
        const root = container || document;
        const selectors = [
            '[command="compose_send"]',
            '[data-tooltip*="Send"]',
            '[data-tooltip*="send"]',
            '[aria-label*="Send"]',
            '[aria-label*="send"]',
            'div[role="button"][data-tooltip*="Send"]',
        ];

        for (const sel of selectors) {
            const btn = root.querySelector(sel);
            if (btn) return btn;
        }

        return null;
    }

    function getComposeText(container) {
        if (!container) return '';
        const body = container.querySelector(
            'div[aria-label="Message Body"][role="textbox"], ' +
            'div[g_editable="true"], ' +
            'div.Am.Al.editable, ' +
            'div[contenteditable="true"][aria-label*="Body"], ' +
            'div[contenteditable="true"][aria-label*="body"]'
        );
        return body ? (body.innerText || body.textContent || '') : '';
    }

    // ─── Show Warning Popup ───────────────────────────────────────────────

    async function showWarningPopup(text, localResult) {
        isScanning = true;
        let result = localResult;

        // Try backend (with short timeout)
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
        } catch (_) {
            // Use local result
        }

        // Show overlay — send is always blocked
        if (typeof FirewallOverlay !== 'undefined') {
            showOverlayResult(result, () => {
                isScanning = false;
                triggerPendingSend();
            });
        } else {
            // Fallback: native alert
            alert(
                `⚠️ SENSITIVE DATA DETECTED\n\n` +
                `Risk: ${result.risk_level} (${result.risk_score}/100)\n` +
                `Findings: ${result.total_findings}\n\n` +
                `Message blocked. Please remove sensitive data before sending.`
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
            console.error('[Firewall] Gmail file scan error:', err);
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
                console.warn('[Firewall] Gmail OCR failed, falling back to backend:', err);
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
        const btn = pendingSendButton || getSendButtonFromCompose(pendingComposeContainer || document);
        if (!btn) return;
        allowSendOnce = true;
        setTimeout(() => {
            btn.click();
        }, 50);
    }

    // ─── Start ────────────────────────────────────────────────────────────

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
