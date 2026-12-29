import copy
import math
import random

import pytest

from match_engine import LENGTH, PRESS, SHAPES, WIDTH, _goal_side, build_match, describe_gap, place, score_match
from moments import BEST_WHEN, MATCH_POSITIONS, MOMENTS, SAMPLE, SAMPLE_POSITION, moments_for

from prompts import build_match_prompt, match_schema


def match(seed=1):
    return build_match(SAMPLE, SAMPLE_POSITION, random.Random(seed))


def picks(*triples):
    return [dict(coach=c, guess=g, player=p, seconds=n + 1) for n, (c, g, p) in enumerate(triples)]


def test_five_moments_for_every_position():
    assert len({m.id for m in MOMENTS}) == len(MOMENTS)
    for position in MATCH_POSITIONS:
        assert len(moments_for(position)) == 5


@pytest.mark.parametrize("moment", MOMENTS, ids=lambda m: m.id)
def test_every_moment_is_a_legal_scene(moment):
    for shape in SHAPES:
        for press in PRESS:
            ours, theirs = place(moment, shape, press)
            everyone = list(ours.values()) + theirs
            assert len(ours) == len(theirs) == 11
            assert all(0 <= x <= WIDTH and 0 <= y <= LENGTH for x, y in everyone)
            closest = min(math.dist(a, b) for i, a in enumerate(everyone) for b in everyone[i + 1:])
            assert closest > 1.2, f"{shape} {press}: players {closest:.1f} m apart"
            holders = ours.values() if moment.ours else theirs
            loose = moment.id in ("gk_over_top", "mf_back_to_goal")
            assert loose or min(math.dist(p, moment.ball) for p in holders) < 3
    targets = [ours[t] if isinstance(t, str) else t for _, t in moment.options]
    assert min(math.dist(a, b) for i, a in enumerate(targets) for b in targets[i + 1:]) > 3


def test_every_option_says_when_it_is_best():
    assert set(BEST_WHEN) == {m.id for m in MOMENTS}
    for position in MATCH_POSITIONS:
        prompt = build_match_prompt(position, 15, "They press high and tire late")
        for m in moments_for(position):
            assert len(set(BEST_WHEN[m.id])) == 3 and all(when in prompt for when in BEST_WHEN[m.id])


def test_gemini_weighs_up_the_options_before_choosing():
    item = match_schema("Striker")["properties"]["moments"]["items"]
    assert item["required"].index("weigh_up") < item["required"].index("best") and list(item["properties"]).index("weigh_up") < 2
    plan = copy.deepcopy(SAMPLE)
    plan["moments"][0]["weigh_up"] = "SECRET"
    assert "SECRET" not in str(build_match(plan, SAMPLE_POSITION))  # it would give the answer away


def test_match_is_ready_for_the_browser():
    built = match()
    assert len(built["scenes"]) == 5
    assert [s["minute"] for s in built["scenes"]] == sorted(s["minute"] for s in built["scenes"])
    for scene in built["scenes"]:
        assert len(scene["figures"]) == 22 and sum(f["hero"] for f in scene["figures"]) == 1 and len(scene["options"]) == 3


def test_bad_plans_are_refused():
    for change in (dict(moment="st_run"), dict(moment="mf_break"), dict(best="D")):
        plan = copy.deepcopy(SAMPLE)
        plan["moments"][0].update(change)
        with pytest.raises(ValueError):
            build_match(plan, SAMPLE_POSITION)


def test_score_never_goes_backwards():
    plan = copy.deepcopy(SAMPLE)
    plan["moments"][4].update(us=0, them=0)
    scores = [s["score"] for s in build_match(plan, SAMPLE_POSITION)["scenes"]]
    assert scores[-1] == [1, 1]


def test_agreement_and_gap():
    built = match()
    result = score_match(built, picks("AAA", "ABB", "ACA", "BBB", ("A", "A", None)))
    assert (result["same"], result["guessed"]) == (3, 3)
    assert result["gap"] == built["scenes"][4]["moment"] and "ran out of time" in describe_gap(built, result)
    perfect = score_match(built, picks(*["AAA"] * 5))
    assert perfect["agreed_on_all"] and perfect["gap"] == built["scenes"][4]["moment"]
    with pytest.raises(ValueError):
        score_match(built, picks("AAA"))
    with pytest.raises(ValueError):
        score_match(built, picks(*["AAZ"] * 5))


