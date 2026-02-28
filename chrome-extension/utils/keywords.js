/**
 * Keyword Detection Module
 * ==========================
 * Detects presence of sensitive keywords in text for quick flagging.
 */

const KeywordDetector = (() => {
    const SENSITIVE_KEYWORDS = [
        'aadhaar', 'aadhar', 'pan card', 'pan number',
        'date of birth', 'dob', 'blood report', 'blood group',
        'bank details', 'bank account', 'account number',
        'ifsc code', 'credit card', 'debit card', 'cvv',
        'medical report', 'medical history', 'diagnosis',
        'prescription', 'health report', 'patient id',
        'passport number', 'voter id', 'driving license',
        'salary slip', 'income tax', 'itr',
        'upi id', 'upi pin', 'atm pin',
    ];

    /**
     * Detect sensitive keywords in text (case-insensitive).
     * @param {string} text
     * @returns {Array} keyword findings
     */
    function detect(text) {
        const findings = [];
        const lower = text.toLowerCase();

        for (const keyword of SENSITIVE_KEYWORDS) {
            let start = 0;
            while (true) {
                const idx = lower.indexOf(keyword, start);
                if (idx === -1) break;
                findings.push({
                    type: 'keyword',
                    keyword: keyword,
                    value: text.substring(idx, idx + keyword.length),
                    risk: 30,
                    start: idx,
                    end: idx + keyword.length,
                    source: 'keyword_client',
                });
                start = idx + keyword.length;
            }
        }

        return findings;
    }

    return { detect, SENSITIVE_KEYWORDS };
})();

if (typeof window !== 'undefined') {
    window.KeywordDetector = KeywordDetector;
}
