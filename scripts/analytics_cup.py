"""Das Cup: Das League's in-season survival tournament (owner, 2026-12-14). Rules live in data/das_cup.json.

From start_week through last_cut_week the lowest scorer among the teams still alive is eliminated each week.
The last four are the Final Four, seeded by total Cup points (#1 v #4, #2 v #3 on semis_week scores, winners meet on
final_week). A score is the team's official weekly score (the matchups in site/data/matchups.json). Ties are never
guessed: the week waits for the owner's ruling in das_cup.json. EquipoGPT adds a line for every elimination.
"""
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

OUT_LINES = [
    "{n} scored {p} and got sent home. The Cup doesn't do participation trophies.",
    "{p}. That's it. That's the whole week. {n}, the door is to your left.",
    "Lowest score in the league, alone at the bottom. {n} is out and nobody's starting a petition.",
    "{n} is eliminated with {p}. Pack it up. Take the snacks too.",
    "The Cup claims {n}. {p} points, zero excuses accepted.",
]
OUT_FAR = [
    "{n} finished {m} points behind the next-worst team. Not eliminated. Evicted.",
    "{m} points short of survival. {n} wasn't on the bubble, {n} was in another zip code.",
]
OUT_CLOSE = [
    "{n} missed survival by {m}. So close. Close doesn't get you a Cup.",
    "{m} points. That's all {n} needed. Somewhere a bench player is laughing.",
]
OUT_VICTOR = [
    "Victor is out of the Das Cup. In other news, water is wet.",
    "Victor eliminated. I'd act surprised, but I respect you all too much.",
]
OUT_WINCH = ["A dark day: Equipo is out. The Cup committee will be hearing from my lawyers."]
SURVIVE_CLOSE = "{n} survived by {m}. Check the pulse."


def load_rules():
    p = ROOT / "data" / "das_cup.json"
    return json.loads(p.read_text(encoding="utf-8")).get("seasons", {}) if p.exists() else {}


