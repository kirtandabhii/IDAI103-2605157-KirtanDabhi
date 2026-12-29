"""Football moments CoachBot can stage. People wrote the football; Gemini fits it to the real opponent.

The pitch is 68 m wide (x) and 105 m long (y). Our team always attacks towards y = 105.
An option's target is a teammate's role or a point on the pitch.
"""
from dataclasses import dataclass, field

ROLE_FOR = {"Goalkeeper": "GK", "Centre-back": "RCB", "Full-back": "RB", "Midfielder": "RCM", "Winger": "RW", "Striker": "ST"}


@dataclass(frozen=True)
class Moment:
    id: str
    position: str
    title: str
    situation: str                 # told to Gemini, and shown if Gemini's story is missing
    ours: bool                     # True when our team has the ball
    ball: tuple
    hero: tuple
    options: tuple                 # three of (short label, target)
    before: tuple                  # where the ball was a moment ago, for the lead-in
    mates: dict = field(default_factory=dict)    # teammates moved to exact places
    rivals: tuple = ()             # places that must have an opponent
    ahead: tuple = ()              # (attackers, defenders) between the ball and the goal, keepers not counted
    space: int = 0                 # metres around the player that opponents leave free
    facing: tuple = ()             # what the player looks at first, if not towards the options


def _m(position, id, title, situation, ours, ball, hero, options, before, mates=None, rivals=(), ahead=(),
       space=0, facing=()):
    return Moment(id, position, title, situation, ours, ball, hero, tuple(options), before, mates or {}, tuple(rivals),
                  ahead, space, facing)


