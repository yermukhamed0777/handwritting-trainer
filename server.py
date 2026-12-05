"""Local study studio server. Uploaded files are extracted in memory."""
import io
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PUBLIC = Path(__file__).resolve().parent / "public"
MAX_UPLOAD = 10 * 1024 * 1024
MAX_INK = 2 * 1024 * 1024
SESSION_SECONDS = 60 * 60 * 2
SESSIONS = {}
LOCK = Lock()
WORD = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MATH = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"


def extract(kind, content):
    if kind in (".txt", ".md"):
        return content.decode("utf-8-sig")
    if kind == ".docx":
        with ZipFile(io.BytesIO(content)) as file:
            document = file.getinfo("word/document.xml")
            if document.file_size > MAX_UPLOAD:
                raise ValueError("The Word document expands beyond the size limit.")
            root = ElementTree.fromstring(file.read(document))
        lines = []
        for paragraph in root.iter(WORD + "p"):
            text = [
                part.text or "" for part in paragraph.iter()
                if part.tag in (WORD + "t", MATH + "t")
            ]
            lines.append("".join(text))
        return "\n".join(lines)
    if kind == ".pdf":
        if not shutil.which("pdftotext"):
            raise ValueError("PDF import requires Poppler on the server. Try pasting the text.")
        result = subprocess.run(
            ["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"],
            input=content, capture_output=True, timeout=15, check=True,
        )
        return result.stdout.decode("utf-8")
    raise ValueError("Choose a PDF, DOCX, TXT, or Markdown file.")


class Handler(BaseHTTPRequestHandler):
    # Pairing codes are carried in request bodies. Keep access logs off.
    def log_message(self, *_):
        pass

    def send_content(self, status, content, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def send_json(self, status, value):
        self.send_content(status, json.dumps(value, ensure_ascii=False).encode(), "application/json")

    def read_body(self, limit):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= limit:
            raise ValueError("The request is empty or exceeds the size limit.")
        return self.rfile.read(size)

    def do_GET(self):
        routes = {
            "/": ("index.html", "text/html; charset=utf-8"),
            "/style.css": ("style.css", "text/css; charset=utf-8"),
            "/app.js": ("app.js", "text/javascript; charset=utf-8"),
            "/study.js": ("study.js", "text/javascript; charset=utf-8"),
        }
        path = urlsplit(self.path).path
        routes["/read-document.js"] = ("read-document.js", "text/javascript; charset=utf-8")
        for name in ("pdf.min.mjs", "pdf.worker.min.mjs", "jszip.min.js"):
            routes[f"/vendor/{name}"] = (f"vendor/{name}", "text/javascript; charset=utf-8")
        entry = routes.get(path)
        if entry is None:
            self.send_json(404, {"error": "Page not found."})
            return
        name, kind = entry
        self.send_content(200, (PUBLIC / name).read_bytes(), kind)

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            if path == "/api/import":
                content = self.read_body(MAX_UPLOAD)
                kind = self.headers.get("X-File-Type", "").lower()
                value = extract(kind, content).strip()
                if not value:
                    raise ValueError("No text was found. For a scanned PDF, paste OCR text.")
                if len(value) > 500_000:
                    raise ValueError("This file contains too much text. Split it into sections.")
                self.send_json(200, {"text": value})
            elif path.startswith("/api/pair/"):
                request = json.loads(self.read_body(MAX_INK))
                if not isinstance(request, dict):
                    raise ValueError("Expected a pairing request.")
                status, result = self.pair(path.removeprefix("/api/pair/"), request)
                self.send_json(status, result)
            else:
                self.send_json(404, {"error": "Page not found."})
        except UnicodeError:
            self.send_json(400, {"error": "Save the file as UTF-8 or paste its text."})
        except (BadZipFile, KeyError, ElementTree.ParseError, subprocess.SubprocessError):
            self.send_json(400, {"error": "Could not read this document. Try exporting it again or pasting its text."})
        except (ValueError, TypeError) as error:
            self.send_json(400, {"error": str(error)})

    def pair(self, action, request):
        with LOCK:
            now = monotonic()
            for key in [key for key, item in SESSIONS.items() if now - item["seen"] > SESSION_SECONDS]:
                del SESSIONS[key]
            if action == "create":
                if len(SESSIONS) >= 100:
                    return 503, {"error": "Pairing is busy. Try again later."}
                alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
                code = "".join(secrets.choice(alphabet) for _ in range(8))
                while code in SESSIONS:
                    code = "".join(secrets.choice(alphabet) for _ in range(8))
                host = secrets.token_urlsafe(24)
                SESSIONS[code] = {"seen": now, "host": host, "tablet": None, "ink": [], "version": 0}
                return 201, {"code": code, "token": host}
            code = str(request.get("code", "")).upper()
            item = SESSIONS.get(code)
            if item is None:
                return 404, {"error": "Pairing code not found or expired."}
            if action == "join":
                if item["tablet"]:
                    return 409, {"error": "A tablet is already connected to this code."}
                item["seen"] = now
                item["tablet"] = secrets.token_urlsafe(24)
                return 200, {"code": code, "token": item["tablet"]}
            token = request.get("token")
            if not isinstance(token, str) or not token or token not in (item["host"], item["tablet"]):
                return 403, {"error": "This device is no longer paired."}
            item["seen"] = now
            if action == "status":
                result = {"connected": bool(item["tablet"]), "version": item["version"]}
                if token == item["host"] and request.get("version") != item["version"]:
                    result["ink"] = item["ink"]
                return 200, result
            if action == "ink" and token == item["tablet"]:
                ink = request.get("ink")
                if not isinstance(ink, list):
                    raise ValueError("Expected a list of strokes.")
                item["ink"] = ink
                item["version"] += 1
                return 200, {"version": item["version"]}
            if action == "leave":
                if token == item["host"]:
                    del SESSIONS[code]
                else:
                    # Keep the last writing on the host when the tablet leaves.
                    item["tablet"] = None
                return 200, {}
            return 400, {"error": "Invalid pairing action."}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "3000"))
    with ThreadingHTTPServer(("0.0.0.0", port), Handler) as server:
        print(f"Handwritting Trainer listening on port {port}", flush=True)
        server.serve_forever()
