"""What the platform can ask for. The screens live in the browser; safety, Gemini and scoring live here."""
import json
import logging
import random
from pathlib import Path

from match_engine import build_match, describe_gap, score_match
from moments import MATCH_POSITIONS, SAMPLE, SAMPLE_POSITION, moments_for
from prompts import BY_ID, FEATURES, GAP_DRILL, MATCH_SYSTEM, MATCH_TEMPERATURE, MATCH_TOP_P, build_match_prompt, build_prompt, match_schema
from safety import check_request, review_output

log = logging.getLogger("coachbot")
POSITIONS = {
    "Football": MATCH_POSITIONS,
    "Cricket": ["Fast bowler", "Spin bowler", "Batter", "Wicketkeeper", "All-rounder"],
    "Basketball": ["Point guard", "Shooting guard", "Small forward", "Power forward", "Centre"],
    "Athletics": ["Sprinter", "Middle-distance runner", "Long-distance runner", "Jumper", "Thrower"],
    "Badminton": ["Singles player", "Doubles player"],
    "Hockey": ["Goalkeeper", "Defender", "Midfielder", "Forward"],
    "Volleyball": ["Setter", "Outside hitter", "Middle blocker", "Libero"],
    "Tennis": ["Baseline player", "Serve-and-volley player", "Doubles player"],
}
CHOICES = dict(level=["Beginner", "School or club team", "Regional or higher"], intensity=["Low", "Medium", "High"],
               style=["Mixed", "Skill games", "Strength and movement", "Running-based"],
               diet=["Non-vegetarian", "Vegetarian", "Eggetarian", "Vegan", "Jain", "Halal"])
LIMITS = dict(goal=200, injuries=300, equipment=200, allergies=200, extra=400)
DEFAULTS = dict(sport="Football", position="Midfielder", age=None, level="School or club team", injuries="", cleared=False,
                goal="", intensity="Medium", style="Mixed", minutes=45, equipment="Ball, cones", diet="Non-vegetarian",
                allergies="", calories=0, extra="")


class Refused(Exception):
    """A request that must not go ahead. The message is shown to the coach."""

    def __init__(self, *reasons):
        super().__init__(" ".join(reasons))
        self.reasons = list(reasons)


def _number(value, low, high, default):
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return default


def clean_profile(sent):
    """Keep only known fields and sensible values. The browser is never trusted."""
    sent = sent if isinstance(sent, dict) else {}
    sport = sent.get("sport") if sent.get("sport") in POSITIONS else "Football"
    profile = {**DEFAULTS, "sport": sport,
               "position": sent.get("position") if sent.get("position") in POSITIONS[sport] else POSITIONS[sport][0],
               "age": _number(sent.get("age"), 10, 60, None), "minutes": _number(sent.get("minutes"), 15, 90, 45),
               "calories": _number(sent.get("calories"), 0, 6000, 0)}
    for key, options in CHOICES.items():
        if sent.get(key) in options:
            profile[key] = sent[key]
    for key, limit in LIMITS.items():
        if key in sent:
            profile[key] = str(sent[key] or "").strip()[:limit]
    profile["cleared"] = bool(sent.get("cleared") and profile["injuries"])
    return profile


def plan_text(plan):
    if not plan["data"]:
        return plan["text"]
    rows = "\n\n".join("\n".join(f"{k.replace('_', ' ').capitalize()}: {v}" for k, v in row.items()) for row in plan["data"]["rows"])
    notes = "\n".join(f"- {n}" for n in plan["data"]["safety_notes"])
    return f"{plan['data']['summary']}\n\n{rows}\n\nSafety notes\n{notes}"


def make_plan(ask, feature, profile, detail, temperature=None, top_p=None, check_detail=True):
    """Safety check, then Gemini, then a review of the answer."""
    checked = {**profile, "extra": f"{profile['extra']} {detail}"} if check_detail else profile
    safety = check_request(checked, feature)
    if safety.blocked:
        raise Refused(*safety.reasons)
    reply = ask(build_prompt(feature, profile, detail), output=feature.output,
                temperature=feature.temperature if temperature is None else temperature, top_p=feature.top_p if top_p is None else top_p)
    if reply.error:
        raise Refused(reply.error)
    plan = dict(feature=feature.id, title=feature.title, text=reply.text if not reply.data else "", data=reply.data, cautions=safety.cautions,
                detail=detail if check_detail else "", allergies_checked=bool(profile["allergies"]))
    plan["review"] = review_output(plan_text(plan), profile["allergies"], profile["injuries"])
    return plan


def _tuning(sent, feature):
    """The coach's own temperature and top-p, kept in range, or the tool's suggested values."""
    pick = lambda key, low, default: max(low, min(1.0, float(sent[key]))) if isinstance(sent.get(key), (int, float)) else default  # noqa: E731
    return pick("temperature", 0.0, feature.temperature), pick("top_p", 0.1, feature.top_p)


