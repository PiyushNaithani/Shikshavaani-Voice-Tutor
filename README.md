# 🎓 ShikshaVaani — AI-Powered Voice-First Learning Assistant

> **"Your Voice. Your Classroom."**
> Making quality education accessible to every child in India.

---

## 1. Project Introduction

ShikshaVaani is a voice-first AI learning assistant built for the **Build for Bharat** hackathon. It lets school students ask questions in **Hindi or English** using their voice and receive simple, age-appropriate explanations spoken back to them — just like talking to a friendly teacher.

The name means *"Voice of Education"* in Hindi.

---

## 2. Problem Statement

Over 250 million students attend government schools in India, many in rural and semi-urban areas. These students face:

- **Language barriers** — quality educational content is predominantly in English.
- **Teacher shortages** — a single teacher often manages multiple grades simultaneously.
- **Passive learning** — textbooks cannot respond to individual questions.
- **Low digital literacy** — most educational apps are complex and require training to use.

No existing free tool lets a Class 5 student from a village ask "प्रकाश संश्लेषण क्या है?" (What is photosynthesis?) and immediately receive a clear, conversational explanation in Hindi.

---

## 3. Proposed Solution

ShikshaVaani provides a **voice-first conversational AI** that:

1. Accepts spoken questions in Hindi or English via the browser microphone.
2. Sends the question to a backend powered by Google Gemini.
3. Returns a short, friendly explanation calibrated to the student's class level.
4. Reads the answer aloud using text-to-speech.
5. Offers a short knowledge quiz after every explanation.
6. Maintains conversation context so students can ask follow-up questions.

It runs entirely in the browser and on a lightweight Python backend — no GPU, no local LLM, no installation required for the student.

---

## 4. Target Users

| User | Context |
|------|---------|
| Students, Class 3–8 | Government and rural schools, ages 8–14 |
| Hindi-medium students | Questions and answers in Devanagari Hindi |
| English-medium students | Full English interface and responses |
| Teachers | Can demonstrate concepts using sample questions |

---

## 5. Main Features

| Feature | Status | Requires API Key |
|---------|--------|-----------------|
| Landing page with bilingual UI | ✅ | No |
| Class 3–8 selector | ✅ | No |
| Subject selector (Science, Math, English, EVS) | ✅ | No |
| Topic selector with 72 topics across 6 classes | ✅ | No |
| Browser voice recognition (Hindi + English) | ✅ | No |
| MediaRecorder fallback + backend transcription | ✅ | GEMINI_API_KEY |
| AI-generated answers (Gemini) | ✅ | GEMINI_API_KEY |
| Demo mode fallback (no API key) | ✅ | No |
| Text-to-speech playback | ✅ | No |
| Hindi voice selection | ✅ | No |
| Stop / replay speech | ✅ | No |
| Conversation history (follow-up questions) | ✅ | No |
| Editable question field | ✅ | No |
| Sample question chips per topic | ✅ | No |
| AI quiz generation (3 MCQ) | ✅ | GEMINI_API_KEY |
| Demo quiz fallback | ✅ | No |
| Score and encouraging feedback | ✅ | No |
| Mobile-first responsive design | ✅ | No |
| Docker Compose deployment | ✅ | No |

---

## 6. Technology Stack

### Frontend
| Technology | Purpose |
|-----------|---------|
| HTML5 | Single-page application structure |
| CSS3 | Mobile-first responsive styling |
| Vanilla JavaScript | All interactivity, state management, API calls |
| Web Speech API | Browser-native speech recognition |
| SpeechSynthesis API | Browser-native text-to-speech |
| MediaRecorder API | Fallback audio capture for backend transcription |
| Google Fonts (Nunito) | Readable, child-friendly typography |

### Backend
| Technology | Purpose |
|-----------|---------|
| Python 3.11 | Application runtime |
| Flask 3.1 | Web framework and REST API |
| google-genai 3.6 | Google Gemini API client (answers, STT) |
| python-dotenv | Environment variable management |
| requests | HTTP calls to Sarvam AI TTS (optional) |
| gunicorn | Production WSGI server |

### AI & Speech Providers
| Provider | Role | Free Tier |
|---------|------|-----------|
| Google Gemini (gemini-3.5-flash-lite) | Answer generation, quiz generation, STT | Yes |
| Wispr Flow AI (Canto-2) | Advanced speech-to-text with 100+ languages | Yes |
| Sarvam AI | Hindi TTS (optional) | Yes |

---

## 7. System Architecture

