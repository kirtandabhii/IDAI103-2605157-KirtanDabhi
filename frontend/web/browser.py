"""Runs CoachBot's own rules inside the visitor's browser, for the github.io version.

The page sends the request to Gemini, because Python here cannot wait for the network. So the request is worked through until it needs an
answer from Gemini, the page fetches that answer, and the request is worked through again with it.
"""
import json

from prompts import SCHEMAS, SYSTEM_INSTRUCTION
from replies import DEFAULT_MODEL, MAX_OUTPUT_TOKENS, NO_CONNECTION, Reply, check_answer, friendly, unanswered
from service import handle


class NeedsGemini(Exception):
    pass


def _reply(answer, output, is_json):
    if answer.get("offline"):
        return Reply(error=NO_CONNECTION)
    if answer.get("code"):
        return Reply(error=friendly(answer["code"]))
    if answer.get("empty"):
        return unanswered()
    return check_answer(answer.get("text"), answer.get("reason"), output, DEFAULT_MODEL, is_json)


def work(request, answers):
    """Takes and returns JSON text: {"reply": ...} when finished, or {"needs": ...} with what to send to Gemini next."""
    left = iter(json.loads(answers))

    def ask(prompt, *, temperature=0.4, top_p=0.9, output="markdown", system=SYSTEM_INSTRUCTION, schema=None):
        schema = schema or SCHEMAS.get(output)
        for answer in left:
            return _reply(answer, output, bool(schema))
        raise NeedsGemini(dict(model=DEFAULT_MODEL, prompt=prompt, system=system, schema=schema, temperature=temperature, top_p=top_p,
                               max_tokens=MAX_OUTPUT_TOKENS))

    try:
        return json.dumps(dict(reply=handle(json.loads(request), ask)))
    except NeedsGemini as needed:
        return json.dumps(dict(needs=needed.args[0]))
