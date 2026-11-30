"""
ShikshaVaani – AI-Powered Voice-First Learning Assistant
Flask backend with all API endpoints

Changes in this version
------------------------
* POST /api/ask/stream  — SSE streaming endpoint (fastest responses)
* Rate limiting via Flask-Limiter (prevents quota exhaustion)
* CORS via Flask-CORS (ready for CDN / separate frontend)
* FLASK_DEBUG defaults to false (safe for production)
* Shared Gemini client via services.gemini_client
"""

import os
import json
import logging
from pathlib import Path

from flask import Flask, render_template, request, jsonify, Response, stream_with_context
from dotenv import load_dotenv

# Load environment variables — override=True ensures .env always wins
# over any stale system-level env vars from a previous session
load_dotenv(override=True)

from services.ai_service import get_answer, stream_answer, get_quiz, is_ai_available
from services.speech_service import (transcribe_audio, is_transcription_available,
                                      synthesise_hindi, is_sarvam_tts_available)

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB max upload

# ── CORS ──────────────────────────────────────────────────────────────────
try:
    from flask_cors import CORS
    allowed = os.getenv("ALLOWED_ORIGINS", "*")
    CORS(app, resources={r"/api/*": {"origins": allowed}})
    logger.info("CORS enabled for origins: %s", allowed)
except ImportError:
    logger.warning("flask-cors not installed — CORS headers not set")

# ── Rate limiting ──────────────────────────────────────────────────────────
try:
    from flask_limiter import Limiter
    from flask_limiter.util import get_remote_address
    limiter = Limiter(
        app=app,
        key_func=get_remote_address,
        default_limits=["200/hour", "60/minute"],
        storage_uri="memory://",
    )
    _HAS_LIMITER = True
    logger.info("Rate limiter enabled")
except ImportError:
    _HAS_LIMITER = False
    logger.warning("flask-limiter not installed — rate limiting disabled")

    # Stub decorator so route decorators don't fail
    class _NoLimiter:
        def limit(self, *a, **kw):
            return lambda f: f
    limiter = _NoLimiter()

# ---------------------------------------------------------------------------
# Data loader
# ---------------------------------------------------------------------------

_LESSONS_PATH = Path(__file__).parent / "data" / "lessons.json"
_lessons_data: dict = {}


def _load_lessons() -> dict:
    global _lessons_data
    if _lessons_data:
        return _lessons_data
    try:
        with open(_LESSONS_PATH, encoding="utf-8") as f:
            _lessons_data = json.load(f)
        logger.info("Lessons loaded (%d subjects)", len(_lessons_data.get("subjects", [])))
    except Exception as exc:
        logger.error("Could not load lessons.json: %s", exc)
        _lessons_data = {"subjects": [], "topics": {}, "classes": []}
    return _lessons_data


# ---------------------------------------------------------------------------
# Helper: consistent JSON response
# ---------------------------------------------------------------------------

def _ok(data: dict, status: int = 200):
    return jsonify({"status": "success", **data}), status


def _err(message: str, status: int = 400):
    return jsonify({"status": "error", "error": message}), status


# ---------------------------------------------------------------------------
# Page routes
# ---------------------------------------------------------------------------

@app.route("/")
def home():
    return render_template("index.html")


# ---------------------------------------------------------------------------
# GET /api/health
# ---------------------------------------------------------------------------

@app.route("/api/health")
def health():
    return _ok({
        "application": "ShikshaVaani",
        "message": "Backend is running successfully",
        "ai_available": is_ai_available(),
        "transcription_available": is_transcription_available(),
        "ai_provider": os.getenv("AI_PROVIDER", "gemini"),
        "stt_provider": "gemini",
        "sarvam_tts":   is_sarvam_tts_available(),
        "streaming": True,
    })


# ---------------------------------------------------------------------------
# GET /api/subjects
# ---------------------------------------------------------------------------

@app.route("/api/subjects")
def get_subjects():
    data = _load_lessons()
    return _ok({"subjects": data.get("subjects", [])})


# ---------------------------------------------------------------------------
# GET /api/topics  ?subject=&grade=
# ---------------------------------------------------------------------------

@app.route("/api/topics")
def get_topics():
    subject_id = request.args.get("subject", "").strip().lower()
    grade_str  = request.args.get("grade", "").strip()

    if not subject_id:
        return _err("'subject' query parameter is required.")
    if not grade_str:
        return _err("'grade' query parameter is required.")

    try:
        grade = int(grade_str)
    except ValueError:
        return _err("'grade' must be an integer between 1 and 8.")

    if grade < 1 or grade > 8:
        return _err("'grade' must be between 1 and 8.")

    data = _load_lessons()
    subject_topics = data.get("topics", {}).get(subject_id, {})
    topics = subject_topics.get(str(grade), [])

    return _ok({"subject": subject_id, "grade": grade, "topics": topics})


