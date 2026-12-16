"""EquipoGPT Analytics: Das Luck, every team ranked luckiest to unluckiest (called by build_analytics.py).

Same yardstick as the Luck number and Fraud Watch in the Power Rankings:
  earned wins  each week, the share of the other 11 teams you outscored (beat 8 of 11 = 0.73 of a win), added up
  luck         real wins (a tie is half) minus earned wins
One board per season plus an all-time total. Regular season only (matchups.json holds nothing else).
  should-be    the record the scoring deserved: earned wins rounded to whole games, the rest losses
  lucky win    won with a bottom-half score that week
  robbed       lost with a top-half score that week
The example games skip estimated weeks and games whose official winner had fewer points (stat corrections).
"""

import re

# (lowest luck for the tier, lines). A board never repeats a line until its tier's lines run out.
LINES = [
    (1.5, [
        "{name} earned {earned} wins and walked off with {wins}. Somebody check the schedule for fingerprints.",
        "{luck} wins of pure schedule charity. {name} should send thank-you cards to every opponent.",
        "Won {wins}, deserved {earned}. {name} doesn't need a scouting report, just a rabbit's foot.",
        "{name} fell into {luck} extra wins. I ran the numbers twice because I was offended the first time.",
        "The scores say {earned} wins. The record says {wins}. The clover says {name}.",
        "{name} is living proof that you don't have to be good if the other team is worse that week.",
    ]),
    (0.5, [
        "A little help from above: {name} banked {luck} wins more than the scoring earned.",
        "{name} gets {luck} wins of luck. Enough to brag, not enough to frame it.",
        "The schedule likes {name}. Not love, but they've been seen together.",
        "{wins} wins on {earned} wins of work. {name} tips well, I hope.",
        "{name} caught some breaks. {name} will tell you it was strategy.",
        "Slightly blessed. {name} should buy a lottery ticket, a small one.",
    ]),
    (-0.5, [
        "{name} got almost exactly what the scoring deserved. No excuses available.",
        "Dead neutral. Whatever the record says about {name}, it's true.",
        "Luck has no opinion on {name}. Neither good nor bad, just accurate.",
        "{earned} earned, {wins} won. {name} can't blame the schedule and can't thank it either.",
        "{name}: zero conspiracy here. The record is the record.",
        "I looked for a curse on {name}. Nothing. That one's all basketball.",
    ]),
    (-1.5, [
        "{name} is owed about {loss} wins. The schedule is not returning calls.",
        "Minor robbery: {name} earned {earned} and only got {wins}.",
        "{name} keeps running into people having the week of their lives.",
        "The complaints from {name} are, annoyingly, supported by the data.",
        "{loss} wins went missing on the way to {name}. No suspects, eleven persons of interest.",
        "Not cursed, just bruised. {name} deserved a bit better than this.",
    ]),
    (-99, [
        "{name} earned {earned} wins and was handed {wins}. That's not a schedule, that's a mugging.",
        "Down {loss} wins to bad luck alone. Somebody burn some sage for {name}.",
        "{name} broke a mirror under a ladder while starting a black cat at UTIL.",
        "{loss} wins stolen in broad daylight. {name} has a case, and I'm willing to testify.",
        "The schedule looked at {name} and chose violence.",
        "{name} could score 500 and run into a 501. {loss} wins gone, no refunds.",
    ]),
]


def record_text(w, l, t):
    return f"{w}-{l}" + (f"-{t}" if t else "")


def num(x):
    return f"{x:.1f}".rstrip("0").rstrip(".")


def weekly_rows(matchups):
    """One row per team per week: result, share of the other teams outscored, place that week."""
    weeks = {}
    for m in matchups:
        weeks.setdefault((m["season"], m["week"]), []).append(m)
    rows = []
    for (season, week), games in sorted(weeks.items()):
        score = {}
        for m in games:
            score[m["winner"]], score[m["loser"]] = m["winner_points"], m["loser_points"]
        for m in games:
            for me, them, won in ((m["winner"], m["loser"], 1), (m["loser"], m["winner"], 0)):
                others = [p for k, p in score.items() if k != me]
                beat = sum(1 if score[me] > p else 0.5 if score[me] == p else 0 for p in others)
                rows.append({
                    "season": season, "week": week, "manager": me, "opponent": them,
                    "result": "T" if m["tie"] else "W" if won else "L",
                    "real": 0.5 if m["tie"] else won, "earned": beat / len(others),
                    "points": score[me], "opp_points": score[them],
                    "place": 1 + sum(p > score[me] for p in others),
                    "exact": not m.get("estimated") and not m.get("result_differs_from_score"),
                })
    return rows


