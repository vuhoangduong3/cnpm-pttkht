"""Local-only revision app. Python standard library; no installation required."""
from __future__ import annotations

import argparse
import json
import mimetypes
import sqlite3
import threading
import webbrowser
import sys
from datetime import datetime
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

APP = Path(__file__).resolve().parent
if sys.version_info < (3, 10):
    raise SystemExit("Python 3.10 or newer is required. Download: https://www.python.org/downloads/")
SOURCES = [("soict_cnpm", "CNPM"), ("soict_systemdesign", "SystemDesign")]


def empty_state():
    return {"version": 1, "sessions": [], "bookmarks": [], "notes": {}, "essayDone": [], "goal": 20}


def without_intro_ml(state):
    """Drop the retired subject while leaving malformed input for validation."""
    if not isinstance(state, dict):
        return state
    active = dict(state)
    if isinstance(state.get("sessions"), list):
        active["sessions"] = [s for s in state["sessions"]
                              if not isinstance(s, dict) or s.get("subject") != "IntroML"]
    for field in ("bookmarks", "essayDone"):
        if isinstance(state.get(field), list):
            active[field] = [k for k in state[field] if not isinstance(k, str) or not k.startswith("IntroML:")]
    if isinstance(state.get("notes"), dict):
        active["notes"] = {k: v for k, v in state["notes"].items() if not k.startswith("IntroML:")}
    return active


def load_catalog(root):
    subjects, media = [], {}
    for folder, name in SOURCES:
        directory = root / folder
        data = json.loads((directory / f"{name}.json").read_text(encoding="utf-8"))
        mapping = {}
        for item in json.loads((directory / "media_manifest.json").read_text(encoding="utf-8")):
            local = (directory / item["local"]).resolve()
            if not local.is_relative_to(directory.resolve()) or not local.is_file():
                raise ValueError(f"Missing or invalid media: {local}")
            url = f"/media/{name}/{local.name}"
            mapping[item["src"]] = url
            media[url] = local

        def rewrite(value):
            if isinstance(value, list):
                return [rewrite(v) for v in value]
            if isinstance(value, dict):
                return {k: (mapping.get(v, "") if k == "src" and isinstance(v, str) else rewrite(v)) for k, v in value.items()}
            return value

        data = rewrite(data)
        subjects.append({**data["subject"], "questions": data["questions"], "essays": data["essays"],
                         "supportingMaterial": data.get("supportingMaterial", []), "sourceUrl": data["sourceUrl"]})
    return {"subjects": subjects}, media


def validate_state(state, catalog):
    if not isinstance(state, dict) or state.get("version") != 1:
        raise ValueError("Tệp tiến độ không đúng định dạng hoặc phiên bản.")
    questions = {s["id"]: {q["id"]: q for q in s["questions"]} for s in catalog["subjects"]}
    known = {f'{s["id"]}:{q["id"]}' for s in catalog["subjects"] for q in s["questions"] + s["essays"]}
    if not isinstance(state.get("sessions"), list) or len(state["sessions"]) > 10000:
        raise ValueError("Danh sách phiên học không hợp lệ.")
    seen = set()
    def timestamp(value):
        if not isinstance(value, str):
            raise ValueError("Thời gian không hợp lệ.")
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError("Thời gian cần có múi giờ.")

    for session in state["sessions"]:
        if not isinstance(session, dict):
            raise ValueError("Phiên học không hợp lệ.")
        sid, subject = session.get("id"), session.get("subject")
        ids = session.get("ids")
        if not isinstance(sid, str) or sid in seen or subject not in questions:
            raise ValueError("Mã phiên học hoặc môn học không hợp lệ.")
        seen.add(sid)
        if session.get("mode") not in ("practice", "exam", "wrong", "unseen", "bookmarked"):
            raise ValueError("Chế độ học không hợp lệ.")
        if not isinstance(ids, list) or not ids or len(ids) != len(set(ids)) or any(q not in questions[subject] for q in ids):
            raise ValueError("Danh sách câu hỏi không hợp lệ.")
        if type(session.get("cursor")) is not int or not 0 <= session["cursor"] < len(ids):
            raise ValueError("Vị trí câu hỏi không hợp lệ.")
        if not isinstance(session.get("startedAt"), str) or not isinstance(session.get("title"), str):
            raise ValueError("Thông tin phiên học không hợp lệ.")
        timestamp(session["startedAt"])
        for field in ("drafts", "results"):
            if not isinstance(session.get(field), dict):
                raise ValueError("Câu trả lời không hợp lệ.")
            for qid, value in session[field].items():
                if qid not in ids:
                    raise ValueError("Câu trả lời không thuộc phiên học.")
                answer = value if field == "drafts" else value.get("selected") if isinstance(value, dict) else None
                allowed = {o["id"] for o in questions[subject][qid]["options"]}
                if not isinstance(answer, list) or len(answer) != len(set(answer)) or any(a not in allowed for a in answer):
                    raise ValueError("Phương án trả lời không hợp lệ.")
                if field == "results" and (value.get("correct") is not None and type(value.get("correct")) is not bool):
                    raise ValueError("Kết quả không hợp lệ.")
                if field == "results":
                    timestamp(value.get("at"))
        for field in ("finishedAt", "deadline"):
            if session.get(field) is not None:
                timestamp(session[field])
    for field in ("bookmarks", "essayDone"):
        if not isinstance(state.get(field), list) or any(not isinstance(k, str) or k not in known for k in state[field]):
            raise ValueError("Dấu trang không hợp lệ.")
    if not isinstance(state.get("notes"), dict) or any(k not in known or not isinstance(v, str) or len(v) > 100000 for k, v in state["notes"].items()):
        raise ValueError("Ghi chú không hợp lệ.")
    if type(state.get("goal")) is not int or not 1 <= state["goal"] <= 500:
        raise ValueError("Mục tiêu phải từ 1 đến 500 câu.")


