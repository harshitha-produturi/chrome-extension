"""
Tests for the regex detection service.
Run: python -m pytest tests/test_regex.py -v
"""

import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from regex_service import detect_with_regex, detect_with_keywords, run_regex_detection


class TestAadhaarDetection:
    def test_valid_aadhaar_with_spaces(self):
        results = detect_with_regex("My Aadhaar is 2345 6789 0123")
        aadhaar_hits = [r for r in results if r["type"] == "aadhaar"]
        assert len(aadhaar_hits) >= 1

    def test_valid_aadhaar_no_spaces(self):
        results = detect_with_regex("Aadhaar: 234567890123")
        aadhaar_hits = [r for r in results if r["type"] == "aadhaar"]
        assert len(aadhaar_hits) >= 1

    def test_invalid_aadhaar_starts_with_0(self):
        results = detect_with_regex("Invalid: 0123 4567 8901")
        aadhaar_hits = [r for r in results if r["type"] == "aadhaar"]
        assert len(aadhaar_hits) == 0

    def test_invalid_aadhaar_starts_with_1(self):
        results = detect_with_regex("Invalid: 1234 5678 9012")
        aadhaar_hits = [r for r in results if r["type"] == "aadhaar"]
        assert len(aadhaar_hits) == 0


class TestPANDetection:
    def test_valid_pan(self):
        results = detect_with_regex("PAN: ABCDE1234F")
        pan_hits = [r for r in results if r["type"] == "pan"]
        assert len(pan_hits) == 1

    def test_lowercase_pan_no_match(self):
        results = detect_with_regex("pan: abcde1234f")
        pan_hits = [r for r in results if r["type"] == "pan"]
        assert len(pan_hits) == 0


class TestPhoneDetection:
    def test_indian_phone(self):
        results = detect_with_regex("Call me at 9876543210")
        phone_hits = [r for r in results if r["type"] == "phone"]
        assert len(phone_hits) >= 1

    def test_indian_phone_with_prefix(self):
        results = detect_with_regex("Phone: +91 9876543210")
        phone_hits = [r for r in results if r["type"] == "phone"]
        assert len(phone_hits) >= 1


class TestCreditCardDetection:
    def test_visa(self):
        results = detect_with_regex("Card: 4111 1111 1111 1111")
        cc_hits = [r for r in results if r["type"] == "credit_card"]
        assert len(cc_hits) >= 1

    def test_mastercard(self):
        results = detect_with_regex("Card: 5200 1234 5678 9012")
        cc_hits = [r for r in results if r["type"] == "credit_card"]
        assert len(cc_hits) >= 1


class TestIFSCDetection:
    def test_valid_ifsc(self):
        results = detect_with_regex("IFSC: SBIN0001234")
        ifsc_hits = [r for r in results if r["type"] == "ifsc"]
        assert len(ifsc_hits) == 1


class TestKeywordDetection:
    def test_aadhaar_keyword(self):
        results = detect_with_keywords("Please share your aadhaar card")
        assert len(results) >= 1
        assert any(r["keyword"] == "aadhaar" for r in results)

    def test_medical_keyword(self):
        results = detect_with_keywords("Attached is my blood report")
        assert any(r["keyword"] == "blood report" for r in results)

    def test_bank_keyword(self):
        results = detect_with_keywords("Here are my bank details")
        assert any(r["keyword"] == "bank details" for r in results)


class TestCombinedDetection:
    def test_multiple_findings(self):
        text = "My PAN is ABCDE1234F and Aadhaar is 2345 6789 0123"
        result = run_regex_detection(text)
        assert result["count"] > 0
        assert result["max_risk"] > 0
        types = {f["type"] for f in result["findings"]}
        assert "pan" in types
        assert "aadhaar" in types
