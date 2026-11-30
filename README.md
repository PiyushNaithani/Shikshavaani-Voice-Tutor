# ShikshaVaani — Voice-First Bilingual AI Learning Assistant

**ShikshaVaani** is an interactive, voice-first AI tutor built for students in **Classes 3–8**. It enables learners to ask curriculum questions by voice or text in **Hindi (हिन्दी)** and **English**, listen to natural spoken explanations, and reinforce concepts through instant AI-generated quizzes.

---

## Key Features

- **Voice-First Bilingual Interaction:** Seamless switching between **Hindi (`hi-IN`)** and **English (`en-IN`/`en-US`)** for both speech input and audio playback.
- **Curriculum-Aligned Learning:** Structured selection across **Class 3–8**, subjects, and core topics with curated sample questions for quick exploration.
- **Interactive Practice Quizzes:** Auto-generates 3-question concept checks with instant feedback and score summaries after every topic.
- **Classroom-Ready UI:** Responsive, accessible interface designed for young learners across mobile and desktop screens.
- **One-Command Deployment:** Fully containerized with Docker and Docker Compose for reproducible local and cloud deployment.

---

## Tech Stack

- **Backend:** Python, Flask, Gunicorn
- **AI & Speech:** Google Gemini API, Web Speech API (`SpeechRecognition` & `SpeechSynthesis`), optional Sarvam AI / Groq fallback
- **Frontend:** HTML5, CSS3, Vanilla JavaScript
- **DevOps:** Docker, Docker Compose

---

## Project Structure

```text
ShikshaVaani/
├── app.py                  # Flask application & REST API endpoints
├── requirements.txt        # Python dependencies
├── Dockerfile              # Production container image
├── docker-compose.yml      # One-command local deployment config
├── .env.example            # Environment variable template
├── .gitignore              # Git ignore rules
├── data/
│   └── lessons.json        # Structured Class 3–8 subjects & topics
├── services/
│   ├── __init__.py
│   ├── ai_service.py       # Gemini LLM prompt & quiz generation logic
│   └── speech_service.py   # Speech & TTS helper services
├── templates/
│   └── index.html          # Main bilingual web interface
└── static/
    ├── css/
    │   └── style.css       # Responsive styling & micro-interactions
    └── js/
        └── script.js       # Voice handling, TTS playback & UI state
