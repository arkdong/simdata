"""Serves a world's stand-in as if it were the Messages API."""

import importlib.util
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import messages


def serve(world: Path) -> str:
    """Serves WORLD's standin.py on this server for as long as the program runs, and answers its URL."""
    spec = importlib.util.spec_from_file_location("standin", world / "standin.py")
    standin = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(standin)

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            request = json.loads(self.rfile.read(int(self.headers["content-length"])))
            said = messages.answer(json.dumps(standin.answer(request)), "stand-in")
            self.send_response(said["status"])
            self.send_header("content-type", said["content_type"])
            self.end_headers()
            self.wfile.write(said["body"].encode())

        def log_message(self, *_: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}"
