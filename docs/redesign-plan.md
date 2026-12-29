# CoachBot AI: redesign plan

## What was wrong
The app had one strong idea (coach and player make the same decision, then compare) buried in club admin software. Restyling it five times never changed that.

| Screen | Words | Things to press |
|---|---|---|
| Old Home | 183 | 28 |
| Old Training | 159 | 32 |
| New Match | 15 | 4 |
| New Coach | 11 | 7 |

## The idea
**The tunnel.** The app opens behind your player, looking out at the lit pitch. One sentence, one button: Walk out.

**The shirt.** When the coach passes the phone, the screen becomes the back of the player's shirt. The same shirt is their profile in the squad.

## Rules for every screen
1. One main action.
2. About 30 words or fewer.
3. No sidebar, no tables, no boxes, no long forms.
4. Anything extra is one tap away, never on the first view.

## Where everything goes
| Today | New home |
|---|---|
| Home, Fixtures | **Match.** The next opponent is the opening sentence. Tap it to add or change a fixture |
| Squad, Progress, saved plans | **Squad.** One shirt per player. Swipe or use the arrows for the next player, tap the score for their history and plans, tap Everyone for the whole team |
| Training, all ten tools | **Coach.** Train, Recover, Think or Eat, then no more than three questions. Everything else is filled in from the player and shown as one line you can change |
| Settings, delete everything | Tap the club name |
| Scouting notes, Build the match, timer choice | Tap the opening sentence. Your last choices are remembered |
| Downloads | At full time, and on the last step of every plan |
| 18+ agreement | Before starting your own club, and before anything is sent to Gemini. The sample match runs on the device and sends nothing |

## Nothing required is lost
| Assignment item | Where it lives |
|---|---|
| Sport, position, age, level | Asked once, when a player is added |
| Injuries or risk areas | "Anything hurting?" in Coach. The plan adapts to it. Only red flags such as a head knock, or a return to training without clearance, stop it |
| Intensity, training style, equipment, length | Length is a question. The rest are filled in and can be changed on the summary line |
| Diet, allergies, calories | Eat, one question each |
| Goal | On the summary line, with a text box |
| The seven other sports | Squad and Coach work for all of them. The match rehearsal is football only, as it is now, and the opening says so and leads to Coach |
| Ten AI features | Train: full-body workout, warm-up and cool-down, tournament countdown, small space. Recover: return-to-training week. Think: tactics, match-day mindset, what would you do. Eat: seven-day food guide, hydration |
| Match written by Gemini, and the match drill | Match, and the button at full time |
| Temperature and top-p | "Tune this answer" on every result, showing the real numbers |
| Validation and the injury block | Unchanged. "Get that checked first" is its own screen |
| Health details never saved | Unchanged |
| Under-18 players | The coach keeps the phone. The shirt screen says "Read this to Noor", there is no clock, and no times are stored |

## Build order
1. **Match:** tunnel, five moments, handover, reveal, full time.
2. **Coach:** the questions and the results, with tuning.
3. **Squad:** shirts, history, adding and editing players and fixtures.
4. **Start and settings:** new club, 18+ agreement, kit colours, no-3D version, keyboard and screen reader use.
5. **Checks:** every existing test, both screen sizes, a real phone, then README and screenshots.

The Python side (prompts, safety checks, Gemini connection) stays as it is. Week plans already arrive as rows, so each day becomes one step. Other plans arrive under headings, so each heading becomes one step, with "Show it all" as a fallback if an answer has none.

## Risks
- The tunnel uses more graphics power. It takes about 12 milliseconds a frame on this Mac, which is enough for 60 a second, but has not been tried on a real phone or an older laptop. Weak devices will get a still picture of it.
- Real Gemini answers have not been seen yet, because no key has been added. Long answers may need trimming to fit one step per screen.
