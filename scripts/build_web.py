"""Build the github.io version into _site. Run `npm run build` first.

  python scripts/build_web.py

It copies the screens, CoachBot's Python rules and the ready matches. It never reads the Gemini key, and it stops if one is found in the files.
"""
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from service import catalogue  # noqa: E402

SITE, WEB = ROOT / "_site", ROOT / "frontend" / "web"
RULES = ["service.py", "match_engine.py", "moments.py", "prompts.py", "safety.py", "replies.py", "ready_matches.json", "ready_drills.json"]
KEY = re.compile(r"(?<![\w+/=-])(?:AIza[\w-]{35}|AQ\.[\w-]{30,})(?![\w+/=-])")  # on its own, not inside a picture's data


def build():
    files = {name: (ROOT / "static" / name).read_text(encoding="utf-8") for name in ("app.js", "app.css", "THIRD_PARTY.txt")}
    files["catalogue.json"] = json.dumps(catalogue(), ensure_ascii=False)
    rules = {name: (ROOT / name).read_text(encoding="utf-8") for name in RULES}
    files["python.json"] = json.dumps({**rules, "browser.py": (WEB / "browser.py").read_text(encoding="utf-8")}, ensure_ascii=False)
    files.update({name: (WEB / name).read_text(encoding="utf-8") for name in ("index.html", "main.js", "worker.js", "gemini.js")})
    version = hashlib.sha256("".join(files.values()).encode()).hexdigest()[:10]
    shutil.rmtree(SITE, ignore_errors=True)
    SITE.mkdir()
    (SITE / ".nojekyll").touch()  # tells GitHub to serve the files as they are
    for name, text in files.items():
        if KEY.search(text):
            sys.exit(f"Stopped: {name} contains something that looks like an API key.")
        (SITE / name).write_text(text.replace("?v=VERSION", f"?v={version}"), encoding="utf-8")
    return version


if __name__ == "__main__":
    print("Built _site, version", build())
