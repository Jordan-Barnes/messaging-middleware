"""
Local configuration — no AWS, no central auth.

- APP_SECRET: HMAC key for subscription message tokens. Resolved from the APP_SECRET
  env var, else a persisted random value in data/app_secret (created on first run).
- DB_PATH: SQLite database file (data/messaging.db by default).
"""

import os
import secrets

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(BASE_DIR, "data"))
os.makedirs(DATA_DIR, exist_ok=True)

DB_PATH = os.environ.get("DB_PATH", os.path.join(DATA_DIR, "messaging.db"))

_APP_SECRET_FILE = os.path.join(DATA_DIR, "app_secret")


def _resolve_app_secret() -> str:
    explicit = os.environ.get("APP_SECRET", "").strip()
    if explicit:
        return explicit

    if os.path.exists(_APP_SECRET_FILE):
        with open(_APP_SECRET_FILE, "r", encoding="utf-8") as fh:
            value = fh.read().strip()
            if value:
                return value

    # First run: generate and persist a stable secret so tokens survive restarts.
    value = secrets.token_urlsafe(48)
    with open(_APP_SECRET_FILE, "w", encoding="utf-8") as fh:
        fh.write(value)
    return value


APP_SECRET = _resolve_app_secret()

# Public base URL used only for docs/UI example rendering.
APP_TITLE = "Messaging Middleware (local)"
