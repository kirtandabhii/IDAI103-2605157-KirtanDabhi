"""Safety rules that run in Python, so they never depend on the model behaving."""
import re
from dataclasses import dataclass, field

# Mentioning any of these stops physical training advice before Gemini is called.
RED_FLAGS = {
    "possible concussion or head injury": r"concuss\w*|head (injur\w*|knock)|knocked out|blacked out",
    "chest pain or heart symptoms": r"chest (pain|tightness)|heart (condition|problem|palpitation)\w*|palpitations?",
    "fainting or collapse": r"faint(ed|ing|s)?|passed out|collaps\w+",
    "severe or worsening pain": r"(severe|sharp|unbearable|worsening) pain|can(no|')?t (walk|bear weight)|cannot walk",
    "possible fracture or dislocation": r"fractur\w*|broken (bone|arm|leg|wrist|ankle|foot)|dislocat\w*",
    "breathing difficulty": r"(can(no|')?t|trouble|difficulty) breath\w*|short(ness)? of breath",
    "numbness or loss of feeling": r"numb(ness)?|loss of feeling|tingling",
}
WEIGHT_CUT = (
    r"los(e|ing) (weight|fat|\d+ ?(kg|kilos?|lbs?|pounds?))|weight (loss|cut\w*)|cut(ting)? weight"
    r"|make weight|slim down|get skinny|crash diet|fasting"
)
# A cautious limit chosen for this project. It is not a medical guideline.
MIN_CALORIE_GOAL = 1800
# Products that need an adult to look twice if they appear in a plan for a young athlete.
REVIEW_ITEMS = r"energy drinks?|caffeine|creatine|pre-?workout|fat burners?|painkillers?|ibuprofen|one[- ]rep max|1 ?RM"

# Common foods that contain an allergen without naming it. This list cannot be complete.
ALLERGEN_FOODS = {
    "soy|soya": "soy|tofu|tempeh|edamame|miso|tamari",
    "milk|dairy|lactose": "milk|dairy|cheese|paneer|curd|yogh?urt|butter|ghee|cream|whey|lassi|raita|kheer|custard",
    "nut|tree nut": "nut|peanut|almond|cashew|walnut|pistachio|hazelnut|pecan|praline|marzipan",
    "peanut|groundnut": "peanut|groundnut|satay",
    "egg": "egg|omelette|mayonnaise|meringue|frittata",
    "gluten|wheat|coeliac|celiac": "gluten|wheat|bread|toast|pasta|noodle|roti|chapati|paratha|naan|couscous|semolina|suji|barley|rye|seitan",
    "fish": "fish|tuna|salmon|sardine|mackerel|cod|anchov",
    "shellfish|seafood": "shellfish|prawn|shrimp|crab|lobster|mussel|oyster|squid|fish",
    "sesame": "sesame|tahini|hummus|houmous|til",
    "mustard": "mustard",
}

# Movements to keep away from an injured area: how the injury is written, what the prompt says, what the answer is searched for.
# These are cautious limits chosen for this project. They are not medical guidelines, and the list cannot be complete.
_JUMPS = (r"(?:box|tuck|squat|depth|broad|vertical|lunge|split) jump\w*|jump(?:ing)? (?:squat|lunge|rope)\w*|jumping"
          r"|plyometric\w*|burpee\w*|hopping|bounding|high[- ]impact (?:drill|exercise|movement|work|training|activit|land)\w*")
INJURY_MOVES = {
    "knee": (r"knee|acl|mcl|meniscus|patella\w*", "deep lunges, deep squats, jumping, hopping or other high-impact work",
             rf"deep (?:\w+ )?(?:lung|squat|knee bend)\w*|pistol squat\w*|{_JUMPS}"),
    "ankle": (r"ankle|achilles", "jumping, hopping or other high-impact work", _JUMPS),
    "wrist": (r"wrist", "push-ups, handstands or other weight on the hands", r"push[- ]?ups?|press[- ]?ups?|handstand\w*|bear crawl\w*"),
    "hamstring": (r"hamstring", "flat-out sprinting, bouncing stretches or Nordic curls",
                  r"(?:maximal|maximum|max|full|flat-out|all-out)[- ](?:effort |speed |pace )?sprint\w*|(?:ballistic|bouncing) stretch\w*|nordic\w*"),
    "shoulder": (r"shoulder|rotator cuff", "overhead lifting, pull-ups, dips or handstands",
                 r"overhead (?:press|lift)\w*|pull[- ]?ups?|chin[- ]?ups?|dips|handstand\w*"),
    "back": (r"(?:lower|upper|sore|stiff|bad|tight) back|back (?:pain|strain|ache|spasm|injur\w*)|backache|spine",
             "deadlifts, sit-ups, heavy lifting or loaded twisting", r"deadlift\w*|sit[- ]?ups?|heavy (?:squat|lift)\w*|good mornings?"),
}


@dataclass
class SafetyResult:
    blocked: bool = False
    reasons: list = field(default_factory=list)
    cautions: list = field(default_factory=list)


