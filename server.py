import functools
import http.server
import os
import socket
import socketserver
import ssl
import subprocess
import sys

PORT = int(os.environ.get("PORT", "8000"))
WEB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
CERT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".certs")


class LiFiHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """HTTP handler with explicit modern MIME types and dev-friendly caching."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/x-icon",
        ".woff2": "font/woff2",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache, must-revalidate")
        super().end_headers()


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def try_enable_https(httpd: socketserver.TCPServer) -> bool:
    """Wrap server socket in TLS if cert.pem/key.pem exist or can be generated via openssl."""
    cert_file = os.path.join(CERT_DIR, "cert.pem")
    key_file = os.path.join(CERT_DIR, "key.pem")
    if not (os.path.exists(cert_file) and os.path.exists(key_file)):
        os.makedirs(CERT_DIR, exist_ok=True)
        try:
            subprocess.run(
                [
                    "openssl",
                    "req",
                    "-x509",
                    "-newkey",
                    "rsa:2048",
                    "-keyout",
                    key_file,
                    "-out",
                    cert_file,
                    "-days",
                    "365",
                    "-nodes",
                    "-subj",
                    "/CN=lifi-app.local",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception:
            return False

    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=cert_file, keyfile=key_file)
    httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    return True


def main() -> None:
    use_https = "--https" in sys.argv
    handler = functools.partial(LiFiHTTPRequestHandler, directory=WEB_DIR)
    socketserver.TCPServer.allow_reuse_address = True

    with socketserver.TCPServer(("0.0.0.0", PORT), handler) as httpd:
        is_tls = try_enable_https(httpd) if use_https else False
        scheme = "https" if is_tls else "http"
        lan_ip = get_lan_ip()

        print("=" * 58)
        print("  Li-Fi Photonics Command Center - Local Server")
        print("=" * 58)
        print(f"  Local URL : {scheme}://localhost:{PORT}")
        print(f"  LAN URL   : {scheme}://{lan_ip}:{PORT}")
        if not is_tls:
            print("\n  Tip for Android Chrome Rear Camera Torch:")
            print("  Chrome requires localhost or HTTPS for camera torch.")
            print("  Option A (USB): Run `adb reverse tcp:8000 tcp:8000` and open")
            print(f"                  http://localhost:{PORT} on your phone.")
            print("  Option B (WiFi): Screen Flash works immediately on LAN HTTP,")
            print("                   or run `python server.py --https` with OpenSSL.")
        print("\n  Press Ctrl+C to stop.")
        print("=" * 58)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    main()
