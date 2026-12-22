"""네 대의 노트북으로 쓰는 축제 슬롯머신. Python 3.10 이상, 외부 패키지 없음."""

import argparse
import json
import math
import socket
import threading
import time
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import rules

WEB = Path(__file__).resolve().parent / "web"
IMAGE_TYPES = {
    "png": "image/png", "webp": "image/webp", "jpg": "image/jpeg",
    "jpeg": "image/jpeg", "gif": "image/gif", "svg": "image/svg+xml",
}
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    **{f"/{i}": ("screen.html", "text/html; charset=utf-8") for i in (1, 2, 3)},
    "/style.css": ("style.css", "text/css"),
    "/game.js": ("game.js", "text/javascript"),
    "/logo.svg": ("logo.svg", "image/svg+xml"),
    **{f"/{name}.svg": (f"{name}.svg", "image/svg+xml") for name in ("keys", "cabinet", "lever")},
    "/carnival.webp": ("carnival.webp", "image/webp"),
}


def find_images(directory):
    """같은 숫자에 파일이 여러 개면 사용자 이미지가 기본 SVG보다 우선합니다."""
    files = {p.name.lower(): p for p in directory.iterdir() if p.is_file()}
    images = {}
    for digit in range(10):
        for ext, mime in IMAGE_TYPES.items():
            path = files.get(f"{digit}.{ext}")
            if path:
                images[f"/digit/{digit}"] = (path, mime)
                break
        else:
            raise FileNotFoundError(f"{directory} 폴더에 숫자 {digit} 이미지가 없습니다.")
    return images


class Game:
    """상태 변경과 접속 수는 하나의 잠금으로 보호합니다. 시간은 서버 기준입니다."""

    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.changed = threading.Condition()
        self.screens = [0, 0, 0]
        self.instance = uuid.uuid4().hex
        self.revision = 0
        self.round = 0
        self.phase = "ready"
        self.initial = self.target = (1, 2, 3)
        self.started = self.stopped = None
        self.result = None
        self.times = tuple(rules.STOP_SECONDS)
        if len(self.times) != 3 or not all(math.isfinite(t) and t >= 1 for t in self.times):
            raise ValueError("STOP_SECONDS에 각 화면의 정지 시간(1초 이상) 세 개를 입력하세요.")

    def _update(self, now):
        if self.phase == "stopping" and now >= self.stopped + max(self.times):
            self.phase = "result"
            self.revision += 1
            self.changed.notify_all()

    def command(self, action, instance, revision):
        with self.changed:
            now = self.clock()
            self._update(now)
            # 느린 요청, 중복 클릭, 다른 조작 화면에서 뒤늦게 온 명령은 무시합니다.
            if instance != self.instance or revision != self.revision:
                return False
            if action == "start" and self.phase in ("ready", "result"):
                digits = tuple(rules.draw())
                if len(digits) != 3 or any(type(n) is not int or not 0 <= n <= 9 for n in digits):
                    raise ValueError("draw()는 0~9 정수 세 개를 반환해야 합니다.")
                label, celebrate = rules.judge(digits)
                if not isinstance(label, str) or not isinstance(celebrate, bool):
                    raise ValueError("judge()는 (문자열, True 또는 False)를 반환해야 합니다.")
                self.initial, self.target = self.target, digits
                self.result = {"label": label, "celebrate": celebrate}
                self.started, self.stopped = now, None
                self.round += 1
                self.phase = "spinning"
            elif action == "stop" and self.phase == "spinning":
                self.stopped = now
                self.phase = "stopping"
            else:
                return False
            self.revision += 1
            self.changed.notify_all()
            return True

    def presence(self, screen, delta):
        if screen:
            with self.changed:
                self.screens[screen - 1] += delta
                self.changed.notify_all()

    def snapshot(self, previous=None):
        """변경 즉시 전송하고, 변화가 없을 때도 주기적으로 연결을 확인합니다."""
        with self.changed:
            now = self.clock()
            self._update(now)
            if previous == (self.revision, tuple(self.screens)):
                timeout = 1.5
                if self.phase == "stopping":
                    timeout = min(timeout, self.stopped + max(self.times) - now)
                self.changed.wait(timeout)
                now = self.clock()
                self._update(now)
            return {
                "instance": self.instance, "revision": self.revision,
                "round": self.round, "phase": self.phase,
                "screens": tuple(self.screens),
                "initial": self.initial, "times": self.times,
                "elapsed": now - self.started if self.started is not None else 0,
                "brake": self.stopped - self.started if self.stopped is not None else None,
                "target": self.target if self.stopped is not None else None,
                "result": self.result if self.phase == "result" else None,
            }


