import os
import json
import asyncio
import base64
import binascii
import hmac
import html
import logging
import math
import re
import uuid
from contextlib import asynccontextmanager, nullcontext
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic
from weakref import WeakValueDictionary

from anyio import CancelScope
from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
import httpx
from starlette.types import Receive, Scope, Send

# --- Configuration ---

def normalize_baby_buddy_url(value: str) -> str:
    """Return a URL accepted by httpx from an add-on option value."""
    value = str(value or "").strip().strip("\"'").rstrip("/")
    if value and not value.startswith(("http://", "https://")):
        value = f"https://{value}"
    return value


BABY_BUDDY_URL = normalize_baby_buddy_url(os.environ.get("BABY_BUDDY_URL", ""))
BABY_BUDDY_API_KEY = os.environ.get("BABY_BUDDY_API_KEY", "")
REFRESH_INTERVAL = int(os.environ.get("REFRESH_INTERVAL", "30"))
DEMO_MODE = os.environ.get("DEMO_MODE", "").lower() in ("true", "1", "yes")
UNIT_SYSTEM = os.environ.get("UNIT_SYSTEM", "metric").lower()
HA_ADDON_MODE = os.environ.get("HA_ADDON_MODE", "").lower() in ("true", "1", "yes")
DASHBOARD_USERNAME = os.environ.get("DASHBOARD_USERNAME", "")
DASHBOARD_PASSWORD = os.environ.get("DASHBOARD_PASSWORD", "")
MAX_REQUEST_BODY_BYTES = int(os.environ.get("MAX_REQUEST_BODY_BYTES", str(1024 * 1024)))
MAX_MILK_WASTE_ENTRIES = int(os.environ.get("MAX_MILK_WASTE_ENTRIES", "10000"))
MAX_MILK_WASTE_FILE_BYTES = int(
    os.environ.get("MAX_MILK_WASTE_FILE_BYTES", str(10 * 1024 * 1024))
)
MAX_SAFE_FEEDING_ID = (1 << 53) - 1

# Fallback: read from HA add-on options.json
if not BABY_BUDDY_URL:
    options_path = Path("/data/options.json")
    if options_path.exists():
        opts = json.loads(options_path.read_text())
        BABY_BUDDY_URL = normalize_baby_buddy_url(opts.get("baby_buddy_url", ""))
        BABY_BUDDY_API_KEY = opts.get("baby_buddy_api_key", "")
        REFRESH_INTERVAL = opts.get("refresh_interval", 30)
        DEMO_MODE = DEMO_MODE or opts.get("demo_mode", False)
        UNIT_SYSTEM = opts.get("unit_system", UNIT_SYSTEM)

STATIC_DIR = Path(__file__).parent.parent / "static"
MILK_WASTE_FILE = Path(os.environ.get("MILK_WASTE_FILE", "/data/milk-waste.json"))
milk_waste_lock = asyncio.Lock()
bottle_locks = WeakValueDictionary()

logger = logging.getLogger("uvicorn.error.baby_buddy")
UPSTREAM_DEADLINE_SECONDS = 20
MAX_API_RESPONSE_BYTES = 16 * 1024 * 1024
UPSTREAM_RESOURCES = frozenset({
    "children", "feedings", "sleep", "changes", "tummy-times", "temperature",
    "weight", "height", "pumping", "notes", "timers",
})
WRITE_METHODS = frozenset({"POST", "PATCH", "PUT", "DELETE"})
UPSTREAM_ERROR_MESSAGES = {
    "baby_buddy_unavailable": "Cannot connect to Baby Buddy",
    "baby_buddy_timeout": "Baby Buddy request timed out",
    "baby_buddy_unconfirmed_write": "Baby Buddy did not confirm the change",
    "baby_buddy_invalid_response": "Baby Buddy sent an invalid or incomplete response",
}

# --- App lifecycle ---

