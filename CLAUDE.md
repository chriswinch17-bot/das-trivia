# EquipoGPT Analytics (repo: das-trivia)

The site is **EquipoGPT Analytics**: stats and analytics for the owner's dynasty fantasy basketball league
"Das League", presented by **EquipoGPT**, the owner as a robot (`site/images/host.webp`; its face is cropped in CSS
with `.face`). The link-preview picture (Open Graph tags in `index.html`) is `site/images/link-preview.jpg`
(1200x630, 2026-12-07): his head and upper body cut out of host.webp along a hand-traced outline, with neon
'robot suit' circuit lines drawn on the jacket and a holo screen covering the old microphone (no trivia sign or card),
drawn with a browser canvas; the decorative numbers are not league data.

**History:** it started as "Das Trivia", a daily trivia site with several games (Das Trivia, Papo Trade or NOT,
What team am I?, Rostered or Waiver, Das Feud, Das Grids, leaderboards). On 2026-12-07 the owner said nobody plays
the games anymore and had them all deleted: the site is now analytics only, with a futuristic theme. Everything
from the games era is still in Git history (last commit with the games: `cadb7a5`) if anything should come back.
The Supabase project (game scores, Das Grids tables) is untouched and no longer used by the site;
`data/private/grids_setup.sql` and `admin/` are leftover local, gitignored files from Das Grids.

The site is published at https://chriswinch17-bot.github.io/das-trivia/ from the public GitHub
repository `chriswinch17-bot/das-trivia`; `git push` republishes it automatically (`.github/workflows/publish.yml`).

## The owner

The owner has essentially no coding or web development experience.

- Explain every step in plain language; define any technical term the first time it appears.
- Do the programming, file creation, testing and troubleshooting yourself wherever possible.
- When the owner must do something by hand (create an account, click a button), give numbered steps.
- Ask for approval before installing software, touching anything outside this folder, or deploying.

## Hard rules

1. **Never fabricate league data.** Every number must trace back to a file in `data/raw/` (Sleeper data
   or files supplied by the owner). If the data doesn't answer something, ask.
2. **Free to run.** No paid services, no purchased domain.
3. **Works on phones and desktops.** Design mobile-first; test at phone width before calling anything done.
4. **Simple over clever.** A working, polished site beats technical sophistication.
5. **Built to grow.** New seasons and new analytics tabs must be addable without rewrites.

## The league and its data

- "Das League" on Sleeper, 12 teams, dynasty since the 2023-2024 season. It existed earlier as a
  non-dynasty league; the owner has decided that pre-2023 history is **not** included.
- Seasons are written "2023-2024" (Sleeper calls that season "2023").
- **Naming rule:** whenever a team is shown, write the team name followed by the manager's real
  name in parentheses, e.g. "Equipo Winchenzo (Winch)". Use the team name from the season in question.
