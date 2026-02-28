"""
OCR Service
============
Server-side text extraction from images and PDFs.
Uses Pillow for basic image handling and PyMuPDF (fitz) for PDF page rendering.
Extracted text is then piped through regex + NER detection.
"""

import io
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)


def extract_text_from_image(image_bytes: bytes) -> str:
    """
    Extract text from an image using basic OCR.
    Uses pytesseract if available, otherwise returns empty string
    with a note that client-side Tesseract.js should be preferred.
    """
    try:
        import pytesseract
        from PIL import Image

        image = Image.open(io.BytesIO(image_bytes))
        text = pytesseract.image_to_string(image)
        return text.strip()
    except ImportError:
        logger.info(
            "pytesseract not installed. Server-side image OCR unavailable. "
            "Client-side Tesseract.js will handle image OCR."
        )
        return ""
    except Exception as e:
        logger.error(f"Image OCR failed: {e}")
        return ""


def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """
    Extract text from a PDF using PyMuPDF.
    First tries native text extraction; if a page has no text
    (scanned PDF), renders it as an image and runs OCR.
    """
    try:
        import fitz  # PyMuPDF

        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        all_text = []

        for page_num in range(len(doc)):
            page = doc[page_num]
            text = page.get_text()
            if text.strip():
                all_text.append(text.strip())
            else:
                # Scanned page — render as image and OCR
                pix = page.get_pixmap(dpi=200)
                img_bytes = pix.tobytes("png")
                ocr_text = extract_text_from_image(img_bytes)
                if ocr_text:
                    all_text.append(ocr_text)

        doc.close()
        return "\n\n".join(all_text)
    except ImportError:
        logger.warning("PyMuPDF not installed. PDF extraction unavailable.")
        return ""
    except Exception as e:
        logger.error(f"PDF extraction failed: {e}")
        return ""


def process_file(file_bytes: bytes, content_type: str) -> Dict[str, Any]:
    """
    Route file processing based on MIME type.

    Returns:
        { "extracted_text": str, "source": str }
    """
    extracted = ""
    source = "unknown"

    if content_type and "pdf" in content_type.lower():
        extracted = extract_text_from_pdf(file_bytes)
        source = "pdf_extraction"
    elif content_type and ("image" in content_type.lower()):
        extracted = extract_text_from_image(file_bytes)
        source = "image_ocr"
    else:
        # Try as plain text
        try:
            extracted = file_bytes.decode("utf-8", errors="ignore")
            source = "text_decode"
        except Exception:
            pass

    return {
        "extracted_text": extracted,
        "source": source,
        "char_count": len(extracted),
    }
