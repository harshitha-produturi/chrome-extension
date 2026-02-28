/**
 * Masking / Redaction Utility
 * ============================
 * Provides masking functions for detected sensitive data.
 * Used by the overlay to show redaction suggestions.
 */

const MaskingUtil = (() => {
    const maskers = {
        aadhaar: (value) => {
            const digits = value.replace(/\s/g, '');
            return digits.length >= 12
                ? `XXXX XXXX ${digits.slice(-4)}`
                : 'XXXX XXXX XXXX';
        },

        pan: (value) => {
            return value.length >= 10
                ? `XXXXX${value.slice(5, 9)}X`
                : 'XXXXXXXXXX';
        },

        phone: (value) => {
            const digits = value.replace(/\D/g, '');
            return digits.length >= 4
                ? `XXXXXX${digits.slice(-4)}`
                : 'XXXXXXXXXX';
        },

        credit_card: (value) => {
            const digits = value.replace(/\D/g, '');
            return digits.length >= 4
                ? `XXXX-XXXX-XXXX-${digits.slice(-4)}`
                : 'XXXX-XXXX-XXXX-XXXX';
        },

        bank_account: (value) => {
            return value.length >= 4
                ? 'X'.repeat(value.length - 4) + value.slice(-4)
                : 'X'.repeat(value.length);
        },

        ifsc: (value) => {
            return value.length >= 4
                ? `${value.slice(0, 4)}XXXXXXX`
                : 'XXXXXXXXXXX';
        },

        email: (value) => {
            const parts = value.split('@');
            return parts.length === 2
                ? `***@${parts[1]}`
                : '***@***.***';
        },

        generic: (value) => {
            if (value.length <= 4) return '*'.repeat(value.length);
            return `${value[0]}${'*'.repeat(value.length - 2)}${value[value.length - 1]}`;
        },
    };

    /**
     * Get masked version of a value.
     * @param {string} category - Detection category (aadhaar, pan, etc.)
     * @param {string} value - Original value
     * @returns {string} Masked value
     */
    function mask(category, value) {
        const masker = maskers[category] || maskers.generic;
        return masker(value);
    }

    /**
     * Apply masking to all findings.
     * @param {Array} findings - Array of detection findings
     * @returns {Array} Findings with added masked_value field
     */
    function maskFindings(findings) {
        return findings.map(f => ({
            ...f,
            masked_value: mask(f.type, f.value),
        }));
    }

    return { mask, maskFindings };
})();

if (typeof window !== 'undefined') {
    window.MaskingUtil = MaskingUtil;
}
