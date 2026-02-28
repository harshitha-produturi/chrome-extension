/**
 * Client-Side Regex Detection
 * =============================
 * Fast local pre-screening for sensitive Indian personal data.
 * Mirrors backend patterns for offline / quick detection.
 */

const RegexDetector = (() => {
    // ─── Patterns ────────────────────────────────────────────────────────

    const PATTERNS = {
        aadhaar: {
            regex: /\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/g,
            risk: 95,
            label: 'Aadhaar Number',
        },
        pan: {
            regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
            risk: 90,
            label: 'PAN Number',
        },
        phone: {
            regex: /\b(?:\+91[\s-]?)?[6-9]\d{9}\b/g,
            risk: 50,
            label: 'Phone Number',
        },
        ifsc: {
            regex: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
            risk: 60,
            label: 'IFSC Code',
        },
        bank_account: {
            regex: /\b\d{9,18}\b/g,
            risk: 70,
            label: 'Bank Account Number',
        },
        credit_card: {
            regex: /\b(?:4\d{3}|5[1-5]\d{2}|3[47]\d{2}|6(?:011|5\d{2}))[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{1,4}\b/g,
            risk: 95,
            label: 'Credit Card Number',
        },
        email: {
            regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
            risk: 30,
            label: 'Email Address',
        },
        dob: {
            regex: /\b(?:0[1-9]|[12]\d|3[01])[/-](?:0[1-9]|1[0-2])[/-](?:19|20)\d{2}\b/g,
            risk: 40,
            label: 'Date of Birth',
        },
    };

    /**
     * Scan text for all known sensitive patterns.
     * @param {string} text - Input text to scan
     * @returns {Array} Array of findings
     */
    function detect(text) {
        const findings = [];

        for (const [category, config] of Object.entries(PATTERNS)) {
            // Reset regex lastIndex
            config.regex.lastIndex = 0;
            let match;

            while ((match = config.regex.exec(text)) !== null) {
                const value = match[0];

                // Aadhaar validation: exactly 12 digits
                if (category === 'aadhaar') {
                    const digits = value.replace(/\s/g, '');
                    if (digits.length !== 12) continue;
                }

                // Bank account: minimum 9 digits
                if (category === 'bank_account') {
                    if (value.length < 9) continue;
                }

                findings.push({
                    type: category,
                    label: config.label,
                    value: value,
                    risk: config.risk,
                    start: match.index,
                    end: match.index + value.length,
                    source: 'regex_client',
                });
            }
        }

        return findings;
    }

    /**
     * Quick check: does the text contain any sensitive patterns?
     * @param {string} text
     * @returns {boolean}
     */
    function hasSensitiveData(text) {
        return detect(text).length > 0;
    }

    return { detect, hasSensitiveData, PATTERNS };
})();

// Make available globally for content scripts
if (typeof window !== 'undefined') {
    window.RegexDetector = RegexDetector;
}
