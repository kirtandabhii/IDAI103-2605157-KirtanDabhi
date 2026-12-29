"""Turns a chosen moment into 22 players on a pitch, and compares two people's decisions."""
import math
import random

from moments import BY_MOMENT, ROLE_FOR, moments_for

WIDTH, LENGTH = 68, 105
LETTERS = "ABC"
SHAPES = {  # opponent lines from the back: x places for defence, midfield and attack
    "4-4-2": ((12, 27, 41, 56), (10, 26, 42, 58), (28, 40)),
    "4-3-3": ((12, 27, 41, 56), (22, 34, 46), (13, 34, 55)),
    "5-3-2": ((8, 21, 34, 47, 60), (22, 34, 46), (28, 40)),
}
# How far the opponent's midfield and attack step towards the ball
PRESS = {"high": 8, "middle": 3, "deep": 0}
MATES = {"LB": (10, 38), "LCB": (26, 32), "RCB": (42, 32), "RB": (58, 38), "DM": (34, 44), "LCM": (22, 54), "RCM": (46, 54),
         "LW": (9, 68), "ST": (34, 76), "RW": (59, 68)}


def _clamp(value, low, high):
    return max(low, min(high, value))


def _attacking(ball):
    """Our 4-3-3 with the ball. The team moves up, down and across with it."""
    bx, by = ball
    team = {"GK": [34, _clamp(7 + (by - 40) * 0.15, 5, 20)]}
    for role, (x, y) in MATES.items():
        team[role] = [x + (bx - 34) * 0.2, y + (by - 52) * 0.6]
    return team


def _defending(ball):
    """Our shape without the ball: four at the back, then a bank of midfielders."""
    bx, by = ball
    line, shift = _clamp(by - 20, 9, 45), (bx - 34) * 0.3
    places = {"LB": (15, 0), "LCB": (27, -1), "RCB": (41, -1), "RB": (53, 0), "DM": (34, 9), "LW": (10, 17), "LCM": (25, 15),
              "RCM": (43, 15), "RW": (58, 17), "ST": (34, 32)}
    return {"GK": [34, _clamp(by * 0.12, 2, 12)], **{r: [x + shift, line + dy] for r, (x, dy) in places.items()}}


def _opponents(ball, ours, shape, press):
    bx, by = ball
    if not ours:  # they have the ball, so turn our attacking shape round to face the other way
        return [[WIDTH - x, LENGTH - y] for x, y in _attacking((WIDTH - bx, LENGTH - by)).values()]
    shift, step = (bx - 34) * 0.3, PRESS[press]
    line = _clamp(by + 26 - step * 0.5, 80 if press == "deep" else 60, 96)
    rows = zip(SHAPES[shape], (line, line - 13 - step * 0.5, line - 26 - step))
    return [[34, 101]] + [[x + shift, y] for xs, y in rows for x in xs]


def _spread(players, fixed):
    """Nudge players apart so nobody stands inside anyone else."""
    for _ in range(60):
        moved = False
        for i, a in enumerate(players):
            for j in range(i + 1, len(players)):
                b = players[j]
                dx, dy = b[0] - a[0], b[1] - a[1]
                gap = math.hypot(dx, dy)
                if gap >= 3 or (i in fixed and j in fixed):
                    continue
                if gap < 0.01:
                    dx, dy, gap = 1, 0, 1
                push = (3.05 - gap) / gap
                for p, k, sign in ((a, i, -1), (b, j, 1)):
                    if k not in fixed:
                        share = 1 if (i in fixed or j in fixed) else 0.5
                        p[0] += dx * push * share * sign
                        p[1] += dy * push * share * sign
                moved = True
        for k, p in enumerate(players):
            if k not in fixed:
                p[0], p[1] = _clamp(p[0], 1.5, WIDTH - 1.5), _clamp(p[1], 1.5, LENGTH - 1.5)
        if not moved:
            break


def _goal_side(moment, point):
    """Is this player between the ball and the goal being attacked?"""
    return point[1] > moment.ball[1] + 0.5 if moment.ours else point[1] < moment.ball[1] - 0.5


