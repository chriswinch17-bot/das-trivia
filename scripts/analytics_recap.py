"""Weekly Recap and Trophy Case for EquipoGPT Analytics (called by build_analytics.py).

WEEKLY RECAP (tab=recap): one write-up per finished week of the current season, in EquipoGPT's own voice
(owner, 2026-12-07: "cut throat and outright disrespectful if need be", or hype people up when they earned it).
Every fact in it comes from the data (scores, results, pre-week odds, starters' points); only the opinions are
EquipoGPT's. Lines are picked from phrase banks with a fixed seed per week, so a rebuild writes the same recap.
Estimated weeks (2026-27 weeks 1-3) never get blowout / nail-biter awards, like everywhere else.

TROPHY CASE (tab=trophies): a shelf per manager. Championships, runner-up and third-place trophies and #1 seeds come
from seasons.json; record trophies (most / fewest wins, losses, trades, best week) are worked out from the data;
data/trophies_custom.json holds the owner's own additions (Winch's pre-dynasty titles, Victor's spoof shelf).
"""

import json
import random
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def fmt(x, est=False):
    s = f"{x:.1f}".rstrip("0").rstrip(".")
    return ("≈" if est else "") + s


def pick(rng, options, **kw):
    return rng.choice(options).format(**kw)


# ---------------------------------------------------------------------------------------------------------------
# phrase banks. {w} winner, {l} loser, {wp}/{lp} scores, {m} margin, {name} the subject, {pts} a score, {p} player
# ---------------------------------------------------------------------------------------------------------------
OPENERS = [
    "EquipoGPT here. I watched every game of week {week} so you didn't have to. Some of you should be embarrassed.",
    "Week {week} is in the books, and I have notes. Mostly insults.",
    "Good morning to everyone except the bottom half of this league. Week {week}, let's go.",
    "I crunched every number from week {week}. Then I crunched them again because I couldn't believe some of them.",
    "Week {week} recap, powered by 100% data and 0% mercy.",
    "Another week, another set of managers who should hand their phone to someone responsible. Week {week}:",
    "I've run 10,000 simulations of week {week}. In none of them did some of you look competent.",
]

MVP = [
    "{name} dropped {pts}. That's not a fantasy score, that's a statement. Somebody frame this lineup.",
    "{name} put up {pts} and I need everyone to stand up. The rest of you were playing checkers.",
    "{pts} from {name}. I'm not saying I'm in love, but I've rewatched the box score four times.",
    "{name} with {pts}. Locked every right game like they had next week's newspaper. Glazing is deserved here.",
    "Top score of the week: {name}, {pts}. The league is lucky this manager doesn't charge admission.",
    "{name} hung {pts} on the board. Elite. Generational. Hall of Fame. First ballot. Tonight.",
]

BUM = [
    "{name} scored {pts}. I've seen better production from a bench that's actually just a bench.",
    "{pts} from {name}. Lowest in the league. Respectfully, what was the plan?",
    "{name} with {pts}. I've seen screensavers with more activity.",
    "Bottom of the barrel: {name}, {pts}. You didn't lose a matchup, you lost an argument with reality.",
    "{name} posted {pts}. Somewhere a waiver-wire player is crying, benched for this.",
    "{pts}. That's it. That's the whole {name} experience this week. Delete the app for a few days.",
]

CHOKE = [
    "{name} scored {pts} and still lost. That beats {beat} other teams. Brutal. Chin up.",
    "{pts} would've won {beat} of the other matchups. {name} drew the short straw. The schedule is a hater.",
    "{name} put up {pts} and lost anyway. That's not a choke, that's a robbery. Call the cops.",
    "Spare a thought for {name}: {pts} points, an L, and a schedule that clearly has a personal problem with them.",
]

