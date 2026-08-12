# Messaging Middleware (local)

A self-contained, localhost-only clone of the Cloud Messaging Middleware. It routes
MQTT-style topics to chat webhooks (Mattermost, Slack, Google Chat) and keeps the
per-subscription **message token** flow — with none of the cloud dependencies.

Removed vs. the original: MongoDB, AWS (Secrets Manager), Helm/charts, App Platform,
and central-auth OAuth. Replaced with a single FastAPI process, a local SQLite store,
and a locally-generated `app_secret`.

## Run

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python run.py          # http://127.0.0.1:8000  (UI)  /  /api/docs (Swagger)
```

State is written to `data/messaging.db`; the token-signing key is auto-generated once
at `data/app_secret` (override with the `APP_SECRET` env var). Both are gitignored.

## Auth model

There is no user auth on localhost — the hooks/subscriptions/admin endpoints are open.
The one auth mechanism preserved is the **subscription message token**:

- Generate one against a subscription (UI: Subscriptions → Tokens, or
  `POST /api/subscriptions/tokens`). The plaintext (`cmms_…`) is shown once; only an
  HMAC-SHA256 hash (keyed by `app_secret`) is stored.
- Send it in the `X-Subscription-Token` header on `POST /api/message`. It is strictly
  scoped: it only delivers to that subscription's hooks, and only if the posted `topic`
  matches its `topic_filter` (else 403). Invalid/revoked → 401.
- Omit the header to deliver openly to every subscription matching the topic (localhost
  convenience; there is no central auth to fall back to).

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/` | Web UI |
| GET | `/api/health` | Health check |
| POST/GET/DELETE | `/api/hooks` | Manage hooks |
| POST | `/api/subscribe` / `/api/unsubscribe` | Manage subscriptions |
| GET | `/api/subscriptions` | List subscriptions |
| POST | `/api/subscriptions/tokens` | Generate a subscription token (once-shown) |
| GET | `/api/subscriptions/tokens?topicFilter=` | List token metadata |
| POST | `/api/subscriptions/tokens/revoke` | Revoke a token |
| POST | `/api/message` | Route a message (open or token-scoped) |
| POST | `/api/message/simple` | Test message to a single hook |

## Example

```bash
curl -X POST 'http://127.0.0.1:8000/api/message' \
  -H 'Content-Type: application/json' \
  -H 'X-Subscription-Token: cmms_your_token' \
  -d '{"topic":"your/topic","message":"Hello from CMM"}'
```

## Layout

```
app/
  main.py        FastAPI app (API + UI + OpenAPI)
  db.py          SQLite storage (hooks, subscriptions, message_tokens)
  config.py      app_secret + paths
  security.py    token generate/hash
  topics.py      MQTT-style matching
  schemas.py     pydantic models
  platforms/     webhook adapters + per-platform handlers
  templates/     index.html
  static/        script.js, styles.css, icons
    vendor/harness-ui/   shared stylesheet, generated - do not edit
data/            sqlite db + app_secret (gitignored)
```

## Styling

The palette and the common components (topbar, buttons, panels, forms, tables,
modals) come from `static/vendor/harness-ui/`, which is a generated copy of the
stylesheet shared by the sibling apps. Do not edit those files: the canonical
copy lives in the harness repo at `shared/ui/`, documented in its `STYLE.md`, and
`harness/scripts/sync-ui.sh` overwrites the copy here from it.

`static/styles.css` is this app's own layer and is the right place for anything
specific to it, such as the setup wizard and the token manager. Prefer a token
(`var(--text-dim)`) over a literal colour; a hex in that file is a sign a token is
missing upstream.
