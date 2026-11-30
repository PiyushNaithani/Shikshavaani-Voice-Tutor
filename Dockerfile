# ── ShikshaVaani Dockerfile ──────────────────────────────────────────────────
# Multi-stage build: builder installs packages, runtime image stays lean.

# ── Stage 1: install dependencies ────────────────────────────────────────────
FROM python:3.11-slim AS builder

WORKDIR /install

COPY requirements.txt .

# No gcc needed — every package in requirements.txt is a pure-Python wheel.
RUN pip install --upgrade pip \
 && pip install --no-cache-dir --prefix=/install -r requirements.txt


# ── Stage 2: runtime image ────────────────────────────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# Copy installed packages from builder stage
COPY --from=builder /install /usr/local

# Copy only the application files needed at runtime.
# .dockerignore keeps .env, venv/, __pycache__, .git, etc. out of the build context.
COPY app.py          .
COPY services/       services/
COPY data/           data/
COPY templates/      templates/
COPY static/         static/

# Run as a non-root user for security
RUN addgroup --system appgroup \
 && adduser  --system --ingroup appgroup --no-create-home appuser
USER appuser

# Expose the default port (overridable via the PORT env var)
EXPOSE 5000

# Health check: exit 1 when the endpoint does not respond 200
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD python -c "\
import urllib.request, sys; \
r = urllib.request.urlopen('http://localhost:' + __import__('os').getenv('PORT','5000') + '/api/health'); \
sys.exit(0 if r.status == 200 else 1)"

# Shell-form CMD so the shell expands $PORT at container start time.
# Render (and docker-compose) set PORT via the environment; the default is 5000.
CMD gunicorn --bind "0.0.0.0:${PORT:-5000}" --workers 2 --timeout 120 app:app