```
Browser
│
├── Landing Page (SPA)
│   └── Language toggle → Start Learning button
│
└── App Page (SPA)
    ├── Setup Sidebar
    │   ├── Class selector (3–8)
    │   ├── Subject selector
    │   └── Topic selector  ──── GET /api/topics
    │
    └── Learning Panel
        ├── Topic header + sample questions
        │
        ├── Voice Card
        │   ├── Web SpeechRecognition  (browser)
        │   ├── MediaRecorder          (fallback) ── POST /api/transcribe
        │   ├── Editable question box
        │   └── Submit  ──────────────────────────── POST /api/ask/stream
        │       └── Answer + TTS (SpeechSynthesis)
        │
        └── Quiz Panel  ──────────────────────────── POST /api/quiz

Flask Backend
├── GET  /api/health        → system status + AI availability
├── GET  /api/subjects      → subject list from lessons.json
├── GET  /api/topics        → topic list by subject + grade
├── POST /api/ask           → Gemini answer (or demo fallback)
├── POST /api/ask/stream    → Gemini SSE streaming answer
├── POST /api/transcribe    → Gemini STT (or 503 if no API key)
└── POST /api/quiz          → Gemini MCQ quiz (or demo fallback)

services/
├── gemini_client.py        → Shared Gemini SDK singleton
├── ai_service.py           → Gemini prompts, streaming, demo fallback
└── speech_service.py       → Gemini STT, Sarvam Hindi TTS

data/
└── lessons.json            → 72 topics across 6 subjects × 6 grades (Classes 3–8)
```

---

## 8. API Providers and Setup

### Google Gemini (required for AI features)
1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Sign in with a Google account.
3. Click **Create API key**.
4. Copy the key and add it to your `.env` file as `GEMINI_API_KEY`.
5. The free tier includes generous usage limits suitable for a hackathon demo.

> **Model used:** `gemini-3.5-flash-lite` — fast, affordable, and available on the free tier. The same key powers AI answers, quiz generation, and voice transcription (STT).

