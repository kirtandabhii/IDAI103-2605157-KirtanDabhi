"""Tests the github.io version: the same rules, with the page fetching each Gemini answer."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "frontend" / "web"), str(ROOT / "scripts")]
import build_web  # noqa: E402
from browser import work  # noqa: E402
from moments import SAMPLE  # noqa: E402

PLAYER = dict(sport="Football", position="Midfielder", age=18)
MATCH = dict(id="1", type="match", position="Midfielder", age=18, notes="They press high and tire late")


def run(request, *answers):
    return json.loads(work(json.dumps(request), json.dumps(answers)))


def test_a_match_asks_the_page_for_gemini_then_finishes():
    needs = run(MATCH)["needs"]
    assert "They press high" in needs["prompt"] and needs["schema"] and needs["system"] and "key" not in needs
    good = dict(text=json.dumps(SAMPLE), reason="STOP")
    assert run(MATCH, good)["reply"]["ok"]
    assert "needs" in run(MATCH, dict(text='{"moments": []}', reason="STOP"))  # a match that cannot be staged is asked for again


def test_safety_rules_run_before_gemini_is_asked():
    request = dict(id="1", type="plan", feature="workout", profile={**PLAYER, "injuries": "concussion"})
    assert not run(request)["reply"]["ok"]


def test_problems_are_explained():
    request = dict(id="1", type="plan", feature="workout", profile=PLAYER)
    for answer, words in ((dict(code=429), "limit"), (dict(code=400), "API key"), (dict(offline=True), "internet"), (dict(empty=True), "did not answer"),
                          (dict(text="half", reason="MAX_TOKENS"), "cut off")):
        assert words in run(request, answer)["reply"]["reasons"][0]


def test_the_build_would_notice_a_key():
    assert build_web.KEY.search('key = "AIza' + "a" * 35 + '"') and not build_web.KEY.search("AAAIza" + "a" * 60)