# ---------------------------------------------------------------------------
# Shared validation helper for /api/ask and /api/ask/stream
# ---------------------------------------------------------------------------

def _parse_ask_request(data: dict):
    """Validate and parse the ask/stream request body. Returns (params, error_response)."""
    question = str(data.get("question", "")).strip()
    language = str(data.get("language", "en")).strip().lower()
    subject  = str(data.get("subject", "General")).strip()
    topic    = str(data.get("topic", "")).strip()
    history  = data.get("history", [])

    if not question:
        return None, _err("Please enter a question.")
    if len(question) > 1000:
        return None, _err("Question is too long. Please keep it under 1000 characters.")
    if language not in ("en", "hi"):
        language = "en"

    grade_raw = data.get("grade", 5)
    try:
        grade = max(1, min(8, int(grade_raw)))
    except (ValueError, TypeError):
        grade = 5

    # Sanitise history
    safe_history = []
    if isinstance(history, list):
        for turn in history[-8:]:
            if isinstance(turn, dict) and "role" in turn and "content" in turn:
                role = turn["role"] if turn["role"] in ("user", "assistant") else "user"
                safe_history.append({"role": role, "content": str(turn["content"])[:600]})

    params = dict(question=question, language=language, subject=subject,
                  topic=topic, grade=grade, history=safe_history)
    return params, None


# ---------------------------------------------------------------------------
# POST /api/ask  (non-streaming, kept for compatibility)
# ---------------------------------------------------------------------------

@app.route("/api/ask", methods=["POST"])
@limiter.limit("15/minute")
def ask_question():
    data = request.get_json(silent=True) or {}
    params, err = _parse_ask_request(data)
    if err:
        return err

    logger.info("ask | grade=%d subject=%s lang=%s q_len=%d",
                params["grade"], params["subject"], params["language"], len(params["question"]))

    result = get_answer(**params)
    return _ok({
        "answer":   result["answer"],
        "mode":     result["mode"],
        "model":    result.get("model"),
        "warning":  result.get("warning"),
        "language": params["language"],
        "subject":  params["subject"],
    })


# ---------------------------------------------------------------------------
# POST /api/ask/stream  ← NEW: Server-Sent Events streaming
# Body: same as /api/ask
# Response: text/event-stream  chunks arrive as soon as Gemini generates them
# ---------------------------------------------------------------------------

@app.route("/api/ask/stream", methods=["POST"])
@limiter.limit("15/minute")
def ask_question_stream():
    data = request.get_json(silent=True) or {}
    params, err = _parse_ask_request(data)
    if err:
        # For SSE we still need to return a proper error event
        status_code = err[1]
        err_msg = err[0].get_json().get("error", "Bad request")
        def _err_gen():
            yield f"data: {json.dumps({'error': err_msg, 'done': True})}\n\n"
        return Response(stream_with_context(_err_gen()),
                        mimetype="text/event-stream",
                        status=status_code)

    logger.info("stream | grade=%d subject=%s lang=%s q_len=%d",
                params["grade"], params["subject"], params["language"], len(params["question"]))

    def generate():
        for event in stream_answer(**params):
            yield f"data: {json.dumps(event)}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",   # disables nginx buffering
        },
    )


# ---------------------------------------------------------------------------
# POST /api/transcribe
# ---------------------------------------------------------------------------

@app.route("/api/transcribe", methods=["POST"])
@limiter.limit("20/minute")
def transcribe():
    if not is_transcription_available():
        return _err(
            "Transcription is not available: GEMINI_API_KEY is not configured. "
            "Add your Gemini API key to .env to enable voice input.",
            status=503,
        )

    audio_file = request.files.get("audio")
    if not audio_file:
        return _err("No audio file received.")

    language  = request.form.get("language", "en").strip().lower()
    if language not in ("en", "hi"):
        language = "en"

    mime_type   = (audio_file.content_type or "audio/webm").split(";")[0].strip()
    audio_bytes = audio_file.read()

    if len(audio_bytes) < 500:
        return _err("Recording is too short. Please speak for at least one second.")
    if len(audio_bytes) > 8 * 1024 * 1024:
        return _err("Audio file is too large (max 8 MB).")

    logger.info("transcribe | lang=%s mime=%s size=%d", language, mime_type, len(audio_bytes))

    try:
        result = transcribe_audio(audio_bytes, language=language, mime_type=mime_type)
        return _ok({
            "transcript": result["transcript"],
            "provider":   result["provider"],
            "language":   language,
        })
    except ValueError as exc:
        return _err(str(exc), status=503)
    except RuntimeError as exc:
        msg = str(exc)
        if msg.startswith("GEMINI_OVERLOADED:"):
            user_msg = msg.replace("GEMINI_OVERLOADED:", "").strip()
            logger.warning("STT overloaded — 503: %s", user_msg)
            return _err(user_msg, status=503)
        return _err(msg, status=422)
    except Exception as exc:
        logger.error("Transcription unexpected error: %s", exc)
        return _err("Transcription failed unexpectedly.", status=500)


