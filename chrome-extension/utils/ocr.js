/**
 * Client-Side OCR Utility (Tesseract.js)
 * ========================================
 * Browser-based OCR for extracting text from images.
 * Uses Tesseract.js CDN for the OCR engine.
 *
 * Note: This module loads Tesseract.js from CDN on first use.
 * For production, bundle the worker locally.
 */

const OCRUtil = (() => {
    let tesseractLoaded = false;
    let worker = null;

    /**
     * Load Tesseract.js from CDN if not already loaded.
     */
    async function loadTesseract() {
        if (tesseractLoaded && worker) return;

        try {
            // Dynamic import from CDN
            if (typeof Tesseract === 'undefined') {
                const script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
                document.head.appendChild(script);
                await new Promise((resolve, reject) => {
                    script.onload = resolve;
                    script.onerror = reject;
                });
            }

            worker = await Tesseract.createWorker('eng');
            tesseractLoaded = true;
            console.log('[Firewall OCR] Tesseract.js loaded successfully');
        } catch (err) {
            console.error('[Firewall OCR] Failed to load Tesseract.js:', err);
            throw err;
        }
    }

    /**
     * Extract text from an image element, blob, or URL.
     * @param {HTMLImageElement|Blob|string} imageSource
     * @returns {Promise<string>} Extracted text
     */
    async function extractText(imageSource) {
        await loadTesseract();

        try {
            const { data } = await worker.recognize(imageSource);
            return data.text || '';
        } catch (err) {
            console.error('[Firewall OCR] Text extraction failed:', err);
            return '';
        }
    }

    /**
     * Extract text from a file input.
     * @param {File} file
     * @returns {Promise<string>}
     */
    async function extractFromFile(file) {
        if (!file.type.startsWith('image/')) {
            console.log('[Firewall OCR] File is not an image, skipping client OCR');
            return '';
        }

        const url = URL.createObjectURL(file);
        try {
            const text = await extractText(url);
            return text;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    /**
     * Cleanup Tesseract worker.
     */
    async function terminate() {
        if (worker) {
            await worker.terminate();
            worker = null;
            tesseractLoaded = false;
        }
    }

    return { extractText, extractFromFile, terminate };
})();

if (typeof window !== 'undefined') {
    window.OCRUtil = OCRUtil;
}
