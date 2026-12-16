"""EquipoGPT Analytics: Trade Trees, what every trade turned into (called by build_analytics.py).

For each trade, every player and pick a manager received is followed until it left that manager:
  kept      still on the team today          dropped  cut (Sleeper transaction)
  traded    sent away in a later trade: the tree carries on with what the manager got back in that trade
  pending   a pick for a draft not held yet, still owned
  moved     left without a Sleeper transaction to explain it (a few commissioner edits)
A pick that was used becomes the player drafted with it, and that player is followed the same way.
Points are the site's usual rule: scored in that manager's starting lineup while on the team.
When a later trade also included other pieces, its whole return is shown, with those extra pieces named; nothing is
split up by guesswork. Fake and undone trades never get here: build_data.py drops them (see void_trades).
Each trade is stored once; the page joins them up by following "next".
"""

from datetime import datetime, timezone

from analytics_more import RAW, load, ordinal


LINES = [      # (at least this many later trades, lines)
    (50, ["{n} more trades came out of this one, {k} of them by {who}. That's not a tree, that's a rainforest.",
          "{who} turned this into {k} more trades. I've seen stock brokers with more self-control.",
          "{n} trades later, nobody remembers how this started. I do. It started here."]),
    (20, ["{n} trades grew out of this one handshake. {who} made {k} of them.",
          "{who} took this deal and just kept going: {k} more trades. Somebody take the phone away.",
          "One trade, {n} sequels. Most movie franchises quit sooner."]),
    (5, ["{n} more trades came out of this. {who} drove {k} of them.",
         "This one had legs: {n} trades down the line and counting.",
         "{who} flipped the return {k} times over. Restless."]),
    (1, ["A small tree: {n} more {trades} grew out of it.",
         "It didn't end here. {n} more {trades} came out of this one.",
         "{who} wasn't done: {k} more {ktrades} from the same pieces."]),
    (0, ["No branches. Nothing from this trade has been traded again.",
         "One and done. Nobody has re-traded a single piece of it.",
         "A rare thing in Das League: a trade people actually stuck with."]),
]


