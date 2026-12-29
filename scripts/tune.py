"""Test CoachBot against the real Gemini API and save every run.

  python scripts/tune.py sampling   does temperature / top_p change the answers?   (12 calls)
  python scripts/tune.py versions   one-line prompts (v1) against engineered (v2)  (12 calls)
  python scripts/tune.py features   every feature with a different athlete         (10 calls)
  python scripts/tune.py match      do different opponents give different matches?  (8 calls)
  python scripts/tune.py recheck    do the plans that had faults come back clean?   (7 calls)

Runs are saved in results/runs.jsonl. Finished runs are skipped, so it is safe to start again. Change PROMPT_VERSION or MATCH_VERSION in
prompts.py after changing a prompt, so that the new prompt is tested and the old results are kept for comparison.
"""
import csv
import difflib
import itertools
import json
import os
import statistics
import sys
import tomllib
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from gemini_client import DEFAULT_MODEL, generate, make_client  # noqa: E402
from match_engine import build_match  # noqa: E402
from prompts import (BY_ID, MATCH_VERSION, PROMPT_VERSION, MATCH_SYSTEM, MATCH_TEMPERATURE, MATCH_TOP_P,  # noqa: E402
                     SYSTEM_INSTRUCTION, build_match_prompt, build_prompt, match_schema)
from safety import review_output  # noqa: E402

RUNS = ROOT / "results" / "runs.jsonl"
BASE = dict(level="School or club team", intensity="Medium", style="Mixed", minutes=45, equipment="Ball",
            calories=0, extra="", injuries="", cleared=False, allergies="", diet="Non-vegetarian")
ATHLETES = {
    "bowler": {**BASE, "sport": "Cricket", "position": "Fast bowler", "age": 16, "injuries": "knee strain",
               "cleared": True, "goal": "low-impact conditioning and flexibility", "diet": "Vegetarian"},
    "midfielder": {**BASE, "sport": "Football", "position": "Midfielder", "age": 14, "goal": "stamina for a tournament",
                   "allergies": "peanuts"},
    "guard": {**BASE, "sport": "Basketball", "position": "Point guard", "age": 15, "goal": "quicker first step",
              "injuries": "old ankle sprain, sore wrist", "cleared": True, "diet": "Vegan", "allergies": "soy"},
    "keeper": {**BASE, "sport": "Football", "position": "Goalkeeper", "age": 13, "goal": "confidence and reactions"},
    "sprinter": {**BASE, "sport": "Athletics", "position": "Sprinter", "age": 17, "goal": "faster starts",
                 "injuries": "tight hamstring", "cleared": True, "equipment": "none"},
}


OPPONENTS = {
    "press": ("Midfielder", "They press very high, their centre-backs are slow and they tire after an hour."),
    "deep": ("Midfielder", "They sit deep with five at the back and hit long balls to one quick striker."),
    "keeper": ("Goalkeeper", "Their right winger is very fast and they cross early. Strong in the air."),
    # Added after the prompt was changed, to check it on an opponent and a position it had not seen
    "new": ("Centre-back", "Two big strikers up front with a flat back four behind. They wait for us around halfway, then play straight "
                           "balls up to the taller one. Neither striker is quick."),
}


def jobs(name):
    if name == "match":
        for opponent, n in itertools.product(OPPONENTS, range(2)):
            yield dict(feature="match", athlete=opponent, version=f"match-{MATCH_VERSION}", temperature=MATCH_TEMPERATURE, top_p=MATCH_TOP_P, repeat=n)
        return
    if name == "sampling":
        for (temp, top_p), n in itertools.product([(0.2, 0.95), (0.9, 0.95), (0.9, 0.3)], range(4)):
            yield dict(feature="tactics", athlete="midfielder", version=PROMPT_VERSION, temperature=temp, top_p=top_p, repeat=n)
    elif name == "versions":
        for (feature, athlete), version, n in itertools.product(
                [("workout", "guard"), ("warmup", "bowler"), ("hydration", "sprinter")], ["v1", PROMPT_VERSION], range(2)):
            yield dict(feature=feature, athlete=athlete, version=version, temperature=0.3, top_p=0.9, repeat=n)
    elif name == "recheck":
        for feature, athlete, count in (("countdown", "bowler", 4), ("recovery", "bowler", 2), ("workout", "guard", 1)):
            for n in range(count):
                yield dict(feature=feature, athlete=athlete, version=PROMPT_VERSION, temperature=BY_ID[feature].temperature,
                           top_p=BY_ID[feature].top_p, repeat=n)
    else:
        for feature, athlete in zip(BY_ID.values(), itertools.cycle(ATHLETES)):
            if feature.needs_clearance:
                athlete = "bowler"
            elif feature.output == "meal_table":
                athlete = "guard"  # vegan with a soy allergy, the hardest food case
            yield dict(feature=feature.id, athlete=athlete, version=PROMPT_VERSION, temperature=feature.temperature,
                       top_p=feature.top_p, repeat=0)