MOMENTS = [
    # Goalkeeper
    _m("Goalkeeper", "gk_backpass", "Back-pass under pressure", "A teammate rolls the ball back and a forward is closing fast.",
       True, (34, 9), (34, 8), [("Play short to your centre-back", "LCB"), ("Clip it to your full-back", "RB"), ("Go long to your striker", "ST")],
       (44, 24), {"LCB": (18, 16), "RCB": (50, 16), "DM": (27, 33)}, [(36, 20), (21, 27)]),
    _m("Goalkeeper", "gk_over_top", "Ball over the top", "They play it behind your defence and their striker is chasing it.",
       False, (36, 27), (34, 11), [("Rush out and clear it", (36, 24)), ("Hold at the edge of your area", (34, 15)), ("Drop back to your line", (34, 3))],
       (30, 56), {"RCB": (43, 31), "LCB": (26, 32)}, [(38, 33)], ahead=(0, 0)),
    _m("Goalkeeper", "gk_cross", "Cross coming in", "Their winger is at the byline with two runners arriving.",
       False, (60, 9), (35, 2.5), [("Come and claim it", (42, 7)), ("Guard your near post", (38.5, 1.5)), ("Stay central on your line", (34, 1.5))],
       (62, 28), {"RCB": (39, 9), "LCB": (31, 9)}, [(41, 11), (28, 10)]),
    _m("Goalkeeper", "gk_one_v_one", "One against one", "Their striker is through with only you to beat.",
       False, (33, 23), (34, 7), [("Close the gap fast", (33.5, 17)), ("Set yourself and wait", (34, 9)), ("Show them the far side", (30, 9))],
       (31, 44), {"RCB": (40, 29), "LCB": (25, 30)}, [(33, 24.5)], ahead=(0, 0)),
    _m("Goalkeeper", "gk_launch", "Ball in your hands", "You have caught it and they still have players forward.",
       True, (34, 12), (34, 11), [("Throw it early to your winger", "LW"), ("Roll it out to your full-back", "RB"), ("Hold it and slow things down", (34, 14))],
       (52, 12), {"LW": (10, 48), "RB": (59, 24), "DM": (24, 36)}, [(30, 26), (44, 30), (52, 33)]),
    # Centre-back
    _m("Centre-back", "cb_first_pass", "First pass forward", "You have the ball and one forward is pressing you.",
       True, (42, 22), (42, 21), [("Pass into your holding midfielder", "DM"), ("Go wide to your full-back", "RB"), ("Carry it forward yourself", (47, 36))],
       (26, 20), {"DM": (33, 34), "RB": (61, 32)}, [(39, 30), (35, 42)]),
    _m("Centre-back", "cb_dropping", "Their striker drops deep", "The striker you are marking drops towards the ball.",
       False, (30, 54), (41, 30), [("Follow them tightly", (37, 38)), ("Hold the defensive line", (41, 29)), ("Step in front to intercept", (34, 43))],
       (20, 60), {"LCB": (27, 29)}, [(36, 41), (50, 34)]),
    _m("Centre-back", "cb_box", "Defending the box", "A cross is coming and there are runners at both posts.",
       False, (8, 14), (36, 8), [("Attack the near post", (29, 6)), ("Hold the middle", (34, 8)), ("Pick up the back-post runner", (43, 7))],
       (9, 32), {"LCB": (31, 13), "RB": (47, 12)}, [(27, 6.5), (44, 9)]),
    _m("Centre-back", "cb_two_v_one", "Two against you", "They break with a runner alongside the ball.",
       False, (31, 43), (38, 29), [("Back off and delay", (37, 20)), ("Step up and tackle", (32, 38)), ("Cut out the runner", (46, 28))],
       (30, 66), {"LCB": (14, 50), "RB": (60, 58), "LB": (10, 58), "DM": (34, 60)}, [(50, 40)], ahead=(1, 1)),
    _m("Centre-back", "cb_space", "Nobody presses you", "They have dropped off and left you time on the ball.",
       True, (43, 42), (43, 41), [("Drive into the space", (44, 58)), ("Switch it to the far winger", "LW"), ("Slide it into midfield", "RCM")],
       (28, 38), {"LW": (6, 70), "RCM": (49, 57)}, [(42, 64), (51, 63)], space=14),
    # Full-back
    _m("Full-back", "fb_overlap", "Your winger has it", "Your winger faces their defender and you are behind the play.",
       True, (58, 72), (60, 57), [("Overlap on the outside", (65, 84)), ("Run inside instead", (49, 82)), ("Stay and protect", (56, 56))],
       (45, 56), {"RW": (58, 71)}, [(60, 78), (52, 80)]),
    _m("Full-back", "fb_one_v_one", "Winger running at you", "Their quickest player is facing you up out wide.",
       False, (59, 31), (57, 24), [("Show them down the line", (62, 22)), ("Force them inside", (53, 25)), ("Go and win it now", (58.5, 28.5))],
       (50, 52), {"RCB": (43, 19)}, [(59.3, 32.5), (46, 26)]),
    _m("Full-back", "fb_trapped", "Pinned to the touchline", "You receive it wide and two of them close in.",
       True, (65, 40), (65, 39), [("Play inside to midfield", "RCM"), ("Knock it down the line", "RW"), ("Go back to your centre-back", "RCB")],
       (44, 26), {"RCM": (52, 44), "RW": (63, 62), "RCB": (46, 27)}, [(62, 46), (57, 37)]),
    _m("Full-back", "fb_back_post", "Danger at the back post", "The ball is on the far side and a winger is behind you.",
       False, (7, 16), (51, 9), [("Mark the winger tightly", (55, 8)), ("Tuck in and cover the middle", (43, 7)), ("Stay between the two", (49, 8))],
       (12, 38), {"RCB": (37, 8)}, [(57, 10), (40, 11)]),
    _m("Full-back", "fb_lost_it", "You have just lost it", "Your team loses the ball while you are high up the pitch.",
       False, (45, 68), (59, 71), [("Press the ball straight away", (48, 68)), ("Sprint back into line", (54, 40)), ("Block the pass out wide", (59, 58))],
       (54, 76), {"RCM": (41, 74)}, [(44.5, 66.5), (62, 55)]),
    # Midfielder
    _m("Midfielder", "mf_back_to_goal", "Someone on your back", "The ball is coming to you with an opponent tight behind.",
       True, (42.6, 45), (44, 50), [("Set it back first time", "DM"), ("Turn away from the pressure", (52, 58)), ("Flick it round to your winger", "RW")],
       (41, 30), {"DM": (35, 41), "RW": (60, 64)}, [(45, 53), (36, 57), (30, 37), (53, 37)], facing=(41, 30)),
    _m("Midfielder", "mf_break", "Three against three", "You are carrying the ball on the break with runners either side.",
       True, (38, 62), (38, 61), [("Release your winger", "RW"), ("Slide in your striker", "ST"), ("Keep driving at them", (37, 77))],
       (40, 40), {"RW": (57, 74), "ST": (28, 76)}, [(37, 75), (52, 79), (25, 80)], ahead=(2, 3)),
    _m("Midfielder", "mf_protect_lead", "Protecting a lead", "You are a goal up, it is late, and they are chasing the ball.",
       True, (46, 55), (46, 54), [("Keep it with your holding midfielder", "DM"), ("Play into the corner", "RW"), ("Look for the second goal", "ST")],
       (34, 42), {"DM": (36, 45), "RW": (62, 78)}, [(42, 60), (52, 58)]),
    _m("Midfielder", "mf_runner", "A runner goes past you", "They have the ball and a midfielder runs behind you.",
       False, (27, 46), (39, 39), [("Track the runner", (43, 27)), ("Press the ball", (30, 43)), ("Hold the middle", (36, 32))],
       (18, 56), {"DM": (30, 34)}, [(43, 36), (52, 33)], facing=(27, 46)),
    _m("Midfielder", "mf_trigger", "A heavy touch", "Their centre-back takes a loose touch facing their own goal.",
       False, (44, 82), (43, 68), [("Jump and press", (44, 79)), ("Block the pass into midfield", (39, 72)), ("Hold your position", (42, 62))],
       (30, 86), {"ST": (30, 82)}, [(45, 84), (35, 71)]),
    # Winger
    _m("Winger", "wg_isolated", "Alone with their full-back", "You have the ball out wide and only one defender near you.",
       True, (60, 75), (60, 74), [("Go outside to the byline", (65, 92)), ("Cut inside towards goal", (48, 85)), ("Wait for your full-back", "RB")],
       (45, 62), {"RB": (62, 60)}, [(59, 80), (47, 90)]),
    _m("Winger", "wg_far_post", "Cross from the far side", "Your other winger is about to cross.",
       True, (8, 90), (57, 86), [("Attack the back post", (40, 98)), ("Arrive at the edge of the area", (46, 88)), ("Stay wide for the loose ball", (60, 93))],
       (12, 72), {"LW": (8, 89), "ST": (33, 93)}, [(42, 95), (30, 97)]),
    _m("Winger", "wg_track", "Their full-back goes", "Their full-back sprints past you while a teammate has the ball.",
       False, (50, 47), (58, 50), [("Track the full-back", (63, 30)), ("Press the ball", (52, 48.5)), ("Stay up for the counter", (56, 62))],
       (40, 58), {"RB": (55, 26)}, [(63, 43), (57, 30)]),
    _m("Winger", "wg_byline", "At the byline", "You have beaten your defender and reached the byline.",
       True, (56, 100), (56.5, 99), [("Cut it back to midfield", "RCM"), ("Drive it across the front post", "ST"), ("Shoot from the angle", (36.5, 105))],
       (62, 82), {"RCM": (41, 88), "ST": (38, 98)}, [(52, 96), (36, 96), (44, 93)]),
    _m("Winger", "wg_press", "Pressing their full-back", "Their full-back receives it facing their own goal.",
       False, (61, 88), (53, 76), [("Press at full speed", (60, 85)), ("Curve to block the inside pass", (54, 85)), ("Drop and cover the space", (55, 66))],
       (42, 92), {"RCM": (46, 74)}, [(61, 90), (48, 80)]),
    # Striker
    _m("Striker", "st_run", "Your midfielder looks up", "Your midfielder has time and is looking for you.",
       True, (44, 58), (35, 75), [("Run in behind", (45, 92)), ("Come short for it", (39, 66)), ("Pin the centre-back", (33, 78))],
       (32, 48), {"RCM": (44, 57)}, [(35, 79), (45, 80)], facing=(44, 58)),
    _m("Striker", "st_edge", "Edge of the area", "You receive it at the edge of the area with defenders close.",
       True, (36, 86), (36, 85), [("Shoot early", (36, 105)), ("Lay it off to midfield", "RCM"), ("Slip in your winger", "RW")],
       (46, 70), {"RCM": (44, 77), "RW": (52, 89)}, [(34, 91), (41, 92), (30, 88)], facing=(40, 97)),
    _m("Striker", "st_cross", "Winger about to cross", "Your winger is ready to cross and you have to choose your run.",
       True, (62, 93), (36, 90), [("Attack the near post", (38.5, 100)), ("Peel to the back post", (28, 99)), ("Pull back to the spot", (34, 93))],
       (60, 76), {"RW": (62, 92)}, [(37, 96), (30, 95)], facing=(52, 96)),
    _m("Striker", "st_press", "Their goalkeeper has it", "Their goalkeeper is on the ball with both centre-backs open.",
       False, (34, 99), (37, 84), [("Sprint straight at the keeper", (34.5, 95)), ("Curve to block one side", (43, 93)), ("Drop on to their midfielder", (34, 74))],
       (48, 88), {}, [(48, 92), (20, 92), (34, 78)]),
    _m("Striker", "st_last_man", "One defender left", "You break with the ball and a teammate sprints alongside.",
       True, (39, 66), (39, 65), [("Take the defender on", (45, 81)), ("Pass to your teammate", "LW"), ("Slow down and hold it", (43, 63))],
       (36, 44), {"LW": (19, 70)}, [(35, 77)], ahead=(1, 1)),
]
BY_MOMENT = {m.id: m for m in MOMENTS}
MATCH_POSITIONS = list(ROLE_FOR)


