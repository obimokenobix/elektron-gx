"""Nachbau der Razer-Chroma-REST-Schnittstelle (localhost:54235) für Tests ohne echte Hardware.
Schreibt jede Anfrage in die Logdatei (1. Argument)."""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = open(sys.argv[1], 'a', buffering=1)

class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def reply(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(n).decode() if n else ''

    def do_GET(self):
        self.reply({'core': '4.0.0', 'device': '4.0.0', 'version': '4.0.0'})

    def do_POST(self):
        b = self.body()
        LOG.write(f'POST {self.path} {b[:120]}\n')
        self.reply({'sessionid': 4711, 'uri': 'http://localhost:54235/s4711/chromasdk'})

    def do_PUT(self):
        b = self.body()
        LOG.write(f'PUT {self.path} {b[:90]}\n')
        self.reply({'tick': 1} if self.path.endswith('heartbeat') else {'result': 0})

    def do_DELETE(self):
        LOG.write(f'DELETE {self.path}\n')
        self.reply({'result': 0})

    def log_message(self, *a):
        pass

ThreadingHTTPServer(('127.0.0.1', 54235), H).serve_forever()
