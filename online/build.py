"""Bundle the shared web UI and the default Python settings into one Worker module."""

import base64
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import rules
from server import STATIC, find_images

dist = ROOT / "dist"
(dist / "server").mkdir(parents=True, exist_ok=True)
manifest = ROOT / ".openai" / "hosting.json"
if manifest.exists():
    (dist / ".openai").mkdir(exist_ok=True)
    shutil.copyfile(manifest, dist / ".openai" / "hosting.json")
assets = {}
files = {url: (ROOT / "web" / file, mime) for url, (file, mime) in STATIC.items()}
files.update(find_images(ROOT / "web" / "images"))
files["/cloud.js"] = (ROOT / "online" / "cloud.js", "text/javascript")
for route, (path, mime) in files.items():
    if route in ("/2", "/3"):
        continue
    raw = path.read_bytes()
    if mime.startswith("text/html"):
        raw = raw.replace(b'<script defer src="/game.js">',
                          b'<script defer src="/cloud.js"></script>\n  <script defer src="/game.js">')
    assets[route] = [mime, base64.b64encode(raw).decode("ascii")]

worker = (ROOT / "online" / "worker.js").read_text(encoding="utf-8")
source = "const ASSETS = " + json.dumps(assets) + ";\n"
source += "const DEFAULTS = " + json.dumps(rules.SETTINGS) + ";\n"
(dist / "server" / "index.js").write_text(source + worker, encoding="utf-8")