LUCKY = [
    "{name} won with {pts}. {pts}! That loses to {lost_to} other teams. Go buy a lottery ticket.",
    "{name} stole a W with {pts}. The fantasy gods owe nobody anything, and yet here we are.",
    "A win is a win, but {name} winning with {pts} is a crime with no witnesses.",
    "{name} with {pts} and a win. I've checked the math. It's legal. It's just disgusting.",
]

UPSET = [
    "My model gave {w} a {dog}% chance against {l}. {w} said 'run it anyway' and won. I'm recalibrating.",
    "{l} was a {fav}% favourite and still lost to {w}. Folding like a lawn chair.",
    "Upset alert: {w} took down {l} as a {dog}% underdog. {l}, that's on you.",
    "{fav}% to win and {l} found a way to lose. Honestly impressive. {w}, take a bow.",
]

CLOSE = [
    "{w} beat {l} by {m}. One locked game either way and this flips. Heart rates everywhere.",
    "{m} points. That's the gap between {w} celebrating and {l} staring at the ceiling all night.",
    "{w} over {l} by {m}. If you're {l}, you're replaying every lock decision in your head right now.",
]

BLOWOUT = [
    "{w} beat {l} by {m}. That's not a matchup, that's a public execution.",
    "{w} {wp}, {l} {lp}. A {m}-point margin. {l} should be legally required to apologise.",
    "{m}-point beatdown, {w} over {l}. Somebody check on {l}. Actually don't, let them think about it.",
    "{w} won by {m}. {l} was mathematically eliminated by Tuesday.",
]

CARRY = [
    "{p} put {pts} on the board for {name}. That's a carry job. Pay up.",
    "{p} with {pts} for {name}. Single-handedly. Somebody find a cape.",
    "Player of the week: {p}, {pts} for {name}. Lock of the year, honestly.",
]

DUD = [
    "{name} started {p}, who gave back {pts}. You didn't start a player, you started a rumour.",
    "{p}: {pts} in {name}'s lineup. Bench. Trade. Write a strongly worded letter.",
    "{name} trusted {p} and got {pts}. Trust issues are justified now.",
]

GAME_GREAT_WIN = [
    "{w} {wp}, {l} {lp}. {w} came in hot and never cooled down.",
    "{w} cooked {l}, {wp} to {lp}. Clean. Surgical. Beautiful.",
    "{w} ({wp}) over {l} ({lp}). {w} looks like a real problem for the rest of you.",
]
GAME_BAD_LOSS = [
    "{w} {wp}, {l} {lp}. {l} didn't show up. Didn't call. Didn't text.",
    "{l} posted {lp} against {w}. I'd say 'better luck next week' but luck isn't the problem.",
    "{w} beat {l}, {wp} to {lp}. {l}'s lineup looked like it was set by autopilot.",
]
GAME_PLAIN = [
    "{w} beat {l}, {wp} to {lp}. Business as usual.",
    "{w} {wp}, {l} {lp}. Nothing fancy, just a W.",
    "{w} handled {l}, {wp}-{lp}.",
    "{w} over {l}, {wp} to {lp}. {l} competed. Competing doesn't count.",
]

STREAK_HOT = [
    "{name} is {rec} and hasn't lost since the season started. Somebody stop this. Anybody.",
    "{name} at {rec}. I've stopped making jokes. I'm just taking notes.",
]
STREAK_COLD = [
    "{name} is {rec}. Still winless. At this point it's a lifestyle.",
    "{name} sits at {rec}. The good news: there's nowhere to go but up. The bad news: I've said that before.",
]

VICTOR_LOSS = [
    "And Victor lost. I could write a joke here but the scoreboard already did.",
    "Victor took another L. Nobody is surprised, least of all Victor.",
    "Victor lost again. The Worst Dynasty Teams board stays undefeated.",
]
VICTOR_WIN = [
    "Victor won. Even a broken clock is right twice a day. Enjoy it, Vic.",
    "Victor got a W this week. I've double-checked. It counts.",
]
WINCH_WIN = [
    "Equipo won, as 3X champs tend to do. Moving on.",
    "Equipo took care of business. You're welcome for the entertainment.",
]
WINCH_LOSS = [
    "Equipo lost. I'm reviewing the tape for stat-correction fraud.",
    "Equipo took an L. Clearly rigged. I'll be filing a complaint with myself.",
]

