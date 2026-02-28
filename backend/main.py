"""
AI-Powered Personal Data Firewall — Backend API
=================================================
FastAPI application providing text and file scanning endpoints.
Orchestrates the full detection pipeline:
  Regex → NER → OCR → LLM → Risk Engine

Run:
    uvicorn main:app --reload --host 0.0.0.0 --port 8000
"""

import logging
from typing import Optional

from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from regex_service import run_regex_detection
from ner_service import run_ner_detection
from ocr_service import process_file
from llm_service import validate_with_llm
from risk_engine import calculate_risk_score

# ─── Logging ──────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("firewall")

# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Personal Data Firewall API",
    description="AI-powered backend for detecting sensitive personal data",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Chrome extension will call from any origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Request / Response Models ────────────────────────────────────────────────


class TextScanRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Text to scan for sensitive data")
    use_ner: bool = Field(True, description="Enable NER module")
    use_llm: bool = Field(False, description="Enable LLM validation")
    source: Optional[str] = Field(None, description="Source agent: gmail, forms, whatsapp")


class ScanResponse(BaseModel):
    risk_score: int
    risk_level: str
    total_findings: int
    recommendation: str
    findings: list
    redaction_suggestions: list
    llm_validation: Optional[dict] = None


class HealthResponse(BaseModel):
    status: str
    version: str


# ─── Endpoints ────────────────────────────────────────────────────────────────


@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint."""
    return {"status": "ok", "version": "1.0.0"}


@app.post("/api/scan/text", response_model=ScanResponse)
async def scan_text(request: TextScanRequest):
    """
    Scan text for sensitive personal data using the full detection pipeline.

    Pipeline:
      1. Regex + keyword detection (always runs)
      2. NER detection (if use_ner=True)
      3. LLM contextual validation (if use_llm=True)
      4. Risk scoring and redaction suggestions
    """
    logger.info(
        f"Text scan request | source={request.source} | "
        f"length={len(request.text)} | ner={request.use_ner} | llm={request.use_llm}"
    )

    # Step 1: Regex + Keywords
    regex_results = run_regex_detection(request.text)
    logger.info(f"Regex found {regex_results['count']} hits")

    # Step 2: NER
    ner_results = {"entities": [], "max_risk": 0, "count": 0}
    if request.use_ner:
        ner_results = run_ner_detection(request.text)
        logger.info(f"NER found {ner_results['count']} entities")

    # Step 3: LLM Validation (only if there are findings)
    llm_results = None
    if request.use_llm and (regex_results["count"] > 0 or ner_results["count"] > 0):
        all_detections = regex_results.get("findings", []) + [
            {"type": e["label"], "value": e["text"]}
            for e in ner_results.get("entities", [])
        ]
        llm_results = await validate_with_llm(all_detections)
        logger.info(f"LLM validation: {llm_results.get('recommendation', 'N/A')}")

    # Step 4: Risk scoring
    result = calculate_risk_score(regex_results, ner_results, llm_results)

    logger.info(
        f"Final risk: {result['risk_level']} ({result['risk_score']}) | "
        f"findings={result['total_findings']} | rec={result['recommendation']}"
    )

    return result


@app.post("/api/scan/file", response_model=ScanResponse)
async def scan_file(
    file: UploadFile = File(...),
    use_ner: bool = Form(True),
    use_llm: bool = Form(False),
    source: Optional[str] = Form(None),
):
    """
    Scan an uploaded file (image or PDF) for sensitive personal data.

    Pipeline:
      1. Extract text via OCR / PDF parsing
      2. Run Regex + Keywords on extracted text
      3. Run NER (if enabled)
      4. Run LLM validation (if enabled and findings exist)
      5. Risk scoring
    """
    logger.info(
        f"File scan request | filename={file.filename} | "
        f"type={file.content_type} | source={source}"
    )

    file_bytes = await file.read()

    # Step 1: Extract text
    ocr_result = process_file(file_bytes, file.content_type)
    extracted_text = ocr_result["extracted_text"]
    logger.info(
        f"Extracted {ocr_result['char_count']} chars via {ocr_result['source']}"
    )

    if not extracted_text.strip():
        return {
            "risk_score": 0,
            "risk_level": "LOW",
            "total_findings": 0,
            "recommendation": "ALLOW",
            "findings": [],
            "redaction_suggestions": [],
            "llm_validation": None,
        }

    # Steps 2-4: Same pipeline as text scan
    regex_results = run_regex_detection(extracted_text)

    ner_results = {"entities": [], "max_risk": 0, "count": 0}
    if use_ner:
        ner_results = run_ner_detection(extracted_text)

    llm_results = None
    if use_llm and (regex_results["count"] > 0 or ner_results["count"] > 0):
        all_detections = regex_results.get("findings", []) + [
            {"type": e["label"], "value": e["text"]}
            for e in ner_results.get("entities", [])
        ]
        llm_results = await validate_with_llm(all_detections)

    # Step 5: Risk scoring
    result = calculate_risk_score(regex_results, ner_results, llm_results)

    logger.info(
        f"File scan result: {result['risk_level']} ({result['risk_score']}) | "
        f"findings={result['total_findings']}"
    )

    return result


# ─── Run ──────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
