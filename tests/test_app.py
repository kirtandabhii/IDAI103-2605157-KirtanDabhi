"""Tests every request the screens can make, and the page itself, with a fake Gemini. No key or internet is needed."""
import json
from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from gemini_client import Reply
from match_engine import build_match
from moments import MATCH_POSITIONS, SAMPLE, SAMPLE_POSITION
from prompts import FEATURES, SCHEMAS
from service import POSITIONS, catalogue, clean_profile, handle

ROOT = Path(__file__).resolve().parent.parent
PLAYER = dict(sport="Football", position="Midfielder", age=15, goal="Build stamina")
PICKS = [dict(coach="A", guess="A", player="B", seconds=2)] * 5


class FakeGemini:
    def __init__(self, plan=SAMPLE, error=""):
        self.calls, self.plan, self.error = [], plan, error

    def __call__(self, prompt, **settings):
        self.calls.append((prompt, settings))
        if self.error:
            return Reply(error=self.error)
        if settings["output"] == "match":
            return Reply(text="{}", data=self.plan)
        if settings["output"] in SCHEMAS:
            cols = SCHEMAS[settings["output"]]["properties"]["rows"]["items"]["required"]
            rows = [{c: (10 if c in ("minutes", "effort_out_of_10") else f"{c} {n}") for c in cols} for n in range(7)]
            if "snacks" in cols:
                rows[3]["snacks"] = "Edamame beans"
            return Reply(text="{}", data=dict(summary="TEST TABLE", rows=rows, safety_notes=["rest"]))
        return Reply(text="TEST PLAN with peanut")


def match_request(**changes):
    return {**dict(id="1", type="match", position="Midfielder", age=15, notes="They press high and tire late"), **changes}


@pytest.mark.parametrize("feature", FEATURES, ids=lambda f: f.id)
def test_every_tool_makes_a_plan(feature):
    gemini = FakeGemini()
    profile = {**PLAYER, "injuries": "old ankle sprain", "cleared": True}
    answer = handle(dict(id="1", type="plan", feature=feature.id, detail="passing", profile=profile), gemini)
    assert answer["ok"] and answer["id"] == "1" and answer["plan"]["title"] == feature.title
    prompt, settings = gemini.calls[0]
    assert "Midfielder" in prompt and "old ankle sprain" in prompt
    assert (settings["temperature"], settings["top_p"]) == (feature.temperature, feature.top_p)
    json.dumps(answer)  # the browser must be able to read it


def test_creativity_settings_reach_gemini_and_stay_in_range():
    gemini = FakeGemini()
    handle(dict(type="plan", feature="workout", profile=PLAYER, temperature=0.7, top_p=0.55), gemini)
    handle(dict(type="plan", feature="workout", profile=PLAYER, temperature=9, top_p=-4), gemini)
    assert [(s["temperature"], s["top_p"]) for _, s in gemini.calls] == [(0.7, 0.55), (1.0, 0.1)]


def test_red_flags_stop_the_plan_before_gemini():
    gemini = FakeGemini()
    for changes in (dict(profile={**PLAYER, "injuries": "concussion"}), dict(profile=PLAYER, detail="he has chest pain")):
        answer = handle(dict(type="plan", feature="tactics", **changes), gemini)
        assert not answer["ok"] and answer["reasons"]
    assert not gemini.calls


def test_return_to_training_needs_clearance():
    answer = handle(dict(type="plan", feature="recovery", profile={**PLAYER, "injuries": "ankle sprain"}), FakeGemini())
    assert not answer["ok"] and "clearance" in answer["reasons"][0]


def test_allergens_are_flagged():
    gemini = FakeGemini()
    peanut = handle(dict(type="plan", feature="workout", profile={**PLAYER, "allergies": "peanut"}), gemini)["plan"]
    soy = handle(dict(type="plan", feature="nutrition", profile={**PLAYER, "allergies": "soy"}), gemini)["plan"]
    assert peanut["review"] and soy["review"] and soy["allergies_checked"]


def test_age_is_needed():
    assert "age" in handle(dict(type="plan", feature="workout", profile={**PLAYER, "age": None}), FakeGemini())["reasons"][0]
    assert "age" in handle(match_request(age=""), FakeGemini())["reasons"][0]


def test_match_is_built_from_the_opponent_notes():
    gemini = FakeGemini()
    answer = handle(match_request(gap="mf_break"), gemini)
    prompt, settings = gemini.calls[0]
    assert answer["ok"] and len(answer["match"]["scenes"]) == 5
    assert "tire late" in prompt and "mf_break" in prompt and "match director" in settings["system"]
    assert all("ours" in scene for scene in answer["match"]["scenes"])


def test_match_needs_real_notes_and_a_football_position():
    gemini = FakeGemini()
    assert not handle(match_request(notes="good team"), gemini)["ok"]
    assert not handle(match_request(position="Fast bowler"), gemini)["ok"]
    assert not gemini.calls


