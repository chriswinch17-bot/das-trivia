"""Checks for EquipoGPT Analytics (site/data/analytics.json). Run: python -m unittest discover tests"""

import json
import unittest
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site" / "data"
A = json.loads((SITE / "analytics.json").read_text(encoding="utf-8"))
SEASONS = json.loads((SITE / "seasons.json").read_text(encoding="utf-8"))
MATCHUPS = json.loads((SITE / "matchups.json").read_text(encoding="utf-8"))


class PowerRankings(unittest.TestCase):
    def test_every_team_ranked_once(self):
        if not A["rankings"]:
            self.skipTest("no finished week yet")
        self.assertEqual([r["rank"] for r in A["rankings"]], list(range(1, A["teams"] + 1)))
        self.assertEqual(len({r["manager"] for r in A["rankings"]}), A["teams"])
        scores = [r["score"] for r in A["rankings"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertTrue(all(0 <= s <= 100 for s in scores))

    def test_weights_add_up(self):
        self.assertAlmostEqual(sum(A["weights"].values()), 1.0)

    def test_records_match_official_results(self):
        games = [m for m in MATCHUPS if m["season"] == A["season"] and m["week"] <= A["through_week"]]
        for r in A["rankings"]:
            wins = sum(1 for m in games if m["winner"] == r["manager"] and not m["tie"])
            losses = sum(1 for m in games if m["loser"] == r["manager"] and not m["tie"])
            self.assertTrue(r["record"].startswith(f"{wins}-{losses}"), r["manager"])

    def test_points_per_week_match_results(self):
        games = [m for m in MATCHUPS if m["season"] == A["season"] and m["week"] <= A["through_week"]]
        for r in A["rankings"]:
            pts = [m["winner_points"] for m in games if m["winner"] == r["manager"]] + \
                  [m["loser_points"] for m in games if m["loser"] == r["manager"]]
            self.assertAlmostEqual(r["ppw"], round(sum(pts) / len(pts), 1), places=1)
            self.assertEqual(sorted(r["weekly"]), sorted(pts))

    def test_fraud_stamp_only_for_teams_winning_beyond_their_scoring(self):
        for r in A["rankings"]:
            self.assertEqual(r["fraud"], A["through_week"] >= 3 and r["luck"] >= 0.75, r["manager"])
            self.assertEqual(r["robbed"], A["through_week"] >= 3 and r["luck"] <= -0.75, r["manager"])
            self.assertFalse(r["fraud"] and r["robbed"])

    def test_playoff_odds_add_up(self):
        if not A["rankings"] or A["rankings"][0].get("playoff_pct") is None:
            self.skipTest("no playoff odds yet")
        n = next(s for s in SEASONS if s["season"] == A["season"])["playoff_teams"]
        self.assertAlmostEqual(sum(r["playoff_pct"] for r in A["rankings"]), n * 100, delta=1)
        self.assertAlmostEqual(sum(r["title_pct"] for r in A["rankings"]), 100, delta=1)
        for r in A["rankings"]:
            self.assertLessEqual(r["title_pct"], r["playoff_pct"] + 0.1)
            self.assertLessEqual(r["bye_pct"], r["playoff_pct"] + 0.1)

    def test_every_team_has_a_take(self):
        for r in A["rankings"]:
            self.assertTrue(r["take"].strip(), r["manager"])


TRADES = json.loads((SITE / "trades.json").read_text(encoding="utf-8"))


class OfficialScores(unittest.TestCase):
    def test_current_season_adds_up_to_sleepers_official_totals(self):
        ledger = json.loads((SITE.parent.parent / "data" / "official_scores.json").read_text(encoding="utf-8"))["seasons"]
        season = A["season"]
        if season not in ledger:
            self.skipTest("no official snapshots for this season yet")
        last = max(int(k) for k in ledger[season])
        pf, pa = {}, {}
        for m in MATCHUPS:
            if m["season"] != season or m["week"] > last:
                continue
            for me, them, p, q in ((m["winner"], m["loser"], m["winner_points"], m["loser_points"]),
                                   (m["loser"], m["winner"], m["loser_points"], m["winner_points"])):
                pf[me] = pf.get(me, 0) + p
                pa[me] = pa.get(me, 0) + q
        for mid, (opf, opa) in ledger[season][str(last)].items():
            self.assertAlmostEqual(pf[mid], opf, delta=0.5, msg=mid)
            self.assertAlmostEqual(pa[mid], opa, delta=0.5, msg=mid)


class WhatChanged(unittest.TestCase):
    def test_changes_point_at_real_items(self):
        ids = {m["manager"] for m in A["managers"]} | {t["id"] for t in A["trades"]}
        for c in A.get("changes", []):
            self.assertIn(c["tab"], {"power", "trades", "picks", "managers", "rivals"})
            self.assertTrue(c["item"] is None or c["item"] in ids, c)
            self.assertTrue(c["text"].strip())

    def test_snapshot_matches_rankings(self):
        snap = A["snapshot"]
        self.assertEqual(snap["through_week"], A["through_week"])
        for r in A["rankings"]:
            self.assertEqual(snap["teams"][r["manager"]]["rank"], r["rank"])


class TradeReportCards(unittest.TestCase):
    def test_every_trade_is_listed_once(self):
        self.assertEqual(sorted(t["id"] for t in A["trades"]), sorted(t["id"] for t in TRADES))

    def test_sides_match_the_trade(self):
        by_id = {t["id"]: t for t in TRADES}
        for t in A["trades"]:
            src = by_id[t["id"]]
            for side in t["sides"]:
                got = next(s for s in src["sides"] if s["manager"] == side["manager"])
                self.assertEqual(sorted(p["name"] for p in side["players"]), sorted(got["receives_players"]), t["id"])
                self.assertEqual(len(side["picks"]), len(got["receives_picks"]), t["id"])
                self.assertAlmostEqual(side["total"], sum(p["pts"] for p in side["players"] + side["picks"]), places=0)

    def test_only_settled_trades_get_grades(self):
        for t in A["trades"]:
            for s in t["sides"]:
                self.assertEqual(s["grade"] is not None, t["status"] == "graded", t["id"])
            if any(p["status"] == "pending" for s in t["sides"] for p in s["picks"]):
                self.assertEqual(t["status"], "pending")

    def test_winner_never_gets_the_worse_grade(self):
        order = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"]
        for t in A["trades"]:
            if t["status"] != "graded":
                continue
            ranked = sorted(t["sides"], key=lambda s: -s["total"])
            self.assertLessEqual(order.index(ranked[0]["grade"]), order.index(ranked[-1]["grade"]), t["id"])


class ManagerProfiles(unittest.TestCase):
    def test_trade_counts_match(self):
        for m in A["managers"]:
            self.assertEqual(m["trades"]["count"], sum(1 for t in TRADES if m["manager"] in t["managers"]), m["manager"])

    def test_titles_match_seasons(self):
        for m in A["managers"]:
            self.assertEqual(sorted(m["titles"]), sorted(s["season"] for s in SEASONS if s["champion"] == m["manager"]))

    def test_draft_ranks_and_trade_ranks_are_unique(self):
        self.assertEqual(sorted(m["drafts"]["rank"] for m in A["managers"]), list(range(1, A["teams"] + 1)))
        self.assertEqual(sorted(m["trades"]["rank"] for m in A["managers"]), list(range(1, A["teams"] + 1)))


class Rivalries(unittest.TestCase):
    def test_every_game_counted_once(self):
        R = A["rivalries"]
        playoff_games = sum(1 for s in SEASONS for g in s.get("playoffs") or [] if g.get("winner") and g.get("loser"))
        self.assertEqual(sum(len(p["games"]) for p in R["pairs"]), len(MATCHUPS))
        self.assertEqual(sum(len(p["playoffs"]) for p in R["pairs"]), playoff_games)
        self.assertEqual(sum(p["a_wins"] + p["b_wins"] + p["ties"] for p in R["pairs"]), len(MATCHUPS) + playoff_games)

    def test_records_match_official_results(self):
        for p in A["rivalries"]["pairs"]:
            a, b = p["a"], p["b"]
            reg = [m for m in MATCHUPS if {m["winner"], m["loser"]} == {a, b}]
            po = [g for s in SEASONS for g in s.get("playoffs") or [] if {g.get("winner"), g.get("loser")} == {a, b}]
            wins = sum(1 for m in reg if m["winner"] == a and not m["tie"]) + sum(1 for g in po if g["winner"] == a)
            self.assertEqual(p["a_wins"], wins, p["key"])

    def test_blowouts_skip_stat_correction_games(self):
        for p in A["rivalries"]["pairs"]:
            for g in (p["blowout"], p["closest"]):
                self.assertTrue(g is None or not g["flagged"], p["key"])


class PickLedger(unittest.TestCase):
    def test_every_future_pick_has_exactly_one_owner(self):
        L = A["ledger"]
        for y in map(str, L["years"]):
            for r in range(1, L["rounds"] + 1):
                owners = [(t["manager"], p["from"]) for t in L["teams"] for p in t["picks"][y] if p["round"] == r]
                self.assertEqual(sorted(f for _, f in owners), sorted(t["manager"] for t in L["teams"]), f"{y} round {r}")

    def test_counts_match_picks(self):
        for t in A["ledger"]["teams"]:
            for r, c in enumerate(t["count"], 1):
                self.assertEqual(c, sum(1 for ps in t["picks"].values() for p in ps if p["round"] == r))


class MatchupOdds(unittest.TestCase):
    def test_model_was_tested_on_history(self):
        m = A["odds"].get("model")
        self.assertIsNotNone(m, "model v2 needs data/raw/sleeper/<season>/schedule.json")
        self.assertGreater(m["games"], 250)
        self.assertTrue(0 <= m["blend"] <= 1)
        self.assertEqual(sum(v["games"] for v in m["calibration"].values()), m["games"])


class TradeTrees(unittest.TestCase):
    def setUp(self):
        self.trades = {t["id"]: t for t in A["trees"]["trades"]}

    def test_fake_trades_are_left_out(self):
        undone = set(json.loads((SITE.parent.parent / "data" / "derived" / "undone_trades.json").read_text(encoding="utf-8")))
        fakes = {"1058185689390616576": "Giannis for Sengun, reversed", "1176414541050441728": "Edwards / Haliburton, reversed",
                 "1176416943137046528": "Wembanyama, reversed", "1143458395597475840": "Butler for Beal, reversed",
                 "1202900473762304000": "$2 for $2"}
        listed = {t["id"] for t in A["trades"]}
        for tid, what in fakes.items():
            self.assertIn(tid, undone, what)
        self.assertFalse(undone & (listed | set(self.trades)))

    def test_every_branch_leads_somewhere_later(self):
        for t in self.trades.values():
            for s in t["sides"]:
                for a in s["got"]:
                    self.assertIn(a["f"], {"kept", "dropped", "traded", "pending", "moved"})
                    if a["f"] == "traded":
                        n = self.trades[a["next"]]
                        self.assertGreaterEqual(n["date"], t["date"])
                        self.assertIn(s["m"], {x["m"] for x in n["sides"]})
                        self.assertIn(a.get("as") or a["n"], {x["n"] for x in n["sides"] if x["m"] == a["to"] for x in x["got"]})


class DasLuck(unittest.TestCase):
    def test_every_board_is_ranked_and_balances(self):
        self.assertEqual([b["key"] for b in A["luck"]["boards"]], ["all"] + [s["season"] for s in reversed(SEASONS)])
        for b in A["luck"]["boards"]:
            lucks = [t["luck"] for t in b["teams"]]
            self.assertEqual(lucks, sorted(lucks, reverse=True), b["key"])
            self.assertEqual(len({t["manager"] for t in b["teams"]}), A["teams"])
            self.assertAlmostEqual(sum(lucks), 0, delta=0.6, msg="one team's good luck is another's bad luck")

    def test_records_match_the_standings(self):
        for s in SEASONS[:-1]:
            rec = {t["manager"]: t["record"] for b in A["luck"]["boards"] if b["key"] == s["season"] for t in b["teams"]}
            for t in s["standings"]:
                self.assertEqual(rec[t["manager"]], f"{t['wins']}-{t['losses']}" + (f"-{t['ties']}" if t["ties"] else ""))

    def test_should_be_records_cover_the_same_games(self):
        for b in A["luck"]["boards"]:
            for t in b["teams"]:
                w, l = map(int, t["should"].split("-"))
                self.assertEqual(w + l, sum(map(int, t["record"].split("-"))))
                self.assertAlmostEqual(w, t["earned"], delta=0.56)

    def test_this_season_matches_the_power_rankings(self):
        now = next(b for b in A["luck"]["boards"] if b["key"] == A["season"])
        luck = {t["manager"]: t["luck"] for t in now["teams"]}
        for r in A["rankings"]:
            self.assertAlmostEqual(luck[r["manager"]], r["luck"], delta=0.051, msg=r["manager"])


class History(unittest.TestCase):
    def test_champions_match_seasons(self):
        for s in SEASONS:
            champs = [t["manager"] for t in A["history"]["teams"] for p in t["seasons"] if p["season"] == s["season"] and p["champion"]]
            self.assertEqual(champs, [s["champion"]] if s["champion"] else [])

    def test_finishes_are_one_to_twelve_each_season(self):
        for s in SEASONS:
            places = sorted(p["finish"] for t in A["history"]["teams"] for p in t["seasons"] if p["season"] == s["season"])
            self.assertEqual(places, list(range(1, len(s["standings"]) + 1)), s["season"])



class DasCup(unittest.TestCase):
    """Das Cup (owner, 2026-12-14): weeks 4-11 the lowest scorer still alive goes home; Final Four weeks 12-13."""

    def setUp(self):
        self.cup = A["cup"]
        games = [m for m in json.loads((SITE / "matchups.json").read_text(encoding="utf-8")) if m["season"] == self.cup["season"]]
        self.score = {}
        for g in games:
            self.score[(g["week"], g["winner"])] = g["winner_points"]
            self.score[(g["week"], g["loser"])] = g["loser_points"]

    def test_week_4_owner_check(self):
        first = self.cup["cuts"][0]
        self.assertEqual((first["week"], first["out"], first["pts"]), (4, "joey", 352.0))

    def test_each_cut_is_the_lowest_score_still_alive(self):
        alive = set(A["rivalries"]["names"])
        for c in self.cup["cuts"]:
            low = min(self.score[(c["week"], m)] for m in alive)
            self.assertEqual(self.score[(c["week"], c["out"])], low, c["week"])
            alive.discard(c["out"])
        self.assertEqual(sorted(alive), sorted(self.cup["alive"]))

    def test_one_team_out_per_cut_week(self):
        outs = [c["out"] for c in self.cup["cuts"]]
        self.assertEqual(len(outs), len(set(outs)))
        self.assertEqual(len(self.cup["alive"]) + len(outs), 12)


if __name__ == "__main__":
    unittest.main()
