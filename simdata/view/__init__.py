"""Shows families in a browser: the one that grows now, and those that are done.

It only reads what `simdata grow` writes, so it can be started, stopped and forgotten at any time.
The pages need nothing from it but the files: any web server will do that has the same ones.
"""

from __future__ import annotations

import argparse
import json
import time
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

PAGES = {
    path.name: path
    for path in Path(__file__).parent.iterdir()
    if path.suffix in (".html", ".js", ".css")
}
# All that a page may read of a family.
FILES = ["events.jsonl", "manifest.json", "report.json", "feed.jsonl", "truth.jsonl", "families.json"]
KINDS = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jsonl": "application/jsonl"}
# What a model says ends up on these pages, as text. Should that ever fail, it still cannot do anything.
POLICY = "default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com"


def families(directory: Path) -> list[dict]:
    """What there is to look at, the newest first, and for how many seconds nothing was written to it."""
    found = []
    for here in [directory, *directory.glob("*")]:
        files = [here / name for name in ("events.jsonl", "manifest.json") if (here / name).is_file()]
        if files:
            path = "" if here == directory else here.name
            changed = max(file.stat().st_mtime for file in files)
            found.append({"path": path, "silent": time.time() - changed, "has": [file.name for file in files]})
    return sorted(found, key=lambda family: family["silent"])


class Answer(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, directory: Path, *how: object):
        self.directory = directory.resolve()
        super().__init__(*how)

    def do_GET(self) -> None:
        path = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
        # A directory where nothing grows can say itself what there is, and what comes first.
        if path == "families.json" and not (self.directory / path).is_file():
            return self.give(200, ".json", json.dumps(families(self.directory)).encode())
        file = PAGES.get(path) or self.directory / path
        if path not in PAGES and (file.name not in FILES or not file.resolve().is_relative_to(self.directory)) or not file.is_file():
            return self.give(404, ".html", b"There is nothing here.")
        with file.open("rb") as content:
            # A page that watches a file grow asks for what it does not have yet: "bytes=1234-".
            start = self.headers.get("range", "").removeprefix("bytes=").removesuffix("-")
            if not start.isdigit():
                return self.give(200, file.suffix, content.read())
            content.seek(int(start))
            rest = content.read()
        there = f"bytes {start}-{int(start) + len(rest) - 1}/{int(start) + len(rest)}"
        self.give(206 if rest else 416, file.suffix, rest, there)

    def give(self, status: int, kind: str, content: bytes, there: str | None = None) -> None:
        self.send_response(status)
        self.send_header("content-type", KINDS[kind] + "; charset=utf-8")
        self.send_header("content-length", str(len(content)))
        self.send_header("content-security-policy", POLICY)
        self.send_header("cache-control", "no-cache")
        if there:
            self.send_header("content-range", there)
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *_: object) -> None:
        pass


def options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("directory", type=Path, nargs="?", default=Path("runs"), help="where the families are")
    parser.add_argument("--host", default="127.0.0.1", help="from where the pages can be opened")
    parser.add_argument("--port", type=int, default=8321)


def serve(directory: Path, host: str, port: int) -> None:
    with ThreadingHTTPServer((host, port), partial(Answer, directory)) as server:
        print(f"Open http://{host}:{server.server_port} to watch what is in {directory}.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