def example(rows, result, lucky, names):
    """The luckiest win (worst score that still won) or the worst robbery (best score that still lost)."""
    pool = [r for r in rows if r["result"] == result and r["exact"] and (r["earned"] < 0.5 if lucky else r["earned"] > 0.5)]
    if not pool:
        return None
    r = min(pool, key=lambda r: (r["earned"] if lucky else -r["earned"], r["points"] if lucky else -r["points"], r["season"], r["week"]))
    return {"season": r["season"], "week": r["week"], "opponent": names[r["opponent"]],
            "points": r["points"], "opp_points": r["opp_points"], "place": r["place"]}


def board(rows, ids, names, teams, turn):
    out = []
    for mid in ids:
        mine = [r for r in rows if r["manager"] == mid]
        if not mine:
            continue
        real, earned = sum(r["real"] for r in mine), sum(r["earned"] for r in mine)
        count = lambda x: sum(r["result"] == x for r in mine)
        out.append({
            "manager": mid, "name": names[mid], "team": teams.get(mid) or names[mid],
            "record": record_text(count("W"), count("L"), count("T")),
            "should": record_text(int(earned + 0.5), len(mine) - int(earned + 0.5), 0),
            "wins": real, "earned": round(earned, 1), "luck": round(real - earned, 1) + 0.0, "exact_luck": real - earned,
            "lucky_wins": sum(r["result"] == "W" and r["earned"] < 0.5 for r in mine),
            "robbed": sum(r["result"] == "L" and r["earned"] > 0.5 for r in mine),
            "gift": example(mine, "W", True, names), "heist": example(mine, "L", False, names),
        })
    out.sort(key=lambda r: (-r["exact_luck"], r["name"]))
    used = {}
    for i, r in enumerate(out, 1):
        tier, lines = next((t, lines) for t, lines in LINES if r["exact_luck"] >= t)
        k = used[tier] = used.get(tier, -1) + 1
        r["rank"] = i
        size = num(abs(r["luck"]))
        line = lines[(k + turn) % len(lines)].format(name=r["name"], wins=num(r["wins"]), earned=num(r["earned"]), luck=size, loss=size)
        r["line"] = re.sub(r"(?<![\d.])1 wins", "1 win", line)
        del r["exact_luck"]
    return out


def build_luck(matchups, seasons, ids, names, team_now):
    rows = weekly_rows(matchups)
    if not rows:
        return None
    boards = []
    for s in seasons:
        mine = [r for r in rows if r["season"] == s["season"]]
        if mine:
            boards.append({"key": s["season"], "final": s["status"] == "complete", "weeks": len({r["week"] for r in mine}),
                           "teams": board(mine, ids, names, {t["manager"]: t["team_name"] for t in s["standings"]}, len(boards) + 1)})
    by_season = {(b["key"], t["manager"]): t for b in boards for t in b["teams"]}
    total = {"key": "all", "final": False, "weeks": len({(r["season"], r["week"]) for r in rows}),
             "teams": board(rows, ids, names, team_now, 0)}
    for t in total["teams"]:
        t["seasons"] = [{"season": b["key"], **{k: by_season[(b["key"], t["manager"])][k] for k in ("luck", "record", "should")}}
                        for b in boards if (b["key"], t["manager"]) in by_season]
    # the most extreme single seasons, finished seasons only
    single = sorted(({"season": b["key"], "manager": t["manager"], "name": t["name"], "team": t["team"], "record": t["record"], "should": t["should"],
                      "earned": t["earned"], "luck": t["luck"]} for b in boards if b["final"] for t in b["teams"]),
                    key=lambda t: -t["luck"])
    return {"boards": [total] + boards[::-1], "luckiest": single[:3], "unluckiest": single[::-1][:3],
            "sources": ["site/data/matchups.json", "site/data/seasons.json"]}