HEADLINES = {
    "upset": ["UPSET CITY: {w} SHOCKS {l}", "{l} FOLDS AS THE {fav}% FAVOURITE", "NOBODY SAW {w} COMING"],
    "blowout": ["{w} BURIES {l} BY {m}", "WEEK {week}: A {m}-POINT CRIME SCENE", "{l} GETS SENT TO THE SHADOW REALM"],
    "mvp": ["{name} GOES NUCLEAR WITH {pts}", "{pts}: {name} SETS THE LEAGUE ON FIRE", "ALL HAIL {name}"],
    "close": ["{w} SURVIVES {l} BY {m}", "PHOTO FINISH: {w} BY {m}"],
}


# ---------------------------------------------------------------------------------------------------------------
def build_recaps(label, games, names, teams, pregame, starters, est_weeks):
    """games: this season's matchups (site/data/matchups.json rows). pregame: {(week, favourite, underdog): pct}.
    starters: {(week, manager): [(player name, points), ...]}. Returns newest week first."""
    by_week = defaultdict(list)
    for g in games:
        by_week[g["week"]].append(g)
    record = defaultdict(lambda: [0, 0, 0])
    out = []
    for week in sorted(by_week):
        rng_seed = f"{label}-recap-{week}"
        R = lambda key: random.Random(f"{rng_seed}-{key}")   # noqa: E731  one stable stream per section
        gs = by_week[week]
        est = week in est_weeks
        for g in gs:
            if g["tie"]:
                record[g["winner"]][2] += 1; record[g["loser"]][2] += 1
            else:
                record[g["winner"]][0] += 1; record[g["loser"]][1] += 1
        scores = {}
        for g in gs:
            scores[g["winner"]] = g["winner_points"]; scores[g["loser"]] = g["loser_points"]
        avg = sum(scores.values()) / len(scores)
        n = lambda mid: names[mid]                               # noqa: E731
        f = lambda x: fmt(x, est)                                # noqa: E731
        rec = lambda mid: "-".join(str(v) for v in (record[mid] if record[mid][2] else record[mid][:2]))  # noqa: E731

        awards, lines = [], []
        top = max(scores, key=scores.get)
        low = min(scores, key=scores.get)
        awards.append({"key": "mvp", "icon": "👑", "title": "Manager of the Week", "manager": top, "pts": scores[top],
                       "line": pick(R("mvp"), MVP, name=n(top), pts=f(scores[top]))})
        awards.append({"key": "bum", "icon": "🗑️", "title": "Bum of the Week", "manager": low, "pts": scores[low],
                       "line": pick(R("bum"), BUM, name=n(low), pts=f(scores[low]))})

        losers = [g for g in gs if not g["tie"]]
        if losers:
            ch = max(losers, key=lambda g: g["loser_points"])
            beat = sum(1 for m, s in scores.items() if m not in (ch["loser"], ch["winner"]) and s < ch["loser_points"])
            if beat >= 5:
                awards.append({"key": "choke", "icon": "😤", "title": "Robbed of the Week", "manager": ch["loser"],
                               "pts": ch["loser_points"],
                               "line": pick(R("choke"), CHOKE, name=n(ch["loser"]), pts=f(ch["loser_points"]), beat=beat)})
            lk = min(losers, key=lambda g: g["winner_points"])
            lost_to = sum(1 for m, s in scores.items() if m not in (lk["winner"], lk["loser"]) and s > lk["winner_points"])
            if lost_to >= 5:
                awards.append({"key": "lucky", "icon": "🍀", "title": "Luckiest Win", "manager": lk["winner"],
                               "pts": lk["winner_points"],
                               "line": pick(R("lucky"), LUCKY, name=n(lk["winner"]), pts=f(lk["winner_points"]), lost_to=lost_to)})

        # biggest upset against EquipoGPT's pre-week odds
        ups = []
        for g in losers:
            pct = pregame.get((week, g["loser"], g["winner"]))
            if pct and pct >= 60:
                ups.append((pct, g))
        upset = max(ups, key=lambda x: x[0]) if ups else None
        if upset:
            pct, g = upset
            awards.append({"key": "upset", "icon": "🚨", "title": "Upset of the Week", "manager": g["winner"],
                           "line": pick(R("upset"), UPSET, w=n(g["winner"]), l=n(g["loser"]), fav=pct, dog=100 - pct)})

        clean = [g for g in losers if not est and not g["result_differs_from_score"]]
        close = min(clean, key=lambda g: g["winner_points"] - g["loser_points"]) if clean else None
        blow = max(clean, key=lambda g: g["winner_points"] - g["loser_points"]) if clean else None
        if close and close["winner_points"] - close["loser_points"] < 25:
            m = close["winner_points"] - close["loser_points"]
            awards.append({"key": "close", "icon": "😰", "title": "Nail-biter", "manager": close["winner"],
                           "line": pick(R("close"), CLOSE, w=n(close["winner"]), l=n(close["loser"]), m=fmt(m))})
        if blow and blow["winner_points"] - blow["loser_points"] >= 100:
            m = blow["winner_points"] - blow["loser_points"]
            awards.append({"key": "blowout", "icon": "💀", "title": "Blowout of the Week", "manager": blow["winner"],
                           "line": pick(R("blow"), BLOWOUT, w=n(blow["winner"]), l=n(blow["loser"]), m=fmt(m),
                                        wp=fmt(blow["winner_points"]), lp=fmt(blow["loser_points"]))})

        # best and worst single starters (Sleeper's per-player numbers for the week)
        st = [(pts, p, mid) for mid in scores for p, pts in starters.get((week, mid), []) if p]
        if st:
            pts, p, mid = max(st)
            awards.append({"key": "carry", "icon": "🦸", "title": "Carry Job", "manager": mid, "player": p,
                           "line": pick(R("carry"), CARRY, p=p, pts=fmt(pts), name=n(mid))})
            pts, p, mid = min(st)
            if pts <= 15:
                awards.append({"key": "dud", "icon": "🧱", "title": "Dead Weight", "manager": mid, "player": p,
                               "line": pick(R("dud"), DUD, p=p, pts=fmt(pts), name=n(mid))})

        # every game, one line each
        for i, g in enumerate(sorted(gs, key=lambda g: -(g["winner_points"] - g["loser_points"]))):
            w, l, wp, lp = g["winner"], g["loser"], g["winner_points"], g["loser_points"]
            kw = dict(w=n(w), l=n(l), wp=f(wp), lp=f(lp), m=fmt(wp - lp))
            r = R(f"game{i}")
            if g["tie"]:
                text = f"{n(w)} and {n(l)} tied at {f(wp)}. Nobody wins. Least of all the viewers."
            elif wp >= avg + 50:
                text = pick(r, GAME_GREAT_WIN, **kw)
            elif lp <= avg - 50:
                text = pick(r, GAME_BAD_LOSS, **kw)
            else:
                text = pick(r, GAME_PLAIN, **kw)
            for mid, win in ((w, True), (l, False)):
                if mid == "victor":
                    text += " " + pick(r, VICTOR_WIN if win and not g["tie"] else VICTOR_LOSS)
                if mid == "winch":
                    text += " " + pick(r, WINCH_WIN if win and not g["tie"] else WINCH_LOSS)
            lines.append({"winner": w, "loser": l, "wp": wp, "lp": lp, "tie": g["tie"], "text": text,
                          "flagged": g["result_differs_from_score"]})

        # unbeaten / winless runs
        notes = []
        for mid, (wn, ls, _t) in record.items():
            if week >= 3 and ls == 0:
                notes.append(pick(R(f"hot{mid}"), STREAK_HOT, name=n(mid), rec=rec(mid)))
            if week >= 3 and wn == 0:
                notes.append(pick(R(f"cold{mid}"), STREAK_COLD, name=n(mid), rec=rec(mid)))

        # headline: the most dramatic thing that happened
        hr = R("headline")
        if upset and upset[0] >= 75:
            pct, g = upset
            head = pick(hr, HEADLINES["upset"], w=n(g["winner"]).upper(), l=n(g["loser"]).upper(), fav=pct)
        elif blow and blow["winner_points"] - blow["loser_points"] >= 180:
            head = pick(hr, HEADLINES["blowout"], w=n(blow["winner"]).upper(), l=n(blow["loser"]).upper(), week=week,
                        m=fmt(blow["winner_points"] - blow["loser_points"]))
        elif close and close["winner_points"] - close["loser_points"] < 8:
            head = pick(hr, HEADLINES["close"], w=n(close["winner"]).upper(), l=n(close["loser"]).upper(),
                        m=fmt(close["winner_points"] - close["loser_points"]))
        else:
            head = pick(hr, HEADLINES["mvp"], name=n(top).upper(), pts=f(scores[top]))

        out.append({
            "week": week, "estimated": est, "headline": head,
            "intro": pick(R("open"), OPENERS, week=week),
            "average": round(avg, 1),
            "awards": awards, "games": lines, "notes": notes,
            "records": {mid: rec(mid) for mid in scores},
        })
    return out[::-1]


