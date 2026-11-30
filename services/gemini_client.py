# -*- coding: utf-8 -*-
"""
Shared Gemini client singleton.
Both ai_service and speech_service import from here so we only
initialise one SDK connection for the whole process.
"""

import os
import logging
from dotenv import load_dotenv

# Ensure .env is loaded before reading any env vars — override=True means
# the .env file always wins over stale system-level environment variables
load_dotenv(override=True)

logger = logging.getLogger(__name__)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()

_client = None


def get_client():
    """Return the shared Gemini client, or None if no API key is set."""
    global _client
    if _client is not None:
        return _client
    if not GEMINI_API_KEY:
        return None
    try:
        from google import genai
        _client = genai.Client(api_key=GEMINI_API_KEY)
        logger.info("Shared Gemini client ready")
        return _client
    except Exception as exc:
        logger.error("Gemini client init failed: %s", exc)
        return None


def is_available() -> bool:
    return bool(GEMINI_API_KEY) and get_client() is not None