# When each option is the right one, in the same order as the options. Gemini weighs these against the opponent.
BEST_WHEN = {
    "gk_backpass": ("the forward is alone or slow to arrive", "they press the middle and leave the wide players free", "they commit many players to the press"),
    "gk_over_top": ("the pass is overhit or their striker is slow", "a defender can still get back to the ball", "their striker will reach it first"),
    "gk_cross": ("the cross hangs in the air and you have a clear path", "their winger likes to shoot or drive it low and early", "they have strong headers and the six-yard box is crowded"),
    "gk_one_v_one": ("their striker takes heavy touches or looks down", "their striker is quick and likes to go round keepers", "their striker is strongly one-footed or a defender is recovering"),
    "gk_launch": ("they are slow to get back after attacking", "they drop off quickly and let you build", "you are ahead late on or your team is tired and out of shape"),
    "cb_first_pass": ("their midfield stands off and leaves the space in front of it", "they crowd the middle", "their forwards do not chase and nobody steps out to meet you"),
    "cb_dropping": ("their striker turns well and has time, and nobody runs in behind", "they have pace running in behind", "their passes into the striker are slow or easy to read"),
    "cb_box": ("they cross low and early", "their crosses are mixed or their runners arrive late", "they aim deep crosses at a tall player"),
    "cb_two_v_one": ("they are quick and your teammates are getting back", "the player on the ball is slow or has lost control of it", "the player on the ball always looks for the pass"),
    "cb_space": ("they defend deep and will not come out", "they crowd one side of the pitch", "their midfield is stretched and leaves space between the lines"),
    "fb_overlap": ("their full-back gets little help", "their full-back is dragged wide and leaves a gap inside", "they are quick on the counter-attack"),
    "fb_one_v_one": ("their winger wants to cut inside to shoot", "their winger is quick on the outside and crosses well", "their winger takes heavy touches or has no support"),
    "fb_trapped": ("they leave the middle open when they press wide", "they push many players up and leave space behind", "their press is organised and both forward passes are covered"),
    "fb_back_post": ("they aim deep crosses at that winger", "they attack the middle with several runners", "you cannot tell yet whether they will cross deep or short"),
    "fb_lost_it": ("they are slow on the ball or have few passes on", "they counter quickly and directly", "they always look for their winger first"),
    "mf_back_to_goal": ("the marker is tight and quick, or several players press together", "the marker dives in, is slow to turn or has no cover behind", "they squeeze the middle and leave the wide areas open"),
    "mf_break": ("their defenders stay narrow", "they hold a high line or their centre-backs are slow", "their defenders keep backing off and nobody meets you"),
    "mf_protect_lead": ("they chase one at a time or are tired", "they press in numbers and can win it in midfield", "they have thrown so many forward that few are left at the back"),
    "mf_runner": ("they look for early passes to runners", "the player on the ball has time and is their best passer", "they play through the middle and a teammate can pick up the runner"),
    "mf_trigger": ("their defenders are shaky on the ball and your team is up in support", "they like to play out through midfield", "they want you to chase so that they can go long over you"),
    "wg_isolated": ("their full-back is slow or shows you the outside", "their full-back guards the line or their middle is thin", "a second defender is coming across and your full-back is free"),
    "wg_far_post": ("they watch the ball and forget the far side", "they defend very close to their own goal", "they head crosses clear but do not collect the loose ball"),
    "wg_track": ("their full-backs attack a lot and cross well", "the player on the ball is slow or under no control", "they leave big gaps behind that full-back and your own full-back is covering"),
    "wg_byline": ("their defenders all run back towards their own goal", "their defenders are square and slow to react", "their goalkeeper leaves the near side open"),
    "wg_press": ("their full-back is weak on the ball", "they always try to play back inside", "they go long early or beat a press easily"),
    "st_run": ("they hold a high line or their centre-backs are slow", "they defend deep with no space behind", "one centre-back always follows you and a teammate can use the gap"),
    "st_edge": ("they stand off and leave a sight of goal", "they throw bodies in front of the ball", "their defenders all step towards you and leave the side open"),
    "st_cross": ("their centre-backs are slow to react or the crosses come low", "their defenders watch the ball and drift to the near side", "they all drop close to their goalkeeper"),
    "st_press": ("their goalkeeper is poor with the ball at their feet", "they always build through one centre-back", "they are calm at the back and look for their midfielder"),
    "st_last_man": ("the last defender is slow or off balance", "the last defender rushes out to the ball", "nobody is recovering and your support is close behind"),
}