class FestivalServer(ThreadingHTTPServer):
    # Several laptops may each load multiple images at once.
    request_queue_size = 48


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    timeout = 12

    def log_message(self, *args):
        pass

    def headers_for(self, status, mime, size=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        if self.close_connection:
            self.send_header("Connection", "close")
        if size is not None:
            self.send_header("Content-Length", str(size))
        self.end_headers()

    def send_bytes(self, status, data=b"", mime="text/plain; charset=utf-8"):
        self.headers_for(status, mime, len(data))
        if data:
            self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        try:
            if path in ("/events/0", "/events/1", "/events/2", "/events/3"):
                self.stream(int(path[-1]))
            elif path in self.server.files:
                file, mime = self.server.files[path]
                self.send_bytes(200, file.read_bytes(), mime)
            else:
                self.send_bytes(404)
        except FileNotFoundError:
            self.send_bytes(404)
        except (ConnectionError, TimeoutError):
            self.close_connection = True

    def stream(self, screen):
        game = self.server.game
        self.headers_for(200, "text/event-stream; charset=utf-8")
        self.wfile.write(b"retry: 700\n\n")
        game.presence(screen, 1)
        previous = None
        try:
            while True:
                state = game.snapshot(previous)
                previous = (state["revision"], state["screens"])
                data = json.dumps(state, ensure_ascii=False)
                self.wfile.write(f"data: {data}\n\n".encode("utf-8"))
        finally:
            game.presence(screen, -1)

    def do_POST(self):
        # 전용 헤더를 요구하고 다른 사이트의 브라우저 요청을 허용하지 않습니다.
        self.close_connection = True
        origin = self.headers.get("Origin")
        if origin and origin != "http://" + self.headers.get("Host", ""):
            return self.send_bytes(403)
        if self.path not in ("/start", "/stop"):
            return self.send_bytes(404)
        if self.server.local_control and self.client_address[0] != "127.0.0.1":
            return self.send_bytes(403)
        instance = self.headers.get("X-Game")
        try:
            revision = int(self.headers.get("X-Revision", ""))
        except ValueError:
            return self.send_bytes(400)
        try:
            accepted = self.server.game.command(self.path[1:], instance, revision)
        except Exception:
            import traceback
            traceback.print_exc()
            return self.send_bytes(500)
        self.send_bytes(204 if accepted else 409)


def make_server(host, port, local_control=False):
    files = {url: (WEB / path, mime) for url, (path, mime) in STATIC.items()}
    files.update(find_images(WEB / "images"))
    game = Game()
    server = FestivalServer((host, port), Handler)
    server.game, server.files, server.local_control = game, files, local_control
    return server


def addresses():
    """공유기와 연결된 컴퓨터의 IPv4 주소 후보. 인터넷 접속 없이도 실행됩니다."""
    result = set()
    try:
        result.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            # UDP 경로만 조회하고 데이터를 보내지 않습니다.
            sock.connect(("192.0.2.1", 1))
            result.add(sock.getsockname()[0])
    except OSError:
        pass
    return sorted(ip for ip in result if not ip.startswith(("127.", "169.254.")))


def main():
    parser = argparse.ArgumentParser(description="학교 축제 슬롯머신")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--open", action="store_true", help="조작 화면 자동 열기")
    parser.add_argument("--local-control", action="store_true", help="서버 PC의 127.0.0.1에서만 조작")
    args = parser.parse_args()
    with make_server("0.0.0.0", args.port, args.local_control) as server:
        port = server.server_port
        home = f"http://127.0.0.1:{port}/"
        print(f"\n  LUCKY SLOT\n  조작 노트북    {home}")
        for ip in addresses():
            print(f"  표시 노트북    http://{ip}:{port}/  (같은 네트워크)")
        print(f"  주소가 없으면 이 PC의 Wi-Fi IPv4 주소와 포트 {port}번을 사용하세요.")
        print("  실행 중 창을 닫지 마세요. 종료는 Ctrl+C입니다.\n", flush=True)
        if args.open:
            webbrowser.open(home)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
