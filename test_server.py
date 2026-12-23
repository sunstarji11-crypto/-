"""Run with python -m unittest -v. All network tests use a temporary loopback port."""

import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from itertools import product
from pathlib import Path
from unittest.mock import patch

import rules
import server


class GameTests(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.game = server.Game(lambda: self.now)

    def command(self, verb, rev):
        return self.game.command(verb, self.game.instance, rev)

    def test_draw_once_and_ignore_stop_timing(self):
        with patch.object(rules, "draw", return_value=(0, 7, 0)) as draw:
            self.assertTrue(self.command("start", 0))
            self.assertEqual(self.game.target, (0, 7, 0))
            self.assertIsNone(self.game.snapshot()["target"])
            self.assertFalse(self.command("start", 1))
            self.now = 935
            self.assertTrue(self.command("stop", 1))
            self.assertFalse(self.command("start", 2))
            self.assertIsNone(self.game.snapshot()["result"])
            self.now += max(self.game.times)
            result = self.game.snapshot()
            self.assertEqual(result["target"], (0, 7, 0))
            self.assertEqual(result["phase"], "result")
            self.assertFalse(result["result"]["celebrate"])
            self.assertFalse(self.command("start", 0))
            draw.assert_called_once()
            self.assertTrue(self.command("start", 3))
            self.assertEqual(self.game.snapshot()["initial"], (0, 7, 0))

    def test_concurrent_and_stale_commands(self):
        self.assertFalse(self.command("stop", 0))
        self.assertFalse(self.game.command("start", "old-instance", 0))
        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(lambda _: self.command("start", 0), range(30))), 1)
            self.assertEqual(sum(pool.map(lambda _: self.command("stop", 1), range(30))), 1)
        self.assertEqual(self.game.snapshot()["round"], 1)

    def test_invalid_draw_keeps_previous_state(self):
        with patch.object(rules, "draw", return_value=(11, 2, 3)):
            with self.assertRaises(ValueError):
                self.command("start", 0)
        self.assertEqual(self.game.snapshot()["phase"], "ready")

    def test_default_rules(self):
        counts = {}
        for digits in product(range(10), repeat=3):
            message, _ = rules.judge(digits)
            counts[message] = counts.get(message, 0) + 1
        self.assertEqual(counts, {"잭팟!!!": 1, "심바오.": 1, "Chaos, Chaos!": 1,
                                  "트리플!": 7, "진짜 아쉽다! 다음 기회에": 270, "아쉽다! 다음 기회에": 720})

    def test_all_outcomes(self):
        counts = [0, 0, 0, 0]
        for raw in product(range(10), repeat=3):
            for i in range(10):
                digits = rules.apply_chance(raw, (i + 0.5) / 10)
                counts[0 if digits == (7, 7, 7) else len(set(digits))] += 1
        self.assertEqual(counts, [163, 1287, 1350, 7200])

    def test_conversion_boundaries_and_no_second_draw(self):
        self.assertEqual(rules.apply_chance((1, 2, 1), 0.1), (1, 1, 1))
        self.assertEqual(rules.apply_chance((1, 2, 1), 0.5), (1, 1, 1))
        self.assertEqual(rules.apply_chance((1, 2, 1), 0.51), (1, 2, 1))
        self.assertEqual(rules.apply_chance((8, 8, 8), 0.2), (7, 7, 7))
        self.assertEqual(rules.apply_chance((8, 8, 8), 0.21), (8, 8, 8))
        with patch.dict(rules.SETTINGS, {"triple_to_777": 0, "double_to_triple": 1}):
            self.assertEqual(rules.apply_chance((8, 8, 8), 0), (8, 8, 8))
            self.assertEqual(rules.apply_chance((1, 0, 0), 0.99), (0, 0, 0))

    def test_custom_image_overrides_svg(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for n in range(10):
                (root / f"{n}.svg").touch()
            image = root / "7.PNG"
            image.touch()
            self.assertEqual(server.find_images(root)["/digit/7"], (image, "image/png"))


class LiveServerTests(unittest.TestCase):
    def setUp(self):
        self.server = server.make_server("127.0.0.1", 0)
        thread = threading.Thread(target=self.server.serve_forever, args=(0.03,), daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, path, method="GET", headers=None):
        conn = HTTPConnection(*self.server.server_address, timeout=7)
        self.addCleanup(conn.close)
        conn.request(method, path, headers=headers or {})
        response = conn.getresponse()
        self.addCleanup(response.close)
        return response

    def read_until(self, stream, phase, screens=False):
        for _ in range(20):
            line = stream.readline()
            self.assertTrue(line, "event stream closed")
            if line.startswith(b"data: "):
                state = json.loads(line[6:])
                if state["phase"] == phase and (not screens or all(state["screens"])):
                    return state
        self.fail("no matching state")

    def test_static_files(self):
        for path, (file, mime) in self.server.files.items():
            with self.subTest(url=path):
                response = self.request(path)
                self.assertEqual(response.status, 200)
                self.assertEqual(response.getheader("Content-Type"), mime)
                self.assertEqual(response.read(), file.read_bytes())
        self.assertEqual(self.request("/rules.py").status, 404)
        self.assertEqual(self.request("/start", "POST", {"Origin": "http://example.org"}).status, 403)

    @patch.object(rules.random, "random", return_value=0.1)
    @patch.object(rules, "randrange", side_effect=[7, 0, 7])
    def test_four_clients_and_reconnect(self, digit, chance):
        streams = [self.request(f"/events/{i}") for i in range(4)]
        state = self.read_until(streams[0], "ready", screens=True)
        self.assertEqual(state["screens"], [1, 1, 1])
        headers = {"X-Game": state["instance"], "X-Revision": "0"}
        self.assertEqual(self.request("/start", "POST", headers).status, 204)
        for s in streams:
            self.assertIsNone(self.read_until(s, "spinning")["target"])
        headers["X-Revision"] = "1"
        self.assertEqual(self.request("/stop", "POST", headers).status, 204)
        self.assertEqual(self.request("/stop", "POST", headers).status, 409)
        streams[2].close()
        streams[2] = self.request("/events/2")
        for s in streams:
            stop = self.read_until(s, "stopping")
            self.assertEqual(stop["target"], [7, 7, 7])
            self.assertEqual(stop["round"], 1)
        for s in streams:
            final = self.read_until(s, "result")
            self.assertGreaterEqual(final["elapsed"] - final["brake"] + 1e-7, max(final["times"]))
            self.assertEqual(final["target"], [7, 7, 7])
            self.assertEqual(final["result"], {"label": "잭팟!!!", "celebrate": True})
        chance.assert_called_once()
        self.assertEqual(digit.call_count, 3)


if __name__ == "__main__":
    unittest.main()
