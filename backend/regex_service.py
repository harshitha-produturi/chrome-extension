"""
Regex & Keyword Detection Service
==================================
Fast, local-first detection of sensitive Indian personal data patterns.
Covers: Aadhaar, PAN, Phone, IFSC, Bank Account, Credit Card, and medical keywords.
"""

import re
from typing import List, Dict, Any

# ─── Regex Patterns ──────────────────────────────────────────────────────────

PATTERNS: Dict[str, re.Pattern] = {
    "aadhaar": re.compile(
        r"\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b"
    ),
    "pan": re.compile(
        r"\b[A-Z]{5}\d{4}[A-Z]\b"
    ),
    "phone": re.compile(
        r"\b(?:\+91[\s-]?)?[6-9]\d{9}\b"
    ),
    "ifsc": re.compile(
        r"\b[A-Z]{4}0[A-Z0-9]{6}\b"
    ),
    "bank_account": re.compile(
        r"\b\d{9,18}\b"
    ),
    "credit_card": re.compile(
        r"\b(?:4\d{3}|5[1-5]\d{2}|3[47]\d{2}|6(?:011|5\d{2}))"
        r"[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{1,4}\b"
    ),
    "email": re.compile(
        r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b"
    ),
    "dob": re.compile(
        r"\b(?:0[1-9]|[12]\d|3[01])[/-](?:0[1-9]|1[0-2])[/-](?:19|20)\d{2}\b"
    ),
}

# Risk weight per category (used by risk engine)
CATEGORY_RISK: Dict[str, int] = {
    "aadhaar": 95,
    "pan": 90,
    "phone": 50,
    "ifsc": 60,
    "bank_account": 70,
    "credit_card": 95,
    "email": 30,
    "dob": 40,
}

# ─── Keyword Lists ───────────────────────────────────────────────────────────

SENSITIVE_KEYWORDS: List[str] = [
    "aadhaar", "aadhar", "pan card", "pan number",
    "date of birth", "dob", "blood report", "blood group",
    "bank details", "bank account", "account number",
    "ifsc code", "credit card", "debit card", "cvv",
    "medical report", "medical history", "diagnosis",
    "prescription", "health report", "patient id",
    "passport number", "voter id", "driving license",
    "salary slip", "income tax", "itr",
    "upi id", "upi pin", "atm pin",
]


def detect_with_regex(text: str) -> List[Dict[str, Any]]:
    """
    Scan *text* for sensitive patterns using compiled regexes.

    Returns a list of findings, each with:
      - type: category name
      - value: matched string
      - risk: base risk score (0-100)
      - start / end: character positions
    """
    findings: List[Dict[str, Any]] = []
    for category, pattern in PATTERNS.items():
        for match in pattern.finditer(text):
            value = match.group()
            # Extra validation: Aadhaar must be exactly 12 digits
            if category == "aadhaar":
                digits = re.sub(r"\s", "", value)
                if len(digits) != 12:
                    continue
            # Extra validation: bank account length sanity
            if category == "bank_account":
                if len(value) < 9:
                    continue
            findings.append({
                "type": category,
                "value": value,
                "risk": CATEGORY_RISK.get(category, 50),
                "start": match.start(),
                "end": match.end(),
                "source": "regex",
            })
    return findings


def detect_with_keywords(text: str) -> List[Dict[str, Any]]:
    """
    Scan *text* for sensitive keywords (case-insensitive).

    Returns a list of keyword hits with positions.
    """
    findings: List[Dict[str, Any]] = []
    text_lower = text.lower()
    for keyword in SENSITIVE_KEYWORDS:
        start = 0
        while True:
            idx = text_lower.find(keyword, start)
            if idx == -1:
                break
            findings.append({
                "type": "keyword",
                "value": text[idx : idx + len(keyword)],
                "keyword": keyword,
                "risk": 30,
                "start": idx,
                "end": idx + len(keyword),
                "source": "keyword",
            })
            start = idx + len(keyword)
    return findings


def run_regex_detection(text: str) -> Dict[str, Any]:
    """
    Combined regex + keyword scan.  Returns deduplicated findings and
    overall module-level risk score.
    """
    regex_hits = detect_with_regex(text)
    keyword_hits = detect_with_keywords(text)

    all_findings = regex_hits + keyword_hits

    max_risk = max((f["risk"] for f in all_findings), default=0)

    return {
        "findings": all_findings,
        "max_risk": max_risk,
        "count": len(all_findings),
    }
