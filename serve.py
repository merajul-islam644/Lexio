"""Dev server for Lexio. Same as `python -m http.server`, but sends
Cache-Control: no-store so edited JS/CSS is never served stale during
development. Usage: python serve.py [port]"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("127.0.0.1", port), NoCacheHandler)
    print(f"Serving Lexio at http://127.0.0.1:{port} (no-cache)")
    server.serve_forever()