@pytest.mark.parametrize("moment", [m for m in MOMENTS if m.ahead], ids=lambda m: m.id)
def test_breaks_have_the_right_numbers(moment):
    """'One defender left' must really mean one defender left."""
    for shape in SHAPES:
        for press in PRESS:
            ours, theirs = place(moment, shape, press)
            our_count = sum(_goal_side(moment, p) for role, p in ours.items() if role != "GK")
            their_count = sum(_goal_side(moment, p) for p in theirs[1:])
            attackers, defenders = (our_count, their_count) if moment.ours else (their_count, our_count)
            assert (attackers, defenders) == moment.ahead, f"{shape} {press}"


def test_options_are_shuffled_but_stay_matched():
    letters = set()
    for seed in range(20):
        for item, scene in zip(SAMPLE["moments"], match(seed)["scenes"]):
            moment = next(m for m in MOMENTS if m.id == item["moment"])
            best = next(o for o in scene["options"] if o["id"] == scene["best"])
            k = "ABC".index(item["best"])
            assert best["label"] == moment.options[k][0] and best["result"] == item[f"if_{'abc'[k]}"]
            letters.add(scene["best"])
    assert letters == set("ABC")


def test_nobody_presses_you_means_nobody():
    moment = next(m for m in MOMENTS if m.id == "cb_space")
    for shape in SHAPES:
        for press in PRESS:
            _, theirs = place(moment, shape, press)
            assert min(math.dist(p, moment.hero) for p in theirs) > 11, f"{shape} {press}"


@pytest.mark.parametrize("moment", [m for m in MOMENTS if m.id in ("mf_back_to_goal", "gk_backpass", "cb_box", "mf_runner")], ids=lambda m: m.id)
def test_player_can_see_the_ball(moment):
    """No player may stand in the line between the player's eyes and the ball."""
    hx, hy = moment.hero
    bx, by = moment.ball
    length = math.dist(moment.hero, moment.ball)
    for shape in SHAPES:
        for press in PRESS:
            ours, theirs = place(moment, shape, press)
            for x, y in list(ours.values()) + theirs:
                along = ((x - hx) * (bx - hx) + (y - hy) * (by - hy)) / length
                aside = abs((x - hx) * (by - hy) - (y - hy) * (bx - hx)) / length
                assert not (1 < along < length - 2 and aside < 0.9), f"{shape} {press} {x:.1f},{y:.1f}"



@pytest.fixture(scope="module")
def ready():
    from service import ready_matches
    return ready_matches()


def endings():
    """Read which endings are written in plays.js, and where its players start."""
    import re
    from pathlib import Path
    text = (Path(__file__).parent.parent / "frontend/src/plays.js").read_text(encoding="utf-8")
    parts = re.split(r"\n  (mf_\w+): \{\n", text)[1:]
    return {name: (body, set(re.findall(r"\n    '([abc][-+!])': ", body)), re.findall(r"\['(us|them)', ([\d.]+), ([\d.]+)\]", body))
            for name, body in zip(parts[::2], parts[1::2])}


def test_every_midfield_choice_has_a_good_and_a_bad_ending():
    plays = endings()
    assert set(plays) == {m.id for m in moments_for("Midfielder")}
    for _, written, _ in plays.values():
        assert {k + way for k in "abc" for way in "+-"} <= written


def test_ready_matches_can_be_played_out(ready):
    plays, extra = endings(), {("mf_break", "a!"), ("mf_break", "b!"), ("mf_runner", "a!")}
    assert len(ready) == 3 and len({r["opponent"] for r in ready}) == 3
    for r in ready:
        assert r["notes"] and len(r["match"]["scenes"]) == 5
        for scene in r["match"]["scenes"]:
            assert {o["key"] for o in scene["options"]} == set("abc")
            for team, x, y in plays[scene["moment"]][2]:  # everyone the animation moves is really there
                assert min(math.dist(f["at"], (float(x), float(y))) for f in scene["figures"] if f["team"] == team) < 16
        for moment, ends in r["ends"].items():
            for key, (way, _) in ends.items():
                assert key + way in plays[moment][1] or (moment, key + way) in extra


def test_the_best_choice_depends_on_the_opponent(ready):
    best = [{s["moment"]: next(o["key"] for o in s["options"] if o["id"] == s["best"]) for s in r["match"]["scenes"]} for r in ready]
    assert all(len({b[moment] for b in best}) > 1 for moment in best[0])


def test_every_midfield_moment_has_a_drill():
    from service import catalogue
    drills = catalogue()["drills"]
    assert set(drills) == {m.id for m in moments_for("Midfielder")}
    assert all(d["name"] and d["setup"] and len(d["steps"]) == 3 and d["cue"] for d in drills.values())
