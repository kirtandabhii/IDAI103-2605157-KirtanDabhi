"""One place that talks to Gemini, handles errors and records what happened."""
import json
import logging
import re
import time
from dataclasses import dataclass

import httpx2
from google import genai
from google.genai import errors, types

from prompts import SCHEMAS, SYSTEM_INSTRUCTION

# Newer Flash models ignore temperature and top_p, so a model that is not on that list is the default.
DEFAULT_MODEL = "gemini-3.1-flash-lite"
MAX_OUTPUT_TOKENS = 8192
TIMEOUT_MS = 18_000      # most answers take under 10 seconds. Three tries still end within a minute
log = logging.getLogger("coachbot")


@dataclass
class Reply:
    text: str = ""
    data: dict | None = None
    error: str = ""
    model: str = ""
    seconds: float = 0.0
    tokens: int = 0


def make_client(api_key):
    return genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS))


def _friendly(code):
    if code in (400, 401, 403):
        return "Gemini rejected the request. Check that the API key is correct and allowed to use this model."
    if code == 404:
        return "This Gemini model was not found. Check GEMINI_MODEL in the app's secrets."
    if code == 429:
        return "The Gemini usage limit was reached. Wait a minute and try again."
    if code == 504:
        return "Gemini took too long to answer. Try again."
    return "Gemini is having trouble right now. Try again shortly."


def generate(client, prompt, *, model=DEFAULT_MODEL, temperature=0.4, top_p=0.9, output="markdown",
             system=SYSTEM_INSTRUCTION, schema=None, retries=2, wait=2.0):
    """Call Gemini and always return a Reply, never an exception, for expected failures."""
    config = types.GenerateContentConfig(
        temperature=temperature, top_p=top_p, max_output_tokens=MAX_OUTPUT_TOKENS,
        system_instruction=system)
    schema = schema or SCHEMAS.get(output)
    if schema:
        config.response_mime_type = "application/json"
        config.response_json_schema = schema

    start = time.perf_counter()
    reply = Reply(model=model)
    for attempt in range(retries + 1):
        try:
            response = client.models.generate_content(model=model, contents=prompt, config=config)
            reply = _read(response, output, model, bool(schema))
            break
        except errors.APIError as exc:
            reply.error = _friendly(exc.code)
            log.warning("api_error code=%s attempt=%s", exc.code, attempt + 1)
            retry = exc.code == 429 or (exc.code or 0) >= 500
            stalled = exc.code == 504
        except httpx2.HTTPError as exc:
            stalled = isinstance(exc, httpx2.TimeoutException)
            reply.error = _friendly(504) if stalled else "Could not reach Gemini. Check the internet connection and try again."
            log.warning("network_error type=%s attempt=%s", type(exc).__name__, attempt + 1)
            retry = True
        if not retry or attempt == retries:
            break
        if not stalled:  # a stalled request has waited long enough already
            time.sleep(wait * 2 ** attempt)
    reply.seconds = round(time.perf_counter() - start, 2)
    # The athlete's details are deliberately left out of the log.
    log.info("model=%s temp=%s top_p=%s seconds=%s tokens=%s ok=%s",
             model, temperature, top_p, reply.seconds, reply.tokens, not reply.error)
    return reply


def _read(response, output, model, is_json):
    reply = Reply(model=model)
    if response.usage_metadata:
        reply.tokens = response.usage_metadata.total_token_count or 0
    if not response.candidates:
        reply.error = "Gemini did not answer this request. Try rewording the details."
        return reply
    reason = response.candidates[0].finish_reason
    reply.text = (response.text or "").strip()
    if reason == types.FinishReason.MAX_TOKENS:
        reply.error = "The answer was cut off before it finished. Try again."
    elif reason not in (None, types.FinishReason.STOP) or not reply.text:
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