# ---------------------------------------------------------------------------------------------------------------
def build_trophies(seasons, ids, trades, matchups, names, teams):
    custom = json.loads((ROOT / "data" / "trophies_custom.json").read_text(encoding="utf-8")).get("managers", {})
    short = lambda s: f"{s[2:4]}-{s[7:9]}"       # noqa: E731  2023-2024 -> 23-24
    shelves = {m: {"manager": m, "name": names[m], "team": teams.get(m, names[m]), "big": [], "medium": [], "small": []}
               for m in names}
    finished = [s for s in seasons if s["status"] == "complete"]
    for s in finished:
        for t in s["standings"]:
            mid = t["manager"]
            if mid not in shelves:
                continue
            if s.get("champion") == mid:
                shelves[mid]["big"].append({"metal": "gold", "year": short(s["season"]), "title": "Champion",
                                            "team": t["team_name"]})
            elif s.get("runner_up") == mid:
                shelves[mid]["medium"].append({"metal": "silver", "year": short(s["season"]), "title": "Runner-up"})
            elif s.get("third_place") == mid:
                shelves[mid]["medium"].append({"metal": "bronze", "year": short(s["season"]), "title": "3rd place"})
            if t.get("regular_season_rank") == 1:
                shelves[mid]["medium"].append({"metal": "plaque", "year": short(s["season"]), "title": "#1 seed"})
            if t.get("regular_season_rank") == len(s["standings"]):     # owner, 2026-12-07: the ugly Duki Cup
                shelves[mid]["medium"].append({"metal": "duki", "year": short(s["season"]), "title": "Duki Cup (last place)"})

    # record trophies: regular-season wins and losses (every dynasty season, this one so far), trades, best week
    wins, losses = Counter(), Counter()
    for s in seasons:
        for t in s["standings"]:
            wins[t["manager"]] += t["wins"]
            losses[t["manager"]] += t["losses"]
    tr = Counter(m for t in trades for m in t["managers"])
    for m in names:
        tr.setdefault(m, 0)
    first = seasons[0]["season"][:4]

    def award(counter, best, icon, title, fmt_n):
        value = (max if best else min)(counter[m] for m in names)
        holders = [m for m in names if counter[m] == value]
        for m in holders:
            shelves[m]["small"].append({"icon": icon, "title": title, "value": fmt_n(value),
                                        "shared": len(holders) > 1})
    award(wins, True, "trophy", "Most wins in league history", lambda v: f"{v} wins")
    award(losses, True, "skull", "Most losses in league history", lambda v: f"{v} losses")
    award(tr, True, "swap", "Most trades in league history", lambda v: f"{v} trades")
    award(tr, False, "lock", "Fewest trades in league history", lambda v: f"{v} trades")
    clean = [g for g in matchups if not g.get("estimated") and not g["result_differs_from_score"]]
    if clean:
        best = max(clean, key=lambda g: g["winner_points"])
        if best["winner"] in shelves:
            shelves[best["winner"]]["small"].append({"icon": "fire", "title": "Highest-scoring week ever",
                                                     "value": f"{fmt(best['winner_points'])} ({short(best['season'])} wk {best['week']})"})

    for mid, c in custom.items():
        if mid not in shelves:
            continue
        sh = shelves[mid]
        sh["big"] = [{"metal": "gold", "year": b["year"], "title": b.get("title", "Champion"),
                      "topper": b.get("topper", "basketball"), "custom": True} for b in c.get("big", [])] + sh["big"]
        sh["extra"] = c.get("extra", [])
        sh["spoof"] = bool(c.get("spoof"))
        if c.get("banner"):
            sh["banner"] = c["banner"]
        if c.get("fine_print"):
            sh["fine_print"] = c["fine_print"]
    for sh in shelves.values():
        n = len(sh["big"])
        sh.setdefault("banner", f"{n}X CHAMP" if n else "")
        sh["titles"] = n
        sh["take"] = trophy_take(sh)
    order = sorted(shelves.values(), key=lambda s: (s.get("spoof", False), -s["titles"], -len(s["medium"]), -len(s["small"]), s["name"]))
    return {"since": first, "shelves": order}