### Wispr Flow AI (optional — Advanced STT)
1. Visit [Wispr Flow AI](https://wisprflow.ai) for advanced speech-to-text.
2. Powered by **Canto-2** — Wispr's proprietary speech model with lowest word error rate.
3. Supports **100+ languages** with automatic language detection.
4. Superior accuracy for everyday speech, accents, and noisy environments.
5. Recognizes names, specialized terms, and context-aware transcription.

> **Why Wispr Flow:** Canto-2 outperforms Google Gemini, OpenAI GPT Transcribe, and other models on real-world English dictation. Perfect for Indian English accents, Hindi-English code-switching, and classroom environments with background noise.

### Sarvam AI (optional — Hindi TTS)
1. Register at [sarvam.ai](https://sarvam.ai).
2. Add your key to `.env` as `SARVAM_API_KEY` and set `TTS_PROVIDER=sarvam`.
3. Without this, the app uses the browser's built-in SpeechSynthesis for TTS.

---

## 9. Environment Variable Configuration

Copy `.env.example` to `.env` and fill in your values:

```env
# Required for AI features
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
AI_PROVIDER=gemini

# Optional — Wispr Flow AI (Canto-2 model) for advanced STT
WISPR_FLOW_API_KEY=
STT_PROVIDER=gemini

# Optional — enables Sarvam Hindi TTS
SARVAM_API_KEY=
TTS_PROVIDER=browser

# Flask
FLASK_DEBUG=false
PORT=5000
```

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GEMINI_API_KEY` | For AI features | — | Google Gemini API key (also used for STT) |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model name |
| `AI_PROVIDER` | No | `gemini` | Set to `demo` to force demo mode |
| `WISPR_FLOW_API_KEY` | No | — | Wispr Flow AI key for Canto-2 advanced STT |
| `STT_PROVIDER` | No | `gemini` | `gemini` or `wisprflow` |
| `SARVAM_API_KEY` | No | — | Sarvam AI key for Hindi TTS |
| `TTS_PROVIDER` | No | `browser` | `browser` or `sarvam` |
| `FLASK_DEBUG` | No | `false` | Set `false` in production |
| `PORT` | No | `5000` | Port to run on |

---

## 10. Local Installation

### Prerequisites
- Python 3.10 or later
- pip
- Google Chrome or Edge (for voice recognition)
- A `GEMINI_API_KEY` (see Section 8)

### Steps

```bash
# 1. Clone or download the project
cd ShikshaVaani

# 2. Create and activate a virtual environment
python -m venv venv

# Windows
venv\Scripts\activate

# macOS / Linux
source venv/bin/activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Configure environment
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY

# 5. Run the app
python app.py
```

Open your browser at **http://localhost:5000**

### Quickest start (Windows PowerShell)

```powershell
.\start.ps1
```

This single command checks your .env, activates the virtual environment, frees port 5000 if occupied, and starts the server.

---

## 11. Running with Docker Compose

```bash
# 1. Make sure .env exists and contains your API key
cp .env.example .env
# edit .env

# 2. Build and start
docker compose up --build

# 3. Open browser
# http://localhost:5000

# 4. Stop
docker compose down
```

The container runs gunicorn with 2 workers. The `data/` directory is mounted as a read-only volume so you can update `lessons.json` without rebuilding.

**Health check:**
```bash
curl http://localhost:5000/api/health
```

---

## 12. API Reference

### `GET /api/health`
Returns backend status and provider availability.

```json
{
  "status": "success",
  "application": "ShikshaVaani",
  "ai_available": true,
  "transcription_available": true,
  "ai_provider": "gemini",
  "stt_provider": "gemini",
  "sarvam_tts": false,
  "streaming": true
}
```

---

### `GET /api/subjects`
Returns the list of available subjects.

```json
{
  "status": "success",
  "subjects": [
    { "id": "science", "name_en": "Science", "name_hi": "विज्ञान", "icon": "🔬" }
  ]
}
```

---

### `GET /api/topics?subject=science&grade=5`
Returns topics for a subject and grade.

| Parameter | Type | Required |
|-----------|------|----------|
| `subject` | string | Yes |
| `grade` | int (3–8) | Yes |

---

### `POST /api/ask`
Generate an AI answer to a student's question.

**Request body:**
```json
{
  "question": "What is photosynthesis?",
  "language": "en",
  "subject": "Science",
  "grade": 5,
  "topic": "Photosynthesis",
  "history": []
}
```

**Response:**
```json
{
  "status": "success",
  "answer": "Photosynthesis is how plants make food...",
  "mode": "ai",
  "model": "gemini-3.5-flash-lite"
}
```

`mode` is `"ai"` when Gemini is used, `"demo"` when falling back.

---

### `POST /api/transcribe`
Transcribe audio to text using Gemini or Wispr Flow AI (Canto-2).

**Request:** multipart/form-data with `audio` (file) and `language` (en/hi).

**Response:**
```json
{
  "status": "success",
  "transcript": "What is photosynthesis?",
  "provider": "wisprflow",
  "language": "en"
}
```

Returns `503` if no STT provider is configured.

> **Note:** Wispr Flow's Canto-2 model provides superior accuracy for Indian English accents, code-switching (Hindi-English mixing), and noisy classroom environments compared to standard speech recognition models.

---

### `POST /api/quiz`
Generate a 3-question multiple-choice quiz.

**Request body:**
```json
{
  "topic": "Photosynthesis",
  "subject": "Science",
  "grade": 5,
  "language": "en",
  "num_questions": 3
}
```

**Response:**
```json
{
  "status": "success",
  "mode": "ai",
  "questions": [
    {
      "question": "Which gas do plants need for photosynthesis?",
      "options": ["Oxygen", "Carbon Dioxide", "Nitrogen", "Hydrogen"],
      "correct_index": 1,
      "explanation": "Plants absorb CO₂ from air to make food."
    }
  ]
}
```

---

## 13. Testing

### Manual endpoint testing
```bash
# Health
curl http://localhost:5000/api/health

# Subjects
curl http://localhost:5000/api/subjects

# Topics
curl "http://localhost:5000/api/topics?subject=science&grade=5"

# Ask a question (English)
curl -X POST http://localhost:5000/api/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"What is photosynthesis?","language":"en","subject":"Science","grade":5}'

# Ask a question (Hindi)
curl -X POST http://localhost:5000/api/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"प्रकाश संश्लेषण क्या है?","language":"hi","subject":"Science","grade":5}'

# Quiz
curl -X POST http://localhost:5000/api/quiz \
  -H "Content-Type: application/json" \
  -d '{"topic":"Photosynthesis","subject":"Science","grade":5,"language":"en"}'
```

### Browser testing checklist
- [ ] Open Chrome or Edge (required for SpeechRecognition)
- [ ] Click **Start Learning**
- [ ] Select Class 5, Science, Photosynthesis
- [ ] Tap the mic and ask "What is photosynthesis?"
- [ ] Verify the question appears in the text box
- [ ] Verify an AI answer appears
- [ ] Click 🔊 Listen — verify TTS plays
- [ ] Switch language to हिन्दी and repeat
- [ ] Click "Test My Knowledge" — verify quiz loads
- [ ] Answer all 3 questions — verify score appears
- [ ] Click "Follow-up" and type a follow-up question manually

### Demo mode (no API key)
Set `AI_PROVIDER=demo` in `.env` or leave `GEMINI_API_KEY` blank.  
The app shows pre-written sample answers labelled **⚠️ Demo Mode** clearly.

---

## 14. Deployment on Render

1. Push the repository to GitHub (`.env` is in `.gitignore` — never committed).
2. Go to [render.com](https://render.com) and create a new **Web Service**.
3. Connect your GitHub repository.
4. Set:
   - **Build command:** `pip install -r requirements.txt`
   - **Start command:** `gunicorn --bind 0.0.0.0:$PORT --workers 2 --timeout 120 app:app`
   - **Environment variables:** add `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_PROVIDER`
5. Deploy. Render provides a free tier with HTTPS.

The app auto-scales to zero on the free tier — first request after inactivity may take ~30 seconds.

---

## 15. Project Structure

```
ShikshaVaani/
├── app.py                  # Flask app + all 7 API endpoints (incl. /api/ask/stream)
├── requirements.txt        # Python dependencies (6 packages)
├── Dockerfile              # Multi-stage Docker build
├── docker-compose.yml      # Local container orchestration
├── .env                    # Your secrets (never commit)
├── .env.example            # Template for .env
├── .gitignore
├── README.md
├── start.ps1               # Windows one-command startup helper
│
├── services/
│   ├── __init__.py
│   ├── gemini_client.py    # Shared Gemini SDK singleton
│   ├── ai_service.py       # Gemini answers, streaming, quiz, demo fallback
│   └── speech_service.py   # Gemini STT + optional Sarvam Hindi TTS
│
├── data/
│   └── lessons.json        # 72 topics, 6 subjects, Classes 3–8 (bilingual)
│
├── templates/
│   └── index.html          # Single-page app (landing + app pages)
│
└── static/
    ├── css/
    │   └── style.css       # Mobile-first stylesheet
    └── js/
        └── script.js       # All frontend logic (~1 500 lines)
```

---

## 16. Known Limitations

| Limitation | Impact | Workaround |
|-----------|--------|-----------|
| Browser SpeechRecognition requires Chrome/Edge | Firefox users cannot use voice input | Type question manually — the text box is always editable |
| Hindi TTS quality varies by device | Windows/Android Hindi voices differ in quality | Use Sarvam TTS (add `SARVAM_API_KEY`) for consistent quality |
| Gemini API latency ~1–3 seconds | Slight wait for answers | Loading animation shown; acceptable for classroom use |
| Free Gemini tier rate limits | Very heavy usage may hit limits | The fallback demo mode activates automatically |
| No offline mode | Requires internet for AI features | Demo mode works offline once the page is loaded |
| Render free tier cold starts | First request after inactivity is slow | Upgrade to a paid instance for demos |
| No persistent conversation across sessions | History resets on page refresh | History is kept for the duration of one session |

---

## 17. Future Improvements

- **Offline AI** — integrate a small on-device model (e.g. Gemma 2B via ONNX) for use without internet.
- **Student profiles** — save progress, revisit topics, track quiz scores over time.
- **More languages** — Tamil, Telugu, Marathi, Bengali support.
- **Image input** — let students photograph a textbook page and ask questions about it.
- **Teacher dashboard** — view student questions and common misconceptions by class.
- **Sarvam TTS integration** — high-quality Hindi speech by default on supported deployments.
- **PWA / installable app** — add a service worker so students can install it on school tablets.
- **More subjects** — Social Studies, Hindi Grammar, General Knowledge.
- **Curriculum alignment** — map topics to NCERT chapters.

---

## 18. Credits

Built with dedication for the **Build for Bharat** Hackathon 2026.

| Component | Provider |
|-----------|---------|
| AI answers & quiz | Google Gemini (gemini-3.5-flash-lite) |
| Voice transcription (STT) | Wispr Flow AI (Canto-2 model) |
| Voice recognition (browser) | Web Speech API |
| Hindi TTS | Browser SpeechSynthesis / Sarvam (optional) |
| Font | Nunito — Google Fonts |

**Special Thanks:**
- [Wispr Flow AI](https://wisprflow.ai) for providing the Canto-2 speech model with industry-leading accuracy for 100+ languages, automatic language detection, and superior performance in noisy environments. Canto-2's lowest word error rate makes it ideal for Indian classrooms where students speak with regional accents and code-switch between Hindi and English.

---

*ShikshaVaani © 2026 — Making quality education accessible to every child in India.*