# ---------------------------------------------------------------------------
# POST /api/quiz
# ---------------------------------------------------------------------------

@app.route("/api/quiz", methods=["POST"])
@limiter.limit("10/minute")
def generate_quiz():
    data = request.get_json(silent=True) or {}

    topic    = str(data.get("topic", "General")).strip()
    subject  = str(data.get("subject", "General")).strip()
    language = str(data.get("language", "en")).strip().lower()
    if language not in ("en", "hi"):
        language = "en"

    grade_raw = data.get("grade", 5)
    try:
        grade = max(1, min(8, int(grade_raw)))
    except (ValueError, TypeError):
        grade = 5

    num_q_raw = data.get("num_questions", 3)
    try:
        num_questions = max(1, min(5, int(num_q_raw)))
    except (ValueError, TypeError):
        num_questions = 3

    if not topic:
        return _err("'topic' is required.")

    logger.info("quiz | grade=%d subject=%s topic=%s lang=%s n=%d",
                grade, subject, topic, language, num_questions)

    result = get_quiz(topic=topic, subject=subject, grade=grade,
                      language=language, num_questions=num_questions)

    return _ok({
        "questions": result.get("questions", []),
        "mode":      result.get("mode", "demo"),
        "warning":   result.get("warning"),
        "topic":     topic,
        "subject":   subject,
        "grade":     grade,
        "language":  language,
    })


# ---------------------------------------------------------------------------
# POST /api/tts
# Body: { text: str, language: "hi" }
# Returns: audio/mpeg binary (MP3) when Sarvam is configured
# Returns: 503 when not configured (frontend falls back to browser TTS)
# ---------------------------------------------------------------------------

@app.route("/api/tts", methods=["POST"])
def text_to_speech():
    if not is_sarvam_tts_available():
        return _err("Sarvam TTS is not configured. Set SARVAM_API_KEY and TTS_PROVIDER=sarvam.",
                    status=503)

    data = request.get_json(silent=True) or {}
    text = str(data.get("text", "")).strip()
    if not text:
        return _err("'text' is required.")
    if len(text) > 1000:
        text = text[:1000]   # hard cap — Sarvam limit

    logger.info("tts | lang=hi chars=%d", len(text))

    try:
        audio_bytes = synthesise_hindi(text)
        from flask import Response as _Resp
        return _Resp(
            audio_bytes,
            mimetype="audio/mpeg",
            headers={"Content-Disposition": "inline; filename=speech.mp3"},
        )
    except RuntimeError as exc:
        return _err(str(exc), status=502)
    except Exception as exc:
        logger.error("TTS unexpected error: %s", exc)
        return _err("TTS failed unexpectedly.", status=500)


# ---------------------------------------------------------------------------
# Error handlers
# ---------------------------------------------------------------------------

@app.errorhandler(404)
def not_found(_):
    return _err("Endpoint not found.", status=404)


@app.errorhandler(405)
def method_not_allowed(_):
    return _err("Method not allowed.", status=405)


@app.errorhandler(413)
def request_too_large(_):
    return _err("Request too large. Max 10 MB.", status=413)


@app.errorhandler(429)
def too_many_requests(_):
    return _err("Too many requests. Please slow down.", status=429)


@app.errorhandler(500)
def server_error(_):
    return _err("Internal server error.", status=500)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    _load_lessons()   # pre-load data
    port  = int(os.getenv("PORT", 5000))
    # Safe default: debug=False. Set FLASK_DEBUG=true in .env for development.
    debug = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    logger.info("Starting ShikshaVaani on port %d (debug=%s, streaming=enabled)", port, debug)
    app.run(host="0.0.0.0", port=port, debug=debug)