- Real names live in `data/managers.json` (owner-supplied; edit by hand to add nicknames to `aliases`).
- Data pipeline, both safe to re-run at any time:
  1. `python scripts/fetch_sleeper.py 1344343390740819968` refreshes `data/raw/sleeper/` (league ID is the current season's).
  2. `python scripts/build_data.py` rebuilds `site/data/` (managers, seasons, matchups, drafts, trades, players)
     and stops with "DATA PROBLEM" if the raw data contradicts itself.
- Matchup winners come from Sleeper's official weekly results. Two games are flagged
  `result_differs_from_score` (official winner had fewer points, apparently stat corrections after
  the week closed). Flagged games never count for blowout/closest picks.
- Playoff rounds lasted two weeks each in 2023-2024 and 2024-2025, and one week each from 2025-2026.

## How the site works

- One page: `site/index.html` + `site/css/style.css` + `site/js/analytics.js`, reading `site/data/analytics.json`
  (and `health.json`). Raise the `?v=N` tag on the CSS/JS in `index.html` whenever those files change.
- **Look** (owner, 2026-12-07: "super futuristic"): deep-space background with stars, a moving neon grid floor and
  scan lines (`.space` in index.html), glass panels with neon edges, cyan main accent (`--orange` is cyan now; the
  name stayed), magenta and violet secondary, Orbitron for big titles, Rajdhani for headings. Share cards match.
- **Load-in clip** (owner, 2026-12-07; `site/js/intro.js`, `#intro` at the top of index.html): EquipoGPT gets into his
  flying car and flies it into the EquipoLLC tower, then the site appears by itself. Source: the owner's GIF
  (`media/intro.gif`, not published, 16 frames of 266x354, 3 s), saved side by side in `site/images/intro-frames.jpg`
  (made in the browser with ImageDecoder; works on iPhones because it's a plain JPG). Each frame cross-fades into the
  next with a slow zoom, ~6.3 s total; Skip button / tap / Esc. Once per browser tab (sessionStorage), skipped for
  reduced motion or if the picture doesn't load within 4 s. Replay it with `?intro`. To swap in a new clip, rebuild the
  strip and change FRAMES / FW / FH in intro.js.
- **My team** picker in the top bar (saved in the browser, key `das-trivia:player`) highlights that team everywhere.
- Health banner at the top when last night's refresh failed (see Nightly).
- **EquipoGPT Analytics** (`site/js/analytics.js`): the whole site since 2026-12-07. Power rankings for
  the current season: score 0-100 = record 20% + points/week 20% + all-play 20% + roster strength 25% (10 best
  players' points/week, from weekly lineups) + form 15% (last 2 weeks), each scaled best = 100 / worst = 0; worked out
  after every finished week so arrows show the move. Lineup efficiency left out (NBA lineups change daily).
  Each team gets an EquipoGPT "take" built from true superlatives (`write_takes`). Tap a card: radar + stats.
  **Fraud Watch** (owner, 2026-11-16): from week 3, a team with luck >= 0.75 wins (real wins minus all-play wins) gets a
  red tilted "FRAUD" stamp on its card and a line in the Fraud Watch strip above the rankings; luck <= -0.75 gets a blue
  "ROBBED" stamp and a Robbed line (owner added it later the same day).
  **Playoff odds** on every card (`playoff_odds` in analytics_odds.py): 10,000 simulated seasons with the Matchup Odds
  projections, each team's true level drawn with uncertainty 40/sqrt(1 + weeks/5); top 6 in, top 2 bye, ties by points
  for; bracket 3v6, 4v5, then 1 v 4/5 winner, 2 v 3/6 winner. Seeded by season and week, so a rebuild gives the same numbers.
  League settings checked 2026-11-16 (owner asked): 6 playoff teams, regular season = weeks before playoff_week_start
  (20 weeks now), playoff_round_type 0 now (2 = two-week rounds in 2023-24/2024-25), seed_type 0 (fixed bracket, matches
  every past bracket), no median game (league_average_match 0), standings by win % then points for. All points come
  from Sleeper's own scoring (custom: fga -1, ftmi -1, to -2, stl/blk 4, dd 5, td 10, 40/50-pt, 20-reb, 15-ast bonuses);
  Rostered or Waiver applies scoring_settings to Sleeper season stats, which include the bonus counts.
  Below: "Season by Season" chart (finish / win % / points per week per season, up to 3 teams highlighted in
  colour-blind-safe colours, the rest grey, table view). `python scripts/build_analytics.py` writes
  `site/data/analytics.json` (also in the nightly job). The live season uses finished weeks only (Sleeper's
  points_for includes the week in progress). Tests: `tests/test_analytics.py`.
  Tabs (`?tab=power|seasons|trades|managers`). `scripts/analytics_more.py` (called by build_analytics):
  one rule everywhere = a player is worth the points he scored FOR THE TEAM THAT GOT HIM, from arrival until he left
  that roster (weekly rosters + players_points in raw matchups, bench included). **Trade Report Cards**: all trades,
  picks = points of the player drafted with them (if the receiver made the pick; else "traded on"); grade = share of
  the trade's points vs an even split (A+ at +35 points of share ... F); not graded: future picks pending, < 4 weeks
  old, < 200 points total. Best traders board = net points vs the trade's average. **Managers**: career record,
  titles, best/worst finish, trading (partner, best/worst trade links to the card), waiver pickups (best by points),
  draft grade = total "value over slot" (points minus the average of the 6 picks either side) ranked A+..F.
  **Rivalries** tab (`tab=rivals`, `build_rivalries` in analytics_more.py): 12x12 head-to-head grid (row's record vs column,
  regular season + playoff bracket games from seasons.json), headline cards (most one-sided, dead even, biggest blowout),
  pair detail (series score, streak, points per game, blowout/closest, game log) and each manager's nemesis/victim
  (3+ meetings). Flagged stat-correction games count for records but never for blowout/closest picks.
  **Pick Ledger** (`tab=picks`, `scripts/analytics_odds.py` build_ledger): owner of every rookie pick in the next 3 drafts from
  the current season's traded_picks.json (untraded picks stay with the original team); capital = 1st 3, 2nd 2, 3rd 1.
  **Matchup Odds: TAB REMOVED** (owner, 2026-12-15; last commit with it: `9f33c9f`). The model still runs in the build because the playoff odds and
  the Weekly Recap's upsets use it; analytics.json keeps only `odds.league_id`, `roster_manager` (live Das Cup scores) and `model`.
  The notes below (lines, live lines) describe the removed page. How it was (`tab=odds`, build_odds): this week (live scores as of the nightly refresh) and next week. Projected score =
  60% points/week + 40% top-10 roster strength (scaled); win chance from a normal curve with last season's weekly swing;
  moneyline with a small vig, half-point spread and total; season record re-runs the model before each finished week.
  Live lines are computed in the browser: it reads Sleeper's current week (`/state/nba`) and live scores
  (`/league/<id>/matchups/<week>`) when the page opens; share of week played comes from the calendar (week 1 = opening
  night to Sunday, then Monday-Sunday ET). Final weeks show W/L and the margin; falls back to last night's scores.
  Just for fun, the page says nobody takes bets.
  **Model v2** (`scripts/analytics_model.py`, 2026-11-16): Das League is a LOCK-IN league (owner confirmed): each starter
  counts ONE game a week, the one the manager locks; a game can only be locked until that player's next game starts or he
  is subbed out of the lineup; an unlocked starter's last game of the week counts. So team weeks are ~450 (e.g. Jokic
  wk 3 games 67/93/54 -> week 67), and real scores beat Sleeper's projections (managers lock good games).
  Extra games barely change a player's week (2-4 games all ~0.79 of his usual); having 0 games or being hurt matters.
  Projection = blend x (10 best players with a game this week at their usual weekly score + bench share x next 5,
  Out/IR/IR-slot left out) + (1 - blend) x team points per week, shifted so the league average matches real scoring;
  blend, bench share and spread tuned nightly on every past matchup (329 games: blend 0.3, bench 0.6 (owner asked for
  bench depth, 2026-11-17: swap in a bench player with an early game), ~67% winners picked). Power-ranking roster
  strength uses the same bench share. Live lines blend score now and projection by share of week played.
 LIVE LINES (2026-11-19, owner): Sleeper's public matchup data does NOT say which games are locked (only points,
  starters, starters_points, players_points), so the current score includes provisional games. The page projects each
  starter's final: no games left -> current number; games left -> max(current, 0.92 x usual weekly score); a hurt / done
  0-point starter is replaced by the best bench player with games left. Usual scores are scaled so a full lineup matches
  this season's real weekly scores (`odds.live_model`: players [usual, NBA team], injured, each team's game dates).
  Needs `data/raw/sleeper/<season>/schedule.json` (Sleeper's NBA schedule; `fetch_sleeper.py` saves it).
  WARNING: re-fetching OLD seasons from Sleeper (without --current-only) returned different weekly points than the
  originals on 2026-11-16 and broke build_data; the original files were restored. Only refetch the current season.
  The original past-season files match Sleeper's official season points exactly. This season's finished-week scores
  from the matchups API kept changing between fetches on 2026-11-16 (winners unchanged). FIX (owner chose option 1):
  `scripts/official_scores.py` + `data/official_scores.json` (written by build_data, never edit): Sleeper's official
  points for/against per team after each finished week; a week's score = difference (exact). 2026-27 weeks 1-3 are
  ESTIMATED (`"estimated": true` in matchups.json): Sleeper's numbers adjusted as little as possible so every team's
  PF and PA match the official totals; shown with ≈, never used for blowout/closest or score questions.
  If the nightly job misses a finished week, those weeks become estimated the same way.
  Roster strength (power rankings, this week) leaves out Out/IR/IR-slot players. Trades, drafts and waiver pickups
  count only weeks in the starting lineup (owner, 2026-11-16).
  **What changed since yesterday** banner (`scripts/analytics_changes.py`): every build stores a small `snapshot`; the first
  build of a new ET day moves the old one to `previous`, so the banner always compares with yesterday's last build (rank
  moves 2+, playoff odds 5+ points, new FRAUD/ROBBED, new or newly graded trades, picks changing hands, new week).
  `python scripts/build_analytics.py --previous <old analytics.json>` seeds the comparison by hand.
  **Links to one item**: `?tab=<tab>&item=<id>` (old `?mode=analytics...` links still work) (rivals `a~b`, odds `week~a~b`, trades = trade id,
  power/managers/picks = manager id). **Share cards**: 📤 buttons on power cards, trades, rivalries, profiles, odds and
  pick cards draw a 1080x1080 image in the browser (canvas) with the item's link; Share (phones), Save image, Copy link,
  Copy text.
  **Ask EquipoGPT** tab (`tab=ask`) is the owner's joke: a blurred fake chat whose every question hits a paywall
  ("EquipoGPT Pro, $99.99/month, reach out to Co-Founder Jacobo at 305-JACOBO"). No AI, nothing sold or collected.