class Store:
    def __init__(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.lock = threading.Lock()
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS progress (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)")
            db.execute("INSERT OR IGNORE INTO progress VALUES (1,0,?)", (json.dumps(empty_state()),))

    def read(self):
        with closing(sqlite3.connect(self.path)) as db:
            revision, data = db.execute("SELECT revision,data FROM progress WHERE id=1").fetchone()
            return {"revision": revision, "state": json.loads(data)}

    def write(self, expected, state):
        with self.lock, closing(sqlite3.connect(self.path)) as db, db:
            updated = db.execute("UPDATE progress SET revision=revision+1,data=? WHERE id=1 AND revision=?",
                                 (json.dumps(state, ensure_ascii=False), expected))
            if updated.rowcount != 1:
                return None
            return expected + 1


def migrate_progress(store, catalog):
    """Keep a full backup before migrating an existing three-subject database."""
    record = store.read()
    active = without_intro_ml(record["state"])
    if active == record["state"]:
        return None
    validate_state(active, catalog)
    backup = store.path.with_name(f'{store.path.stem}.before-two-subjects-r{record["revision"]}.json')
    # Reuse a matching backup if an earlier launch stopped before saving.
    if backup.exists():
        if json.loads(backup.read_text(encoding="utf-8")) != record["state"]:
            raise RuntimeError(f"A different progress backup already exists: {backup}")
    else:
        with backup.open("x", encoding="utf-8") as file:
            json.dump(record["state"], file, ensure_ascii=False, indent=2)
    if store.write(record["revision"], active) is None:
        raise RuntimeError("Progress changed during migration. Restart the server.")
    return backup


def make_handler(catalog, media, store):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            if args and str(args[1] if len(args) > 1 else "") not in ("200", "304"):
                super().log_message(format, *args)

        def send(self, status, payload, kind="application/json; charset=utf-8", attachment=False):
            if not isinstance(payload, bytes):
                payload = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
            if attachment:
                self.send_header("Content-Disposition", 'attachment; filename="on-tap-backup.json"')
            self.end_headers()
            self.wfile.write(payload)

        def allowed_host(self):
            return self.headers.get("Host") in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}")

        def do_GET(self):
            if not self.allowed_host():
                return self.send(403, {"error": "Local access only"})
            path = unquote(urlsplit(self.path).path)
            if path == "/api/catalog":
                return self.send(200, catalog)
            if path == "/api/state":
                return self.send(200, store.read())
            if path == "/api/backup":
                return self.send(200, store.read()["state"], attachment=True)
            files = {"/": APP / "index.html", "/app.js": APP / "app.js", "/core.js": APP / "core.js", "/style.css": APP / "style.css"}
            file = media.get(path) or files.get(path)
            if file and file.is_file():
                kind = "text/javascript" if file.suffix == ".js" else mimetypes.guess_type(str(file))[0] or "application/octet-stream"
                return self.send(200, file.read_bytes(), kind + ("; charset=utf-8" if kind.startswith("text/") else ""))
            return self.send(404, {"error": "Không tìm thấy."})

        def do_POST(self):
            origin = self.headers.get("Origin")
            if not self.allowed_host() or (origin and origin != f'http://{self.headers.get("Host")}'):
                return self.send(403, {"error": "Yêu cầu không đến từ web local."})
            if urlsplit(self.path).path != "/api/state":
                return self.send(404, {"error": "Không tìm thấy."})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 30_000_000:
                    raise ValueError("Dữ liệu quá lớn hoặc trống.")
                body = json.loads(self.rfile.read(size))
                incoming = body.get("state")
                active = without_intro_ml(incoming)
                validate_state(active, catalog)
                revision = body.get("revision")
                if type(revision) is not int:
                    raise ValueError("Thiếu phiên bản tiến độ.")
                revision = store.write(revision, active)
                if revision is None:
                    return self.send(409, {"error": "Tiến độ đã thay đổi ở tab khác. Hãy xuất bản sao hiện tại rồi tải lại trang."})
                response = {"revision": revision}
                if active != incoming:
                    response["state"] = active
                return self.send(200, response)
            except (ValueError, TypeError, KeyError, AttributeError) as exc:
                return self.send(400, {"error": str(exc)})

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", type=Path, default=APP / "data" / "progress.sqlite3")
    parser.add_argument("--open-browser", action="store_true", help="Open the local app in your default browser")
    args = parser.parse_args()
    catalog, media = load_catalog(APP.parent)
    store = Store(args.db)
    backup = migrate_progress(store, catalog)
    if backup:
        print(f"Previous progress backup: {backup}", flush=True)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(catalog, media, store))
    except OSError as exc:
        raise SystemExit(f"Cannot start port {args.port}: {exc}. Try --port 8766.")
    print(f"Local: http://127.0.0.1:{server.server_port}", flush=True)
    print(f"Progress: {store.path}", flush=True)
    if args.open_browser:
        threading.Timer(0.5, lambda: webbrowser.open(f"http://127.0.0.1:{server.server_port}")).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