http_client: httpx.AsyncClient | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global http_client
    if not HA_ADDON_MODE and (
        not DASHBOARD_USERNAME or len(DASHBOARD_PASSWORD) < 16
    ):
        raise RuntimeError(
            "Standalone mode requires DASHBOARD_USERNAME and a "
            "DASHBOARD_PASSWORD of at least 16 characters"
        )
    http_client = httpx.AsyncClient(
        base_url=BABY_BUDDY_URL,
        headers={
            "Authorization": f"Token {BABY_BUDDY_API_KEY}",
            "Content-Type": "application/json",
        },
        timeout=httpx.Timeout(15.0, connect=5.0, pool=5.0),
        limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
    )
    yield
    await http_client.aclose()


app = FastAPI(lifespan=lifespan)


# --- API routes ---


def valid_basic_auth(header: str, username: str, password: str) -> bool:
    if not header.startswith("Basic "):
        return False
    try:
        decoded = base64.b64decode(header[6:], validate=True).decode("utf-8")
        supplied_username, supplied_password = decoded.split(":", 1)
    except (binascii.Error, UnicodeDecodeError, ValueError):
        return False
    return hmac.compare_digest(supplied_username, username) and hmac.compare_digest(
        supplied_password, password
    )


@app.middleware("http")
async def require_standalone_authentication(request: Request, call_next):
    if HA_ADDON_MODE or request.url.path == "/healthz":
        return await call_next(request)
    if not valid_basic_auth(
        request.headers.get("authorization", ""),
        DASHBOARD_USERNAME,
        DASHBOARD_PASSWORD,
    ):
        return Response(
            status_code=401,
            headers={"WWW-Authenticate": 'Basic realm="Baby Buddy Dashboard"'},
        )
    return await call_next(request)


@app.get("/healthz")
async def healthcheck():
    return {"status": "ok"}


async def read_limited_body(request: Request) -> bytes:
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_REQUEST_BODY_BYTES:
                raise HTTPException(413, "Request body too large")
        except ValueError as exc:
            raise HTTPException(400, "Invalid Content-Length header") from exc

    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_REQUEST_BODY_BYTES:
            raise HTTPException(413, "Request body too large")
    return bytes(body)