- **Das Cup** (`tab=cup`, red tab right after Power Rankings, `scripts/analytics_cup.py`; owner, 2026-12-14): the league's
  in-season survival tournament. Rules in `data/das_cup.json` (per season, edit by hand): weeks 4-11 the lowest official
  weekly score among teams still alive is eliminated; the last 4 make the Final Four, seeded by total Cup points (weeks
  4-11), #1 v #4 and #2 v #3 on week 12 scores, winners meet on week 13 scores (owner chose this seeding). Ties at the
  bottom (or in a semi/final) are NOT guessed: the Cup pauses with a notice until the owner's ruling is added to
  `rulings` ("<week>": "<manager who goes OUT>"). Owner's check: week 4 = Joey out with 352. Page: week-by-week road,
  live "chopping block" during a cut week (Sleeper live scores in the browser; says games are still being locked),
  Final Four bracket ("if the cuts ended today" until week 11 is done), Survivors board, elimination log with an
  EquipoGPT line per cut (no line repeats in a season), share card. Tests: `DasCup` in tests/test_analytics.py.
- **Das Luck** (`tab=luck`, green clover tab, `scripts/analytics_luck.py`; owner, 2026-12-15): all teams ranked luckiest to
  unluckiest, one board per season plus an all-seasons total. Luck = real wins minus earned wins (share of the other 11 teams
  outscored each week), the same number as Fraud Watch. Every team shows its real record and the one it
  "should be" (earned wins rounded to whole games, no ties; owner asked 2026-12-15). Regular season only. Tap a team: lucky wins (won with a bottom-half
  score), times robbed (lost with a top-half score), luckiest win / worst robbery, luck per season. Top 3 luckiest and
  unluckiest finished seasons below. Link to one board: `?tab=luck&item=2025-2026`. Tests: `DasLuck`.