def day(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%d")


def build_trees(lg, trades, names):
    real = {t["id"]: t for t in trades}
    raw, sent, cut = {}, {}, {}        # sent/cut: (asset, manager) -> [(time, trade id or None, new owner)]
    for season, txs in lg.transactions.items():
        rm = lg.roster_manager[season]
        for t in txs:
            if t["status"] != "complete":
                continue
            when = t["status_updated"]
            if t["type"] == "trade":
                if t["transaction_id"] not in real:
                    continue                                     # fake or undone
                raw[t["transaction_id"]] = (season, t)
                for pid, rid in (t.get("drops") or {}).items():
                    sent.setdefault((pid, rm[rid]), []).append((when, t["transaction_id"], rm[t["adds"][pid]] if pid in (t.get("adds") or {}) else None))
                for p in t.get("draft_picks") or []:
                    key = (int(p["season"]), p["round"], rm[p["roster_id"]])
                    sent.setdefault((key, rm[p["previous_owner_id"]]), []).append((when, t["transaction_id"], rm[p["owner_id"]]))
            elif t["type"] != "commissioner" or not t.get("adds"):      # commissioner swaps only ever undid fake trades
                for pid, rid in (t.get("drops") or {}).items():
                    cut.setdefault((pid, rm[rid]), []).append((when, None, None))
    folder = sorted(p for p in RAW.iterdir() if p.is_dir())[-1]
    rm_now = list(lg.roster_manager.values())[-1]
    roster_now = {rm_now[r["roster_id"]]: set(r.get("players") or []) for r in load(folder / "rosters.json")}
    draft_day = {}
    for f in RAW.glob("*/drafts/*_details.json"):
        d = load(f)
        if int(d["season"]) in lg.drafts and d.get("status") == "complete" and d.get("start_time"):
            draft_day[int(d["season"])] = d["start_time"]

    def follow(pid, mid, since):
        """What became of a player mid got at that moment."""
        moves = sorted((x for x in sent.get((pid, mid), []) + cut.get((pid, mid), []) if x[0] > since), key=lambda x: x[0])
        if not moves:
            return {"f": "kept"} if pid in roster_now.get(mid, ()) else {"f": "moved"}
        when, trade, to = moves[0]
        return {"f": "traded", "d": day(when), "to": to, "next": trade} if trade else {"f": "dropped", "d": day(when)}

    out = {}
    for tid, (season, t) in raw.items():
        rm, when = lg.roster_manager[season], t["status_updated"]
        start = lg.start_index(season, t.get("leg") or 0)
        sides = []
        for s in real[tid]["sides"]:
            mid, got = s["manager"], []
            for pid, rid in (t.get("adds") or {}).items():
                if rm[rid] == mid:
                    pts, _, _ = lg.stretch(mid, pid, start)
                    got.append({"n": lg.name(pid), "from": rm[t["drops"][pid]] if pid in (t.get("drops") or {}) else None,
                                "pts": round(pts), **follow(pid, mid, when)})
            got.sort(key=lambda a: -a["pts"])
            for p in t.get("draft_picks") or []:
                if rm[p["owner_id"]] != mid:
                    continue
                year, orig = int(p["season"]), rm[p["roster_id"]]
                a = {"n": f"{year} {ordinal(p['round'])} ({names[orig]})", "pick": True, "from": rm[p["previous_owner_id"]], "pts": 0}
                later = sorted(x for x in sent.get(((year, p["round"], orig), mid), []) if x[0] > when)
                d = lg.drafts.get(year)
                if later:
                    a.update(f="traded", d=day(later[0][0]), to=later[0][2], next=later[0][1])
                elif not d:
                    a["f"] = "pending"
                else:
                    slot = next((k for k, r in d["slot_to_roster"].items() if d["roster_manager"][r] == orig), None)
                    made = next((x for x in d["picks"] if x["round"] == p["round"] and x["draft_slot"] == slot), None)
                    if made and d["roster_manager"][made["roster_id"]] == mid:
                        pid = made["player_id"]
                        a["as"] = lg.name(pid)
                        a["pts"] = round(lg.stretch(mid, pid, lg.season_start.get(d["label"]))[0])
                        a.update(follow(pid, mid, max(when, draft_day.get(year, 0))))
                    else:
                        a["f"] = "moved"
                got.append(a)
            sides.append({"m": mid, "got": got, "faab": s["receives_faab"]})
        out[tid] = {"id": tid, "date": real[tid]["date"], "season": season, "sides": sides}

    def grow(tid, mid, seen, depth=0):
        """Walk one manager's branch: -> (points, what is left today, deepest level). Each later trade counts once."""
        side = next(s for s in out[tid]["sides"] if s["m"] == mid)
        pts, today, deep = 0, [], depth
        for a in side["got"]:
            pts += a["pts"]
            if a["f"] in ("kept", "pending"):
                today.append(a.get("as") or a["n"])
            elif a["f"] == "traded" and a["next"] not in seen:
                seen.add(a["next"])
                p, left, dd = grow(a["next"], mid, seen, depth + 1)
                pts, today, deep = pts + p, today + left, max(deep, dd)
        return pts, today, deep

    for t in out.values():
        later, deepest = set(), 0
        for s in t["sides"]:
            seen = set()
            s["pts"], s["today"], s["deep"] = grow(t["id"], s["m"], seen)
            s["trades"] = len(seen)
            later |= seen
            deepest = max(deepest, s["deep"])
        t["grew"], t["deep"] = len(later), deepest
    keep = [t for t in out.values() if any(s["got"] for s in t["sides"])]
    keep.sort(key=lambda t: (t["date"], t["id"]), reverse=True)
    for i, t in enumerate(keep):
        busiest = max(t["sides"], key=lambda s: s["trades"])
        lines = next(lines for least, lines in LINES if t["grew"] >= least)
        word = lambda n: "trade" if n == 1 else "trades"
        t["line"] = lines[i % len(lines)].format(n=t["grew"], k=busiest["trades"], who=names[busiest["m"]],
                                                 trades=word(t["grew"]), ktrades=word(busiest["trades"]))

    # the player who has been in the most (real) trades
    trips = {}
    for (season, t) in sorted(raw.values(), key=lambda x: x[1]["status_updated"]):
        rm = lg.roster_manager[season]
        for pid, rid in (t.get("adds") or {}).items():
            if pid in (t.get("drops") or {}):
                trips.setdefault(pid, []).append((rm[t["drops"][pid]], rm[rid]))
    pid, path = max(trips.items(), key=lambda kv: (len(kv[1]), kv[0]))
    return {"trades": keep,
            "biggest": max(keep, key=lambda t: t["grew"])["id"], "longest": max(keep, key=lambda t: t["deep"])["id"],
            "journeyman": {"player": lg.name(pid), "times": len(path), "stops": [path[0][0]] + [b for _, b in path]}}
