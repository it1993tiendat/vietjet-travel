#!/usr/bin/env python3
"""
Vietjet Travel — Hardened Local Static Server with Direct SQLite File Sync
Uses Python standard library only (no Flask/Django/external packages).
- Serves static website files at http://127.0.0.1:8088
- Blocks directory listings and sensitive/dotfile paths (.git, .env, server.py, supabase/)
- Accepts CSRF-protected POST /api/save-db (same-origin + X-Vietjet-Sync: 1) to safely sync
  SQLite binary directly into db/vietjet.db via SQLite online backup API.
"""

import json
import os
import sqlite3
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT_DIR = Path(__file__).resolve().parent
DB_PATH = ROOT_DIR / "db" / "vietjet.db"
MAX_DB_BYTES = 20 * 1024 * 1024  # 20 MB safety cap
SQLITE_MAGIC = b"SQLite format 3\x00"
WRITE_LOCK = threading.Lock()
BLOCKED_TOP_SEGMENTS = {
    ".git",
    ".github",
    ".env",
    ".vscode",
    "supabase",
    "supabase.txt",
    "__pycache__",
    "server.py",
}
BLOCKED_EXTENSIONS = {
    ".exe", ".dll", ".bat", ".cmd", ".msi", ".scr", ".pif", ".vbs", ".vbe",
    ".ps1", ".hta", ".jar", ".apk", ".sh", ".reg", ".lnk", ".php", ".jsp",
    ".asp", ".aspx", ".key", ".pem", ".p12", ".env",
}


def is_blocked_path(raw_path: str) -> bool:
    decoded = unquote(raw_path).replace("\\", "/")
    parts = [p for p in decoded.split("/") if p]
    if not parts:
        return False
    if parts[0].lower() in BLOCKED_TOP_SEGMENTS:
        return True
    last_lower = parts[-1].lower()
    if last_lower == "supabase.txt" or "secret" in last_lower:
        return True
    if Path(last_lower).suffix in BLOCKED_EXTENSIONS:
        return True
    for part in parts:
        if part.startswith(".") or part == "..":
            return True
    return False


def validate_and_save_db(payload: bytes) -> None:
    if len(payload) < 100 or not payload.startswith(SQLITE_MAGIC):
        raise ValueError("Dữ liệu không đúng định dạng file SQLite 3 hợp lệ.")

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".vietjet_tmp_", suffix=".db", dir=str(DB_PATH.parent))
    tmp_path = Path(tmp_name)

    try:
        with os.fdopen(fd, "wb") as f:
            f.write(payload)
            f.flush()

        with WRITE_LOCK:
            src_uri = f"file:{tmp_path.as_posix()}?mode=ro"
            src_conn = sqlite3.connect(src_uri, uri=True)
            try:
                check = src_conn.execute("PRAGMA quick_check").fetchone()
                if not check or check[0] != "ok":
                    raise ValueError("File SQLite bị lỗi toàn vẹn dữ liệu.")
                tbl_cnt = src_conn.execute(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' "
                    "AND name IN ('airlines','flights','tours','cart_items','bookings','booking_items')"
                ).fetchone()[0]
                if tbl_cnt < 6:
                    raise ValueError("File SQLite thiếu bảng bắt buộc của dự án Vietjet.")

                # Use SQLite online backup API so Windows never fails with WinError 5/32
                # even while DB Browser for SQLite / SQLiteStudio has db/vietjet.db open.
                dst_conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
                try:
                    src_conn.backup(dst_conn)
                    dst_conn.commit()
                finally:
                    dst_conn.close()
            finally:
                src_conn.close()
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


class VietjetRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def list_directory(self, path):
        self.send_error(403, "Directory listing is disabled")
        return None

    def end_headers(self):
        path = urlparse(self.path).path
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        if path.startswith("/db/") or path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        super().end_headers()

    def _send_json(self, status_code: int, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _is_trusted_local_origin(self) -> bool:
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return False
        parsed = urlparse(origin)
        if parsed.scheme != "http":
            return False
        return parsed.hostname in ("localhost", "127.0.0.1")

    def do_GET(self):
        path = urlparse(self.path).path
        if is_blocked_path(path):
            self.send_error(403, "Forbidden")
            return
        if path == "/api/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "mode": "local-db-sync",
                    "dbPath": str(DB_PATH),
                    "dbExists": DB_PATH.exists(),
                },
            )
            return
        super().do_GET()

    def do_HEAD(self):
        path = urlparse(self.path).path
        if is_blocked_path(path):
            self.send_error(403, "Forbidden")
            return
        super().do_HEAD()

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/save-db", "/db/vietjet.db"):
            self._send_json(404, {"ok": False, "error": "Endpoint not found"})
            return

        # Strict CSRF protection: require same-host localhost Origin + custom header
        if not self._is_trusted_local_origin() or self.headers.get("X-Vietjet-Sync") != "1":
            self._send_json(403, {"ok": False, "error": "Yêu cầu ghi DB bị từ chối (CSRF check)."})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"ok": False, "error": "Invalid Content-Length"})
            return

        if length <= 0 or length > MAX_DB_BYTES:
            self._send_json(413, {"ok": False, "error": "Kích thước file DB không hợp lệ."})
            return

        payload = self.rfile.read(length)
        try:
            validate_and_save_db(payload)
            self._send_json(
                200,
                {
                    "ok": True,
                    "bytes": len(payload),
                    "dbPath": str(DB_PATH),
                },
            )
        except sqlite3.OperationalError as exc:
            self._send_json(
                423,
                {
                    "ok": False,
                    "error": f"File db/vietjet.db đang bị khóa ghi (hãy bấm Write Changes trong phần mềm SQLite nếu bạn đang sửa dở): {exc}",
                },
            )
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8088
    server = ThreadingHTTPServer(("127.0.0.1", port), VietjetRequestHandler)
    print(f"Vietjet Local Server đang chạy tại http://localhost:{port}")
    print(f"Tự động đồng bộ ghi trực tiếp SQLite (online backup): {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