- **Trade Trees** (`tab=trees`, `scripts/analytics_trees.py`; owner, 2026-12-16): what every trade turned into. Each branch follows
  one manager: piece kept / dropped / pick pending / traded again, then what they got back, and so on. Trades are stored once and
  joined by `next` (opened one step at a time with a Back button, not as a nested tree: the owner found that too complicated). Extra pieces in a later trade are named, never
  split by guesswork. Headlines: biggest tree, longest chain, most traded player. Search by player, filter by manager,
  🌳 Tree button on every trade report card, link `?tab=trees&item=<trade id>`. Tests: `TradeTrees`.
- **Fake trades are dropped everywhere** (owner, 2026-11-12 and 2026-12-16), in `build_data.py`: sent straight back the same day
  (`undone`), plus `void_trades`: every player back with the sender within 3 days through the same managers or a commissioner move
  (e.g. Giannis for Sengun 2024-01-30, Butler 2024-09-22, Edwards/Haliburton and Wembanyama 2024-12-22), the trades that only
  carried things back, picks-only trades that never took effect (Joey/Papo 2023-10-06), and FAAB swapped for FAAB. Their ids are in
  `data/derived/undone_trades.json`; build_data prints each with its reason. (2026-12-16: 199 raw trades, 23 fake, 176 counted.)