async def read_json_object(request: Request) -> dict:
    try:
        payload = json.loads((await read_limited_body(request)).decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(400, "Invalid JSON body") from exc
    if not isinstance(payload, dict):
        raise HTTPException(422, "JSON body must be an object")
    return payload


def read_milk_waste_entries() -> list[dict]:
    if not MILK_WASTE_FILE.exists():
        return []
    try:
        if MILK_WASTE_FILE.stat().st_size > MAX_MILK_WASTE_FILE_BYTES:
            raise HTTPException(507, "Milk waste storage limit exceeded")
        data = json.loads(MILK_WASTE_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(500, "Unable to read milk waste data") from exc
    if not isinstance(data, list):
        raise HTTPException(500, "Invalid milk waste data")
    return data


def write_milk_waste_entries(entries: list[dict]) -> None:
    try:
        serialized = json.dumps(entries, ensure_ascii=False, indent=2) + "\n"
        if len(serialized.encode("utf-8")) > MAX_MILK_WASTE_FILE_BYTES:
            raise HTTPException(507, "Milk waste storage limit exceeded")
        MILK_WASTE_FILE.parent.mkdir(parents=True, exist_ok=True)
        temp_path = MILK_WASTE_FILE.with_suffix(".tmp")
        temp_path.write_text(serialized, encoding="utf-8")
        temp_path.replace(MILK_WASTE_FILE)
    except OSError as exc:
        raise HTTPException(500, "Unable to save milk waste data") from exc


MILK_WASTE_EDITABLE_FIELDS = frozenset({"child", "amount", "time", "note", "feeding_id"})


def parse_milk_waste_instant(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.strip())
    # Older records may have no offset. Use UTC for server-side ordering and
    # filtering only; preserve the stored value and the dashboard's legacy display.
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def validate_milk_waste(payload: dict, existing_id: str | None = None) -> dict:
    try:
        raw_child = payload.get("child")
        raw_amount = payload.get("amount")
        time = payload.get("time")
        if (
            type(raw_child) not in (int, str)
            or type(raw_amount) not in (int, float, str)
            or not isinstance(time, str)
        ):
            raise ValueError
        child = int(raw_child)
        amount = float(raw_amount)
        time = time.strip()
        parse_milk_waste_instant(time)
    except (TypeError, ValueError, OverflowError) as exc:
        raise HTTPException(422, "Invalid milk waste occurrence") from exc
    if child <= 0 or not math.isfinite(amount) or not 0 < amount <= 5000 or round(amount, 1) <= 0:
        raise HTTPException(422, "Invalid milk waste occurrence")
    note = payload.get("note")
    if note is not None and not isinstance(note, str):
        raise HTTPException(422, "Invalid milk waste occurrence")
    entry = {
        "id": existing_id or str(uuid.uuid4()),
        "child": child,
        "amount": round(amount, 1),
        "time": time,
        "note": (note or "").strip()[:500],
    }
    if "feeding_id" in payload:
        feeding_id = payload["feeding_id"]
        if feeding_id is not None and (
            type(feeding_id) is not int or not 1 <= feeding_id <= MAX_SAFE_FEEDING_ID
        ):
            raise HTTPException(422, "Invalid feeding ID")
        entry["feeding_id"] = feeding_id
    return entry


@app.get("/api/milk-waste")
async def get_milk_waste(child: int | None = None, start_min: str | None = None, start_max: str | None = None):
    try:
        first = parse_milk_waste_instant(start_min) if start_min is not None else None
        last = parse_milk_waste_instant(start_max) if start_max is not None else None
        if first is not None and last is not None and first > last:
            raise ValueError
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, "Invalid milk waste date range") from exc

    entries = read_milk_waste_entries()
    dated_entries = []
    undated_entries = []
    for entry in entries:
        if child is not None and entry.get("child") != child:
            continue
        time = entry.get("time")
        try:
            instant = parse_milk_waste_instant(time) if isinstance(time, str) else None
        except (ValueError, OverflowError):
            instant = None
        if instant is None:
            # Keep older malformed records available to unfiltered callers.
            if first is None and last is None:
                undated_entries.append(entry)
        elif (first is None or instant >= first) and (last is None or instant <= last):
            dated_entries.append((instant, entry))
    dated_entries.sort(key=lambda item: item[0], reverse=True)
    return [entry for _, entry in dated_entries] + undated_entries


def milk_waste_signature(entry: dict) -> tuple | None:
    # Compare exact instants, without guessing an offset for legacy local times.
    # An omitted link enables legacy matching; null explicitly disables it.
    try:
        instant = datetime.fromisoformat(entry["time"])
    except (KeyError, TypeError, ValueError, OverflowError):
        return None
    return (
        entry.get("child"), instant, entry.get("amount"), entry.get("note", ""),
        "feeding_id" in entry, entry.get("feeding_id"),
    )


def bottle_lock(feeding_id):
    # Serialize changes to one bottle only. Never hold the file lock during I/O
    # with Baby Buddy. Idle locks disappear when the last waiter releases them.
    if feeding_id is None:
        return nullcontext()
    return bottle_locks.setdefault(feeding_id, asyncio.Lock())


def milk_volume(value):
    # Older files may store numeric strings. Never rewrite their raw fields.
    try:
        amount = float(value)
    except (ValueError, TypeError, OverflowError):
        return 0
    return amount if math.isfinite(amount) and amount > 0 else 0


def linked_total(entries, feeding_id, *, child=None, exclude=None):
    # Only explicit links count. Older date-based allocations are best-effort.
    volumes = []
    for item in entries:
        if item is exclude or type(item.get("feeding_id")) is not int or item["feeding_id"] != feeding_id:
            continue
        if child is not None and str(item.get("child")) != str(child):
            continue
        volumes.append(milk_volume(item.get("amount")))
    return round(math.fsum(volumes), 1)


async def read_milk_bottle(feeding_id):
    response, _, bottle = await fetch_baby_buddy_api("GET", f"feedings/{feeding_id}/")
    if not response.is_success or not isinstance(bottle, dict):
        raise HTTPException(409, {"code": "milk_waste_bottle_unavailable"})
    return bottle


def validate_bottle_capacity(entries, entry, bottle, previous=None):
    child = bottle.get("child")
    if isinstance(child, dict):
        child = child.get("id")
    capacity = milk_volume(bottle.get("amount"))
    if (
        bottle.get("id") != entry["feeding_id"] or str(child) != str(entry["child"])
        or bottle.get("method") != "bottle" or bottle.get("type") != "breast milk"
        or capacity <= 0
    ):
        raise HTTPException(409, {"code": "milk_waste_bottle_unavailable"})
    total = linked_total(entries, entry["feeding_id"], child=entry["child"], exclude=previous)
    if round(total + float(entry["amount"]), 1) > capacity:
        raise HTTPException(422, {"code": "milk_waste_over_capacity"})


def milk_waste_replay(entries, entry, signature, has_request_id):
    if has_request_id:
        previous = next((item for item in entries if item.get("id") == entry["id"]), None)
        if previous is not None and milk_waste_signature(previous) != signature:
            # Do not undo a later edit or silently discard a changed draft.
            raise HTTPException(409, "Milk waste request already saved with different values")
    return next((item for item in entries if milk_waste_signature(item) == signature), None)


@app.post("/api/milk-waste", status_code=201)
async def create_milk_waste(request: Request, response: Response):
    payload = await read_json_object(request)
    entry = validate_milk_waste(payload)
    if "request_id" in payload:
        request_id = payload["request_id"]
        if not isinstance(request_id, str) or len(request_id) != 32 or any(
            c not in "0123456789abcdef" for c in request_id
        ):
            raise HTTPException(422, "Invalid milk waste request ID")
        # A stable ID survives edits and restarts without a second store.
        entry["id"] = str(uuid.uuid5(uuid.NAMESPACE_URL, f"urn:baby-buddy-rework:milk-waste:{request_id}"))
    signature = milk_waste_signature(entry)
    feeding_id = entry.get("feeding_id")
    async with bottle_lock(feeding_id):
        if feeding_id is not None:
            # An acknowledged retry still works if the bottle is now full or offline.
            replay = milk_waste_replay(read_milk_waste_entries(), entry, signature, "request_id" in payload)
            if replay is not None:
                response.status_code = 200
                return replay
            bottle = await read_milk_bottle(feeding_id)
        async with milk_waste_lock:
            entries = read_milk_waste_entries()
            replay = milk_waste_replay(entries, entry, signature, "request_id" in payload)
            if replay is not None:
                response.status_code = 200
                return replay
            if len(entries) >= MAX_MILK_WASTE_ENTRIES:
                raise HTTPException(507, "Milk waste occurrence limit exceeded")
            if feeding_id is not None:
                validate_bottle_capacity(entries, entry, bottle)
            entries.append(entry)
            write_milk_waste_entries(entries)
    return entry


def merge_milk_waste(entries, entry_id, changes):
    index = next((i for i, entry in enumerate(entries) if entry.get("id") == entry_id), None)
    if index is None:
        raise HTTPException(404, "Milk waste occurrence not found")
    previous = entries[index]
    validated = validate_milk_waste({**previous, **changes}, entry_id)
    updated = {**previous, **{key: validated[key] for key in changes}}
    # Keep historical entries editable even when a bottle no longer exists.
    target = validated.get("feeding_id")
    if (
        target == previous.get("feeding_id") and str(validated["child"]) == str(previous.get("child"))
        and ("amount" not in changes or validated["amount"] <= milk_volume(previous.get("amount")))
    ):
        target = None
    return index, updated, target


@app.patch("/api/milk-waste/{entry_id}")
async def update_milk_waste(entry_id: str, request: Request):
    payload = await read_json_object(request)
    changes = {key: value for key, value in payload.items() if key in MILK_WASTE_EDITABLE_FIELDS}
    _, _, target = merge_milk_waste(read_milk_waste_entries(), entry_id, changes)
    async with bottle_lock(target):
        bottle = await read_milk_bottle(target) if target is not None else None
        async with milk_waste_lock:
            # Re-merge after the GET: preserve concurrent note edits, and never
            # validate a changed association against the previous bottle.
            entries = read_milk_waste_entries()
            index, updated, current = merge_milk_waste(entries, entry_id, changes)
            if current is not None:
                if current != target:
                    raise HTTPException(409, {"code": "milk_waste_bottle_unavailable"})
                validate_bottle_capacity(entries, updated, bottle, entries[index])
            if updated != entries[index]:
                entries[index] = updated
                write_milk_waste_entries(entries)
            return updated


@app.delete("/api/milk-waste/{entry_id}", status_code=204)
async def delete_milk_waste(entry_id: str):
    async with milk_waste_lock:
        entries = read_milk_waste_entries()
        filtered = [entry for entry in entries if entry.get("id") != entry_id]
        if len(filtered) == len(entries):
            raise HTTPException(404, "Milk waste occurrence not found")
        write_milk_waste_entries(filtered)
    return Response(status_code=204)


@app.get("/api/config")
async def get_config():
    return {"refresh_interval": REFRESH_INTERVAL, "demo_mode": DEMO_MODE, "unit_system": UNIT_SYSTEM}


def log_upstream_result(method, resource, phase, started, outcome, level=logging.WARNING):
    logger.log(
        level, "Baby Buddy method=%s resource=%s phase=%s outcome=%s elapsed_ms=%d",
        method, resource, phase, outcome, round((monotonic() - started) * 1000),
    )


def upstream_error(method, resource, phase, started, outcome, status, code, *, write_uncertain=False):
    log_upstream_result(method, resource, phase, started, outcome)
    if method in WRITE_METHODS and write_uncertain:
        code = "baby_buddy_unconfirmed_write"
    return HTTPException(status, {"code": code, "message": UPSTREAM_ERROR_MESSAGES[code]})


def upstream_transport_error(method, resource, phase, started, error):
    timed_out = isinstance(error, (httpx.TimeoutException, TimeoutError))
    known_unsent = isinstance(
        error, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, httpx.UnsupportedProtocol)
    )
    return upstream_error(
        method, resource, phase, started, type(error).__name__,
        504 if timed_out else 502,
        "baby_buddy_timeout" if timed_out else "baby_buddy_unavailable",
        write_uncertain=not known_unsent,
    )


