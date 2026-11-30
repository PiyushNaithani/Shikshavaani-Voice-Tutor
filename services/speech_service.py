"""
Speech Service for ShikshaVaani
Handles server-side speech-to-text transcription using Google Gemini.

Changes from original:
- Uses shared Gemini client (services/gemini_client.py) — no duplicate connections.
- Uses ThreadPoolExecutor instead of raw daemon threads — bounded, safe, no leaks.
- Model names updated to real Gemini model identifiers.
"""

import os
import re
import logging
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout

from services.gemini_client import get_client, is_available

logger = logging.getLogger(__name__)

# Dedicated thread pool for blocking Gemini STT calls (bounded to prevent leaks)
_STT_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="stt")

SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "").strip()
TTS_PROVIDER   = os.getenv("TTS_PROVIDER", "browser").lower()

_STT_MODEL_PRIMARY  = os.getenv("STT_MODEL", "gemini-3.5-flash-lite")
_STT_MODEL_FALLBACK = "gemini-3.5-flash"

THREAD_TIMEOUT = 25   # seconds — flash-lite responds in 2-5s; 25s is generous
MAX_ATTEMPTS   = 2


def is_transcription_available() -> bool:
    return is_available()


def is_sarvam_tts_available() -> bool:
    """Return True when Sarvam TTS is configured and selected."""
    return bool(SARVAM_API_KEY) and TTS_PROVIDER == "sarvam"


def synthesise_hindi(text: str) -> bytes:
    """
    Convert Hindi text to speech using Sarvam AI TTS.
    Returns raw audio bytes (MP3).
    Raises RuntimeError on failure.
    """
    if not SARVAM_API_KEY:
        raise RuntimeError("SARVAM_API_KEY is not configured.")

    import requests as _req

    # Sarvam TTS v1 endpoint
    url     = "https://api.sarvam.ai/text-to-speech"
    headers = {
        "api-subscription-key": SARVAM_API_KEY,
        "Content-Type": "application/json",
    }
    payload = {
        "inputs":        [text[:500]],   # API limit
        "target_language_code": "hi-IN",
        "speaker":       "meera",        # natural female Hindi voice
        "pitch":         0,
        "pace":          1.0,
        "loudness":      1.0,
        "speech_sample_rate": 22050,
        "enable_preprocessing": True,
        "model":         "bulbul:v1",
    }

    try:
        r = _req.post(url, json=payload, headers=headers, timeout=20)
        r.raise_for_status()
        data = r.json()
        # Sarvam returns base64-encoded audio in data.audios[0]
        import base64
        b64 = data.get("audios", [None])[0]
        if not b64:
            raise RuntimeError("Sarvam returned empty audio.")
        audio_bytes = base64.b64decode(b64)
        logger.info("Sarvam TTS: %d bytes for %d chars", len(audio_bytes), len(text))
        return audio_bytes
    except _req.exceptions.Timeout:
        raise RuntimeError("Sarvam TTS timed out.")
    except _req.exceptions.HTTPError as exc:
        code = exc.response.status_code if exc.response else "?"
        raise RuntimeError(f"Sarvam TTS HTTP {code}.")
    except RuntimeError:
        raise
    except Exception as exc:
        raise RuntimeError(f"Sarvam TTS failed: {exc}")


def transcribe_audio(audio_bytes: bytes, language: str = "en",
                     mime_type: str = "audio/webm") -> dict:
    """
    Transcribe audio bytes using Gemini's native audio understanding.

    Returns: {"transcript": str, "provider": "gemini", "language": str}
    Raises:
        ValueError:   GEMINI_API_KEY not configured.
        RuntimeError: Transcription failed or returned empty.
    """
    client = get_client()
    if client is None:
        raise ValueError(
            "GEMINI_API_KEY is not configured. "
            "Add it to your .env file to enable voice transcription."
        )

    if not audio_bytes:
        raise RuntimeError("No audio data received.")

    base_mime = mime_type.split(";")[0].strip().lower() if mime_type else "audio/webm"
    _accepted = {"audio/wav", "audio/webm", "audio/ogg", "audio/mp4",
                 "audio/mpeg", "audio/mp3", "audio/aac"}
    if base_mime not in _accepted:
        logger.warning("Unmapped MIME type %r — using audio/webm", base_mime)
        base_mime = "audio/webm"

    prompt = _build_transcription_prompt(language)
    return _call_gemini(client, audio_bytes, base_mime, prompt, language)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _build_transcription_prompt(language: str) -> str:
    if language == "hi":
        return (
            "यह एक भारतीय स्कूल के छात्र की आवाज़ है। "
            "ऑडियो में बोले गए शब्दों को ध्यान से सुनें और उन्हें हिंदी में लिखें। "
            "केवल बोले गए शब्द लिखें — कोई व्याख्या, विराम चिह्न, या समय-कोड नहीं। "
            "अगर ऑडियो में कोई बोली नहीं है या केवल शोर है, तो लिखें: NO_SPEECH"
        )
    return (
        "This is a voice recording of a student at an Indian school. "
        "Listen carefully and transcribe the spoken words exactly. "
        "Return only the spoken words — no explanation, no timestamps, no extra punctuation. "
        "The student may speak in Indian English or mix some Hindi words. "
        "If the audio contains no speech or only background noise, reply exactly: NO_SPEECH"
    )


