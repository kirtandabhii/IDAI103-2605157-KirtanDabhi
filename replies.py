"""What counts as a good answer from Gemini. Shared by the Streamlit app and the github.io version."""
import json
import re
from dataclasses import dataclass

from prompts import SCHEMAS

# Newer Flash models ignore temperature and top_p, so a model that is not on that list is the default.
DEFAULT_MODEL = "gemini-3.1-flash-lite"
MAX_OUTPUT_TOKENS = 8192
NO_CONNECTION = "Could not reach Gemini. Check the internet connection and try again."


@dataclass
class Reply:
    text: str = ""
    data: dict | None = None
    error: str = ""
    model: str = ""
    seconds: float = 0.0
    tokens: int = 0


def friendly(code):
    if code in (400, 401, 403):
        return "Gemini rejected the request. Check that the API key is correct and allowed to use this model."
    if code == 404:
        return "This Gemini model was not found. Check GEMINI_MODEL in the app's secrets."
    if code == 429:
        return "The Gemini usage limit was reached. Wait a minute and try again."
    if code == 504:
        return "Gemini took too long to answer. Try again."
    return "Gemini is having trouble right now. Try again shortly."


def unanswered(model="", tokens=0):
    return Reply(model=model, tokens=tokens, error="Gemini did not answer this request. Try rewording the details.")


def check_answer(text, reason, output="markdown", model="", is_json=False, tokens=0):
    """Turn Gemini's text into a Reply, with an error if it cannot be used. `reason` is why Gemini stopped writing."""
    reply = Reply(model=model, text=(text or "").strip(), tokens=tokens)
    if reason == "MAX_TOKENS":
        reply.error = "The answer was cut off before it finished. Try again."
    elif reason not in (None, "", "STOP") or not reply.text:
        reply.error = "Gemini did not finish this answer. Try rewording the details."
    elif is_json:
        try:
            data = json.loads(reply.text)
            if output in SCHEMAS:
                columns = SCHEMAS[output]["properties"]["rows"]["items"]["required"]
                if len(data["rows"]) != 7 or any(c not in row for row in data["rows"] for c in columns):
                    raise ValueError("wrong table shape")
                data["summary"], data["safety_notes"]
                if output == "training_table":
                    _rest_days(data["rows"])
            reply.data = data
        except (ValueError, KeyError, TypeError):
            reply.error = "The plan came back in the wrong format. Try again."
    return reply


def _rest_days(rows):
    """A day of complete rest takes no minutes, whatever the model wrote."""
    for row in rows:
        if row["effort_out_of_10"] == 0 or re.fullmatch(r"(complete |full |total )?rest( day)?\.?", str(row["activity"]).strip(), re.I):
            row["minutes"] = row["effort_out_of_10"] = 0
