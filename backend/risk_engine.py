"""
Risk Scoring Engine
====================
Aggregates results from all detection modules (regex, NER, OCR, LLM)
and produces a unified risk assessment with redaction suggestions.
"""

from typing import Dict, Any, List

# ─── Risk Thresholds ─────────────────────────────────────────────────────────

RISK_THRESHOLDS = {
    "HIGH": 70,
    "MEDIUM": 40,
    "LOW": 0,
}

# ─── Masking Rules ───────────────────────────────────────────────────────────

MASKING_RULES: Dict[str, callable] = {}


def _mask_aadhaar(value: str) -> str:
    """Mask Aadhaar: show only last 4 digits."""
    digits = value.replace(" ", "")
    if len(digits) >= 12:
        return f"XXXX XXXX {digits[-4:]}"
    return "XXXX XXXX XXXX"


def _mask_pan(value: str) -> str:
    """Mask PAN: show pattern only."""
    if len(value) >= 10:
        return f"XXXXX{value[5:9]}X"
    return "XXXXXXXXXX"


def _mask_phone(value: str) -> str:
    """Mask phone: show last 4 digits."""
    digits = "".join(c for c in value if c.isdigit())
    if len(digits) >= 4:
        return f"XXXXXX{digits[-4:]}"
    return "XXXXXXXXXX"


def _mask_credit_card(value: str) -> str:
    """Mask credit card: show last 4 digits."""
    digits = "".join(c for c in value if c.isdigit())
    if len(digits) >= 4:
        return f"XXXX-XXXX-XXXX-{digits[-4:]}"
    return "XXXX-XXXX-XXXX-XXXX"


def _mask_bank_account(value: str) -> str:
    """Mask bank account: show last 4 digits."""
    if len(value) >= 4:
        return f"{'X' * (len(value) - 4)}{value[-4:]}"
    return "X" * len(value)


def _mask_ifsc(value: str) -> str:
    """Mask IFSC: show first 4 chars."""
    if len(value) >= 4:
        return f"{value[:4]}XXXXXXX"
    return "XXXXXXXXXXX"


def _mask_email(value: str) -> str:
    """Mask email: show domain only."""
    parts = value.split("@")
    if len(parts) == 2:
        return f"***@{parts[1]}"
    return "***@***.***"


def _mask_generic(value: str) -> str:
    """Generic masking: replace with asterisks."""
    if len(value) <= 4:
        return "*" * len(value)
    return f"{value[0]}{'*' * (len(value) - 2)}{value[-1]}"


MASKING_RULES = {
    "aadhaar": _mask_aadhaar,
    "pan": _mask_pan,
    "phone": _mask_phone,
    "credit_card": _mask_credit_card,
    "bank_account": _mask_bank_account,
    "ifsc": _mask_ifsc,
    "email": _mask_email,
}


def get_masked_value(category: str, value: str) -> str:
    """Return the masked version of a value based on its category."""
    masker = MASKING_RULES.get(category, _mask_generic)
    return masker(value)


def calculate_risk_score(
    regex_results: Dict[str, Any],
    ner_results: Dict[str, Any],
    llm_results: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    """
    Aggregate all detection results into a final risk assessment.

    Scoring algorithm:
      1. Start with highest regex risk
      2. Boost by +10 if NER confirms entity presence
      3. If LLM is available, use its risk level as a modifier
      4. Cap at 100

    Returns:
        {
            "risk_score": int (0-100),
            "risk_level": "LOW" | "MEDIUM" | "HIGH",
            "total_findings": int,
            "findings": [ ... ],
            "redaction_suggestions": [ ... ],
            "recommendation": "BLOCK" | "ALLOW" | "WARN",
        }
    """
    all_findings: List[Dict[str, Any]] = []
    redaction_suggestions: List[Dict[str, Any]] = []

    # ── Collect regex/keyword findings ────────────────────────────────────
    regex_findings = regex_results.get("findings", [])
    for f in regex_findings:
        f_copy = dict(f)
        masked = get_masked_value(f_copy.get("type", ""), f_copy.get("value", ""))
        f_copy["masked_value"] = masked
        all_findings.append(f_copy)
        if f_copy.get("type") != "keyword":
            redaction_suggestions.append({
                "original": f_copy["value"],
                "masked": masked,
                "type": f_copy["type"],
                "start": f_copy.get("start"),
                "end": f_copy.get("end"),
            })

    # ── Collect NER findings ──────────────────────────────────────────────
    ner_entities = ner_results.get("entities", [])
    for e in ner_entities:
        all_findings.append({
            "type": e.get("label", "NER"),
            "value": e.get("text", ""),
            "risk": e.get("risk", 0),
            "source": "ner",
            "start": e.get("start"),
            "end": e.get("end"),
            "masked_value": _mask_generic(e.get("text", "")),
        })

    # ── Compute score ─────────────────────────────────────────────────────
    base_score = max((f.get("risk", 0) for f in all_findings), default=0)

    # NER confirmation boost
    if ner_entities:
        base_score = min(base_score + 10, 100)

    # LLM modifier
    if llm_results and llm_results.get("llm_used"):
        llm_level = llm_results.get("risk_level", "").upper()
        if llm_level == "HIGH":
            base_score = min(base_score + 15, 100)
        elif llm_level == "LOW":
            base_score = max(base_score - 10, 0)

    # Determine level
    if base_score >= RISK_THRESHOLDS["HIGH"]:
        risk_level = "HIGH"
        recommendation = "BLOCK"
    elif base_score >= RISK_THRESHOLDS["MEDIUM"]:
        risk_level = "MEDIUM"
        recommendation = "WARN"
    else:
        risk_level = "LOW"
        recommendation = "ALLOW"

    return {
        "risk_score": base_score,
        "risk_level": risk_level,
        "total_findings": len(all_findings),
        "findings": all_findings,
        "redaction_suggestions": redaction_suggestions,
        "recommendation": recommendation,
        "llm_validation": llm_results,
    }
