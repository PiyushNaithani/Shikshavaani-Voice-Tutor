# -*- coding: utf-8 -*-
"""
AI Service for ShikshaVaani
=================================
Primary provider : Google Gemini  (google-genai SDK v3+)
Fallback         : Demo mode      (no API key required)

Speed improvements in this version
------------------------------------
* Streaming via generate_content_stream — first token appears in ~300 ms
  instead of waiting 2-4 s for the full response.
* Shared Gemini client (no duplicate connections).
* Correct model names: gemini-3.5-flash-lite (fast) or env-configurable.
* Reduced prompt size where possible without losing quality.
* Retry backoff only on genuine 429s; other errors fall back immediately.
"""

import os
import re
import time
import logging
from dotenv import load_dotenv

# override=True: .env values always take precedence over system env vars
load_dotenv(override=True)

from services.gemini_client import get_client, is_available

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

AI_PROVIDER  = os.getenv("AI_PROVIDER", "gemini").lower()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()


def is_ai_available() -> bool:
    return is_available() and AI_PROVIDER != "demo"


# ---------------------------------------------------------------------------
# Grade-level descriptors
# ---------------------------------------------------------------------------

def _grade_descriptor(grade: int) -> str:
    if grade <= 2:
        return (
            "Class 1-2 (age 6-8). Simplest words only. One idea per sentence (5-10 words). "
            "Use toys, food, animals as examples. No technical terms."
        )
    if grade <= 5:
        return (
            "Class 3-5 (age 8-11). Simple everyday language. One step at a time. "
            "Examples: cricket, mango, chai, rain, rupee coins. Explain new words immediately. "
            "Cover ALL key points when asked for details."
        )
    return (
        "Class 6-8 (age 11-14). Clear explanations with correct terminology. "
        "Step-by-step reasoning. Real-world Indian examples. Formulas/equations OK. "
        "Give COMPLETE answers with numbered sections when depth is requested."
    )


# ---------------------------------------------------------------------------
# Language enforcement block
# ---------------------------------------------------------------------------

def _lang_block(language: str) -> str:
    if language == "hi":
        return (
            "════ LANGUAGE RULE — HIGHEST PRIORITY ════\n"
            "RESPOND ENTIRELY IN HINDI (Devanagari). No Roman Hindi. No Hinglish.\n"
            "══════════════════════════════════════════"
        )
    return (
        "════ LANGUAGE RULE — HIGHEST PRIORITY ════\n"
        "RESPOND ENTIRELY IN ENGLISH. Simple English for the student's class level.\n"
        "══════════════════════════════════════════"
    )


# ---------------------------------------------------------------------------
# Prompt builders  (kept compact for speed — fewer tokens = faster response)
# ---------------------------------------------------------------------------

def _build_prompt(question, subject, grade, language, topic, history) -> str:
    lang_block  = _lang_block(language)
    grade_desc  = _grade_descriptor(grade)
    lang_name   = "Hindi (Devanagari)" if language == "hi" else "English"
    topic_line  = f"Topic: {topic}" if topic else ""
    hist_text   = _format_history(history)

    return f"""{lang_block}

You are ShikshaVaani, a warm AI teacher for Indian school students (Grade {grade}).
Subject: {subject}. {topic_line}
Answer language: {lang_name} — every word, even if the question is in another language.

Grade level: {grade_desc}

Rules:
1. {lang_name} only. 2. Grade-appropriate. 3. Maths: numbered steps.
4. Give ≥1 Indian real-life example. 5. Follow-up: build on context.
6. Unsure → say so. 7. Unsafe/off-topic → decline warmly.
8. Length: simple Q → 3-5 sentences; "explain in detail" → complete answer.
9. End with one encouraging sentence.
10. Format: blank line between paragraphs/bullets. Bold headings on own line.
    Hindi: danda (।) at end of sentence, never alone on a line.

{hist_text}Student: {question}

{lang_block}
ShikshaVaani ({lang_name}):"""


def _format_history(history: list) -> str:
    if not history:
        return ""
    lines = ["[Conversation so far]"]
    for turn in history[-6:]:
        role = "Student" if turn.get("role") == "user" else "ShikshaVaani"
        lines.append(f"{role}: {str(turn.get('content',''))[:600]}")
    lines.append("")
    return "\n".join(lines) + "\n"


