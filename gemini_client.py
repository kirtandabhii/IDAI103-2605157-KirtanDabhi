"""One place that talks to Gemini, handles errors and records what happened."""
import logging
import time

import httpx2
from google import genai
from google.genai import errors, types

from prompts import SCHEMAS, SYSTEM_INSTRUCTION
from replies import DEFAULT_MODEL, MAX_OUTPUT_TOKENS, NO_CONNECTION, Reply, check_answer, friendly, unanswered

TIMEOUT_MS = 18_000      # most answers take under 10 seconds. Three tries still end within a minute
log = logging.getLogger("coachbot")


def make_client(api_key):
    return genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS))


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
            reply.error = friendly(exc.code)
            log.warning("api_error code=%s attempt=%s", exc.code, attempt + 1)
            retry = exc.code == 429 or (exc.code or 0) >= 500
            stalled = exc.code == 504
        except httpx2.HTTPError as exc:
            stalled = isinstance(exc, httpx2.TimeoutException)
            reply.error = friendly(504) if stalled else NO_CONNECTION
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
    tokens = (response.usage_metadata.total_token_count or 0) if response.usage_metadata else 0
    if not response.candidates:
        return unanswered(model, tokens)
    reason = response.candidates[0].finish_reason
    return check_answer(response.text, getattr(reason, "value", reason), output, model, is_json, tokens)
