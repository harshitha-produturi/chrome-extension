"""
Tests for the FastAPI endpoints.
Run: python -m pytest tests/test_api.py -v
"""

import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


class TestHealthEndpoint:
    def test_health(self):
        response = client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"


class TestTextScanEndpoint:
    def test_scan_clean_text(self):
        response = client.post(
            "/api/scan/text",
            json={"text": "Hello, how are you doing today?", "use_ner": False},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["risk_level"] == "LOW"

    def test_scan_aadhaar(self):
        response = client.post(
            "/api/scan/text",
            json={
                "text": "My Aadhaar number is 2345 6789 0123",
                "use_ner": False,
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["risk_level"] == "HIGH"
        assert data["total_findings"] > 0

    def test_scan_pan(self):
        response = client.post(
            "/api/scan/text",
            json={"text": "PAN: ABCDE1234F", "use_ner": False},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["risk_score"] >= 70

    def test_scan_credit_card(self):
        response = client.post(
            "/api/scan/text",
            json={
                "text": "Card: 4111 1111 1111 1111",
                "use_ner": False,
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["risk_level"] == "HIGH"

    def test_scan_multiple_pii(self):
        response = client.post(
            "/api/scan/text",
            json={
                "text": (
                    "Name: Rahul Kumar, PAN: ABCDE1234F, "
                    "Aadhaar: 2345 6789 0123, Phone: 9876543210"
                ),
                "use_ner": False,
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["total_findings"] >= 3
        assert len(data["redaction_suggestions"]) > 0

    def test_redaction_suggestions(self):
        response = client.post(
            "/api/scan/text",
            json={
                "text": "Aadhaar: 2345 6789 0123",
                "use_ner": False,
            },
        )
        data = response.json()
        assert len(data["redaction_suggestions"]) > 0
        suggestion = data["redaction_suggestions"][0]
        assert "XXXX" in suggestion["masked"]

    def test_empty_text_rejected(self):
        response = client.post(
            "/api/scan/text",
            json={"text": ""},
        )
        assert response.status_code == 422