- **Weekly Recap** (`tab=recap`, `scripts/analytics_recap.py` build_recaps; owner, 2026-12-07: "cut throat and outright
  disrespectful", or glaze whoever earned it, in EquipoGPT's own voice): one recap per finished week of the current season,
  newest first. Headline, awards (Manager/Bum of the week, Robbed, Luckiest win, Upset, Nail-biter, Blowout, Carry job,
  Dead weight), a line per game, streak notes. Every fact comes from the data; only the wording is opinion (phrase banks,
  picked with a fixed seed so a rebuild gives the same text). Keep text pronoun-neutral. Estimated weeks get no close/blowout awards.
- **Trophy Case** (`tab=trophies`, build_trophies): a shelf per manager worked out from seasons.json (dynasty-era titles,
  runner-up, 3rd place, #1 seeds, and an ugly 'Duki Cup' for each finished season's last place (owner, 2026-12-07)) plus league records (most wins/losses, most/fewest trades, highest week). Owner-supplied
  extras live in `data/trophies_custom.json` (edit by hand): Winch's three pre-dynasty titles (2022, 2023, 2023 baseball)
  with "3X CHAMP (source: EquipoGPT)"; the 2022 one has EquipoGPT's winking face on top (`site/images/face-wink.png`, his face from host.webp with the human eye closed, drawn in the browser), and Victor's spoof shelf (owner joke: he's the worst). Trophies are drawn in SVG. The Das Cup, Recap, Das Luck, Trade Trees and Trophy Case tab buttons carry a NEW tag (`.new-tag` in index.html); remove it once they're not new.
- **Lock-in Report** (Analytics `tab=lockin`, `scripts/analytics_lockin.py`): per manager, points a week gained by
  locking good games (locked score minus the player's average game that week, over the 10 starters) and best-game rate.
  Finished seasons only; needs `data/raw/sleeper/<season>/gamelogs.json` from `scripts/fetch_gamelogs.py` (run once per
  finished season). 98.9% of saved locked scores match one of that player's games (confirms the lock-in rules).
- **Nightly** (`.github/workflows/nightly.yml`, `scripts/nightly.py`, just after midnight ET; two cron times, so in
  winter a second backup run follows; plus a 14:05 UTC morning run, because Sleeper closes a finished week only
  around 12:30-1:30 AM ET Monday and the midnight runs can miss it): Sleeper current season (`fetch_sleeper.py --current-only`, retried once after
  60 s) -> build_data -> build_analytics -> tests, then commits `data` + `site/data` and republishes. If a step fails
  its changes are discarded. `site/data/health.json`: `last_ok`, `failed_step`, `warnings`; a failed run only warns
  if no run that same ET day worked. **The job commits to `main` every night, so always `git pull --rebase` before pushing.**
- **Publishing retries** (owner, 2026-12-16): GitHub's deploy step sometimes fails with "No artifacts named github-pages" right
  after a good upload (6 times 2026-12-05 to 12-16). Both workflows now try up to three times before giving up.
- Tests: `python -m unittest discover tests`. On this Windows computer run scripts with `python -X utf8` (accented
  names otherwise crash the console printing).
- Local preview: `python -m http.server 8123 --bind 127.0.0.1 --directory site`, then http://localhost:8123.

## Technical decisions

| Area | Decision | Why |
|---|---|---|
| Site | Plain HTML, CSS, JavaScript; no framework, no build step | Nothing to install; easy to host and maintain |
| Data | JSON files generated from the owner's spreadsheets | Human-checkable, versioned with the site |
| Scripts | Python 3.10 (already installed), standard library only | Convert and validate data; no extra installs |
| Local preview | `python -m http.server` from `site/` | Already available |
| Hosting | GitHub Pages (owner has no GitHub account yet) | Free, no domain needed |

The computer has Git and Python but not Node.js. Do not introduce anything that requires Node
without asking first.

## Folder layout

```
site/            The website itself (this is what gets published)
  index.html  css/style.css  js/analytics.js  js/intro.js  images/ (host.webp, link-preview.jpg, intro-frames.jpg)
  data/          Generated JSON (analytics.json + the league files it is built from); do not edit by hand
data/
  raw/           The owner's original files and Sleeper downloads, kept untouched
  managers.json  Real names and aliases (owner-supplied)
  official_scores.json  Written by build_data; never edit
scripts/         Python: fetch from Sleeper, build data, build analytics, nightly job
tests/           test_analytics.py
docs/            ROADMAP.md, DATA_GUIDE.md
media/           The owner's original media (intro.gif), not published
```

## Working guidelines

- **Show first, publish second.** The site is live and league members play it. Make changes locally,
  show the owner in the Browser pane (local preview), and `git push` only after the owner approves
  that change. Local commits are fine.

- This project must stay out of the Documents folder: on this computer it syncs to a work OneDrive.
- Keep original data files in `data/raw/` unmodified; all cleaning happens in scripts.
- Every question records which data file(s) its answers came from.
- Run the validation script after any data or question change.
- Test in a browser at phone and desktop widths before reporting a feature as finished.
- Commit to Git in small, described steps; only when the owner agrees.
- Keep `docs/ROADMAP.md` current as phases finish.