def _hold_back(moment, free, is_ours, fixed):
    """On a break, spare players from both teams are caught behind the ball."""
    for our_side in (True, False):
        allowed = moment.ahead[0 if our_side == moment.ours else 1]
        # The goalkeepers are fixed and never counted, so only outfield players fill the places.
        allowed -= sum(_goal_side(moment, p) and is_ours[id(p)] == our_side and not _is_keeper(p) for p in fixed)
        spare = [p for p in free if is_ours[id(p)] == our_side and _goal_side(moment, p)]
        for k, p in enumerate(spare[max(0, allowed):]):
            p[1] = moment.ball[1] + (-1 if moment.ours else 1) * (8 + 3.2 * k)


def _is_keeper(point):
    return point[1] > 99 or (point[1] < 13 and 25 < point[0] < 43)


def place(moment, shape="4-3-3", press="middle", ball=None):
    """Return ({role: [x, y]}, [opponents]) for a moment. Opponent 0 is the goalkeeper."""
    final = ball is None
    ball = ball or moment.ball
    hero = ROLE_FOR[moment.position]
    ours = _attacking(ball) if moment.ours else _defending(ball)
    theirs = _opponents(ball, moment.ours, shape, press)
    if not final:
        return ours, theirs
    ours.update({role: list(spot) for role, spot in moment.mates.items()})
    ours[hero] = list(moment.hero)
    fixed_theirs, free = set(), set(range(1, len(theirs)))
    if moment.id == "st_press":  # their goalkeeper has the ball
        theirs[0] = [34, 100.5]
    fixed_theirs.add(0)
    rivals = list(moment.rivals)
    if not moment.ours and min(math.dist(spot, moment.ball) for spot in rivals + [theirs[0]]) > 3 and moment.id != "gk_over_top":
        rivals.append((moment.ball[0], moment.ball[1] + 1.3))  # somebody must be on the ball
    for spot in rivals:
        nearest = min(free, key=lambda k: math.dist(theirs[k], spot))
        theirs[nearest] = list(spot)
        free.discard(nearest)
        fixed_theirs.add(nearest)
    for k in free:  # they have dropped off
        if math.dist(theirs[k], moment.hero) < moment.space:
            theirs[k][1] = moment.hero[1] + moment.space
    roles = list(ours)
    everyone = [ours[r] for r in roles] + theirs
    fixed = {i for i, r in enumerate(roles) if r in moment.mates or r in (hero, "GK")} | {len(roles) + k for k in fixed_theirs}
    if moment.ahead:
        _hold_back(moment, [p for i, p in enumerate(everyone) if i not in fixed and i != len(roles)],
                   {id(p): i < len(roles) for i, p in enumerate(everyone)}, [everyone[i] for i in fixed])
    if moment.ours:  # keep teammates onside
        limit = max(sorted((p[1] for p in theirs), reverse=True)[1], moment.ball[1], LENGTH / 2) - 0.5
        for i, role in enumerate(roles):
            if i not in fixed:
                ours[role][1] = min(ours[role][1], limit)
    _spread(everyone, fixed)
    return ours, theirs


def _text(value, limit, fallback=""):
    return (" ".join(str(value or "").split()) or fallback)[:limit]


def build_match(plan, position, rng=None):
    """Check Gemini's plan and turn it into five moments the browser can stage."""
    rng = rng or random.Random()
    allowed = {m.id for m in moments_for(position)}
    chosen, seen = [], set()
    for item in plan["moments"]:
        if item["moment"] in allowed and item["moment"] not in seen and item["best"] in LETTERS:
            seen.add(item["moment"])
            chosen.append(item)
    if len(chosen) != 5:
        raise ValueError("a match needs five different moments")
    chosen.sort(key=lambda item: int(item["minute"]))
    shape = plan["shape"] if plan["shape"] in SHAPES else "4-3-3"
    press = plan["press"] if plan["press"] in PRESS else "middle"

    scenes, us, them = [], 0, 0
    for item in chosen:
        moment = BY_MOMENT[item["moment"]]
        us, them = max(us, _clamp(int(item["us"]), 0, 5)), max(them, _clamp(int(item["them"]), 0, 5))
        scenes.append(_scene(moment, item, shape, press, (us, them), rng))
    return {"id": f"{rng.getrandbits(48):012x}", "headline": _text(plan["headline"], 80, "The next match"),
            "position": position, "shape": shape, "press": press, "scenes": scenes}


