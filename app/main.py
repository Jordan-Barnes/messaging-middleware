"""
Single-process FastAPI app: serves the API and the web UI on one port.

No MongoDB, no AWS, no central-auth OAuth. Admin/data endpoints are open (localhost);
POST /api/message can optionally be gated by a per-subscription token in the
X-Subscription-Token header (strictly scoped to that subscription).
"""

import logging
import os
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.requests import Request

from . import db
from .config import APP_TITLE
from .platforms.handlers import platform_object_builder
from .schemas import (
    DeleteHooksRequest,
    GenerateSubscriptionTokenRequest,
    HooksRequest,
    MessageRequest,
    RevokeSubscriptionTokenRequest,
    SimpleMessageRequest,
    SubscribeRequest,
    UnsubscribeRequest,
)
from .security import generate_message_token, hash_message_token
from .topics import match_mqtt_topic

logging.basicConfig(level=logging.INFO)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))

app = FastAPI(title=APP_TITLE, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")

# Initialise the schema at import so it's ready under uvicorn and TestClient alike.
db.init_db()


# ------------------------------- UI -------------------------------


@app.get("/", include_in_schema=False)
def home(request: Request):
    return templates.TemplateResponse(
        "index.html", {"request": request, "app_env": "local", "api_base": ""}
    )


# ----------------------------- health -----------------------------


@app.get("/api/health", tags=["health"])
def health_check():
    return {
        "status": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "message": "API is healthy and running.",
    }


@app.get("/api/health/mattermost", tags=["health"])
def mattermost_health():
    # No upstream ping in the local clone; report ok so the UI indicator is green.
    return JSONResponse(content={"health": {"status": "ok"}, "code": 200}, status_code=200)


# ------------------------------ hooks ------------------------------


@app.post("/api/hooks", tags=["hooks"])
def post_hooks(request: HooksRequest):
    items = [
        {
            "organization_id": h.organization_id,
            "hook": {
                "url": h.hook.url,
                "display_name": h.hook.display_name,
                "platform": h.hook.platform,
            },
        }
        for h in request.hooks
    ]
    inserted = db.create_hooks(items)
    return {"status": "success", "inserted_ids": inserted}


@app.get("/api/hooks", tags=["hooks"])
def get_hooks():
    return db.list_hooks()


@app.delete("/api/hooks", tags=["hooks"])
def delete_hooks(request: DeleteHooksRequest):
    removed = db.delete_hooks(request.hooks)
    return {"hook": "Hook Deleted", "removed": removed}


# -------------------------- subscriptions --------------------------


@app.post("/api/subscribe", tags=["subscription"])
def create_subscription(request: SubscribeRequest):
    return db.subscribe(request.topicFilter, request.hooks)


@app.post("/api/unsubscribe", tags=["subscription"])
def post_unsubscribe(request: UnsubscribeRequest):
    return db.unsubscribe(request.topicFilter, request.hooks)


@app.get("/api/subscriptions", tags=["subscription"])
def get_subscriptions():
    return db.list_subscriptions()


# ----------------------- subscription tokens -----------------------


@app.post("/api/subscriptions/tokens", tags=["subscription"])
def generate_subscription_token(request: GenerateSubscriptionTokenRequest):
    plaintext, prefix = generate_message_token()
    entry = {
        "id": str(uuid.uuid4()),
        "label": request.label,
        "hash": hash_message_token(plaintext),
        "prefix": prefix,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": "local",
        "revoked": False,
    }
    ok = db.add_token(request.topicFilter, entry)
    if not ok:
        raise HTTPException(
            status_code=404,
            detail=f"No subscription found for topic_filter: {request.topicFilter}",
        )
    return {
        "token": plaintext,
        "id": entry["id"],
        "prefix": prefix,
        "topic_filter": request.topicFilter,
    }


@app.get("/api/subscriptions/tokens", tags=["subscription"])
def list_subscription_tokens(topicFilter: str):
    tokens = db.list_tokens(topicFilter)
    if tokens is None:
        raise HTTPException(
            status_code=404,
            detail=f"No subscription found for topic_filter: {topicFilter}",
        )
    return tokens


@app.post("/api/subscriptions/tokens/revoke", tags=["subscription"])
def revoke_subscription_token(request: RevokeSubscriptionTokenRequest):
    if not db.revoke_token(request.topicFilter, request.tokenId):
        raise HTTPException(
            status_code=404, detail="No matching subscription token found to revoke"
        )
    return {"message": "Token revoked", "id": request.tokenId}


# ----------------------------- messages -----------------------------


def authorize_message(
    x_subscription_token: Optional[str] = Header(
        None,
        alias="X-Subscription-Token",
        description=(
            "Optional per-subscription message token (cmms_…). Strictly scoped: only "
            "delivers to this subscription's hooks and only if the posted topic matches "
            "its topic_filter. Omit it to deliver openly to all matching subscriptions "
            "(localhost only)."
        ),
    ),
) -> dict:
    if x_subscription_token:
        result = db.find_subscription_by_token_hash(
            hash_message_token(x_subscription_token)
        )
        if result is None:
            raise HTTPException(status_code=401, detail="Invalid subscription token")
        if result["revoked"]:
            raise HTTPException(status_code=401, detail="Subscription token revoked")
        return {"mode": "subscription", "subscription": result["subscription"]}
    return {"mode": "open"}


def _deliver(target_subscriptions: List[dict], topic_message: str) -> List[dict]:
    hooks_by_id = {h["hook_id"]: h for h in db.list_hooks()}
    hook_ids = {hid for sub in target_subscriptions for hid in sub.get("hooks", [])}

    results = []
    for hid in hook_ids:
        hook_doc = hooks_by_id.get(hid)
        if not hook_doc:
            continue
        platform = hook_doc["hook"]["platform"]
        handler = platform_object_builder(hook_doc["hook"])
        if handler is None:
            results.append(
                {"hook_id": hid, "platform": platform, "delivered": False,
                 "error": "unsupported platform"}
            )
            continue
        try:
            response = handler.create_post(message={"text": topic_message})
            status_code = getattr(response, "status_code", None)
        except Exception as exc:  # pylint: disable=broad-except
            logging.error("Delivery to hook %s (%s) failed: %s", hid, platform, exc)
            results.append(
                {"hook_id": hid, "platform": platform, "delivered": False,
                 "error": str(exc)}
            )
            continue
        results.append(
            {"hook_id": hid, "platform": platform,
             "delivered": status_code == 200, "status_code": status_code}
        )
    return results


@app.post("/api/message", tags=["message"])
def message(request: MessageRequest, auth: dict = Depends(authorize_message)):
    topic = request.topic

    if auth.get("mode") == "subscription":
        sub = auth["subscription"]
        if not match_mqtt_topic(sub.get("topic_filter"), topic):
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Subscription token is not authorized for topic '{topic}' "
                    f"(bound to '{sub.get('topic_filter')}')"
                ),
            )
        target_subscriptions = [sub]
    else:
        target_subscriptions = [
            s for s in db.list_subscriptions()
            if match_mqtt_topic(s.get("topic_filter"), topic)
        ]

    if not target_subscriptions:
        raise HTTPException(
            status_code=404, detail=f"No topic_filters found matching: {topic}"
        )

    results = _deliver(target_subscriptions, request.message)
    delivered = sum(1 for r in results if r.get("delivered"))
    if results and delivered == 0:
        return JSONResponse(
            status_code=502,
            content={
                "message": "message delivery failed for all hooks",
                "delivered": 0,
                "total": len(results),
                "results": results,
            },
        )
    return {
        "message": "message sent",
        "status": 200,
        "delivered": delivered,
        "total": len(results),
        "results": results,
    }