async def fetch_baby_buddy_api(method, path, *, params=None, body=None):
    resource = path.partition("/")[0]
    if resource not in UPSTREAM_RESOURCES:
        resource = "other"
    started = monotonic()
    phase = "headers"
    content = bytearray()
    try:
        async with asyncio.timeout(UPSTREAM_DEADLINE_SECONDS):
            async with http_client.stream(
                method, f"/api/{path}", params=params, content=body,
            ) as response:
                if response.status_code == 408 or response.is_server_error:
                    timed_out = response.status_code in (408, 504)
                    raise upstream_error(
                        method, resource, phase, started, response.status_code,
                        504 if timed_out else 502,
                        "baby_buddy_timeout" if timed_out else "baby_buddy_unavailable",
                        write_uncertain=True,
                    )
                phase = "body"
                async for chunk in response.aiter_bytes():
                    if len(content) + len(chunk) > MAX_API_RESPONSE_BYTES:
                        raise upstream_error(
                            method, resource, phase, started, "response_too_large",
                            502, "baby_buddy_invalid_response", write_uncertain=True,
                        )
                    content.extend(chunk)
    except (httpx.RequestError, TimeoutError) as error:
        raise upstream_transport_error(method, resource, phase, started, error) from None

    payload = None
    if response.is_success and response.status_code not in (204, 205):
        try:
            payload = json.loads(content)
        except (UnicodeDecodeError, ValueError, RecursionError):
            raise upstream_error(
                method, resource, "body", started, "invalid_json",
                502, "baby_buddy_invalid_response", write_uncertain=True,
            ) from None
    if response.is_error or monotonic() - started >= 3:
        log_upstream_result(
            method, resource, "complete", started, response.status_code,
            logging.WARNING if response.is_error else logging.INFO,
        )
    if response.status_code in (401, 403):
        # An Ingress refusal never reaches this proxy. Mark real upstream
        # denials without relaying private response bodies or auth challenges.
        raise HTTPException(response.status_code, {"code": "baby_buddy_authorization"})
    return response, bytes(content), payload


