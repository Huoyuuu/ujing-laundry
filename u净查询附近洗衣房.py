import base64
import hashlib
import hmac
import os
from pathlib import Path
import time
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
import uvicorn

ROOT = Path(__file__).resolve().parent
app = FastAPI(openapi_url=None)


@app.middleware("http")
async def security(request: Request, call_next):
    target = os.getenv("UJING_REDIRECT")
    if target:
        return RedirectResponse(target, status_code=303)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "connect-src 'self' https://phoenix.ujing.online; frame-ancestors 'none'; "
        "form-action 'none'; base-uri 'none'"
    )
    return response


@app.get("/")
def home():
    return FileResponse(ROOT / "index.html")


@app.get("/app.js")
def script():
    return FileResponse(ROOT / "app.js", media_type="text/javascript")


@app.get("/style.css")
def style():
    return FileResponse(ROOT / "style.css")


@app.post("/api/challenge")
def challenge(request: Request):
    if request.headers.get("x-ujing") != "1":
        raise HTTPException(403)
    nonce, timestamp = uuid.uuid4().hex, int(time.time())
    key = b"T3pAWrBqKzS2GC7LKQbIDN2xkWEYzTS/nrHdYfbTkHU="
    signature = base64.b64encode(hmac.new(key, f"{nonce}{timestamp}".encode(), hashlib.sha256).digest()).decode()
    return {"nonce": nonce, "timestamp": timestamp, "signature": signature}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=19000, access_log=False)
