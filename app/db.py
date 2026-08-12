"""
SQLite storage for hooks, subscriptions and subscription message tokens.

Kept intentionally simple (stdlib sqlite3 + a single shared connection guarded by a
lock) — this is a localhost app with low concurrency, so there is no Mongo, no
in-memory cache and no change streams like the original service.
"""

import sqlite3
import threading
from typing import List, Optional

from .config import DB_PATH

_LOCK = threading.Lock()
_CONN: Optional[sqlite3.Connection] = None


def _connect() -> sqlite3.Connection:
    global _CONN
    if _CONN is None:
        _CONN = sqlite3.connect(DB_PATH, check_same_thread=False)
        _CONN.row_factory = sqlite3.Row
        _CONN.execute("PRAGMA foreign_keys = ON")
    return _CONN


def init_db() -> None:
    with _LOCK:
        conn = _connect()
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS hooks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                organization_id TEXT,
                url TEXT NOT NULL,
                display_name TEXT,
                platform TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                topic_filter TEXT UNIQUE NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subscription_hooks (
                subscription_id INTEGER NOT NULL,
                hook_id INTEGER NOT NULL,
                PRIMARY KEY (subscription_id, hook_id),
                FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE,
                FOREIGN KEY (hook_id) REFERENCES hooks(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS message_tokens (
                id TEXT PRIMARY KEY,
                subscription_id INTEGER NOT NULL,
                label TEXT,
                hash TEXT NOT NULL,
                prefix TEXT,
                created_at TEXT,
                created_by TEXT,
                revoked INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_message_tokens_hash
                ON message_tokens(hash);
            """
        )
        conn.commit()


# ------------------------------- hooks -------------------------------


def _hook_row_to_doc(row: sqlite3.Row) -> dict:
    return {
        "_id": str(row["id"]),
        "hook_id": str(row["id"]),
        "organization_id": row["organization_id"] or "",
        "hook": {
            "url": row["url"],
            "display_name": row["display_name"],
            "platform": row["platform"],
        },
    }


def list_hooks() -> List[dict]:
    with _LOCK:
        conn = _connect()
        rows = conn.execute("SELECT * FROM hooks ORDER BY id").fetchall()
        return [_hook_row_to_doc(r) for r in rows]


def create_hooks(items: List[dict]) -> List[str]:
    """items: [{organization_id, hook: {url, display_name, platform}}]"""
    inserted: List[str] = []
    with _LOCK:
        conn = _connect()
        for item in items:
            hook = item.get("hook", {})
            cur = conn.execute(
                "INSERT INTO hooks (organization_id, url, display_name, platform) "
                "VALUES (?, ?, ?, ?)",
                (
                    item.get("organization_id", ""),
                    hook.get("url"),
                    hook.get("display_name"),
                    hook.get("platform"),
                ),
            )
            inserted.append(str(cur.lastrowid))
        conn.commit()
    return inserted


def delete_hooks(hook_ids: List[str]) -> int:
    ids = [int(h) for h in hook_ids if str(h).isdigit()]
    if not ids:
        return 0
    placeholders = ",".join("?" for _ in ids)
    with _LOCK:
        conn = _connect()
        cur = conn.execute(
            f"DELETE FROM hooks WHERE id IN ({placeholders})", ids
        )
        # Cascade removes subscription_hooks; drop now-empty subscriptions.
        conn.execute(
            "DELETE FROM subscriptions WHERE id NOT IN "
            "(SELECT DISTINCT subscription_id FROM subscription_hooks)"
        )
        conn.commit()
        return cur.rowcount


# --------------------------- subscriptions ---------------------------


def list_subscriptions() -> List[dict]:
    with _LOCK:
        conn = _connect()
        subs = conn.execute("SELECT * FROM subscriptions ORDER BY id").fetchall()
        result = []
        for sub in subs:
            hook_rows = conn.execute(
                "SELECT hook_id FROM subscription_hooks WHERE subscription_id = ?",
                (sub["id"],),
            ).fetchall()
            result.append(
                {
                    "_id": str(sub["id"]),
                    "topic_filter": sub["topic_filter"],
                    "hooks": [str(r["hook_id"]) for r in hook_rows],
                }
            )
        return result


def _get_or_create_subscription(conn, topic_filter: str) -> int:
    row = conn.execute(
        "SELECT id FROM subscriptions WHERE topic_filter = ?", (topic_filter,)
    ).fetchone()
    if row:
        return row["id"]
    cur = conn.execute(
        "INSERT INTO subscriptions (topic_filter) VALUES (?)", (topic_filter,)
    )
    return cur.lastrowid


def subscribe(topic_filter: str, hook_ids: List[str]) -> dict:
    ids = [int(h) for h in hook_ids if str(h).isdigit()]
    with _LOCK:
        conn = _connect()
        sub_id = _get_or_create_subscription(conn, topic_filter)
        for hid in ids:
            conn.execute(
                "INSERT OR IGNORE INTO subscription_hooks (subscription_id, hook_id) "
                "VALUES (?, ?)",
                (sub_id, hid),
            )
        conn.commit()
        return {"topic_id": str(sub_id)}


def unsubscribe(topic_filter: str, hook_ids: List[str]) -> dict:
    ids = [int(h) for h in hook_ids if str(h).isdigit()]
    with _LOCK:
        conn = _connect()
        sub = conn.execute(
            "SELECT id FROM subscriptions WHERE topic_filter = ?", (topic_filter,)
        ).fetchone()
        if not sub:
            return {"message": "No hooks were removed, or topic not found"}
        if ids:
            placeholders = ",".join("?" for _ in ids)
            conn.execute(
                f"DELETE FROM subscription_hooks WHERE subscription_id = ? "
                f"AND hook_id IN ({placeholders})",
                [sub["id"], *ids],
            )
        # Drop the subscription if it has no hooks left.
        remaining = conn.execute(
            "SELECT COUNT(*) AS n FROM subscription_hooks WHERE subscription_id = ?",
            (sub["id"],),
        ).fetchone()["n"]
        if remaining == 0:
            conn.execute("DELETE FROM subscriptions WHERE id = ?", (sub["id"],))
        conn.commit()
        return {"message": f"Successfully removed hooks from topic '{topic_filter}'"}


# ------------------------- message tokens -------------------------


def add_token(topic_filter: str, entry: dict) -> bool:
    """Insert a token entry for a subscription. Returns False if no such subscription."""
    with _LOCK:
        conn = _connect()
        sub = conn.execute(
            "SELECT id FROM subscriptions WHERE topic_filter = ?", (topic_filter,)
        ).fetchone()
        if not sub:
            return False
        conn.execute(
            "INSERT INTO message_tokens "
            "(id, subscription_id, label, hash, prefix, created_at, created_by, revoked) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                entry["id"],
                sub["id"],
                entry.get("label"),
                entry["hash"],
                entry.get("prefix"),
                entry.get("created_at"),
                entry.get("created_by"),
                1 if entry.get("revoked") else 0,
            ),
        )
        conn.commit()
        return True


def list_tokens(topic_filter: str) -> Optional[List[dict]]:
    """Return public token metadata (no hash), or None if subscription missing."""
    with _LOCK:
        conn = _connect()
        sub = conn.execute(
            "SELECT id FROM subscriptions WHERE topic_filter = ?", (topic_filter,)
        ).fetchone()
        if not sub:
            return None
        rows = conn.execute(
            "SELECT id, label, prefix, created_at, created_by, revoked "
            "FROM message_tokens WHERE subscription_id = ? ORDER BY created_at",
            (sub["id"],),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "label": r["label"],
                "prefix": r["prefix"],
                "created_at": r["created_at"],
                "created_by": r["created_by"],
                "revoked": bool(r["revoked"]),
            }
            for r in rows
        ]


def revoke_token(topic_filter: str, token_id: str) -> bool:
    with _LOCK:
        conn = _connect()
        cur = conn.execute(
            "UPDATE message_tokens SET revoked = 1 "
            "WHERE id = ? AND subscription_id = "
            "(SELECT id FROM subscriptions WHERE topic_filter = ?)",
            (token_id, topic_filter),
        )
        conn.commit()
        return cur.rowcount > 0


def find_subscription_by_token_hash(token_hash: str) -> Optional[dict]:
    """Return {subscription, revoked} for a token hash, or None if unknown."""
    with _LOCK:
        conn = _connect()
        row = conn.execute(
            "SELECT subscription_id, revoked FROM message_tokens WHERE hash = ?",
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        sub = conn.execute(
            "SELECT * FROM subscriptions WHERE id = ?", (row["subscription_id"],)
        ).fetchone()
        if not sub:
            return None
        hook_rows = conn.execute(
            "SELECT hook_id FROM subscription_hooks WHERE subscription_id = ?",
            (sub["id"],),
        ).fetchall()
        return {
            "revoked": bool(row["revoked"]),
            "subscription": {
                "_id": str(sub["id"]),
                "topic_filter": sub["topic_filter"],
                "hooks": [str(r["hook_id"]) for r in hook_rows],
            },
        }