def _build_quiz_prompt(topic, subject, grade, language, num_questions) -> str:
    lang_block = _lang_block(language)
    grade_desc = _grade_descriptor(grade)
    lang_name  = "Hindi (Devanagari)" if language == "hi" else "English"

    return f"""{lang_block}

Generate a {num_questions}-question multiple-choice quiz.
Topic: {topic} | Subject: {subject} | Grade: {grade} — {grade_desc}
Language: {lang_name} ← ALL text in JSON must be in this language.

Return ONLY valid JSON (no markdown, no extra text):
{{
  "questions": [
    {{
      "question": "...",
      "options": ["A", "B", "C", "D"],
      "correct_index": 0,
      "explanation": "1-2 sentences"
    }}
  ]
}}

Rules: exactly {num_questions} questions, 4 options each, correct_index 0-based,
match Class {grade} difficulty, include ≥1 Indian real-life example.

{lang_block}"""


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def get_answer(question, subject="General", grade=5, language="en",
               topic="", history=None) -> dict:
    """
    Returns: {"answer": str, "mode": "ai"|"demo", "model": str|None, "warning": str|None}
    Non-streaming version (used as fallback).
    """
    history = history or []
    client  = get_client()
    if client and AI_PROVIDER != "demo":
        return _ask_gemini(client, question, subject, grade, language, topic, history)
    return _demo_answer(subject, grade, language)


def stream_answer(question, subject="General", grade=5, language="en",
                  topic="", history=None):
    """
    Generator that yields text chunks as they arrive from Gemini.
    Falls back to yielding the full demo answer in one chunk if AI is unavailable.
    Usage:
        for chunk in stream_answer(...):
            yield chunk   # SSE / chunked HTTP
    """
    history = history or []
    client  = get_client()

    if not client or AI_PROVIDER == "demo":
        demo = _demo_answer(subject, grade, language)
        yield {"chunk": demo["answer"], "done": False, "mode": "demo"}
        yield {"chunk": "", "done": True, "mode": "demo", "model": None}
        return

    prompt = _build_prompt(question, subject, grade, language, topic, history)

    try:
        for chunk in client.models.generate_content_stream(
            model=GEMINI_MODEL, contents=prompt
        ):
            text = getattr(chunk, "text", None) or ""
            if text:
                yield {"chunk": text, "done": False, "mode": "ai"}
        yield {"chunk": "", "done": True, "mode": "ai", "model": GEMINI_MODEL}

    except Exception as exc:
        err = str(exc)
        # Rate limit — brief wait then one retry (non-blocking: we're a generator)
        if "429" in err or "RESOURCE_EXHAUSTED" in err:
            m = re.search(r"'retryDelay':\s*'(\d+)s'", err)
            wait = int(m.group(1)) + 2 if m else 10
            logger.warning("stream: 429 rate limit — waiting %ds", wait)
            time.sleep(wait)
            try:
                for chunk in client.models.generate_content_stream(
                    model=GEMINI_MODEL, contents=prompt
                ):
                    text = getattr(chunk, "text", None) or ""
                    if text:
                        yield {"chunk": text, "done": False, "mode": "ai"}
                yield {"chunk": "", "done": True, "mode": "ai", "model": GEMINI_MODEL}
                return
            except Exception as exc2:
                exc = exc2

        logger.error("stream_answer error: %s", exc)
        demo = _demo_answer(subject, grade, language)
        warning = f"AI temporarily unavailable ({type(exc).__name__}). Showing sample answer."
        yield {"chunk": demo["answer"], "done": False, "mode": "demo"}
        yield {"chunk": "", "done": True, "mode": "demo", "model": None, "warning": warning}


def get_quiz(topic, subject="General", grade=5, language="en",
             num_questions=3) -> dict:
    """Returns: {"questions": [...], "mode": "ai"|"demo", "warning": str|None}"""
    client = get_client()
    if client and AI_PROVIDER != "demo":
        return _quiz_gemini(client, topic, subject, grade, language, num_questions)
    return _demo_quiz(language)


# ---------------------------------------------------------------------------
# Gemini call — non-streaming answer (fallback if streaming not supported)
# ---------------------------------------------------------------------------

def _ask_gemini(client, question, subject, grade, language, topic, history):
    prompt = _build_prompt(question, subject, grade, language, topic, history)

    def _do():
        response = client.models.generate_content(model=GEMINI_MODEL, contents=prompt)
        text = (response.text or "").strip()
        if not text:
            raise ValueError("Empty response from Gemini")
        return {"answer": text, "mode": "ai", "model": GEMINI_MODEL, "warning": None}

    def _fallback(exc):
        result = _demo_answer(subject, grade, language)
        result["warning"] = f"AI temporarily unavailable ({type(exc).__name__}). Showing a sample answer."
        return result

    return _call_with_retry(_do, _fallback, label="ask")