def moments_for(position):
    return [m for m in MOMENTS if m.position == position]


# A finished example in the same shape Gemini returns, so the app can be tried without a key.
SAMPLE_POSITION = "Midfielder"
SAMPLE = {
    "headline": "They press high and tire late",
    "shape": "4-3-3", "press": "high",
    "moments": [
        dict(moment="mf_back_to_goal", minute=12, us=0, them=0, best="A",
             story="They have come out flying. Your centre-back fires it into you and a shirt is already on your back.",
             look_for="Did you check your shoulder before the ball came?",
             why="Against a hard press the extra touch is what they want. One pass back and their midfield is facing the wrong way.",
             if_a="It goes back first time and you spin away. The presser is out of the game.",
             if_b="You turn into space if you saw it early. If not, they have the ball and three runners.",
             if_c="A lovely idea. The pass has to be perfect with someone that close."),
        dict(moment="mf_trigger", minute=31, us=0, them=1, best="A",
             story="A goal down. Their centre-back lets it run under their foot, just in front of you.",
             look_for="Can they see up the pitch, or only their own goal?",
             why="A loose touch facing their own goal is the best pressing chance you will get. Two seconds later it is gone.",
             if_a="You arrive with the ball still loose and it is hurried out of play.",
             if_b="You shut the easy pass, but they have time to settle.",
             if_c="You keep your shape. They keep the ball."),
        dict(moment="mf_break", minute=58, us=1, them=1, best="A",
             story="Level now, and suddenly the pitch opens up. Three of you, three of them, and you have the ball.",
             look_for="Which defender has turned their hips?",
             why="The wide defender has to choose between you and your winger. Pass just as they step towards you.",
             if_a="Your winger is in behind with the angle to square it.",
             if_b="It is on, but the covering defender is close to that line.",
             if_c="The middle defender must come to you. Carry on for too long and the passes close."),
        dict(moment="mf_runner", minute=71, us=1, them=1, best="A",
             story="Legs are heavy. You are watching the ball when a yellow boot flashes past your shoulder.",
             look_for="Where did the player you were near go?",
             why="Your holding midfielder can deal with the ball. Nobody else has seen that run.",
             if_a="You go with the run and the pass never comes.",
             if_b="You close the ball, and it is slipped straight into the space you left.",
             if_c="You block the middle, but the runner has gone round the side."),
        dict(moment="mf_protect_lead", minute=86, us=2, them=1, best="A",
             story="You are in front with four minutes left. They are running at everything.",
             look_for="Who is free without you having to force it?",
             why="They are tired and chasing. Every simple pass costs them another sprint and costs you nothing.",
             if_a="Safe, simple, and another ten seconds gone.",
             if_b="The corner is a good place to be, if your winger has support.",
             if_c="It could finish the game. It could also start their last attack."),
    ],
}