def build_cup(label, games, names, teams):
    """games: this season's matchups (site/data/matchups.json rows); names/teams: manager -> real name / team name."""
    rules = load_rules().get(label)
    if not rules:
        return None
    start, last_cut, semis_w, final_w = (rules["start_week"], rules["last_cut_week"], rules["semis_week"], rules["final_week"])
    rulings = {int(k): v for k, v in (rules.get("rulings") or {}).items()}
    score, est = {}, set()
    for g in games:
        for who, pts in ((g["winner"], g["winner_points"]), (g["loser"], g["loser_points"])):
            score[(g["week"], who)] = pts
        if g.get("estimated"):
            est.add(g["week"])
    played = sorted({w for (w, _) in score})
    done = lambda w: w in played and all((w, m) in score for m in names)   # noqa: E731
    n = lambda m: names.get(m, m)                                           # noqa: E731

    alive = list(names)
    out_week, cuts, pending = {}, [], None
    for w in range(start, last_cut + 1):
        if not done(w) or pending:
            break
        ranked = sorted(alive, key=lambda m: score[(w, m)])
        low = score[(w, ranked[0])]
        tied = [m for m in ranked if score[(w, m)] == low]
        if len(tied) > 1 and rulings.get(w) not in tied:
            pending = {"week": w, "teams": tied, "pts": low}
            break
        gone = rulings.get(w) if len(tied) > 1 else ranked[0]
        safe = [m for m in ranked if m != gone]
        nxt = safe[0]
        margin = round(score[(w, nxt)] - low, 1)
        pool = (OUT_VICTOR if gone == "victor" else OUT_WINCH if gone == "winch" else OUT_CLOSE if margin < 15
                else OUT_FAR if margin >= 60 else OUT_LINES)
        order = pool[:]
        random.Random(f"{label}-cup-{pool[0][:12]}").shuffle(order)      # same order every rebuild
        used = sum(1 for c in cuts if c["pool"] == pool[0])                       # no line twice in a season
        line = order[used % len(order)].format(n=n(gone), p=f"{low:g}", m=f"{margin:g}")
        if margin < 15 and gone != "victor":
            line += " " + SURVIVE_CLOSE.format(n=n(nxt), m=f"{margin:g}")
        cuts.append({"week": w, "out": gone, "pts": low, "next": nxt, "next_pts": score[(w, nxt)], "margin": margin,
                     "alive_before": len(alive), "pool": pool[0], "tie": len(tied) > 1, "estimated": w in est, "line": line,
                     "scores": [{"manager": m, "pts": score[(w, m)]} for m in ranked]})
        alive.remove(gone)
        out_week[gone] = w

    def total(m, upto=last_cut):
        return round(sum(score.get((w, m), 0) for w in range(start, upto + 1)), 1)

    # Final Four seeds: total Cup points (only official once the cuts are over; until then "if it ended today")
    seeds = sorted(alive, key=lambda m: -total(m))
    cuts_over = len(cuts) == last_cut - start + 1 and not pending
    bracket = {"seeds": [{"seed": i + 1, "manager": m, "total": total(m)} for i, m in enumerate(seeds)] if cuts_over else [],
               "semis": [], "final": None, "champion": None}
    if cuts_over and len(seeds) == 4:
        def match(w, a, b):
            g = {"week": w, "a": a, "b": b, "a_pts": score.get((w, a)), "b_pts": score.get((w, b)), "winner": None}
            if done(w):
                if g["a_pts"] == g["b_pts"]:
                    loser = rulings.get(w)
                    g["tie"] = True
                    g["winner"] = (b if loser == a else a if loser == b else None)
                else:
                    g["winner"] = a if g["a_pts"] > g["b_pts"] else b
            return g
        bracket["semis"] = [match(semis_w, seeds[0], seeds[3]), match(semis_w, seeds[1], seeds[2])]
        for g in bracket["semis"]:
            if g["winner"]:
                out_week[g["b"] if g["winner"] == g["a"] else g["a"]] = semis_w
        fa, fb = (g["winner"] for g in bracket["semis"])
        if fa and fb:
            bracket["final"] = match(final_w, fa, fb)
            f = bracket["final"]
            if f["winner"]:
                bracket["champion"] = f["winner"]
                out_week[fb if f["winner"] == fa else fa] = final_w

    last = max(played) if played else 0
    stage = ("champion" if bracket["champion"] else "final" if bracket["final"] else "semis" if bracket["semis"]
             else "cuts" if last >= start else "upcoming")
    teams_out = []
    for m in names:
        in_cup = [(w, score[(w, m)]) for w in range(start, min(last, last_cut) + 1)
                  if (w, m) in score and (m not in out_week or w <= out_week[m])]
        weeks = [p for _, p in in_cup]
        close = [c["margin"] for c in cuts if c["next"] == m]
        best_w = max(in_cup, key=lambda x: x[1])[0] if in_cup else None
        teams_out.append({
            "manager": m, "name": n(m), "team": teams.get(m, n(m)),
            "alive": m not in out_week, "out_week": out_week.get(m),
            "out_pts": score.get((out_week[m], m)) if m in out_week else None,
            "total": round(sum(weeks), 1), "avg": round(sum(weeks) / len(weeks), 1) if weeks else 0,
            "best": {"week": best_w, "pts": score.get((best_w, m))} if best_w else None,
            "closest": min(close) if close else None,
        })
    teams_out.sort(key=lambda t: (not t["alive"], -(t["out_week"] or 0), -t["total"]))
    next_cut = (cuts[-1]["week"] + 1) if cuts else start
    return {
        "season": label, "start_week": start, "last_cut_week": last_cut, "semis_week": semis_w, "final_week": final_w,
        "stage": stage, "through_week": last, "alive": [t["manager"] for t in teams_out if t["alive"]],
        "cuts": [{k: v for k, v in c.items() if k != "pool"} for c in cuts], "pending": pending, "teams": teams_out, "bracket": bracket,
        "next_cut": next_cut if not cuts_over and next_cut <= last_cut else None,
        "cuts_left": (last_cut - start + 1) - len(cuts),
        "sources": ["site/data/matchups.json", "data/das_cup.json"],
    }