@app.get("/api/ready", include_in_schema=False)
async def readiness():
    """Check connectivity and upstream credentials without returning child data."""
    status = "not_ready"
    if DEMO_MODE:
        status = "demo"
    elif BABY_BUDDY_URL and BABY_BUDDY_API_KEY:
        try:
            response, _, payload = await fetch_baby_buddy_api("GET", "children/", params={"limit": 1})
            if response.is_success and (
                isinstance(payload, list)
                or isinstance(payload, dict) and isinstance(payload.get("results"), list)
            ):
                status = "ready"
        except HTTPException:
            pass
    return JSONResponse(
        {"status": status}, status_code=503 if status == "not_ready" else 200,
        headers={"Cache-Control": "no-store"},
    )


def check_feeding_amount(feeding_id, body):
    try:
        patch = json.loads(body)
        if not isinstance(patch, dict) or "amount" not in patch:
            return
        amount = float(patch["amount"])
    except (ValueError, TypeError, OverflowError, RecursionError):
        # Leave malformed requests and non-measured feedings to Baby Buddy.
        return
    total = linked_total(read_milk_waste_entries(), feeding_id)
    if total > 0 and amount < total:
        raise HTTPException(422, {"code": "feeding_below_waste"})


@app.api_route(
    "/api/baby-buddy/{path:path}",
    methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
)
async def proxy_baby_buddy(path: str, request: Request):
    """Proxy requests to the remote Baby Buddy API."""
    body = None
    if request.method in ("POST", "PATCH", "PUT"):
        body = await read_limited_body(request)

    match = re.fullmatch(r"feedings/([0-9]{1,16})/?", path)
    feeding_id = int(match[1]) if match and request.method in ("PATCH", "PUT") else None
    async with bottle_lock(feeding_id):
        if feeding_id is not None:
            check_feeding_amount(feeding_id, body)
        response, content, _ = await fetch_baby_buddy_api(
            request.method, path, params=dict(request.query_params), body=body,
        )

    excluded_headers = {"transfer-encoding", "content-encoding", "content-length", "connection", "server"}
    response_headers = {
        k: v
        for k, v in response.headers.items()
        if k.lower() not in excluded_headers
    }

    return Response(content, status_code=response.status_code, headers=response_headers)