def _scene(moment, item, shape, press, score, rng):
    ours, theirs = place(moment, shape, press)
    ours_before, theirs_before = place(moment, shape, press, ball=moment.before)
    hero = ROLE_FOR[moment.position]
    # Players drift part of the way from where they would have been, so the lead-in looks natural.
    drift = lambda now, then: [n + (t - n) * 0.45 for n, t in zip(now, then)]  # noqa: E731

    def spot(point):
        return [round(point[0], 1), round(point[1], 1)]

    figures = [dict(team="us", hero=role == hero, keeper=role == "GK", at=spot(p), start=spot(drift(p, ours_before[role])))
               for role, p in ours.items()]
    figures += [dict(team="them", hero=False, keeper=k == 0, at=spot(p), start=spot(drift(p, theirs_before[k])))
                for k, p in enumerate(theirs)]
    # Shuffle the options so that the best one is not always in the same place.
    order = rng.sample(range(3), 3)
    options = []
    for letter, k in zip(LETTERS, order):
        label, target = moment.options[k]
        options.append(dict(id=letter, key="abc"[k], label=label, at=spot(ours[target] if isinstance(target, str) else target),
                            result=_text(item.get(f"if_{'abc'[k]}"), 220)))
    best = LETTERS[order.index(LETTERS.index(item["best"]))]
    return dict(
        moment=moment.id, title=moment.title, minute=_clamp(int(item["minute"]), 1, 90), score=list(score),
        story=_text(item["story"], 260, moment.situation), look_for=_text(item["look_for"], 160), best=best,
        why=_text(item["why"], 300), figures=figures, ours=moment.ours, ball=spot(moment.ball), ball_start=spot(moment.before),
        hero=spot(moment.hero), facing=spot(moment.facing) if moment.facing else None, options=options)


def score_match(match, picks):
    """Compare the coach and player. This measures agreement, not talent.

    picks: five of {"coach": "A", "guess": "B", "player": "C" or None, "seconds": 3.2}
    """
    if len(picks) != len(match["scenes"]):
        raise ValueError("every moment needs an answer")
    rows = []
    for scene, pick in zip(match["scenes"], picks):
        spots = {o["id"]: o["at"] for o in scene["options"]}
        coach, guess, player = pick["coach"], pick["guess"], pick.get("player")
        if coach not in spots or guess not in spots or (player is not None and player not in spots):
            raise ValueError("unknown choice")
        rows.append(dict(moment=scene["moment"], title=scene["title"], coach=coach, guess=guess, player=player, same=coach == player,
                         guessed=guess == player, seconds=float(pick.get("seconds") or 0),
                         distance=math.dist(spots[coach], spots[player]) if player else WIDTH))
    apart = [r for r in rows if not r["same"]]
    # The biggest gap is the furthest apart. If they agreed every time, use the slowest decision.
    gap = max(apart, key=lambda r: r["distance"]) if apart else max(rows, key=lambda r: r["seconds"])
    return dict(same=len(rows) - len(apart), guessed=sum(r["guessed"] for r in rows), total=len(rows), rows=rows,
                gap=gap["moment"], gap_title=gap["title"], agreed_on_all=not apart)


def describe_gap(match, result):
    """One plain sentence about the biggest gap, used to ask Gemini for a drill."""
    scene = next(s for s in match["scenes"] if s["moment"] == result["gap"])
    row = next(r for r in result["rows"] if r["moment"] == result["gap"])
    names = {o["id"]: o["label"].lower() for o in scene["options"]}
    situation = BY_MOMENT[scene["moment"]].situation
    if result["agreed_on_all"]:
        return f"{situation} Coach and player both chose to {names[row['coach']]}" + (", but it was the slowest decision." if row["seconds"] else ".")
    player = f"the player chose to {names[row['player']]}" if row["player"] else "the player ran out of time"
    return f"{situation} The coach chose to {names[row['coach']]}, but {player}."