def _call_gemini(client, audio_bytes: bytes, mime_type: str,
                 prompt: str, language: str) -> dict:
    from google.genai import types

    contents = [
        types.Content(parts=[
            types.Part(inline_data=types.Blob(mime_type=mime_type, data=audio_bytes)),
            types.Part(text=prompt),
        ])
    ]

    models_to_try = [_STT_MODEL_PRIMARY, _STT_MODEL_FALLBACK]

    for model in models_to_try:
        for attempt in range(MAX_ATTEMPTS):
            try:
                logger.info("transcribe | model=%s attempt=%d mime=%s size=%d lang=%s",
                            model, attempt + 1, mime_type, len(audio_bytes), language)

                # Submit to bounded thread pool with a hard timeout
                future = _STT_POOL.submit(
                    client.models.generate_content,
                    model=model,
                    contents=contents,
                )
                try:
                    response = future.result(timeout=THREAD_TIMEOUT)
                except FutureTimeout:
                    future.cancel()
                    logger.warning("STT timeout after %ds on model=%s attempt=%d",
                                   THREAD_TIMEOUT, model, attempt + 1)
                    if attempt < MAX_ATTEMPTS - 1:
                        continue
                    break  # try next model

                transcript = (response.text or "").strip()

                if not transcript:
                    if attempt < MAX_ATTEMPTS - 1:
                        time.sleep(3)
                        continue
                    break

                if transcript.upper() == "NO_SPEECH":
                    raise RuntimeError("No speech detected. Please speak clearly and try again.")

                logger.info("transcribe | model=%s OK: %d chars", model, len(transcript))
                return {"transcript": transcript, "provider": "gemini", "language": language}

            except RuntimeError:
                raise  # genuine user-visible errors (no-speech, bad key, etc.)

            except Exception as exc:
                err_str = str(exc)

                if "503" in err_str or "UNAVAILABLE" in err_str:
                    logger.warning("STT 503 on %s attempt %d", model, attempt + 1)
                    if attempt < MAX_ATTEMPTS - 1:
                        time.sleep(10)
                        continue
                    break

                if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
                    if attempt < MAX_ATTEMPTS - 1:
                        m = re.search(r"'retryDelay':\s*'(\d+)s'", err_str)
                        wait = int(m.group(1)) + 2 if m else 10
                        logger.warning("STT 429 — waiting %ds", wait)
                        time.sleep(wait)
                        continue
                    break

                if "404" in err_str or "not found" in err_str.lower():
                    logger.warning("STT model %s not found — trying next", model)
                    break

                if "401" in err_str or "403" in err_str or "API_KEY" in err_str.upper():
                    raise RuntimeError(
                        "Gemini API key is invalid. Please check GEMINI_API_KEY in .env."
                    )

                if "400" in err_str:
                    raise RuntimeError("Gemini could not process this audio. Please try again.")

                if "timeout" in err_str.lower() or "connect" in err_str.lower():
                    if attempt < MAX_ATTEMPTS - 1:
                        time.sleep(5)
                        continue
                    break

                logger.error("STT unexpected error model=%s: %s", model, exc)
                break

    raise RuntimeError(
        "GEMINI_OVERLOADED: Gemini voice service is unavailable right now. "
        "Switching to browser voice recognition automatically."
    )
