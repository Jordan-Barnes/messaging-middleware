"""
Subscription message tokens.

The token is the only auth in this localhost clone: admin/data endpoints are open,
but POST /api/message can be gated by a per-subscription token sent in the
X-Subscription-Token header (strictly scoped to that subscription).
"""

import hashlib
import hmac
import secrets

from .config import APP_SECRET

MESSAGE_TOKEN_PREFIX = "cmms_"
MESSAGE_TOKEN_LABEL_PREFIX_LEN = len(MESSAGE_TOKEN_PREFIX) + 6


def generate_message_token() -> tuple[str, str]:
    """Return (plaintext, prefix). Plaintext is shown to the caller exactly once."""
    plaintext = f"{MESSAGE_TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    prefix = plaintext[:MESSAGE_TOKEN_LABEL_PREFIX_LEN]
    return plaintext, prefix


def hash_message_token(token: str) -> str:
    """HMAC-SHA256 a token with APP_SECRET so only the hash is stored at rest."""
    return hmac.new(
        APP_SECRET.encode("utf-8"), token.encode("utf-8"), hashlib.sha256
    ).hexdigest()