class UpstreamMediaResponse(StreamingResponse):
    def __init__(self, upstream: httpx.Response):
        super().__init__(
            upstream.aiter_bytes(),
            headers={"Content-Type": upstream.headers.get("content-type", "application/octet-stream")},
        )
        self.upstream = upstream

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        started = monotonic()
        try:
            await super().__call__(scope, receive, send)
        except httpx.RequestError as error:
            log_upstream_result("GET", "media", "body", started, type(error).__name__)
            raise
        finally:
            with CancelScope(shield=True):
                await self.upstream.aclose()


@app.get("/api/media/{path:path}")
async def proxy_media(path: str):
    """Proxy media files (e.g. child photos) from Baby Buddy."""
    started = monotonic()
    try:
        upstream_request = http_client.build_request(
            "GET", f"/{path}", headers={"Accept": "*/*"}
        )
        response = await http_client.send(upstream_request, stream=True)
    except httpx.RequestError as error:
        raise upstream_transport_error("GET", "media", "headers", started, error) from None

    if response.status_code != 200:
        await response.aclose()
        raise HTTPException(response.status_code, "Media not found")

    return UpstreamMediaResponse(response)


# --- Static files (React SPA) ---


def resolve_static_file(path: str, static_dir: Path = STATIC_DIR) -> Path | None:
    root = static_dir.resolve()
    candidate = (root / path).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    return candidate

if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount(
            "/assets", StaticFiles(directory=str(assets_dir)), name="assets"
        )

    @app.get("/{path:path}")
    async def serve_spa(path: str, request: Request):
        file_path = resolve_static_file(path)
        if file_path is not None:
            return FileResponse(file_path)

        # Inject <base> tag with ingress path so relative URLs resolve correctly
        ingress_path = request.headers.get("X-Ingress-Path", "")
        index_html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
        if ingress_path:
            base_href = html.escape(ingress_path.rstrip("/") + "/", quote=True)
            index_html = index_html.replace("<head>", f'<head><base href="{base_href}">', 1)

        return Response(
            content=index_html,
            media_type="text/html",
            headers={"Cache-Control": "no-cache"},
        )