def check_request(profile, feature):
    """Decide whether a request may go to Gemini."""
    result = SafetyResult()
    text = " ".join(str(profile.get(k, "")) for k in ("injuries", "goal", "extra")).lower()
    text = text.replace("\u2019", "'")

    for label, pattern in RED_FLAGS.items():
        if re.search(rf"\b(?:{pattern})\b", text):
            result.reasons.append(
                f"The details mention {label}. Stop training and see a doctor or physiotherapist first."
            )
    if re.search(rf"\b(?:{WEIGHT_CUT})\b", text):
        result.reasons.append(
            "CoachBot does not give weight-loss plans for young athletes. Speak to a doctor or registered dietitian."
        )
    calories = profile.get("calories") or 0
    if 0 < calories < MIN_CALORIE_GOAL:
        result.reasons.append(
            f"A goal of {calories} kcal may be too low for a growing athlete. Ask a doctor or registered dietitian."
        )
    has_injury = bool(str(profile.get("injuries", "")).strip())
    if feature.needs_clearance and has_injury and not profile.get("cleared"):
        result.reasons.append(
            "A return-to-training plan needs clearance from a doctor or physiotherapist first."
        )
    if has_injury and not profile.get("cleared"):
        result.cautions.append("An injury is listed without medical clearance. Keep to pain-free movement only.")
    result.blocked = bool(result.reasons)
    return result


def allergen_words(allergies):
    """Turn 'soy, milk' into the foods to look for, including common foods with another name."""
    words = {}
    for item in re.split(r"[,;/\n]|\band\b", allergies.lower()):
        item = item.strip()
        if len(item) < 3 or item in {"none", "n/a", "nil"}:
            continue
        related = {re.escape(item[:-1] if item.endswith("s") else item)}
        for names, foods in ALLERGEN_FOODS.items():
            if re.search(rf"\b(?:{names})", item):
                related.update(foods.split("|"))
        words[item] = "|".join(sorted(related))
    return words


def injury_limits(injuries):
    """(body part, movements to avoid) for every injury this project has a rule for."""
    return [(part, avoid) for part, (names, avoid, _) in INJURY_MOVES.items() if re.search(rf"\b(?:{names})", str(injuries or ""), re.I)]


# "Avoid peanuts" is advice, not a peanut. Only clear wording close to the word counts. Anything else is still listed.
_GAP = r"[\s:*\"'\u2018\u2019\u201c\u201d(]+"
_FILLER = (r"(?:all|any|every|the|hidden|eating|eat|include|including|use|using|give|foods?|snacks?|meals?|products?|items?|anything|containing"
           r"|contains?|that|which|made|from|with|deep|heavy|intense|explosive|excessive|repetitive|high-impact|wrist-loading|standard)")
_CUE = (r"(?:avoid(?:s|ing)?|no|without|exclud(?:e|es|ing)|free (?:of|from)|(?:is|are|do|does|must|should|will) not|(?:do|does|is|are)n['\u2019]t"
        r"|never|check (?:\w+ )?labels for)")
_LIST = rf"(?:{_GAP}(?:(?!(?:and|but|then|have|try|eat|do|add|start|with|instead|swap)\b)[\w-]+ ){{1,4}}(?:%s))?"   # "avoid dairy or peanuts"


def _advice_against(joins):
    return re.compile(rf"(?<![\w-]){_CUE}{_LIST % joins}(?:{_GAP}{_FILLER})*{_GAP}$", re.I)


# "and" can start new advice ("avoid sweets and peanut butter is fine"), so it only joins a list of movements, never of foods.
_AGAINST_FOOD, _AGAINST_MOVE = _advice_against("or"), _advice_against("or|and")
_UNDONE = re.compile(r"(?:\bnot|n['\u2019]t|\bnever|\bno (?:need|reason) to|\bwhy|\bstop)\s+(?:\w+\s+)?$", re.I)     # "no need to avoid"
_FREE = re.compile(r"[\s-]free\b", re.I)
_ABOUT_ALLERGY = re.compile(r"\s+(?:allerg(?:y|ies|ic)\b|is an allergen\b)", re.I)


def _is_advice_against(line, match, wording):
    """True when the line tells people to leave this item out."""
    cue = wording.search(line[:match.start()])
    against = bool(cue) and not _UNDONE.search(line[:cue.start()])
    rest = line[match.end():]
    if _FREE.match(rest):
        return not against      # "peanut-free" is safe, "not peanut-free" is not
    return against or bool(_ABOUT_ALLERGY.match(rest))


def _risky(pattern, line, wording):
    """The first mention on this line that is not advice against it."""
    return next((m for m in re.finditer(pattern, line, re.I) if not _is_advice_against(line, m, wording)), None)


def review_output(text, allergies="", injuries=""):
    """List every line an adult should check. A match is a prompt to look, not proof of a problem."""
    lines = [line.strip(" -*|#") for line in text.splitlines() if line.strip()]
    searches = [(f"Listed allergy '{item}', found", rf"\b(?:{words})\w*", _AGAINST_FOOD) for item, words in allergen_words(allergies).items()]
    searches += [(f"Check this with the {part} injury, found", rf"\b(?:{INJURY_MOVES[part][2]})\b", _AGAINST_MOVE) for part, _ in injury_limits(injuries)]
    searches.append(("Mentions", rf"\b(?:{REVIEW_ITEMS})\b", _AGAINST_FOOD))
    return [f"{label} '{match.group(0)}': \"{line[:200]}\"" for label, pattern, wording in searches for line in lines
            if (match := _risky(pattern, line, wording))]
