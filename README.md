# 🛡️ AI-Powered Personal Data Firewall

> A Chrome Extension + FastAPI backend that prevents accidental sharing of sensitive personal data on Gmail, Google Forms, and WhatsApp Web using a hybrid AI detection pipeline.

---

## 🏗️ Architecture

```
┌─── Chrome Extension (Manifest V3) ──────────────┐
│  Gmail Agent → Regex + Keywords (local scan)     │
│  Forms Agent → Tesseract.js OCR (local)          │
│  WhatsApp Agent → Overlay (Block / Proceed)      │
│            │                                      │
│     Background Service Worker                     │
│            │                                      │
└────────────┼──────────────────────────────────────┘
             │ REST API
┌────────────▼──────────────────────────────────────┐
│           FastAPI Backend (Python)                 │
│  Regex → NER (spaCy) → OCR → LLM (Mistral)       │
│                    │                               │
│             Risk Engine → Response                 │
└────────────────────────────────────────────────────┘
```

### Detection Pipeline
1. **Regex + Keywords** — Fast local pattern matching (Aadhaar, PAN, phone, IFSC, credit card, bank account, medical keywords)
2. **NLP NER** — spaCy named entity recognition (PERSON, ORG, GPE, MONEY)
3. **OCR** — Tesseract.js (client) + PyMuPDF (server) for image/PDF
4. **LLM Validation** — Mistral via OpenRouter (anonymized context only)

### Supported Data Types
| Category | Example | Risk |
|----------|---------|------|
| Aadhaar | 2345 6789 0123 | 🔴 HIGH |
| PAN | ABCDE1234F | 🔴 HIGH |
| Credit Card | 4111 1111 1111 1111 | 🔴 HIGH |
| Bank Account | 12345678901234 | 🟠 MEDIUM |
| IFSC | SBIN0001234 | 🟠 MEDIUM |
| Phone | +91 9876543210 | 🟡 MEDIUM |
| Email | user@example.com | 🟢 LOW |
| DOB | 15/08/1995 | 🟡 LOW |

---

## 📦 Installation

### Prerequisites
- **Python 3.9+**
- **Google Chrome** (or Chromium-based browser)
- **Node.js** (optional, only for development)

### 1. Clone the Repository
```bash
git clone <your-repo-url>
cd Major-Project-Extension
```

### 2. Backend Setup
```bash
cd backend

# Create virtual environment
python -m venv venv

# Activate it
# Windows:
venv\Scripts\activate
# Linux/Mac:
# source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Download spaCy model
python -m spacy download en_core_web_sm

# Configure environment
copy .env.example .env
# Edit .env and add your OpenRouter API key (optional, for LLM validation)
```

### 3. Start the Backend
```bash
cd backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`. Visit `http://localhost:8000/docs` for the interactive Swagger UI.

### 4. Load the Chrome Extension
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer Mode** (toggle in top-right)
3. Click **"Load unpacked"**
4. Select the `chrome-extension/` folder
5. The 🛡️ icon should appear in your toolbar

---

## 🚀 How to Use

1. **Start the backend** (`uvicorn main:app --reload`)
2. **Open a protected site** (Gmail, Google Forms, or WhatsApp Web)
3. **Type or paste sensitive data** (e.g., an Aadhaar number)
4. **The extension will:**
   - Highlight the input field with a yellow border (local detection)
   - Intercept the send/submit action
   - Scan via the backend API
   - Show a **warning overlay** with:
     - Risk score and level
     - Detected items (masked)
     - Redaction suggestions
   - Let you **Block** or **Proceed anyway**

### Settings
Click the extension icon → ⚙️ Settings to:
- Toggle detection modules ON/OFF
- Adjust sensitivity level (Low / Medium / High)
- Enable/disable specific sites
- Configure the backend API URL
- Enable LLM validation (requires OpenRouter API key)

---

## 🧪 Testing

### Run Backend Tests
```bash
cd backend
pip install pytest
python -m pytest tests/ -v
```

### Generate Synthetic Dataset
```bash
cd backend
python generate_dataset.py --count 200 --output test_dataset.json
```

### Manual Testing Scenarios

| Test | Input | Expected |
|------|-------|----------|
| Aadhaar | "My Aadhaar is 2345 6789 0123" | 🔴 HIGH risk, BLOCK |
| PAN | "PAN: ABCDE1234F" | 🔴 HIGH risk, BLOCK |
| Credit Card | "Card: 4111 1111 1111 1111" | 🔴 HIGH risk, BLOCK |
| Phone | "Call me at 9876543210" | 🟡 MEDIUM risk, WARN |
| Clean text | "Hello, how are you?" | 🟢 LOW risk, ALLOW |
| Multiple PII | "Aadhaar: 2345 6789 0123, PAN: ABCDE1234F" | 🔴 HIGH risk, BLOCK |

---

## 📁 Project Structure

```
Major-Project-Extension/
├── backend/
│   ├── main.py              # FastAPI app with endpoints
│   ├── regex_service.py     # Regex + keyword detection
│   ├── ner_service.py       # spaCy NER service
│   ├── ocr_service.py       # PDF/image text extraction
│   ├── llm_service.py       # Mistral LLM via OpenRouter
│   ├── risk_engine.py       # Risk scoring + masking
│   ├── generate_dataset.py  # Faker synthetic data generator
│   ├── requirements.txt     # Python dependencies
│   ├── .env.example         # Environment template
│   └── tests/
│       ├── test_regex.py    # Regex detection tests
│       └── test_api.py      # API endpoint tests
│
├── chrome-extension/
│   ├── manifest.json        # Manifest V3
│   ├── background/
│   │   └── service_worker.js
│   ├── agents/
│   │   ├── gmail_agent.js    # Gmail content script
│   │   ├── forms_agent.js    # Google Forms content script
│   │   └── whatsapp_agent.js # WhatsApp Web content script
│   ├── content_scripts/
│   │   ├── overlay.js        # Warning overlay UI
│   │   └── overlay.css       # Overlay styles
│   ├── popup/
│   │   ├── popup.html        # Extension popup
│   │   ├── popup.css         # Popup styles
│   │   └── popup.js          # Popup logic
│   ├── options/
│   │   ├── options.html      # Settings page
│   │   ├── options.css       # Settings styles
│   │   └── options.js        # Settings logic
│   ├── utils/
│   │   ├── regex.js          # Client-side regex
│   │   ├── keywords.js       # Keyword detection
│   │   ├── masking.js        # Redaction/masking
│   │   ├── api.js            # Backend communication
│   │   └── ocr.js            # Tesseract.js wrapper
│   └── icons/
│       ├── icon16.png
│       ├── icon48.png
│       └── icon128.png
│
└── README.md
```

---

## 🔐 Privacy

- **No raw personal data is stored** anywhere
- **Local-first processing**: Regex + keyword detection runs entirely in-browser
- **Anonymized LLM queries**: Only category names and counts are sent to the LLM — never actual values
- **User control**: Every detection can be overridden with "Proceed anyway"

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Extension | Chrome Manifest V3, JavaScript |
| Backend | Python, FastAPI, Uvicorn |
| NLP | spaCy (en_core_web_sm) |
| OCR | Tesseract.js (client), PyMuPDF (server) |
| LLM | Mistral via OpenRouter API |
| Testing | Pytest, Faker |

---

## 📄 License

This project is built for academic/research purposes as a final-year major project.
