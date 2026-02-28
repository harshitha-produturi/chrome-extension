"""
Synthetic Dataset Generator
=============================
Generates realistic-looking Indian personal data using Faker
for testing and NER validation purposes.

Usage:
    python generate_dataset.py
    python generate_dataset.py --count 500 --output test_data.json
"""

import json
import random
import string
import argparse
from typing import Dict, Any, List

from faker import Faker

fake = Faker("en_IN")


def generate_aadhaar() -> str:
    """Generate a realistic-looking Aadhaar number (12 digits, starts with 2-9)."""
    first = random.randint(2, 9)
    rest = "".join([str(random.randint(0, 9)) for _ in range(11)])
    number = str(first) + rest
    return f"{number[:4]} {number[4:8]} {number[8:12]}"


def generate_pan() -> str:
    """Generate a realistic PAN number: ABCDE1234F."""
    letters_start = "".join(random.choices(string.ascii_uppercase, k=5))
    digits = "".join(random.choices(string.digits, k=4))
    letter_end = random.choice(string.ascii_uppercase)
    return f"{letters_start}{digits}{letter_end}"


def generate_ifsc() -> str:
    """Generate a realistic IFSC code: ABCD0123456."""
    bank_code = "".join(random.choices(string.ascii_uppercase, k=4))
    branch = "".join(random.choices(string.digits + string.ascii_uppercase, k=6))
    return f"{bank_code}0{branch}"


def generate_credit_card() -> str:
    """Generate a Visa-like credit card number."""
    prefix = "4"
    rest = "".join([str(random.randint(0, 9)) for _ in range(15)])
    number = prefix + rest
    return f"{number[:4]} {number[4:8]} {number[8:12]} {number[12:16]}"


def generate_bank_account() -> str:
    """Generate a realistic Indian bank account number (11-16 digits)."""
    length = random.randint(11, 16)
    return "".join([str(random.randint(0, 9)) for _ in range(length)])


def generate_phone() -> str:
    """Generate an Indian phone number."""
    prefix = random.choice(["6", "7", "8", "9"])
    rest = "".join([str(random.randint(0, 9)) for _ in range(9)])
    if random.random() > 0.5:
        return f"+91 {prefix}{rest}"
    return f"{prefix}{rest}"


def generate_record() -> Dict[str, Any]:
    """Generate a single synthetic record with various PII fields."""
    return {
        "name": fake.name(),
        "email": fake.email(),
        "phone": generate_phone(),
        "aadhaar": generate_aadhaar(),
        "pan": generate_pan(),
        "dob": fake.date_of_birth(minimum_age=18, maximum_age=80).strftime(
            "%d/%m/%Y"
        ),
        "address": fake.address().replace("\n", ", "),
        "bank_account": generate_bank_account(),
        "ifsc": generate_ifsc(),
        "credit_card": generate_credit_card(),
        "company": fake.company(),
        "job_title": fake.job(),
        "url": fake.url(),
        "ssn_like": fake.ssn() if hasattr(fake, "ssn") else "N/A",
    }


def generate_test_sentences(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Generate natural-looking sentences that embed PII,
    useful for testing the detection pipeline.
    """
    templates = [
        "My name is {name} and my Aadhaar number is {aadhaar}.",
        "Please send the payment to account {bank_account}, IFSC {ifsc}.",
        "Contact me at {phone} or email {email}.",
        "PAN: {pan}, DOB: {dob}.",
        "My credit card number is {credit_card}.",
        "I work at {company} as a {job_title}. My PAN is {pan}.",
        "Patient {name}, DOB {dob}, diagnosed with hypertension. Blood group: O+.",
        "Please find attached my Aadhaar ({aadhaar}) and PAN ({pan}) for KYC.",
        "Transfer ₹50,000 to {name}, A/C: {bank_account}, IFSC: {ifsc}.",
        "My phone number is {phone} and my address is {address}.",
    ]

    sentences = []
    for record in records:
        template = random.choice(templates)
        try:
            text = template.format(**record)
        except KeyError:
            text = f"Name: {record['name']}, Phone: {record['phone']}"
        sentences.append({
            "text": text,
            "expected_detections": list(
                {k for k in record.keys() if k in template}
            ),
            "record": record,
        })
    return sentences


def main():
    parser = argparse.ArgumentParser(description="Generate synthetic PII dataset")
    parser.add_argument(
        "--count", type=int, default=100, help="Number of records to generate"
    )
    parser.add_argument(
        "--output", type=str, default="test_dataset.json", help="Output file path"
    )
    args = parser.parse_args()

    records = [generate_record() for _ in range(args.count)]
    test_sentences = generate_test_sentences(records)

    dataset = {
        "metadata": {
            "count": args.count,
            "description": "Synthetic PII dataset for testing the Data Firewall",
            "fields": list(records[0].keys()),
        },
        "records": records,
        "test_sentences": test_sentences,
    }

    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(dataset, f, indent=2, ensure_ascii=False)

    print(f"✅ Generated {args.count} records → {args.output}")
    print(f"   Including {len(test_sentences)} test sentences.")


if __name__ == "__main__":
    main()
