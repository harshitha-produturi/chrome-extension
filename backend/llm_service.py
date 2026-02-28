"""
LLM Validation Service
========================
Calls Mistral via OpenRouter API with **anonymized** context only.
Confirms whether detected data is truly sensitive and assigns a
risk recommendation: BLOCK or ALLOW.

Privacy Rule:
  • Raw PII is NEVER sent to the LLM.
  • Only category labels, counts, and generic descriptions are sent.
"""

import os
import logging
from typing import Dict, Any, List

import httpx
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
MODEL = "mistralai/mistral-7b-instruct"


def _build_anonymized_prompt(detections: List[Dict[str, Any]]) -> str:
    """
    Build a privacy-safe prompt that describes *what categories*
    of data were detected, without revealing actual values.
    """
    if not detections:
        return ""

    summary_lines = []
    categories: Dict[str, int] = {}
    for d in detections:
        cat = d.get("type") or d.get("label", "unknown")
        categories[cat] = categories.get(cat, 0) + 1

    for cat, count in categories.items():
        summary_lines.append(f"- {count}x {cat}")

    prompt = (
        "A user is about to send a message on a web application. "
        "Our automated scanner detected the following categories of "
        "potentially sensitive personal data:\n\n"
        + "\n".join(summary_lines)
        + "\n\n"
        "Based on these categories and counts, assess:\n"
        "1. Is this likely genuinely sensitive personal data?\n"
        "2. What is the risk level: LOW, MEDIUM, or HIGH?\n"
        "3. Should the system BLOCK or ALLOW the message?\n"
        "4. Provide a brief explanation.\n\n"
        "Respond in JSON format:\n"
        '{ "risk_level": "HIGH|MEDIUM|LOW", '
        '"recommendation": "BLOCK|ALLOW", '
        '"explanation": "..." }'
    )
    return prompt


async def validate_with_llm(
    detections: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Send anonymized detection summary to Mistral via OpenRouter.

    Returns:
        {
            "risk_level": str,
            "recommendation": str,
            "explanation": str,
            "llm_used": bool,
        }
    """
    if not OPENROUTER_API_KEY:
        logger.warning("OPENROUTER_API_KEY not set — skipping LLM validation.")
        return {
            "risk_level": "UNKNOWN",
            "recommendation": "MANUAL_REVIEW",
            "explanation": "LLM validation skipped (no API key configured).",
            "llm_used": False,
        }

    if not detections:
        return {
            "risk_level": "LOW",
            "recommendation": "ALLOW",
            "explanation": "No detections to validate.",
            "llm_used": False,
        }

    prompt = _build_anonymized_prompt(detections)

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                OPENROUTER_URL,
                headers={
                    "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "https://privacy-firewall.local",
                    "X-Title": "Personal Data Firewall",
                },
                json={
                    "model": MODEL,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "You are a privacy risk assessment AI. "
                                "You evaluate whether detected data categories "
                                "represent genuine sensitive personal information. "
                                "Always respond in valid JSON."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.1,
                    "max_tokens": 300,
                },
            )
            response.raise_for_status()
            data = response.json()

            content = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
            )

            # Try to parse JSON from the LLM response
            import json
            try:
                result = json.loads(content)
            except json.JSONDecodeError:
                # If response isn't pure JSON, extract what we can
                result = {
                    "risk_level": "MEDIUM",
                    "recommendation": "MANUAL_REVIEW",
                    "explanation": content[:500],
                }

            result["llm_used"] = True
            return result

    except httpx.HTTPStatusError as e:
        logger.error(f"OpenRouter API error: {e.response.status_code}")
        return {
            "risk_level": "UNKNOWN",
            "recommendation": "MANUAL_REVIEW",
            "explanation": f"LLM API error: {e.response.status_code}",
            "llm_used": False,
        }
    except Exception as e:
        logger.error(f"LLM validation failed: {e}")
        return {
            "risk_level": "UNKNOWN",
            "recommendation": "MANUAL_REVIEW",
            "explanation": f"LLM validation error: {str(e)}",
            "llm_used": False,
        }
