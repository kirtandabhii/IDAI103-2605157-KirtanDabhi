"""Ask Gemini for the opponents and drills that ship with the app, so anyone can play without a key.

  python scripts/ready.py matches    writes results/ready_matches_candidates.json
  python scripts/ready.py drills     writes results/ready_drills_candidates.json

The candidates are read first, and only the chosen ones go in ready_matches.json and ready_drills.json.

Only invented scouting notes are sent. Nothing about a real person or team.
"""
import json
import os
import sys
import tomllib
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from gemini_client import DEFAULT_MODEL, generate, make_client  # noqa: E402
from moments import moments_for  # noqa: E402
from prompts import MATCH_SYSTEM, MATCH_TEMPERATURE, MATCH_TOP_P, SYSTEM_INSTRUCTION, build_match_prompt, match_schema  # noqa: E402

NOTES = ("They pass everything through their number six and always play out from the back. "
         "Their defenders back off instead of tackling, and they throw everyone forward when they are losing.")
DRILL = """A midfielder got this football moment wrong: {situation} {job}
The choices were: {options}.
Design ONE 10-minute practice that makes them read the same picture and choose again and again, at match speed.
- It needs two people, one ball and four cones or bottles. Nothing else.
- The friend acts as the opponent or teammate from this moment, and their movement is the signal. No shouted commands, no pointing.
- The player must do the real action from the choices, with the ball or without it, exactly as in the moment.
- Plain words a 15-year-old understands. Each step says what to do in under 22 words. Step 3 is harder than step 1.
- The name says what is practised, such as "Check, then turn". Never use the words drill, midfield or decision in it."""
JOBS = {True: "Their own team has the ball.", False: "The opponents have the ball, so the player is defending without it."}
DRILL_SCHEMA = {"type": "object", "required": ["name", "setup", "steps", "cue"], "properties": {
    "name": {"type": "string", "description": "2 to 4 words"}, "setup": {"type": "string", "description": "under 25 words, with distances in metres"},
    "steps": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 3},
    "cue": {"type": "string", "description": "the one thing to look for before the ball arrives, under 14 words"}}}


def main(what):
    secrets = tomllib.loads((ROOT / ".streamlit/secrets.toml").read_text(encoding="utf-8"))
    client, model = make_client(os.getenv("GEMINI_API_KEY") or secrets["GEMINI_API_KEY"]), secrets.get("GEMINI_MODEL") or DEFAULT_MODEL
    stamp = lambda: datetime.now(timezone.utc).isoformat(timespec="seconds")  # noqa: E731

    def match(_):
        reply = generate(client, build_match_prompt("Midfielder", 18, NOTES), model=model, system=MATCH_SYSTEM, schema=match_schema("Midfielder"),
                         output="match", temperature=MATCH_TEMPERATURE, top_p=MATCH_TOP_P)
        return reply.error or dict(notes=NOTES, model=model, written=stamp(), plan=reply.data)

    def drill(m):
        prompt = DRILL.format(situation=m.situation, job=JOBS[m.ours], options="; ".join(label for label, _ in m.options))
        reply = generate(client, prompt, model=model, system=SYSTEM_INSTRUCTION, schema=DRILL_SCHEMA, output="drill", temperature=0.5, top_p=0.9)
        return reply.error or dict(moment=m.id, model=model, written=stamp(), **reply.data)

    job, items = (match, range(4)) if what == "matches" else (drill, moments_for("Midfielder"))
    with ThreadPoolExecutor(max_workers=3) as pool:  # three at a time stays under the free limit per minute
        found = list(pool.map(job, items))
    (ROOT / f"results/ready_{what}_candidates.json").write_text(json.dumps(found, indent=2), encoding="utf-8")
    print(json.dumps(found, indent=1))


if __name__ == "__main__":
    main("matches" if "matches" in sys.argv else "drills")
