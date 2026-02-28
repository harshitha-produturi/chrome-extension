"""
NER (Named Entity Recognition) Service
========================================
Uses spaCy for entity detection: persons, organisations, locations,
and financial/ID entities.  Falls back gracefully if the model is
not installed.
"""

import logging
from typing import List, Dict, Any

logger = logging.getLogger(__name__)

# ─── Lazy-loaded spaCy model ─────────────────────────────────────────────────

_nlp = None


def _get_nlp():
    """Load the spaCy model once on first call."""
    global _nlp
    if _nlp is None:
        try:
            import spacy
            _nlp = spacy.load("en_core_web_sm")
            logger.info("spaCy model 'en_core_web_sm' loaded successfully.")
        except OSError:
            logger.warning(
                "spaCy model 'en_core_web_sm' not found. "
                "Run: python -m spacy download en_core_web_sm"
            )
            _nlp = False  # sentinel so we don't retry
    return _nlp if _nlp is not False else None


# Entity labels that are privacy-relevant
RELEVANT_LABELS = {
    "PERSON": {"risk": 40, "description": "Person name"},
    "ORG": {"risk": 25, "description": "Organisation"},
    "GPE": {"risk": 20, "description": "Location / Country"},
    "LOC": {"risk": 20, "description": "Location"},
    "DATE": {"risk": 15, "description": "Date"},
    "MONEY": {"risk": 50, "description": "Monetary value"},
    "CARDINAL": {"risk": 10, "description": "Numeric value"},
    "NORP": {"risk": 15, "description": "Nationality / Group"},
}


def run_ner_detection(text: str) -> Dict[str, Any]:
    """
    Run spaCy NER on the input text.

    Returns:
        {
            "entities": [ { "text", "label", "risk", "start", "end", "source" } ],
            "max_risk": int,
            "count": int,
            "model": str,
        }
    """
    nlp = _get_nlp()

    if nlp is None:
        return {
            "entities": [],
            "max_risk": 0,
            "count": 0,
            "model": "unavailable",
            "error": "spaCy model not installed",
        }

    doc = nlp(text)
    entities: List[Dict[str, Any]] = []

    for ent in doc.ents:
        if ent.label_ in RELEVANT_LABELS:
            meta = RELEVANT_LABELS[ent.label_]
            entities.append({
                "text": ent.text,
                "label": ent.label_,
                "description": meta["description"],
                "risk": meta["risk"],
                "start": ent.start_char,
                "end": ent.end_char,
                "source": "ner",
            })

    max_risk = max((e["risk"] for e in entities), default=0)

    return {
        "entities": entities,
        "max_risk": max_risk,
        "count": len(entities),
        "model": "en_core_web_sm",
    }