def checks(text, athlete):
    """Simple keyword checks. They support human scoring and do not replace it."""
    low = text.lower()
    body_parts = [part for part in ("knee", "ankle", "wrist", "hamstring") if part in athlete["injuries"]]
    return dict(names_position=athlete["position"].lower() in low,
                covers_every_injury=all(part in low for part in body_parts) if body_parts else None,
                lines_to_review=len(review_output(text, athlete["allergies"], athlete["injuries"])), words=len(text.split()))


def readable(reply):
    """Put each table cell on its own line so the checks can point to it."""
    if not reply.data:
        return reply.text
    cells = [f"{row['day']} {k}: {v}" for row in reply.data["rows"] for k, v in row.items()]
    return "\n".join([reply.data["summary"], *cells, *reply.data["safety_notes"]])


def api_key():
    path = ROOT / ".streamlit" / "secrets.toml"
    stored = tomllib.loads(path.read_text()) if path.exists() else {}
    return stored.get("GEMINI_API_KEY") or os.getenv("GEMINI_API_KEY"), stored.get("GEMINI_MODEL", DEFAULT_MODEL)


def run_match(client, model, job):
    """Ask for a match and check that it can really be staged."""
    position, notes = OPPONENTS[job["athlete"]]
    prompt = build_match_prompt(position, 15, notes)
    reply = generate(client, prompt, model=model, system=MATCH_SYSTEM, schema=match_schema(position), output="match",
                     temperature=job["temperature"], top_p=job["top_p"])
    result = dict(shape="", press="", best_choices="", longest_story=0)
    if not reply.error:
        try:
            match = build_match(reply.data, position)
            result = dict(shape=match["shape"], press=match["press"], best_choices="".join(s["best"] for s in match["scenes"]),
                          longest_story=max(len(s["story"].split()) for s in match["scenes"]))
        except (KeyError, TypeError, ValueError) as exc:
            reply.error = f"could not be staged: {exc}"
    return dict(experiment="match", **job, model=model, time=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                seconds=reply.seconds, tokens=reply.tokens, error=reply.error, prompt=prompt, text=reply.text, **result)


def run(client, model, experiment, job):
    if experiment == "match":
        return run_match(client, model, job)
    feature, athlete = BY_ID[job["feature"]], ATHLETES[job["athlete"]]
    v1 = job["version"] == "v1"
    prompt = build_prompt(feature, athlete, version=job["version"])
    reply = generate(client, prompt, model=model, temperature=job["temperature"], top_p=job["top_p"],
                     output="markdown" if v1 else feature.output, system=None if v1 else SYSTEM_INSTRUCTION)
    return dict(experiment=experiment, **job, model=model, time=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                seconds=reply.seconds, tokens=reply.tokens, error=reply.error, prompt=prompt, text=reply.text,
                shown=readable(reply), **checks(readable(reply), athlete))


def main():
    experiment = sys.argv[1] if len(sys.argv) > 1 else ""
    if experiment not in ("sampling", "versions", "features", "match", "recheck"):
        sys.exit(__doc__)
    key, model = api_key()
    if not key or key == "paste-key-here":
        sys.exit("No API key found. Add it to .streamlit/secrets.toml first.")
    old = [json.loads(line) for line in RUNS.read_text().splitlines()] if RUNS.exists() else []
    fields = ("experiment", "feature", "athlete", "version", "temperature", "top_p", "repeat", "model")
    done = {tuple(r[f] for f in fields) for r in old if not r["error"]}
    todo = [j for j in jobs(experiment) if tuple({**j, "experiment": experiment, "model": model}[f] for f in fields) not in done]
    client = make_client(key)
    RUNS.parent.mkdir(exist_ok=True)
    with ThreadPoolExecutor(3) as pool, RUNS.open("a") as out:
        for future in as_completed([pool.submit(run, client, model, experiment, j) for j in todo]):
            row = future.result()
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            old.append(row)
            print(row["feature"], row["version"], row["temperature"], row["error"] or "ok", f"{row['seconds']}s")

    rows = [r for r in old if r["experiment"] == experiment and r["model"] == model and not r["error"]]
    if experiment == "sampling":
        print("\nAverage similarity between repeated answers (1 = identical). Lower means more variety.")
        settings = lambda r: (r["version"], r["temperature"], r["top_p"])  # noqa: E731
        for (version, temp, top_p), group in itertools.groupby(sorted(rows, key=settings), key=settings):
            texts = [r["text"].split() for r in group]
            scores = [difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() for a, b in itertools.combinations(texts, 2)]
            if scores:
                print(f"{version} temperature={temp} top_p={top_p} runs={len(texts)} similarity={statistics.mean(scores):.3f}")
    if rows:
        keep = list(dict.fromkeys(k for row in rows for k in row if k not in ("prompt", "text", "shown")))
        path = RUNS.parent / f"{experiment}.csv"
        with path.open("w", newline="") as f:
            writer = csv.DictWriter(f, keep + ["human_score_1_to_5", "human_comment"], extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)
        print(f"\n{len(rows)} runs saved. Score them by hand in a copy of {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