@app.post("/api/message/simple", tags=["message"])
def message_simple(request: SimpleMessageRequest):
    hook_doc = next(
        (h for h in db.list_hooks() if h["hook_id"] == str(request.hook)), None
    )
    if not hook_doc:
        raise HTTPException(status_code=404, detail="Hook not found")
    handler = platform_object_builder(hook_doc["hook"])
    if handler is None:
        raise HTTPException(status_code=400, detail="Unsupported platform")
    response = handler.create_post(
        message={"text": "Test Message from Messaging Middleware (local)"}
    )
    return {
        "reason": getattr(response, "reason", None),
        "code": getattr(response, "status_code", None),
    }


# ---------------------------- OpenAPI ----------------------------


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(
        title=APP_TITLE,
        version="1.0.0",
        description=(
            "Localhost messaging middleware. Admin/data endpoints are open; "
            "POST /api/message can be gated by a per-subscription X-Subscription-Token."
        ),
        routes=app.routes,
    )
    schema.setdefault("components", {})["securitySchemes"] = {
        "SubscriptionToken": {
            "type": "apiKey",
            "in": "header",
            "name": "X-Subscription-Token",
            "description": (
                "Optional per-subscription message token (cmms_…) for POST /api/message."
            ),
        }
    }
    message_post = schema["paths"].get("/api/message", {}).get("post")
    if message_post is not None:
        message_post["security"] = [{"SubscriptionToken": []}]
    app.openapi_schema = schema
    return app.openapi_schema


app.openapi = custom_openapi