def _call_with_retry(call_fn, fallback_fn, label="call", max_retries=2):
    for attempt in range(max_retries + 1):
        try:
            return call_fn()
        except Exception as exc:
            err_str = str(exc)
            is_rate_limit = "429" in err_str or "RESOURCE_EXHAUSTED" in err_str

            if is_rate_limit and attempt < max_retries:
                m = re.search(r"'retryDelay':\s*'(\d+)s'", err_str)
                wait = int(m.group(1)) + 2 if m else 10 * (attempt + 1)
                logger.warning("Rate limit on /%s attempt %d — retrying in %ds",
                               label, attempt + 1, wait)
                time.sleep(wait)
                continue

            logger.error("Gemini /%s error: %s", label, exc)
            return fallback_fn(exc)


# ---------------------------------------------------------------------------
# Gemini call — quiz
# ---------------------------------------------------------------------------

def _quiz_gemini(client, topic, subject, grade, language, num_questions):
    import json as _json
    prompt = _build_quiz_prompt(topic, subject, grade, language, num_questions)

    def _do():
        response = client.models.generate_content(model=GEMINI_MODEL, contents=prompt)
        raw = (response.text or "").strip()

        # Strip accidental markdown fences
        if "```" in raw:
            for part in raw.split("```"):
                part = part.strip()
                if part.startswith("json"):
                    part = part[4:].strip()
                if part.startswith("{"):
                    raw = part
                    break

        data = _json.loads(raw)
        questions = data.get("questions", [])
        if not questions:
            raise ValueError("No questions in Gemini response")
        for q in questions:
            if len(q.get("options", [])) != 4:
                raise ValueError("Question does not have 4 options")
        data["mode"]    = "ai"
        data["warning"] = None
        return data

    def _fallback(exc):
        result = _demo_quiz(language)
        result["warning"] = f"Quiz generation failed ({type(exc).__name__}). Showing sample questions."
        return result

    return _call_with_retry(_do, _fallback, label="quiz")


# ---------------------------------------------------------------------------
# Demo / fallback  (no API key)
# ---------------------------------------------------------------------------

_DEMO_EN = (
    "Great question! This is a demonstration answer because no API key is configured.\n\n"
    "To get real AI-generated explanations, please add your GEMINI_API_KEY to the .env file.\n\n"
    "⚠️ Demo mode: This is a sample answer, not a real AI response."
)

_DEMO_HI = (
    "बहुत अच्छा सवाल! यह एक डेमो उत्तर है क्योंकि API key कॉन्फ़िगर नहीं है।\n\n"
    "असली AI उत्तरों के लिए, कृपया .env फ़ाइल में अपनी GEMINI_API_KEY जोड़ें।\n\n"
    "⚠️ डेमो मोड: यह एक नमूना उत्तर है।"
)

_DEMO_QUIZ_EN = [
    {
        "question": "Which gas do plants need for photosynthesis?",
        "options":  ["Oxygen", "Carbon Dioxide", "Nitrogen", "Hydrogen"],
        "correct_index": 1,
        "explanation": "Plants absorb carbon dioxide from the air to make their food using sunlight.",
    },
    {
        "question": "What is 7 × 8?",
        "options":  ["54", "56", "64", "48"],
        "correct_index": 1,
        "explanation": "7 × 8 = 56. You can check: 7 + 7 + 7 + 7 + 7 + 7 + 7 + 7 = 56.",
    },
    {
        "question": "Which of these is a noun?",
        "options":  ["Run", "Beautiful", "School", "Quickly"],
        "correct_index": 2,
        "explanation": "'School' is a noun — it names a place.",
    },
]

_DEMO_QUIZ_HI = [
    {
        "question": "पौधों को प्रकाश संश्लेषण के लिए कौन सी गैस चाहिए?",
        "options":  ["ऑक्सीजन", "कार्बन डाइऑक्साइड", "नाइट्रोजन", "हाइड्रोजन"],
        "correct_index": 1,
        "explanation": "पौधे हवा से कार्बन डाइऑक्साइड लेकर सूरज की रोशनी से खाना बनाते हैं।",
    },
    {
        "question": "7 × 8 कितना होता है?",
        "options":  ["54", "56", "64", "48"],
        "correct_index": 1,
        "explanation": "7 × 8 = 56।",
    },
    {
        "question": "इनमें से संज्ञा (Noun) कौन सा है?",
        "options":  ["दौड़ना", "सुंदर", "विद्यालय", "जल्दी"],
        "correct_index": 2,
        "explanation": "'विद्यालय' एक संज्ञा है — यह एक जगह का नाम है।",
    },
]


def _demo_answer(subject, grade, language):
    return {
        "answer":  _DEMO_HI if language == "hi" else _DEMO_EN,
        "mode":    "demo",
        "model":   None,
        "warning": None,
    }


def _demo_quiz(language):
    return {
        "questions": _DEMO_QUIZ_HI if language == "hi" else _DEMO_QUIZ_EN,
        "mode":      "demo",
        "warning":   None,
    }
