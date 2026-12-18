"""Bounded JSON preflight. The original bytes are replayed once to FastAPI."""

import json

import anyio
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

LIMIT = 6_500_000


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Repeated field")
    return obj


def reject(value):
    raise ValueError("Non-finite number")


class CheckedBody:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH"):
            return await self.app(scope, receive, send)

        async def error(code, message):
            await JSONResponse({"detail": message}, status_code=code)(
                scope, receive, send
            )

        headers = Headers(scope=scope)
        sizes = headers.getlist("content-length")
        n = sizes[0] if len(sizes) == 1 else ""
        if (
            not n.isascii()
            or not n.isdecimal()
            or len(n) > 9
            or int(n) > LIMIT
            or "transfer-encoding" in headers
        ):
            return await error(413, "Expected a bounded request body")
        size = int(n)
        media = headers.getlist("content-type")
        encodings = headers.getlist("content-encoding")
        if size and (
            len(media) != 1
            or media[0].split(";")[0].strip().lower() != "application/json"
            or (encodings and [s.lower() for s in encodings] != ["identity"])
        ):
            return await error(415, "Expected uncompressed JSON")
        data = bytearray()
        try:
            with anyio.fail_after(15):
                while True:
                    msg = await receive()
                    if msg["type"] == "http.disconnect":
                        return
                    chunk = msg.get("body", b"")
                    if len(chunk) > size - len(data):
                        return await error(413, "Request exceeds declared size")
                    data.extend(chunk)
                    if not msg.get("more_body", False):
                        break
        except TimeoutError:
            return await error(408, "Request body timeout")
        if len(data) != size:
            return await error(400, "Incomplete request")
        if size:
            try:
                obj = json.loads(
                    data.decode("utf-8"),
                    object_pairs_hook=unique,
                    parse_constant=reject,
                )
                if not isinstance(obj, dict):
                    return await error(422, "Object required")
                json.dumps(obj, ensure_ascii=False, allow_nan=False).encode("utf-8")
                del obj
            except (ValueError, RecursionError):
                return await error(422, "Invalid JSON object")
        body = bytes(data)
        del data

        async def replay():
            nonlocal body
            if body is None:
                return await receive()
            result = {"type": "http.request", "body": body, "more_body": False}
            body = None
            return result

        await self.app(scope, replay, send)
