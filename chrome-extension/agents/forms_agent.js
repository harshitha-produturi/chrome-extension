/**
 * Google Forms Agent
 * ====================
 * Content script for Google Forms (docs.google.com/forms).
 * Monitors form input fields and file uploads for sensitive data.
 */

(function FormsAgent() {
    'use strict';

    const AGENT_NAME = 'forms';
    let isScanning = false;
    let isFileScanning = false;
    let fileRiskBlocked = false;
    let pendingFileResult = null;
    let pendingSubmitBtn = null;
    let settingsCache = null;

    console.log('[Firewall] Google Forms Agent loaded');

    // ─── Initialization ──────────────────────────────────────────────────

    function init() {
        console.log('[Firewall] Google Forms monitoring started');
        monitorFormInputs();
        monitorFileUploads();
        interceptFormSubmission();
    }

    // ─── Monitor Form Inputs ──────────────────────────────────────────────

    function monitorFormInputs() {
        // Debounced input monitoring
        document.addEventListener('input', (e) => {
            const target = e.target;
            if (!isFormInput(target)) return;

            clearTimeout(target._firewallTimer);
            target._firewallTimer = setTimeout(() => {
                const text = target.value || target.innerText || '';
                if (text.trim().length > 3) {
                    scanInput(target, text);
                } else {
                    // Clear any warning styles
                    target.style.boxShadow = '';
                }
            }, 1000);
        }, true);

        // Monitor existing inputs
        observeNewInputs();
    }

    // ─── Monitor File Uploads ─────────────────────────────────────────────

    function monitorFileUploads() {
        document.addEventListener('change', (e) => {
            const target = e.target;
            if (!isFileInput(target)) return;
            if (!target.files || target.files.length === 0) return;
            scanSelectedFiles(target.files);
        }, true);
    }

    // ─── Check if Element is a Form Input ──────────────────────────────────

    function isFormInput(element) {
        if (!element) return false;
        const tag = element.tagName?.toLowerCase();
        return (
            tag === 'input' ||
            tag === 'textarea' ||
            element.isContentEditable ||
            element.getAttribute('role') === 'textbox'
        );
    }

    function isFileInput(element) {
        if (!element) return false;
        const tag = element.tagName?.toLowerCase();
        return tag === 'input' && element.type === 'file';
    }

    // ─── Observe New Inputs (Dynamic Forms) ────────────────────────────────

    function observeNewInputs() {
        const observer = new MutationObserver(() => {
            const inputs = document.querySelectorAll(
                'input[type="text"], input[type="email"], input[type="tel"], ' +
                'input[type="number"], textarea, [role="textbox"], ' +
                '[contenteditable="true"]'
            );
            inputs.forEach(input => {
                if (!input.dataset.firewallMonitored) {
                    input.dataset.firewallMonitored = 'true';
                }
            });
        });

        observer.observe(document.body, { childList: true, subtree: true });
    }

    // ─── Scan Individual Input ─────────────────────────────────────────────

    function scanInput(element, text) {
        if (typeof RegexDetector === 'undefined') return;

        const findings = RegexDetector.detect(text);
        const keywordHits = typeof KeywordDetector !== 'undefined'
            ? KeywordDetector.detect(text)
            : [];

        const allFindings = [...findings, ...keywordHits];

        if (allFindings.length > 0) {
            // Highlight the input
            element.style.boxShadow = '0 0 0 2px #EF4444, 0 0 8px rgba(239, 68, 68, 0.3)';
            element.style.transition = 'box-shadow 0.3s ease';
        } else {
            element.style.boxShadow = '';
        }
    }

    // ─── Intercept Form Submission ─────────────────────────────────────────

    function interceptFormSubmission() {
        // Monitor submit buttons
        document.addEventListener('click', async (e) => {
            const submitBtn = findSubmitButton(e.target);
            if (!submitBtn || isScanning) return;

            // Block if a risky file was detected
            if (fileRiskBlocked && pendingFileResult) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                isScanning = true;
                pendingSubmitBtn = submitBtn;
                showOverlayResult(pendingFileResult, () => {
                    isScanning = false;
                    fileRiskBlocked = false;
                    pendingFileResult = null;
                    if (pendingSubmitBtn) {
                        const btn = pendingSubmitBtn;
                        pendingSubmitBtn = null;
                        setTimeout(() => btn.click(), 100);
                    }
                });
                return;
            }

            // Collect all form input text
            const allText = collectFormText();
            if (allText.trim().length < 3) return;

            // Quick local check
            const localFindings = RegexDetector ? RegexDetector.detect(allText) : [];
            if (localFindings.length === 0) return; // Clean

            // Block and scan
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            isScanning = true;

            try {
                const result = await FirewallAPI.scanText(allText, AGENT_NAME);

                if (result.risk_level === 'LOW' && result.total_findings === 0) {
                    isScanning = false;
                    submitBtn.click();
                    return;
                }

                FirewallOverlay.show(result, (decision) => {
                    isScanning = false;
                    if (decision === 'proceed') {
                        setTimeout(() => submitBtn.click(), 100);
                    }
                });
            } catch (err) {
                console.error('[Firewall] Forms scan error:', err);
                isScanning = false;

                if (localFindings.length > 0) {
                    const mockResult = {
                        risk_level: 'MEDIUM',
                        risk_score: 50,
                        total_findings: localFindings.length,
                        findings: MaskingUtil.maskFindings(localFindings),
                        redaction_suggestions: [],
                        recommendation: 'WARN',
                    };
                    FirewallOverlay.show(mockResult, (decision) => {
                        if (decision === 'proceed') {
                            setTimeout(() => submitBtn.click(), 100);
                        }
                    });
                }
            }
        }, true);
    }

    // ─── File Scanning ───────────────────────────────────────────────────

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
            console.error('[Firewall] Forms file scan error:', err);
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
                console.warn('[Firewall] Forms OCR failed, falling back to backend:', err);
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
            }
        });
    }

    // ─── Find Submit Button ────────────────────────────────────────────────

    function findSubmitButton(element) {
        // Google Forms submit buttons
        const selectors = [
            '[role="button"][jsname]',
            'div[role="button"]',
            'span[role="button"]',
        ];

        for (const sel of selectors) {
            const btn = element.closest(sel);
            if (btn) {
                const text = (btn.innerText || '').toLowerCase();
                if (text.includes('submit') || text.includes('next') || text.includes('send')) {
                    return btn;
                }
            }
        }

        // Check for actual form submit
        if (element.type === 'submit' || element.closest('button[type="submit"]')) {
            return element.closest('button') || element;
        }

        return null;
    }

    // ─── Collect All Form Text ─────────────────────────────────────────────

    function collectFormText() {
        const parts = [];

        document.querySelectorAll(
            'input[type="text"], input[type="email"], input[type="tel"], ' +
            'input[type="number"], textarea, [role="textbox"]'
        ).forEach(input => {
            const val = input.value || input.innerText || '';
            if (val.trim()) parts.push(val.trim());
        });

        return parts.join('\n');
    }

    // ─── Start ────────────────────────────────────────────────────────────

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
