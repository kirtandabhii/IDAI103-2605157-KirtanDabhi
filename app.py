"""CoachBot AI: rehearse the next match with a player, then train for what it showed you.

The screens are one browser app (frontend/src). This file serves it, holds the API key and answers its requests.
"""
import logging
import os

import streamlit as st

from gemini_client import DEFAULT_MODEL, Reply, generate, make_client
from limits import DAY_LIMIT, DAY_SECONDS, VISIT_LIMIT, VISIT_SECONDS, Limit, refusal
from service import catalogue, handle

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
logging.getLogger("httpx2").setLevel(logging.WARNING)

# The app is loaded once as a file. Sending it with every update would be slow.
LOADER = """
const state = globalThis.coachbot ??= { app: null };
export default function (context) {
  let stop, gone = false;
  state.app ??= fetch(new URL('app/static/app.js?v=VERSION', document.baseURI)).then(r => { if (!r.ok) throw Error(r.status); return r.text(); })
    .then(code => import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))));
  state.app.then(m => { if (!gone) stop = m.default(context); }).catch(() => { state.app = null; context.parentElement.querySelector('.boot').textContent = 'CoachBot could not load. Refresh the page to try again.'; });
  return () => { gone = true; stop?.(); };
}
"""
SHELL = '<div class="app"><p class="boot">Opening CoachBot</p></div>'
PAGE = """<style>
header[data-testid="stHeader"], [data-testid="stToolbar"], [data-testid="stStatusWidget"] { display: none; }
.stApp, [data-testid="stMain"] { background: #0f1012; overflow: hidden; }
.stElementContainer, [data-testid="stElementContainer"], [data-stale="true"] { opacity: 1 !important; transition: none !important; } /* Streamlit fades the page while Gemini works */
.block-container { max-width: none; padding: 0; } [data-testid="stVerticalBlock"] { gap: 0; }
</style>"""


def secret(name, default=""):
    """Read a setting from Streamlit secrets, or from an environment variable.

    Streamlit also copies secrets into the environment, so the placeholder has to be ignored in both.
    """
    try:
        value = st.secrets.get(name, "")
    except FileNotFoundError:
        value = ""
    found = [v for v in (value, os.getenv(name, "")) if v and v != "paste-key-here"]
    return found[0] if found else default


@st.cache_resource
def get_client(api_key):
    return make_client(api_key)


@st.cache_resource
def day_limit():
    """One count shared by every visitor. It starts again if the app restarts."""
    return Limit(DAY_LIMIT, DAY_SECONDS)


def ask_gemini(prompt, **settings):
    api_key = secret("GEMINI_API_KEY")
    if not api_key:
        return Reply(error="Gemini is not connected yet. Add GEMINI_API_KEY to this app's secrets. The sample match works without it.")
    if "limit" not in st.session_state:
        st.session_state.limit = Limit(VISIT_LIMIT, VISIT_SECONDS)
    if problem := refusal(st.session_state.limit, day_limit()):
        return Reply(error=problem)
    return generate(get_client(api_key), prompt, model=secret("GEMINI_MODEL", DEFAULT_MODEL), **settings)


HERE = os.path.dirname(os.path.abspath(__file__))


def changed(*files):
    """When these files last changed, so that an update is shown without restarting the app."""
    return str(int(max(os.path.getmtime(os.path.join(HERE, f)) for f in files)))


@st.cache_resource
def load_app(version):
    with open(os.path.join(HERE, "static", "app.css"), encoding="utf-8") as css:
        return st.components.v2.component("coachbot", html=SHELL, css="/* CoachBot */\n" + css.read(), js=LOADER.replace("VERSION", version))


@st.cache_data
def load_catalogue(version):
    return catalogue()


def on_ask():
    st.session_state.reply = handle(st.session_state.coachbot.get("ask"), ask_gemini)


st.set_page_config(page_title="CoachBot AI", page_icon=":material/sports_soccer:", layout="wide")
st.html(PAGE)
load_app(changed("static/app.js", "static/app.css"))(key="coachbot", data=dict(catalogue=load_catalogue(changed("service.py", "match_engine.py", "moments.py", "ready_matches.json", "ready_drills.json")), reply=st.session_state.get("reply"), live=bool(secret("GEMINI_API_KEY"))), on_ask_change=on_ask)