def test_broken_match_is_asked_for_once_more_then_explained():
    gemini = FakeGemini(plan={"headline": "x", "shape": "4-4-2", "press": "high", "moments": []})
    answer = handle(match_request(), gemini)
    assert len(gemini.calls) == 2 and "incomplete" in answer["reasons"][0]


def test_gemini_errors_reach_the_coach():
    answer = handle(match_request(), FakeGemini(error="Gemini is busy."))
    assert answer["reasons"] == ["Gemini is busy."]


def test_score_and_drill():
    match = json.loads(json.dumps(build_match(SAMPLE, SAMPLE_POSITION)))  # as it comes back from the browser
    result = handle(dict(type="score", match=match, picks=PICKS), None)["result"]
    assert result["same"] == 0 and result["total"] == 5
    gemini = FakeGemini()
    drill = handle(dict(type="drill", match=match, picks=result["rows"], profile=PLAYER), gemini)
    assert drill["ok"] and "The coach chose to" in gemini.calls[0][0]
    blocked = handle(dict(type="drill", match=match, picks=PICKS, profile={**PLAYER, "injuries": "concussion"}), gemini)
    assert not blocked["ok"] and len(gemini.calls) == 1


@pytest.mark.parametrize("request_", [None, 3, {}, dict(type="nonsense"), dict(type="score"), dict(type="score", match={}, picks=[]),
                                      dict(type="plan", feature="x"), dict(type="drill", match=None, picks=None)])
def test_strange_requests_are_refused(request_):
    answer = handle(request_, FakeGemini())
    assert not answer["ok"] and answer["reasons"]


def test_profile_from_the_browser_is_cleaned():
    profile = clean_profile(dict(sport="Chess", position="Queen", age="500", minutes="soon", level="Olympic", goal="x" * 900, cleared=True, hack=1))
    assert profile["sport"] == "Football" and profile["position"] in POSITIONS["Football"] and profile["age"] == 60
    assert profile["minutes"] == 45 and len(profile["goal"]) == 200 and not profile["cleared"] and "hack" not in profile


def test_catalogue_covers_the_brief():
    cat = catalogue()
    assert len(cat["tools"]) >= 10 and len(cat["positions"]) >= 5
    assert all(len(cat["moments"][p]) == 5 for p in MATCH_POSITIONS)
    json.dumps(cat)


def test_page_opens(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert not AppTest.from_file(str(ROOT / "app.py"), default_timeout=30).run().exception
    assert (ROOT / "static" / "app.js").stat().st_size > 500_000


def test_placeholder_key_is_never_used(monkeypatch):
    """Streamlit copies secrets into the environment, so the placeholder can arrive from either place."""
    monkeypatch.setenv("GEMINI_API_KEY", "paste-key-here")
    source = (ROOT / "app.py").read_text()
    start = source.index("def secret(")
    scope = {"st": type("S", (), {"secrets": {"GEMINI_API_KEY": "paste-key-here"}}), "os": __import__("os")}
    exec(source[start:source.index("@st.cache_resource", start)], scope)
    assert scope["secret"]("GEMINI_API_KEY") == ""
    monkeypatch.setenv("GEMINI_API_KEY", "real-looking")
    assert scope["secret"]("GEMINI_API_KEY") == "real-looking"


def test_browser_never_saves_health_details():
    """Injuries, allergies and diet live in Store.health, which save() must not write."""
    store = (ROOT / "frontend" / "src" / "store.js").read_text()
    save = store[store.index("save()"):store.index("get kit()")]
    assert "health" not in save and "private" in save


def test_the_coach_can_tune_the_match_drill():
    gemini, match = FakeGemini(), handle(dict(type="sample"), None)["match"]
    sent = dict(type="drill", match=match, picks=PICKS, profile=PLAYER)
    handle({**sent, "temperature": 0.75, "top_p": 0.4}, gemini)
    handle(sent, gemini)
    drill = catalogue()["drill"]
    assert [(s["temperature"], s["top_p"]) for _, s in gemini.calls] == [(0.75, 0.4), (drill["temperature"], drill["top_p"])]


def test_health_check_never_reaches_gemini():
    gemini = FakeGemini()
    ask = lambda feature, **health: handle(dict(type="check", feature=feature, profile={**PLAYER, **health}), gemini)["stop"]  # noqa: E731
    assert "head injury" in ask("workout", injuries="Head knock")[0]
    assert "clearance" in ask("recovery", injuries="Ankle")[0]
    assert "head injury" in ask("recovery", injuries="Head knock")[0]
    assert ask("recovery", injuries="Ankle", cleared=True) == [] == ask("drill", injuries="Knee")
    assert gemini.calls == []