def trophy_take(sh):
    rng = random.Random(f"take-{sh['manager']}")
    n = sh["titles"]
    duki = sum(1 for m in sh["medium"] if m["metal"] == "duki")
    med = len(sh["medium"]) - duki
    if sh.get("spoof"):
        return "Behold: the most decorated loser in Das League history. Every trophy here was earned. Spiritually."
    if sh["manager"] == "winch":
        return "Three rings. Count them. Then count yours. I'll wait."
    if n >= 2:
        return rng.choice(["Multiple titles. This is what a dynasty looks like.", "Rings on rings. Respect the shelf."])
    if n == 1:
        return rng.choice(["One ring. Earned it. Now do it again.", "A champion. Forever. Nobody can take that away. Except next season."])
    if duki and not med:
        lines = ["The Duki Cup. Ugly cup for an ugly season. It's the only thing on this shelf, and it earned its spot.",
                 "Nothing shiny here. Just the Duki Cup, staring back. Every morning. As a reminder.",
                 "One trophy, and it smells. Dead last gets you the Duki Cup and a group chat that never forgets."]
        return lines[{"ricky": 0, "jacobo": 1, "joey": 2}.get(sh["manager"], rng.randrange(len(lines)))]
    if duki:
        return rng.choice(["Some real hardware, and also a Duki Cup. Range. Terrible, terrible range.",
                           "From the podium to the Duki Cup. This shelf has seen things."])
    if med:
        return rng.choice(["Close. So close. Close doesn't get a parade.", "Plenty of hardware, zero rings. The shelf is begging."])
    if sh["small"]:
        return rng.choice(["The only trophies here are for records. Not all of them are good ones.",
                           "Technically a trophy case. Technically."])
    return rng.choice(["Empty shelf. Lots of room for activities.", "Dust. Just dust. Somebody bring a trophy, or at least a plant."])