def _plan(sent, ask):
    if sent.get("feature") not in BY_ID:
        raise Refused("Choose a training tool first.")
    feature, profile = BY_ID[sent["feature"]], clean_profile(sent.get("profile"))
    if profile["age"] is None:
        raise Refused("Add the player's age first. The plan depends on it.")
    return dict(plan=make_plan(ask, feature, profile, str(sent.get("detail") or "")[:200], *_tuning(sent, feature)))


def _match(sent, ask):
    position = sent.get("position") if sent.get("position") in MATCH_POSITIONS else None
    notes, age = str(sent.get("notes") or "").strip()[:400], _number(sent.get("age"), 10, 60, None)
    if not position:
        raise Refused("Rehearsals are for football positions only so far.")
    if len(notes.split()) < 4:
        raise Refused("Write at least a few words about the opponent first.")
    if age is None:
        raise Refused("Add the player's age first. It decides who holds the screen.")
    prompt = build_match_prompt(position, age, notes, str(sent.get("gap") or ""))
    for _ in range(2):  # ask once more if the first match cannot be staged
        reply = ask(prompt, system=MATCH_SYSTEM, schema=match_schema(position), output="match", temperature=MATCH_TEMPERATURE, top_p=MATCH_TOP_P)
        if reply.error:
            raise Refused(reply.error)
        try:
            return dict(match=build_match(reply.data, position))
        except (KeyError, TypeError, ValueError) as exc:
            log.warning("match could not be staged: %s", exc)
    raise Refused("The match came back incomplete. Try building it again.")


def _score(sent, ask):
    try:
        return dict(result=score_match(sent["match"], sent["picks"]))
    except (KeyError, TypeError, ValueError, StopIteration) as exc:
        raise Refused("That rehearsal could not be scored.") from exc


def _drill(sent, ask):
    result = _score(sent, ask)["result"]
    profile = {**clean_profile({**(sent.get("profile") or {}), "sport": "Football"}), "minutes": 20, "goal": "see the game the same way as the coach"}
    # The gap sentence is written by this app, so only the player's own details need a safety check.
    return dict(plan=make_plan(ask, GAP_DRILL, profile, describe_gap(sent["match"], result), *_tuning(sent, GAP_DRILL), check_detail=False))


def _check(sent, ask):
    """Does anything here need a doctor first? Asked before the coach goes any further, and never sent to Gemini."""
    profile, detail = clean_profile(sent.get("profile")), str(sent.get("detail") or "")[:200]
    return dict(stop=check_request({**profile, "extra": detail}, BY_ID.get(sent.get("feature"), GAP_DRILL)).reasons)


ACTIONS = {"check": _check, "match": _match, "score": _score, "drill": _drill, "plan": _plan,
           "sample": lambda sent, ask: dict(match=build_match(SAMPLE, SAMPLE_POSITION))}


def handle(request, ask):
    """Answer one request from the browser. `ask` sends a prompt to Gemini and returns a Reply."""
    request = request if isinstance(request, dict) else {}
    answer = dict(id=request.get("id"), ok=True)
    try:
        if request.get("type") not in ACTIONS:
            raise Refused("CoachBot did not understand that request.")
        answer.update(ACTIONS[request["type"]](request, ask))
    except Refused as exc:
        answer.update(ok=False, reasons=exc.reasons)
    return answer


def _saved(name):
    return json.loads((Path(__file__).parent / name).read_text(encoding="utf-8"))


def ready_matches():
    """Matches Gemini has already written, so anyone can play at once without a key, a form or a wait."""
    return [dict(opponent=m["opponent"], notes=m["notes"], ends=m.get("ends", {}), match=build_match(m["plan"], m["position"], random.Random(n)))
            for n, m in enumerate(_saved("ready_matches.json"))]


def catalogue():
    """Everything the screens need to draw themselves."""
    tools = [dict(id=f.id, title=f.title, group=f.group, blurb=f.blurb, ask=f.detail_label, example=f.detail_default, temperature=f.temperature,
                  top_p=f.top_p, food=f.output == "meal_table" or f.group == "Fuel", clearance=f.needs_clearance) for f in FEATURES]
    drill = dict(id="drill", title=GAP_DRILL.title, temperature=GAP_DRILL.temperature, top_p=GAP_DRILL.top_p, food=False)
    return dict(positions=POSITIONS, choices=CHOICES, tools=tools, drill=drill, sample=build_match(SAMPLE, SAMPLE_POSITION),
                ready=ready_matches(), drills=_saved("ready_drills.json"),
                moments={p: [dict(id=m.id, title=m.title) for m in moments_for(p)] for p in MATCH_POSITIONS})
