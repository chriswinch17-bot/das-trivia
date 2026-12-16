/* EquipoGPT Analytics: the whole site. This season's power rankings, every team's history year by year,
   luck, trades, managers, rivalries, picks and the lock-in report. Everything comes from data/analytics.json, made by scripts/build_analytics.py
   (rebuilt every night). Nothing here is saved or sent anywhere. */
(() => {
  "use strict";

  const params = new URLSearchParams(location.search);   // old links (?mode=analytics&tab=...) still work
  const PLAYER_KEY = "das-trivia:player";   // the "My team" pick, kept in this browser only

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SVG = "http://www.w3.org/2000/svg";
  const PART_NAMES = { record: "Record", points: "Points per week", allplay: "All-play record", roster: "Roster strength (10 best healthy players + bench depth; Out / IR left out)", form: "Form (last 2 weeks)" };
  // up to 3 highlighted teams; these three colours stay apart for colour-blind eyes too
  const HIGHLIGHT = ["#3987e5", "#d95926", "#199e70"];
  const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  const shortSeason = (s) => `${s.slice(2, 4)}-${s.slice(7, 9)}`;

  let data;
  // "My team": picked in the top bar (saved in this browser), highlighted everywhere
  let me = null;
  function findMe() {
    let name = "";
    try { name = (localStorage.getItem(PLAYER_KEY) || "").toLowerCase(); } catch (e) { /* private browsing */ }
    const m = name && data.managers.find((x) => x.name.toLowerCase() === name);
    me = m ? m.manager : null;
    const select = $("my-team");
    select.innerHTML = '<option value="">Pick…</option>' + data.managers.slice().sort((a, b) => a.name.localeCompare(b.name))
      .map((x) => `<option value="${esc(x.name)}"${x.manager === me ? " selected" : ""}>${esc(x.name)}</option>`).join("");
    select.onchange = () => {
      try { localStorage.setItem(PLAYER_KEY, select.value); } catch (e) { /* private browsing */ }
      location.reload();
    };
  }

  // last night's data check (scripts/nightly.py): a banner only if something looked off
  function showHealth() {
    fetch("data/health.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((h) => {
      if (!h || !h.warnings || !h.warnings.length) return;
      $("health").hidden = false;
      $("health").textContent = "⚠️ " + h.warnings.join(" ");
    }).catch(() => {});
  }

  /* ---------- power rankings ---------- */
  function sparkline(values) {
    if (values.length < 2) return "";
    const w = 64, h = 26, lo = Math.min(...values), hi = Math.max(...values);
    const x = (i) => 2 + (i / (values.length - 1)) * (w - 4);
    const y = (v) => hi === lo ? h / 2 : h - 3 - ((v - lo) / (hi - lo)) * (h - 6);
    const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const last = values.length - 1;
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}"/>` +
      `<circle cx="${x(last).toFixed(1)}" cy="${y(values[last]).toFixed(1)}" r="2.6"/></svg>`;
  }

  function radar(parts) {
    const axes = [["points", "Points"], ["allplay", "All-play"], ["record", "Record"], ["form", "Form"], ["roster", "Roster"], ["luck", "Luck"]];
    const c = 100, r = 66;
    const at = (i, v) => {
      const a = -Math.PI / 2 + (i / axes.length) * Math.PI * 2;
      return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v];
    };
    const ring = (v) => axes.map((_, i) => at(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
    let out = `<svg class="radar" viewBox="0 0 200 200" role="img" aria-label="${esc(axes.map(([k, n]) => `${n} ${parts[k]}`).join(", "))}">`;
    for (const v of [0.25, 0.5, 0.75, 1]) out += `<polygon class="rg" points="${ring(v)}"/>`;
    axes.forEach(([k, name], i) => {
      const [x, y] = at(i, 1), [lx, ly] = at(i, 1.24);
      out += `<line class="rg" x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
      out += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle">${name}</text>`;
    });
    out += `<polygon class="rv" points="${axes.map(([k], i) => at(i, Math.max(0.04, parts[k] / 100)).map((n) => n.toFixed(1)).join(",")).join(" ")}"/>`;
    axes.forEach(([k], i) => { const [x, y] = at(i, Math.max(0.04, parts[k] / 100)); out += `<circle class="rd" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>`; });
    return out + "</svg>";
  }

  function move(t) {
    if (t.prev_rank == null) return `<span class="mv same" title="First week">NEW</span>`;
    const d = t.prev_rank - t.rank;
    if (d > 0) return `<span class="mv up" aria-label="Up ${d}">▲${d}</span>`;
    if (d < 0) return `<span class="mv down" aria-label="Down ${-d}">▼${-d}</span>`;
    return `<span class="mv same" aria-label="No change">–</span>`;
  }

  const pctText = (p) => (p >= 99.5 ? ">99%" : p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`);
  function renderRankings() {
    const list = $("pr-list");
    $("pr-empty").hidden = data.rankings.length > 0;
    $("an-weights").innerHTML = Object.entries(data.weights).map(([k, w]) => `<li><b>${Math.round(w * 100)}%</b> ${PART_NAMES[k] || k}</li>`).join("");
    const n = data.rankings.length;
    list.innerHTML = data.rankings.map((t, i) => {
      const luck = t.luck > 0.25 ? `+${t.luck} 🍀` : t.luck < -0.25 ? `${t.luck} 😤` : `${t.luck}`;
      return `<li class="pr rank-${t.rank} tier-${t.tier.split(" ")[0].toLowerCase()}${t.fraud ? " is-fraud" : ""}${t.robbed ? " is-robbed" : ""}${t.manager === me ? " mine" : ""}" id="pr-${t.manager}" style="animation-delay:${(n - 1 - i) * 70}ms">
        ${t.fraud ? '<span class="fraud-stamp" aria-label="Fraud alert">🚨 FRAUD</span>' : ""}
        ${t.robbed ? '<span class="fraud-stamp robbed-stamp" aria-label="Robbed">😤 ROBBED</span>' : ""}
        <button type="button" class="pr-top" aria-expanded="false">
          <span class="pr-rank">${t.rank}</span>
          <span class="pr-main">
            <span class="pr-name">${esc(t.team)} <span class="pr-mgr">(${esc(t.name)})</span></span>
            <span class="pr-meta">${move(t)}<span class="tier">${t.tier_icon} ${esc(t.tier)}</span><span>${esc(t.record)}</span></span>
            <span class="pr-bar"><span style="width:${Math.max(2, t.score)}%"></span></span>
            ${t.playoff_pct != null ? `<span class="pr-odds"><span class="po-pill${t.playoff_pct >= 50 ? " in" : ""}">🎟️ Playoffs <b>${pctText(t.playoff_pct)}</b></span>` +
              `<span>Bye <b>${pctText(t.bye_pct)}</b></span>${t.title_pct != null ? `<span>🏆 Title <b>${pctText(t.title_pct)}</b></span>` : ""}</span>` : ""}
          </span>
          <span class="pr-right"><b>${Math.round(t.score)}</b>${sparkline(t.weekly)}</span>
        </button>
        <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span><span>${esc(t.take)}</span>
          <button type="button" class="share-btn" data-share="power|${t.manager}" aria-label="Share ${esc(t.name)}'s card">📤</button></p>
        <div class="pr-more" hidden>
          ${radar(t.parts)}
          <dl class="pr-stats">
            <div><dt>Points / week</dt><dd>${Math.round(t.ppw)}</dd></div>
            <div><dt>Last 2 weeks</dt><dd>${Math.round(t.form)}</dd></div>
            <div><dt>All-play</dt><dd>${esc(t.allplay)}</dd></div>
            <div><dt>Luck (wins)</dt><dd>${luck}</dd></div>
            <div><dt>Top 10 / week</dt><dd>${Math.round(t.roster)}</dd></div>
            <div><dt>Opp. points / wk</dt><dd>${Math.round(t.sos)}</dd></div>
          </dl>
          <p class="pr-top3"><span>Best players:</span> ${t.top_players.map((p) => `${esc(p.name)} <i>${Math.round(p.avg)}</i>`).join(" · ")}</p>
        </div>
      </li>`;
    }).join("");
    // Fraud Watch: teams winning more than their scoring has earned
    const frauds = data.rankings.filter((t) => t.fraud);
    const robbed = data.rankings.filter((t) => t.robbed);
    const fw = $("fraud-watch");
    fw.hidden = data.through_week < 3;
    const wins = (n) => `${Math.abs(n)} win${Math.abs(n) === 1 ? "" : "s"}`;
    fw.innerHTML = `<div class="fw-title">🚨 Fraud Watch <small>week ${data.through_week}</small></div>` + (frauds.length
      ? frauds.map((t) => `<button type="button" class="fw-row" data-m="${t.manager}"><b>${esc(t.team)} (${esc(t.name)})</b>
          <span>${esc(t.record)} for real, but ${esc(t.allplay)} against everyone. About ${wins(t.luck)} they haven't earned.</span></button>`).join("")
      : `<p class="fw-none">No frauds this week. Suspicious. EquipoGPT is still watching.</p>`) +
      (robbed.length ? `<div class="fw-title robbed">😤 Robbed</div>` + robbed.map((t) => `<button type="button" class="fw-row" data-m="${t.manager}"><b>${esc(t.team)} (${esc(t.name)})</b>
          <span>${esc(t.record)} for real, but ${esc(t.allplay)} against everyone. About ${wins(t.luck)} the schedule stole.</span></button>`).join("") : "");
    for (const b of fw.querySelectorAll(".fw-row")) b.onclick = () => {
      const card = $(`pr-${b.dataset.m}`);
      card.scrollIntoView({ block: "center", behavior: "smooth" });
      card.classList.add("flash"); setTimeout(() => card.classList.remove("flash"), 1600);
    };
    for (const btn of list.querySelectorAll(".pr-top")) {
      btn.onclick = () => {
        const more = btn.parentElement.querySelector(".pr-more");
        more.hidden = !more.hidden;
        btn.setAttribute("aria-expanded", String(!more.hidden));
        btn.parentElement.classList.toggle("open", !more.hidden);
      };
    }
  }

  /* ---------- season by season ---------- */
  const METRICS = {
    finish: { label: "Finish", invert: true, min: 1, max: 12, ticks: [1, 3, 6, 9, 12], fmt: (v) => ordinal(v) },
    win_pct: { label: "Win %", min: 0, max: 100, ticks: [0, 25, 50, 75, 100], fmt: (v) => `${Math.round(v)}%` },
    ppw: { label: "Points per week", auto: true, fmt: (v) => Math.round(v) },
  };
  let metric = "finish";
  let picked = [];

  function colorOf(manager) {
    const i = picked.indexOf(manager);
    return i < 0 ? null : HIGHLIGHT[i];
  }

  function renderChips() {
    $("hist-chips").innerHTML = data.history.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => {
      const c = colorOf(t.manager);
      return `<button type="button" class="chip${c ? " on" : ""}" data-m="${t.manager}" aria-pressed="${!!c}"` +
        `${c ? ` style="--c:${c}"` : ""}><span class="dot"></span>${esc(t.name)}</button>`;
    }).join("");
    for (const b of $("hist-chips").querySelectorAll(".chip")) b.onclick = () => toggle(b.dataset.m);
  }

  function toggle(manager) {
    if (picked.includes(manager)) picked = picked.filter((m) => m !== manager);
    else picked = [...picked.slice(-(HIGHLIGHT.length - 1)), manager];
    renderChips();
    renderChart();
  }

  function el(name, attrs, parent) {
    const node = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function renderChart() {
    const box = $("hist-chart");
    const M = METRICS[metric];
    const seasons = data.history.seasons;
    const teams = data.history.teams;
    const W = Math.max(300, Math.min(box.clientWidth || 340, 620));
    const H = Math.round(Math.min(380, Math.max(300, W * 0.78)));
    const pad = { l: 36, r: 74, t: 14, b: 30 };
    let lo = M.min, hi = M.max, ticks = M.ticks;
    if (M.auto) {
      const vals = teams.flatMap((t) => t.seasons.map((s) => s[metric]));
      lo = Math.floor(Math.min(...vals) / 50) * 50; hi = Math.ceil(Math.max(...vals) / 50) * 50;
      ticks = [];
      for (let v = lo; v <= hi; v += 50) ticks.push(v);
    }
    const x = (i) => pad.l + (seasons.length === 1 ? 0 : (i / (seasons.length - 1)) * (W - pad.l - pad.r));
    const y = (v) => {
      const f = (v - lo) / (hi - lo || 1);
      return pad.t + (M.invert ? f : 1 - f) * (H - pad.t - pad.b);
    };

    box.innerHTML = "";
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": `${M.label} by season for every team` }, box);
    const grid = el("g", { class: "grid" }, svg);
    for (const t of ticks) {
      el("line", { x1: pad.l, x2: W - pad.r + 6, y1: y(t), y2: y(t) }, grid);
      el("text", { x: pad.l - 8, y: y(t) + 4, "text-anchor": "end" }, grid).textContent = M.fmt(t);
    }
    if (metric === "finish") {   // the playoff line: top 6 make it
      const py = (y(6) + y(7)) / 2;
      el("line", { class: "playoff", x1: pad.l, x2: W - pad.r + 6, y1: py, y2: py }, svg);
      el("text", { class: "playoff-label", x: pad.l + 4, y: py - 4 }, svg).textContent = "playoff line";
    }
    seasons.forEach((s, i) => {
      const live = teams.some((t) => t.seasons.some((p) => p.season === s && !p.final));
      el("text", { class: "xlab", x: x(i), y: H - 8, "text-anchor": "middle" }, svg).textContent = shortSeason(s) + (live ? "*" : "");
    });

    // grey lines first, highlighted teams on top
    const order = teams.slice().sort((a, b) => (colorOf(a.manager) ? 1 : 0) - (colorOf(b.manager) ? 1 : 0)
      || picked.indexOf(a.manager) - picked.indexOf(b.manager));
    const labels = [];
    const points = [];
    for (const t of order) {
      const c = colorOf(t.manager);
      const g = el("g", { class: `team${c ? " hi" : ""}`, "data-m": t.manager, style: c ? `--c:${c}` : "" }, svg);
      const ps = t.seasons.map((p) => ({ ...p, i: seasons.indexOf(p.season) })).filter((p) => p.i >= 0);
      const solid = ps.filter((p) => p.final), lastFinal = solid[solid.length - 1];
      const path = (arr) => arr.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p[metric]).toFixed(1)}`).join("");
      if (solid.length > 1) el("path", { class: "ln", d: path(solid) }, g);
      const live = ps.filter((p) => !p.final);
      if (live.length) el("path", { class: "ln live", d: path(lastFinal ? [lastFinal, ...live] : live) }, g);
      el("path", { class: "hit", d: path(ps) }, g);
      for (const p of ps) {
        const cx = x(p.i), cy = y(p[metric]);
        if (p.champion) el("circle", { class: "champ", cx, cy, r: c ? 8 : 6 }, g);
        el("circle", { class: `pt${p.final ? "" : " open"}`, cx, cy, r: c ? 4.5 : 2.6 }, g);
        points.push({ t, p, cx, cy });
      }
      const end = ps[ps.length - 1];
      if (end && (metric === "finish" || c)) labels.push({ t, c, y: y(end[metric]), x: x(end.i) });
      g.addEventListener("click", () => toggle(t.manager));
    }
    // end labels: spread apart so they never sit on top of each other
    labels.sort((a, b) => a.y - b.y);
    for (let k = 1; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, labels[k - 1].y + 12.5);
    const overflow = labels.length ? labels[labels.length - 1].y - (H - pad.b) : 0;
    if (overflow > 0) labels.forEach((l) => { l.y -= overflow; });
    for (const l of labels) {
      el("text", { class: `end${l.c ? " hi" : ""}`, x: l.x + 9, y: l.y + 4, style: l.c ? `--c:${l.c}` : "" }, svg).textContent = l.t.name;
    }

    // tooltip: nearest point to the finger / mouse
    const tip = document.createElement("div");
    tip.className = "hist-tip"; tip.hidden = true; box.appendChild(tip);
    const near = (ev) => {
      const r = svg.getBoundingClientRect();
      const mx = (ev.clientX - r.left) * (W / r.width), my = (ev.clientY - r.top) * (H / r.height);
      let best = null, bd = 22 * 22;
      for (const q of points) {
        const d = (q.cx - mx) ** 2 + (q.cy - my) ** 2;
        if (d < bd || (d === bd && colorOf(q.t.manager))) { bd = d; best = q; }
      }
      return best ? { ...best, sx: best.cx * (r.width / W), sy: best.cy * (r.height / H) } : null;
    };
    const showTip = (ev) => {
      const q = near(ev);
      if (!q) { tip.hidden = true; return; }
      const p = q.p;
      tip.innerHTML = `<b>${esc(p.team)} (${esc(q.t.name)})</b><span>${esc(p.season)}${p.final ? "" : " · so far"}</span>` +
        `<span>${p.champion ? "🏆 Champion" : `Finished ${ordinal(p.finish)}`} · ${esc(p.record)}</span>` +
        `<span>${p.win_pct}% wins · ${Math.round(p.ppw)} pts/week</span>`;
      tip.hidden = false;
      const left = Math.min(Math.max(q.sx - tip.offsetWidth / 2, 0), box.clientWidth - tip.offsetWidth);
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(0, q.sy - tip.offsetHeight - 12)}px`;
    };
    svg.addEventListener("pointermove", showTip);
    svg.addEventListener("pointerdown", showTip);   // a tap on a phone
    svg.addEventListener("pointerleave", () => { tip.hidden = true; });

    $("hist-foot").textContent = `* ${data.history.seasons[data.history.seasons.length - 1]} is still being played: dotted line, standings so far. ` +
      `Gold ring = champion. Finish = final place, playoffs included.`;
  }

  function renderTable() {
    const seasons = data.history.seasons;
    const head = `<thead><tr><th>Team</th>${seasons.map((s) => `<th>${shortSeason(s)}</th>`).join("")}</tr></thead>`;
    const rows = data.history.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<tr><th>${esc(t.name)}</th>${seasons.map((s) => {
      const p = t.seasons.find((q) => q.season === s);
      return `<td>${p ? `${p.champion ? "🏆 " : ""}${ordinal(p.finish)}<small>${esc(p.record)} · ${Math.round(p.ppw)}</small>` : "–"}</td>`;
    }).join("")}</tr>`).join("");
    $("hist-table").innerHTML = head + `<tbody>${rows}</tbody>`;
  }

  /* ---------- rivalries ---------- */
  let rvA = null, rvB = null;
  const rvName = (id) => data.rivalries.names[id] || id;
  const rvShort = (id) => rvName(id).slice(0, 3);
  function rvPair(a, b) {
    return data.rivalries.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
  }
  function rvRecord(p, me) {   // -> [wins, losses, ties] from me's side
    return p.a === me ? [p.a_wins, p.b_wins, p.ties] : [p.b_wins, p.a_wins, p.ties];
  }
  const rvText = ([w, l, t]) => `${w}-${l}${t ? `-${t}` : ""}`;

  function renderRivalGrid() {
    const ids = data.rivalries.managers;
    const head = `<thead><tr><th class="corner"></th>${ids.map((c) => `<th scope="col" title="${esc(rvName(c))}">${esc(rvShort(c))}</th>`).join("")}</tr></thead>`;
    const body = ids.map((r) => `<tr><th scope="row">${esc(rvName(r))}</th>${ids.map((c) => {
      if (r === c) return `<td class="self"></td>`;
      const p = rvPair(r, c);
      if (!p) return `<td class="none">–</td>`;
      const rec = rvRecord(p, r), diff = rec[0] - rec[1];
      const cls = diff > 0 ? "lead" : diff < 0 ? "trail" : "even";
      const strength = Math.min(1, Math.abs(diff) / 4);
      const on = (r === rvA && c === rvB) || (r === rvB && c === rvA);
      return `<td class="${cls}${on ? " on" : ""}${rec[2] ? " tie" : ""}" style="--s:${strength.toFixed(2)}"><button type="button" data-a="${r}" data-b="${c}"
        aria-label="${esc(rvName(r))} ${rvText(rec)} against ${esc(rvName(c))}">${rvText(rec)}</button></td>`;
    }).join("")}</tr>`).join("");
    $("rv-grid").innerHTML = head + `<tbody>${body}</tbody>`;
    for (const b of $("rv-grid").querySelectorAll("button")) b.onclick = () => { pickRivalry(b.dataset.a, b.dataset.b); $("rv-detail").scrollIntoView({ block: "start", behavior: "smooth" }); };
  }

  function renderRivalHeads() {
    const h = data.rivalries.headlines;
    const card = (key, label, line) => {
      const p = data.rivalries.pairs.find((x) => x.key === key);
      return p ? `<button type="button" class="rv-head" data-a="${p.a}" data-b="${p.b}"><small>${label}</small><b>${esc(rvName(p.a))} vs ${esc(rvName(p.b))}</b><span>${line(p)}</span></button>` : "";
    };
    $("rv-heads").innerHTML =
      card(h.lopsided, "Most one-sided", (p) => { const lead = p.a_wins >= p.b_wins ? p.a : p.b; return `${esc(rvName(lead))} leads ${rvText(rvRecord(p, lead))}`; }) +
      card(h.even, "Dead even", (p) => `${rvText(rvRecord(p, p.a))} after ${p.a_wins + p.b_wins + p.ties} meetings`) +
      card(h.blowout, "Biggest blowout", (p) => { const g = p.blowout; return `${Math.round(Math.abs(g.a_pts - g.b_pts))} points, ${esc(g.season)} wk ${g.week}`; });
    for (const b of $("rv-heads").querySelectorAll(".rv-head")) b.onclick = () => { pickRivalry(b.dataset.a, b.dataset.b); $("rv-detail").scrollIntoView({ block: "start", behavior: "smooth" }); };
  }

  function pickRivalry(a, b) {
    rvA = a; rvB = b;
    $("rv-a").value = a; $("rv-b").value = b;
    renderRivalGrid();
    renderRivalDetail();
  }

  function renderRivalDetail() {
    const box = $("rv-detail");
    if (!rvA || !rvB || rvA === rvB) { box.innerHTML = '<p class="an-note">Pick two different teams.</p>'; return; }
    const p = rvPair(rvA, rvB);
    if (!p) { box.innerHTML = `<p class="an-note">${esc(rvName(rvA))} and ${esc(rvName(rvB))} have never played.</p>`; return; }
    const A = rvA, B = rvB;
    const [aw, bw, t] = rvRecord(p, A);
    const ppg = (who) => (p.a === who ? p.a_ppg : p.b_ppg);
    const ptsOf = (g, who) => (p.a === who ? g.a_pts : g.b_pts);
    const total = aw + bw + t;
    const lead = aw === bw ? "All square." : `${esc(rvName(aw > bw ? A : B))} owns this one.`;
    const game = (g, label) => g ? `<div class="mg-pick"><small>${label}</small><b>${esc(rvName(g.winner || A))} ${Math.round(Math.max(g.a_pts, g.b_pts))}–${Math.round(Math.min(g.a_pts, g.b_pts))}</b>
      <span>${esc(g.season)}, week ${g.week} · ${Math.round(Math.abs(g.a_pts - g.b_pts))} point${Math.round(Math.abs(g.a_pts - g.b_pts)) === 1 ? "" : "s"}</span></div>` : "";
    const rows = [
      ...p.games.map((g) => ({ when: `${shortSeason(g.season)} · wk ${g.week}`, a: ptsOf(g, A), b: ptsOf(g, B), w: g.winner,
        flag: g.flagged && !g.estimated, est: g.estimated })),
      ...p.playoffs.map((g) => ({ when: `${shortSeason(g.season)} · ${g.round}`, a: g.winner === A ? g.winner_points : g.loser_points,
        b: g.winner === B ? g.winner_points : g.loser_points, w: g.winner, playoff: true })),
    ];
    box.innerHTML = `
      <div class="rv-score">
        <div class="${aw > bw ? "win" : ""}"><span>${esc(rvName(A))}</span><b>${aw}</b></div>
        <i>${t ? `${t} tie${t > 1 ? "s" : ""}` : "vs"}</i>
        <div class="${bw > aw ? "win" : ""}"><b>${bw}</b><span>${esc(rvName(B))}</span></div>
      </div>
      <div class="tr-share rv-bar" aria-hidden="true"><span style="width:${total ? ((aw + t / 2) / total * 100).toFixed(1) : 50}%"></span></div>
      <div class="share-row"><button type="button" class="share-btn wide" data-share="rivals|${A}~${B}">📤 Share this rivalry</button></div>
      <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span>${lead} ${total} meeting${total === 1 ? "" : "s"}${p.playoffs.length ? `, ${p.playoffs.length} in the playoffs` : ""}.
        ${p.streak ? (p.streak.n > 1 ? `${esc(rvName(p.streak.who))} has won the last ${p.streak.n} in a row.` : `${esc(rvName(p.streak.who))} won the last meeting.`) : ""}</p>
      <dl class="pr-stats">
        <div><dt>${esc(rvName(A))} pts / game</dt><dd>${Math.round(ppg(A))}</dd></div>
        <div><dt>${esc(rvName(B))} pts / game</dt><dd>${Math.round(ppg(B))}</dd></div>
        <div><dt>Playoff meetings</dt><dd>${p.playoffs.length}</dd></div>
      </dl>
      <div class="mg-picks rv-games">${game(p.blowout, "Biggest blowout")}${game(p.closest, "Closest game")}</div>
      <table class="hist-table rv-log"><thead><tr><th>When</th><th>${esc(rvShort(A))}</th><th>${esc(rvShort(B))}</th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="${r.playoff ? "po" : ""}"><td>${r.playoff ? "🏆 " : ""}${esc(r.when)}${r.flag ? " *" : ""}</td>
          <td class="${r.w === A ? "won" : ""}">${r.est ? "≈" : ""}${Math.round(r.a)}</td><td class="${r.w === B ? "won" : ""}">${r.est ? "≈" : ""}${Math.round(r.b)}</td></tr>`).join("")}
      </tbody></table>
      ${rows.some((r) => r.flag) ? '<p class="an-note small">* Sleeper\'s official result went the other way after a stat correction.</p>' : ""}
      ${rows.some((r) => r.est) ? '<p class="an-note small">≈ Estimated: 2026-27 weeks 1-3 scores are matched to Sleeper’s official season totals (the exact weekly numbers weren’t saved). Results are official.</p>' : ""}
      ${rows.some((r) => r.playoff) ? '<p class="an-note small">Playoff rounds before 2025-2026 lasted two weeks, so those scores are two-week totals.</p>' : ""}`;
  }

  function renderRivalPeople() {
    const rec = (x) => rvText([x.w, x.l, x.t]);
    $("rv-people").innerHTML = data.rivalries.people.map((p) => `<div class="rv-person">
      <b>${esc(rvName(p.manager))}</b>
      <button type="button" class="rv-chip bad" data-a="${p.manager}" data-b="${p.nemesis.vs}">😈 ${esc(rvName(p.nemesis.vs))} <i>${rec(p.nemesis)}</i></button>
      <button type="button" class="rv-chip good" data-a="${p.manager}" data-b="${p.victim.vs}">🎯 ${esc(rvName(p.victim.vs))} <i>${rec(p.victim)}</i></button>
    </div>`).join("");
    for (const b of $("rv-people").querySelectorAll("button")) b.onclick = () => { pickRivalry(b.dataset.a, b.dataset.b); $("rv-detail").scrollIntoView({ block: "start", behavior: "smooth" }); };
  }

  function setupRivalries() {
    if (!data.rivalries) return;
    const opts = data.rivalries.managers.map((m) => `<option value="${m}">${esc(rvName(m))}</option>`).join("");
    $("rv-a").innerHTML = opts; $("rv-b").innerHTML = opts;
    $("rv-a").onchange = () => pickRivalry($("rv-a").value, $("rv-b").value);
    $("rv-b").onchange = () => pickRivalry($("rv-a").value, $("rv-b").value);
    renderRivalHeads();
    renderRivalPeople();
    const mine = me && data.rivalries.people.find((p) => p.manager === me);
    if (mine) return pickRivalry(me, mine.nemesis.vs);       // your rivalry with your nemesis first
    const h = data.rivalries.pairs.find((x) => x.key === data.rivalries.headlines.lopsided);
    pickRivalry(h.a, h.b);
  }

  /* ---------- future pick ledger ---------- */
  function setupLedger() {
    const L = data.ledger;
    if (!L) return;
    const nm = (id) => data.rivalries.names[id] || id;
    const holder = {};   // "year|round|original" -> current owner
    for (const t of L.teams) for (const [y, ps] of Object.entries(t.picks)) for (const p of ps) holder[`${y}|${p.round}|${p.from}`] = t.manager;
    const hoard = L.teams.find((t) => t.manager === L.headlines.hoarder);
    const sold = L.teams.find((t) => t.manager === L.headlines.sold);
    $("pk-note").textContent = `Who owns every rookie pick in the next ${L.years.length} drafts (${L.years.join(", ")}). ` +
      `${L.traded} of ${L.years.length * L.rounds * L.teams.length} picks have already changed hands. Ranked by pick capital (1st = 3, 2nd = 2, 3rd = 1).`;
    $("pk-heads").innerHTML = `
      <div class="rv-head"><small>Pick hoarder</small><b>${esc(hoard.team)} (${esc(hoard.name)})</b><span>${hoard.count[0]} firsts across ${L.years.length} drafts</span></div>
      <div class="rv-head"><small>Sold the future</small><b>${esc(sold.team)} (${esc(sold.name)})</b><span>${sold.count[0] ? `Only ${sold.count[0]} first${sold.count[0] > 1 ? "s" : ""}` : "Zero firsts"} through ${L.years[L.years.length - 1]}</span></div>
      <div class="rv-head"><small>Picks on the move</small><b>${L.traded} traded picks</b><span>${Math.round(L.traded / (L.years.length * L.rounds * L.teams.length) * 100)}% of all future picks</span></div>`;
    const maxCap = Math.max(...L.teams.map((t) => t.capital));
    $("pk-list").innerHTML = L.teams.map((t) => {
      const gone = t.own_firsts_gone.map((y) => `${y} to ${esc(nm(holder[`${y}|1|${t.manager}`]))}`);
      return `<article class="pk-team${t.manager === me ? " mine" : ""}" id="pk-${t.manager}">
        <header><span class="pr-rank">${t.rank}</span>
          <span class="pk-name"><b>${esc(t.team)}</b> <span class="pr-mgr">(${esc(t.name)})</span>
            <small>${t.count.map((c, i) => `${c} ${["1st", "2nd", "3rd"][i] || `R${i + 1}`}${c === 1 ? "" : "s"}`).join(" · ")}${t.power_rank ? ` · #${t.power_rank} in power rankings` : ""}</small></span>
          <span class="pk-cap"><b>${t.capital}</b><small>capital</small></span>
          <button type="button" class="share-btn" data-share="picks|${t.manager}" aria-label="Share ${esc(t.name)}'s picks">📤</button></header>
        <span class="pr-bar"><span style="width:${(t.capital / maxCap * 100).toFixed(1)}%"></span></span>
        ${L.years.map((y) => `<div class="pk-year"><span class="pk-y">${y}</span><span class="pk-chips">${(t.picks[y] || []).map((p) =>
          `<span class="pk r${p.round}${p.own ? "" : " got"}" title="${y} round ${p.round}${p.own ? "" : ` from ${esc(nm(p.from))}`}">${p.round}${p.own ? "" : `<i>${esc(nm(p.from).slice(0, 3))}</i>`}</span>`).join("") || '<span class="pk-none">no picks</span>'}</span></div>`).join("")}
        ${gone.length ? `<p class="pk-gone">Own 1st traded away: ${gone.join(" · ")}</p>` : ""}
      </article>`;
    }).join("");
  }

  /* ---------- Sleeper's current week (for the live Das Cup scores) ---------- */
  let sleeperState = null;   // {week, season_start_date} from Sleeper, or null if it didn't answer
  async function loadState() {
    if (sleeperState !== null) return;
    try {
      const r = await fetch("https://api.sleeper.app/v1/state/nba", { cache: "no-store" });
      sleeperState = r.ok ? await r.json() : false;
    } catch (e) { sleeperState = false; }
  }
  // Sleeper NBA weeks: week 1 = opening night to the first Sunday, then Monday to Sunday (Eastern time)
  function weekPlayed(week) {
    if (!sleeperState || !sleeperState.season_start_date) return null;
    const DAY = 86400000, ET = 5 * 3600000;
    const open = Date.parse(`${sleeperState.season_start_date}T00:00:00Z`) + ET;
    const dow = new Date(open - ET).getUTCDay();            // 0 Sunday ... 6 Saturday
    const firstMonday = open + ((8 - dow) % 7 || 7) * DAY;
    const start = week <= 1 ? open : firstMonday + (week - 2) * 7 * DAY;
    const end = week <= 1 ? firstMonday : start + 7 * DAY;
    return Math.min(1, Math.max(0, (Date.now() - start) / (end - start)));
  }

  /* ---------- links to one item, the What changed banner, share cards ----------
     A link looks like ?tab=trades&item=<id>. Items with two parts use "~":
     rivals a~b. Share cards are drawn on a canvas (1080 x 1080) from the same data. */
  function itemLink(tab, item) {
    const url = new URL(location.origin + location.pathname);
    url.searchParams.set("tab", tab);
    if (item) url.searchParams.set("item", item);
    return url.toString();
  }
  function flash(el) {
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1800);
  }
  async function focusItem(tab, item) {
    if (!item) return openTab(tab);
    if (tab === "trades") return showTrade(item);
    openTab(tab);
    if (tab === "power") flash($(`pr-${item}`));
    if (tab === "picks") flash($(`pk-${item}`));
    if (tab === "trophies") flash($(`tc-${item}`));
    if (tab === "cup") flash($(`cup-${item}`));
    if (tab === "trees") return showTree(item);
    if (tab === "luck") { luckKey = item; setupLuck(); }
    if (tab === "recap") {
      const i = (data.recaps || []).findIndex((r) => String(r.week) === String(item));
      if (i >= 0) { recapWeek = i; setupRecap(); flash($(`rc-${item}`)); }
    }
    if (tab === "rivals") {
      const [a, b] = item.split("~");
      if (a && b) { pickRivalry(a, b); $("rv-detail").scrollIntoView({ block: "start", behavior: "smooth" }); }
    }
    if (tab === "managers" && data.managers.some((m) => m.manager === item)) {
      manager = item; renderManagerChips(); renderProfile();
      $("mg-profile").scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function renderChanges() {
    const box = $("an-changes");
    const list = data.changes || [];
    if (!data.previous_on) { box.hidden = true; return; }
    box.hidden = false;
    const shown = 4;
    box.innerHTML = `<div class="ch-title">🆕 What changed since yesterday</div>` + (list.length
      ? `<ul>${list.map((c, i) => `<li${i >= shown ? ' class="more" hidden' : ""}><button type="button" data-tab="${c.tab}" data-item="${esc(c.item || "")}">${esc(c.text)}</button></li>`).join("")}</ul>
        ${list.length > shown ? `<button type="button" class="ch-more">Show ${list.length - shown} more</button>` : ""}`
      : `<p class="ch-none">Quiet day. Nothing moved since yesterday.</p>`);
    for (const b of box.querySelectorAll("li button")) b.onclick = () => focusItem(b.dataset.tab, b.dataset.item);
    const more = box.querySelector(".ch-more");
    if (more) more.onclick = () => { for (const li of box.querySelectorAll("li.more")) li.hidden = false; more.remove(); };
  }

  // what goes on each share card
  function cardSpec(kind, item) {
    const nm = (id) => data.rivalries.names[id] || id;
    if (kind === "power") {
      const t = data.rankings.find((r) => r.manager === item);
      const mv = t.prev_rank == null ? "" : t.prev_rank > t.rank ? `▲ up ${t.prev_rank - t.rank} this week` : t.prev_rank < t.rank ? `▼ down ${t.rank - t.prev_rank} this week` : "no change this week";
      return { kicker: `Power Rankings · week ${data.through_week}`, title: `#${t.rank} ${t.team} (${t.name})`,
        big: String(Math.round(t.score)), bigLabel: "power score",
        lines: [`Record ${t.record} · all-play ${t.allplay}`,
          t.playoff_pct != null ? `Playoffs ${pctText(t.playoff_pct)} · bye ${pctText(t.bye_pct)} · title ${pctText(t.title_pct)}` : "", mv].filter(Boolean),
        take: t.take, stamp: t.fraud ? "FRAUD" : t.robbed ? "ROBBED" : null, link: itemLink("power", t.manager) };
    }
    if (kind === "trades") {
      const t = data.trades.find((x) => x.id === item);
      return { kicker: `Trade Report Card · ${fmtDate(t.date)}`, title: t.sides.map((s) => s.name).join(" ↔ "),
        lines: t.sides.map((s) => {
          const got = [...s.players.map((p) => p.name), ...s.picks.map((p) => p.label), ...(s.faab ? [`$${s.faab} FAAB`] : [])];
          return `${s.grade || "–"} · ${s.name} got ${got.join(", ") || "nothing"} (${pts(s.total)} pts)`;
        }),
        take: t.take, stamp: null, link: itemLink("trades", t.id) };
    }
    if (kind === "rivals") {
      const [a, b] = item.split("~");
      const p = rvPair(a, b);
      const [aw, bw, ti] = rvRecord(p, a);
      const lead = aw === bw ? null : aw > bw ? a : b;
      const g = p.blowout;
      return { kicker: "Das Rivalries", title: `${nm(a)} ${aw} – ${bw} ${nm(b)}${ti ? ` (${ti} tie${ti > 1 ? "s" : ""})` : ""}`,
        lines: [p.streak ? (p.streak.n > 1 ? `${nm(p.streak.who)} has won the last ${p.streak.n} in a row` : `${nm(p.streak.who)} won the last meeting`) : "",
          `Points per game: ${nm(a)} ${Math.round(p.a === a ? p.a_ppg : p.b_ppg)} · ${nm(b)} ${Math.round(p.a === b ? p.a_ppg : p.b_ppg)}`,
          g ? `Biggest blowout: ${nm(g.winner)} by ${Math.round(Math.abs(g.a_pts - g.b_pts))} (${g.season}, wk ${g.week})` : "",
          p.playoffs.length ? `${p.playoffs.length} playoff meeting${p.playoffs.length > 1 ? "s" : ""}` : ""].filter(Boolean),
        take: lead ? `${nm(lead)} owns this one.` : "All square.", link: itemLink("rivals", `${a}~${b}`) };
    }
    if (kind === "managers") {
      const m = data.managers.find((x) => x.manager === item);
      return { kicker: "Manager Profile", title: `${m.team} (${m.name})`,
        big: m.record, bigLabel: "all-time record",
        lines: [`${m.titles.length ? `🏆 x${m.titles.length}` : "No titles yet"} · ${m.playoffs} playoff trip${m.playoffs === 1 ? "" : "s"}`,
          `Trading: #${m.trades.rank} of ${data.managers.length}, ${m.trades.record} in graded trades (${m.trades.count} total)`,
          `Draft grade ${m.drafts.grade} (#${m.drafts.rank})`],
        take: m.take, link: itemLink("managers", m.manager) };
    }
    if (kind === "picks") {
      const t = data.ledger.teams.find((x) => x.manager === item);
      return { kicker: "Future Pick Ledger", title: `${t.team} (${t.name})`, big: String(t.capital), bigLabel: "pick capital",
        lines: data.ledger.years.map((y) => `${y}: ${(t.picks[y] || []).map((p) => `${["1st", "2nd", "3rd"][p.round - 1] || `R${p.round}`}${p.own ? "" : ` (${nm(p.from)})`}`).join(", ") || "no picks"}`),
        take: t.own_firsts_gone.length ? `Own 1st traded away: ${t.own_firsts_gone.join(", ")}` : "Still has every one of their own 1sts.",
        link: itemLink("picks", t.manager) };
    }
    if (kind === "recap") {
      const r = data.recaps.find((x) => String(x.week) === item);
      const short = { mvp: "MVP", bum: "Bum", choke: "Robbed", lucky: "Luckiest win", upset: "Upset", close: "Nail-biter",
        blowout: "Blowout", carry: "Carry job", dud: "Dead weight" };
      return { kicker: `Weekly Recap · week ${r.week}`, title: r.headline,
        lines: r.awards.slice(0, 5).map((a) => `${a.icon} ${short[a.key] || a.title}: ${nameOf(a.manager)}${a.player ? ` (${a.player})` : a.pts != null ? ` · ${num(a.pts, r.estimated)}` : ""}`),
        take: (r.awards.find((a) => a.key === "bum") || r.awards[0]).line, link: itemLink("recap", String(r.week)) };
    }
    if (kind === "trees") {
      const t = treeOf(item);
      const list = (xs, n) => xs.slice(0, n).join(", ") + (xs.length > n ? ` +${xs.length - n} more` : "");
      return { kicker: `Trade Tree · ${fmtDate(t.date)}`, title: t.sides.map((s) => nameOf(s.m)).join(" ↔ "),
        big: String(t.grew), bigLabel: t.grew === 1 ? "more trade grew from it" : "more trades grew from it",
        lines: t.sides.flatMap((s) => [`${nameOf(s.m)} got ${list(s.got.map((a) => a.n), 3) || "waiver money"}`,
          `➜ ${s.today.length ? `still has: ${list(s.today, 3)}` : "has nothing left from it"}`]),
        take: t.line, link: itemLink("trees", t.id) };
    }
    if (kind === "luck") {
      const b = data.luck.boards.find((x) => x.key === item), n = b.teams.length;
      const row = (t) => `${t.rank}. ${t.name}: ${luckText(t.luck)} (${t.record}, should be ${t.should})`;
      return { kicker: `Das Luck · ${luckLabel(b)}`, title: `Luckiest: ${b.teams[0].name}. Unluckiest: ${b.teams[n - 1].name}.`,
        lines: [...b.teams.slice(0, 3).map((t) => `🍀 ${row(t)}`), ...b.teams.slice(-3).map((t) => `💀 ${row(t)}`)],
        take: b.teams[n - 1].line, link: itemLink("luck", b.key) };
    }
    if (kind === "cup") {
      const C = data.cup, B = C.bracket;
      const alive = C.teams.filter((t) => t.alive);
      const last = C.cuts[C.cuts.length - 1];
      return { kicker: `Das Cup · after week ${C.through_week}`, title: B.champion ? `${nameOf(B.champion)} wins the Das Cup` : "Das Cup: who's still alive",
        big: B.champion ? "🏆" : `${alive.length} LEFT`, bigLabel: B.champion ? "" : C.cuts_left ? `${C.cuts_left} cuts to the Final Four` : "Final Four",
        lines: [`Alive: ${alive.map((t) => t.name).join(", ")}`,
          ...C.cuts.slice().reverse().slice(0, 4).map((c) => `❌ Wk ${c.week}: ${nameOf(c.out)} (${cupPts(c.pts)}, missed by ${cupPts(c.margin)})`)],
        take: last ? last.line : "The Cup is coming.", link: itemLink("cup", String(C.through_week)) };
    }
    if (kind === "trophies") {
      const sh = data.trophies.shelves.find((x) => x.manager === item);
      const lines = [...sh.big.map((b) => `🏆 ${b.year} ${b.title}`), ...sh.medium.map((m) => `${m.metal === "plaque" ? "🛡️" : m.metal === "duki" ? "🪳" : m.metal === "silver" ? "🥈" : "🥉"} ${m.year} ${m.title}`),
        ...(sh.extra || []).map((x) => `🎗️ ${x.title}`), ...sh.small.map((x) => `🏅 ${x.title}: ${x.value}`)];
      return { kicker: "Trophy Case", title: `${sh.team} (${sh.name})`, big: sh.banner || "0X", bigLabel: sh.fine_print || "",
        lines: lines.length ? lines : ["Empty shelf."], take: sh.take, link: itemLink("trophies", sh.manager) };
    }
    return null;
  }

  function wrapText(ctx, text, maxWidth) {
    const words = String(text).split(" ");
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  let hostImg = null;
  async function drawCard(spec) {
    const S = 1080, P = 70;
    const c = document.createElement("canvas");
    c.width = S; c.height = S;
    const x = c.getContext("2d");
    try { await Promise.all(['700 80px "Rajdhani"', '600 36px Inter', 'italic 500 32px Inter'].map((f) => document.fonts.load(f))); } catch (e) { /* default fonts */ }
    if (!hostImg) {
      hostImg = new Image();
      hostImg.src = "images/host.webp";
      await new Promise((r) => { hostImg.onload = r; hostImg.onerror = r; });
    }
    const bg = x.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, "#08204a"); bg.addColorStop(0.55, "#03050c"); bg.addColorStop(1, "#2a0838");
    x.fillStyle = bg; x.fillRect(0, 0, S, S);
    x.strokeStyle = "rgba(34,227,255,.07)"; x.lineWidth = 2;
    for (let g = 60; g < S; g += 60) { x.beginPath(); x.moveTo(g, 0); x.lineTo(g, S); x.moveTo(0, g); x.lineTo(S, g); x.stroke(); }
    x.strokeStyle = "#22e3ff"; x.lineWidth = 8; x.strokeRect(20, 20, S - 40, S - 40);
    // header: host face + brand
    if (hostImg.naturalWidth) {
      x.save(); x.beginPath(); x.arc(P + 50, P + 50, 50, 0, Math.PI * 2); x.clip();
      const w = hostImg.naturalWidth, h = hostImg.naturalHeight, side = w * 0.4;   // the host's face sits at about (28%, 22%)
      x.drawImage(hostImg, w * 0.28 - side / 2, Math.max(0, h * 0.215 - side / 2), side, side, P, P, 100, 100);
      x.restore();
      x.strokeStyle = "#22e3ff"; x.lineWidth = 4; x.beginPath(); x.arc(P + 50, P + 50, 50, 0, Math.PI * 2); x.stroke();
    }
    x.fillStyle = "#22e3ff"; x.font = '700 46px "Rajdhani", Impact, sans-serif'; x.textBaseline = "alphabetic";
    x.fillText("EQUIPOGPT ANALYTICS", P + 130, P + 46);
    x.fillStyle = "#9aa6c0"; x.font = "600 30px Inter, sans-serif";
    x.fillText(spec.kicker, P + 130, P + 88);
    let y = P + 200;
    // title
    x.fillStyle = "#f3f5fa"; x.font = '700 78px "Rajdhani", Impact, sans-serif';
    for (const l of wrapText(x, spec.title.toUpperCase(), S - 2 * P).slice(0, 2)) { x.fillText(l, P, y); y += 80; }
    // big number
    if (spec.big) {
      y += 30;
      x.fillStyle = "#ff4fd8"; x.font = '700 150px "Rajdhani", Impact, sans-serif';
      x.fillText(spec.big, P, y + 100);
      const bw = x.measureText(spec.big).width;
      x.fillStyle = "#9aa6c0"; x.font = "600 32px Inter, sans-serif";
      x.fillText(spec.bigLabel || "", P + bw + 24, y + 98);
      y += 150;
    }
    // lines
    y += 30;
    x.fillStyle = "#d5dbea"; x.font = "600 34px Inter, sans-serif";
    for (const line of spec.lines) {
      for (const l of wrapText(x, line, S - 2 * P).slice(0, 2)) { if (y > S - 260) break; x.fillText(l, P, y); y += 46; }
      y += 8;
    }
    // EquipoGPT's take
    if (spec.take) {
      x.font = "italic 500 32px Inter, sans-serif";
      const tl = wrapText(x, `“${spec.take}”`, S - 2 * P - 40).slice(0, 3);
      const top = Math.min(Math.max(y + 10, S - 250 - tl.length * 42), S - 120 - tl.length * 42 - 40);
      x.fillStyle = "rgba(34,227,255,.10)"; x.fillRect(P, top, S - 2 * P, tl.length * 42 + 36);
      x.fillStyle = "#22e3ff"; x.fillRect(P, top, 6, tl.length * 42 + 36);
      x.fillStyle = "#f3f5fa";
      tl.forEach((l, i) => x.fillText(l, P + 26, top + 48 + i * 42));
    }
    // stamp
    if (spec.stamp) {
      const red = spec.stamp === "FRAUD";
      x.save(); x.translate(S - 250, spec.big ? 470 : 150); x.rotate(red ? -0.2 : 0.14);
      x.strokeStyle = red ? "#ef4b4b" : "#3987e5"; x.fillStyle = red ? "#ef4b4b" : "#6aa8f0"; x.lineWidth = 10;
      x.font = '700 92px "Rajdhani", Impact, sans-serif';
      const label = red ? "🚨 FRAUD" : "😤 ROBBED";
      const w = x.measureText(label).width + 60;
      x.strokeRect(-w / 2, -70, w, 120); x.textAlign = "center"; x.fillText(label, 0, 22);
      x.restore();
    }
    // footer
    x.fillStyle = "#9aa6c0"; x.font = "600 26px Inter, sans-serif"; x.textAlign = "left";
    x.fillText("EquipoGPT Analytics · Das League", P, S - 62);
    x.textAlign = "right"; x.fillStyle = "#ff4fd8";
    x.fillText(location.host + location.pathname.replace(/\/$/, ""), S - P, S - 62);
    x.textAlign = "left";
    return c;
  }

  let shareBlob = null, shareSpec = null;
  async function openShare(kind, item) {
    const spec = cardSpec(kind, item);
    if (!spec) return;
    shareSpec = spec;
    const box = $("share-sheet");
    box.hidden = false;
    $("ss-status").textContent = "Drawing the card…";
    $("ss-img").removeAttribute("src");
    const canvas = await drawCard(spec);
    shareBlob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    $("ss-img").src = URL.createObjectURL(shareBlob);
    $("ss-status").textContent = "";
    const file = new File([shareBlob], "equipogpt.png", { type: "image/png" });
    $("ss-share").hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
  }
  function shareText(spec) {
    return [`EquipoGPT Analytics · ${spec.kicker}`, spec.title, ...spec.lines, spec.take ? `“${spec.take}”` : "", spec.link].filter(Boolean).join("\n");
  }
  function setupShareSheet() {
    $("ss-close").onclick = () => { $("share-sheet").hidden = true; };
    $("share-sheet").onclick = (e) => { if (e.target.id === "share-sheet") $("share-sheet").hidden = true; };
    $("ss-share").onclick = async () => {
      try {
        await navigator.share({ files: [new File([shareBlob], "equipogpt.png", { type: "image/png" })], text: shareText(shareSpec) });
      } catch (e) { /* closed the share menu */ }
    };
    $("ss-save").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(shareBlob); a.download = "equipogpt.png"; a.click();
      $("ss-status").textContent = "Image saved.";
    };
    const copy = async (text, done) => {
      try { await navigator.clipboard.writeText(text); $("ss-status").textContent = done; }
      catch (e) { window.prompt("Copy this:", text); }
    };
    $("ss-link").onclick = () => copy(shareSpec.link, "Link copied. Paste it in the chat.");
    $("ss-text").onclick = () => copy(shareText(shareSpec), "Text copied. Paste it in the chat.");
  }

  /* ---------- lock-in report ---------- */
  function setupLockin() {
    const L = data.lockin;
    if (!L) { $("lk-note").textContent = "The lock-in report needs game logs (scripts/fetch_gamelogs.py)."; return; }
    const sign = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
    $("lk-note").textContent = `Who locks in the best games? ${L.seasons.join(", ")} regular seasons. League average: ${sign(L.league_per_week)} points a week from locking, `
      + `and the best game counted ${Math.round(L.league_best_rate)}% of the time.`;
    const top = L.managers[0], bottom = L.managers[L.managers.length - 1];
    const sharp = L.managers.slice().sort((a, b) => (b.best_rate || 0) - (a.best_rate || 0))[0];
    $("lk-heads").innerHTML = `
      <div class="rv-head"><small>Lock-in wizard 🧙</small><b>${esc(top.team)} (${esc(top.name)})</b><span>${sign(top.per_week)} points a week</span></div>
      <div class="rv-head"><small>Sniper 🎯</small><b>${esc(sharp.team)} (${esc(sharp.name)})</b><span>Best game counted ${Math.round(sharp.best_rate)}% of the time</span></div>
      <div class="rv-head"><small>Gets the least out of locking 🪙</small><b>${esc(bottom.team)} (${esc(bottom.name)})</b><span>${sign(bottom.per_week)} points a week</span></div>`;
    const max = Math.max(...L.managers.map((m) => Math.abs(m.per_week))) || 1;
    $("lk-list").innerHTML = L.managers.map((m) => `<li class="lk${m.manager === me ? " mine" : ""}" id="lk-${m.manager}">
      <button type="button" class="lk-top" aria-expanded="false"><span class="pr-rank">${m.rank}</span>
        <span class="pr-main"><span class="pr-name">${esc(m.team)} <span class="pr-mgr">(${esc(m.name)})</span></span>
          <span class="lk-bar ${m.per_week >= 0 ? "pos" : "neg"}"><span style="width:${(Math.abs(m.per_week) / max * 100).toFixed(1)}%"></span></span>
          <span class="pr-meta">Best game counted ${m.best_rate == null ? "–" : Math.round(m.best_rate) + "%"} · ${m.weeks} weeks</span></span>
        <span class="pr-right"><b class="${m.per_week >= 0 ? "pos" : "neg"}">${sign(m.per_week)}</b><small>a week</small></span></button>
      <div class="pr-more" hidden>
        <p class="mg-line">🔒 Best lock ever: <b>${esc(m.best_lock.player)}</b>, ${esc(m.best_lock.season)} week ${m.best_lock.week}: counted ${Math.round(m.best_lock.locked)} when his average game was ${Math.round(m.best_lock.avg)}.</p>
        <p class="mg-line">😬 Biggest miss: <b>${esc(m.worst_miss.player)}</b>, ${esc(m.worst_miss.season)} week ${m.worst_miss.week}: counted ${Math.round(m.worst_miss.locked)} with a ${Math.round(m.worst_miss.best)} on the table.</p>
        <p class="mg-line">By season: ${Object.entries(m.by_season).map(([s, v]) => `${s.slice(2, 4)}-${s.slice(7, 9)} ${sign(v)}`).join(" · ")}</p>
      </div></li>`).join("");
    for (const b of $("lk-list").querySelectorAll(".lk-top")) b.onclick = () => {
      const more = b.parentElement.querySelector(".pr-more");
      more.hidden = !more.hidden;
      b.setAttribute("aria-expanded", String(!more.hidden));
    };
  }

  /* ---------- Weekly Recap (scripts/analytics_recap.py writes it, in EquipoGPT's voice) ---------- */
  const teamOf = (mid) => ((data.rankings || []).find((r) => r.manager === mid) || {}).team || "";
  const nameOf = (mid) => (data.rivalries && data.rivalries.names[mid]) || mid;
  const fullName = (mid) => (teamOf(mid) ? `${teamOf(mid)} (${nameOf(mid)})` : nameOf(mid));
  const num = (x, est) => (est ? "≈" : "") + (Math.round(x * 10) / 10).toString();
  let recapWeek = 0;

  function setupRecap() {
    const R = data.recaps || [];
    if (!R.length) { $("rc-body").innerHTML = '<p class="an-note">The first recap drops once week 1 is finished.</p>'; return; }
    $("rc-weeks").innerHTML = R.map((r, i) => `<button type="button" data-i="${i}" class="${i === recapWeek ? "on" : ""}">Week ${r.week}</button>`).join("");
    for (const b of $("rc-weeks").querySelectorAll("button")) b.onclick = () => { recapWeek = Number(b.dataset.i); setupRecap(); };
    const r = R[recapWeek];
    $("rc-body").innerHTML = `<article class="rc" id="rc-${r.week}">
      <p class="rc-kicker">${data.season} · week ${r.week} · league average ${num(r.average, r.estimated)}${r.estimated ? " · scores estimated (≈)" : ""}</p>
      <h3 class="rc-head">${esc(r.headline)}</h3>
      <div class="rc-intro"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span><p>${esc(r.intro)}</p></div>
      <div class="rc-awards">${r.awards.map((a) => `<div class="rc-award k-${a.key}">
        <span class="rc-ico" aria-hidden="true">${a.icon}</span>
        <div><b>${esc(a.title)}</b><small>${esc(fullName(a.manager))}${a.pts != null ? ` · ${num(a.pts, r.estimated)}` : ""}</small>
        <p>${esc(a.line)}</p></div></div>`).join("")}</div>
      <h4 class="mg-h">Every game</h4>
      <ul class="rc-games">${r.games.map((g) => `<li>
        <div class="rc-score"><span class="w${g.winner === me ? " me" : ""}">${esc(fullName(g.winner))} <b>${num(g.wp, r.estimated)}</b></span>
          <span class="${g.tie ? "w" : "l"}${g.loser === me ? " me" : ""}">${esc(fullName(g.loser))} <b>${num(g.lp, r.estimated)}</b></span></div>
        <p>${esc(g.text)}</p></li>`).join("")}</ul>
      ${r.notes.length ? `<div class="rc-notes">${r.notes.map((n) => `<p>📈 ${esc(n)}</p>`).join("")}</div>` : ""}
      <div class="rc-foot"><span>— EquipoGPT</span>
        <button type="button" class="share-btn" data-share="recap|${r.week}" aria-label="Share this recap">📤</button></div>
    </article>`;
  }

  /* ---------- Trophy Case: trophies drawn in SVG, no picture files ---------- */
  let gid = 0;
  const METAL = {
    gold: ["#fff6c2", "#f5c542", "#a8770a"], silver: ["#ffffff", "#c9d1de", "#6f7888"],
    bronze: ["#ffd9b5", "#cd8a4f", "#6e3f18"], neon: ["#e0fbff", "#22e3ff", "#0a6d86"],
  };
  function grad(metal) {
    const id = `m${++gid}`, [a, b, c] = METAL[metal] || METAL.gold;
    return [id, `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>`];
  }
  function topper(kind) {
    if (kind === "face") return `<clipPath id="fc${++gid}"><circle cx="50" cy="17" r="12"/></clipPath>
      <image href="images/face-wink.png" x="38" y="5" width="24" height="24" clip-path="url(#fc${gid})"/>
      <circle cx="50" cy="17" r="12" fill="none" stroke="#f5c542" stroke-width="1.5"/>`;
    if (kind === "baseball") return `<circle cx="50" cy="17" r="12" fill="#fbfbf5" stroke="#d6d2c4"/>
      <path d="M41 9c4 5 4 11 0 16M59 9c-4 5-4 11 0 16" fill="none" stroke="#d3262e" stroke-width="1.6" stroke-dasharray="2 1.6"/>`;
    if (kind === "star") return `<path d="M50 5l3.6 7.6 8.2 1-6 5.6 1.6 8.2L50 23.4l-7.4 4 1.6-8.2-6-5.6 8.2-1z" fill="#fff3a6" stroke="#b8860b"/>`;
    return `<circle cx="50" cy="17" r="12" fill="#ef7d1a" stroke="#7a3606"/>
      <path d="M38 17h24M50 5v24M42 8c4 5 4 13 0 18M58 8c-4 5-4 13 0 18" fill="none" stroke="#3b1a04" stroke-width="1.2"/>`;
  }
  function cupSVG(metal, top, label, cls) {
    const [id, defs] = grad(metal);
    return `<svg class="${cls}" viewBox="0 0 100 140" aria-hidden="true">${defs}
      ${top ? topper(top) : ""}
      <path d="M22 40c-16 0-16 26 4 28M78 40c16 0 16 26-4 28" fill="none" stroke="url(#${id})" stroke-width="6" stroke-linecap="round"/>
      <path d="M20 30h60v16c0 24-14 38-30 40-16-2-30-16-30-40z" fill="url(#${id})"/>
      <path d="M30 36c0 20 6 32 14 38" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linecap="round"/>
      <rect x="45" y="86" width="10" height="14" fill="url(#${id})"/>
      <rect x="32" y="100" width="36" height="7" rx="2" fill="url(#${id})"/>
      <rect x="25" y="107" width="50" height="26" rx="3" fill="#141a2e" stroke="url(#${id})" stroke-width="2"/>
      <text x="50" y="125" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="13" fill="${METAL[metal] ? METAL[metal][0] : "#fff"}">${esc(label)}</text></svg>`;
  }
  function plaqueSVG(label) {
    const [id, defs] = grad("gold");
    return `<svg class="tr-mid" viewBox="0 0 100 140" aria-hidden="true">${defs}
      <path d="M50 22l30 12v30c0 26-16 40-30 46-14-6-30-20-30-46V34z" fill="#122044" stroke="url(#${id})" stroke-width="4"/>
      <text x="50" y="74" text-anchor="middle" font-family="Orbitron, sans-serif" font-weight="900" font-size="26" fill="url(#${id})">#1</text>
      <rect x="25" y="112" width="50" height="22" rx="3" fill="#141a2e" stroke="url(#${id})" stroke-width="2"/>
      <text x="50" y="127" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="12" fill="#fff6c2">${esc(label)}</text></svg>`;
  }
  // the Duki Cup for last place (owner, 2026-12-07): dented, lopsided, swamp-coloured, with a fly
  function dukiSVG(label) {
    const id = `d${++gid}`;
    return `<svg class="tr-mid" viewBox="0 0 100 140" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b5a24a"/><stop offset=".5" stop-color="#7a6b26"/><stop offset="1" stop-color="#3f3a12"/></linearGradient></defs>
      <path d="M30 14c-3 4 3 7 0 11M50 10c-3 4 3 7 0 11M70 14c-3 4 3 7 0 11" fill="none" stroke="#8fae3a" stroke-width="2" stroke-linecap="round" opacity=".8"/>
      <path d="M24 44c-14-2-14 22 4 24" fill="none" stroke="url(#${id})" stroke-width="6" stroke-linecap="round"/>
      <path d="M77 38c10 2 9 14 4 16" fill="none" stroke="url(#${id})" stroke-width="6" stroke-linecap="round"/>
      <path d="M20 34l58-6 2 18c0 22-14 36-28 40-17-3-31-18-31-40z" fill="url(#${id})"/>
      <path d="M58 40l-5 9 6 5-4 10" fill="none" stroke="#2a250a" stroke-width="2"/>
      <ellipse cx="38" cy="58" rx="7" ry="5" fill="#5f5419"/>
      <text x="48" y="76" text-anchor="middle" font-family="Orbitron, sans-serif" font-weight="900" font-size="11" fill="#2a250a" transform="rotate(-6 48 76)">DUKI</text>
      <rect x="44" y="86" width="9" height="14" fill="url(#${id})" transform="rotate(8 48 93)"/>
      <rect x="30" y="100" width="38" height="7" rx="2" fill="url(#${id})" transform="rotate(-4 49 103)"/>
      <rect x="25" y="107" width="50" height="26" rx="3" fill="#141a2e" stroke="#7a6b26" stroke-width="2"/>
      <text x="50" y="125" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="13" fill="#c9b85c">${esc(label)}</text>
      <g transform="translate(80 20)"><ellipse cx="0" cy="0" rx="3.5" ry="2.5" fill="#111"/><ellipse cx="-2" cy="-3" rx="2.5" ry="1.6" fill="#cde" opacity=".8"/><ellipse cx="2" cy="-3" rx="2.5" ry="1.6" fill="#cde" opacity=".8"/></g></svg>`;
  }
  function spoofSVG(icon) {
    const [id, defs] = grad("gold");
    if (icon === "toilet") return `<svg class="tr-mid" viewBox="0 0 100 140" aria-hidden="true">${defs}
      <rect x="56" y="30" width="22" height="40" rx="4" fill="url(#${id})"/>
      <path d="M18 66h64c0 18-12 30-32 30S18 84 18 66z" fill="url(#${id})"/>
      <ellipse cx="50" cy="66" rx="32" ry="7" fill="#7a5a08"/><ellipse cx="50" cy="66" rx="24" ry="4.5" fill="#3a6fd8"/>
      <path d="M38 96h24l4 16H34z" fill="url(#${id})"/><rect x="26" y="112" width="48" height="18" rx="3" fill="#141a2e" stroke="url(#${id})" stroke-width="2"/></svg>`;
    if (icon === "ribbon") return `<svg class="tr-mid" viewBox="0 0 100 140" aria-hidden="true">
      <path d="M40 70l-12 52 14-8 8 14 6-56zM60 70l12 52-14-8-8 14-6-56z" fill="#8b5cf6"/>
      <circle cx="50" cy="56" r="26" fill="#b794f4" stroke="#6b46c1" stroke-width="4" stroke-dasharray="5 3"/>
      <circle cx="50" cy="56" r="15" fill="#f4efff"/><text x="50" y="61" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="13" fill="#6b46c1">TRIED</text></svg>`;
    // a trophy in pieces
    return `<svg class="tr-mid" viewBox="0 0 100 140" aria-hidden="true">${defs}
      <g transform="rotate(-14 30 60) translate(-6 2)"><path d="M20 30h28l-4 14 6 8-6 10 4 22c-14-4-28-18-28-40z" fill="url(#${id})"/></g>
      <g transform="rotate(12 70 60) translate(6 6)"><path d="M52 30h28v16c0 22-14 36-28 40l-4-22 6-10-6-8z" fill="url(#${id})"/></g>
      <rect x="45" y="94" width="10" height="10" fill="url(#${id})" transform="rotate(20 50 99)"/>
      <rect x="25" y="112" width="50" height="20" rx="3" fill="#141a2e" stroke="url(#${id})" stroke-width="2"/></svg>`;
  }
  const SMALL_ICON = { trophy: "🏆", skull: "💀", swap: "🔄", lock: "🧊", fire: "🔥" };

  function setupTrophies() {
    const T = data.trophies;
    if (!T) return;
    $("tc-list").innerHTML = T.shelves.map((sh) => {
      const big = sh.big.map((b) => `<figure class="tr big${b.custom ? " huge" : ""}"><div class="tr-glow"></div>${cupSVG("gold", b.topper || "basketball", b.year, "tr-big")}
        <figcaption>${b.custom ? "" : `${esc(b.year)} `}${esc(b.title)}</figcaption></figure>`).join("");
      const mid = sh.medium.map((m) => `<figure class="tr mid">${m.metal === "plaque" ? plaqueSVG(m.year) : m.metal === "duki" ? dukiSVG(m.year) : cupSVG(m.metal, "star", m.year, "tr-mid")}
        <figcaption>${esc(m.title)}</figcaption></figure>`).join("");
      const extra = (sh.extra || []).map((x) => `<figure class="tr mid spoof">${spoofSVG(x.icon)}
        <figcaption><b>${esc(x.title)}</b><span>${esc(x.note)}</span></figcaption></figure>`).join("");
      const small = sh.small.map((x) => `<li><span class="tr-ico">${SMALL_ICON[x.icon] || "🏅"}</span>
        <span><b>${esc(x.title)}</b><small>${esc(x.value)}${x.shared ? " · shared" : ""}</small></span></li>`).join("");
      const empty = !sh.big.length && !sh.medium.length && !extra;
      return `<article class="tc${sh.spoof ? " spoof" : ""}${sh.manager === me ? " mine" : ""}" id="tc-${sh.manager}">
        <header class="tc-head"><div><b>${esc(sh.team)}</b><span>${esc(sh.name)}</span></div>
          ${sh.banner ? `<p class="tc-banner">${esc(sh.banner)}${sh.fine_print ? `<small>${esc(sh.fine_print)}</small>` : ""}</p>` : ""}</header>
        ${big ? `<div class="tc-shelf top">${big}</div>` : ""}
        ${mid || extra ? `<div class="tc-shelf">${extra}${mid}</div>` : ""}
        ${empty ? `<div class="tc-shelf empty"><span>🕸️ nothing here yet</span></div>` : ""}
        ${small ? `<ul class="tc-small">${small}</ul>` : ""}
        <div class="tc-foot"><p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span>${esc(sh.take)}</p>
          <button type="button" class="share-btn" data-share="trophies|${sh.manager}" aria-label="Share this trophy case">📤</button></div>
      </article>`;
    }).join("");
  }

  /* ---------- Das Cup: in-season survival tournament (scripts/analytics_cup.py, rules in data/das_cup.json) ---------- */
  let cupLive = null;   // {week, scores: {manager: points}} while a Cup week is being played, from Sleeper
  async function loadCupLive(C) {
    await loadState();
    const wk = sleeperState && Number(sleeperState.week);
    if (!wk || wk <= C.through_week || wk < C.start_week || wk > C.final_week || !data.odds || !data.odds.league_id) return;
    try {
      const r = await fetch(`https://api.sleeper.app/v1/league/${data.odds.league_id}/matchups/${wk}`, { cache: "no-store" });
      if (!r.ok) return;
      const rows = await r.json();
      const scores = Object.fromEntries(rows.map((e) => [data.odds.roster_manager[String(e.roster_id)], e.points || 0]));
      cupLive = { week: wk, scores, waiting: !Object.values(scores).some((x) => x > 0) };
    } catch (e) { /* no live block; the rest of the page still works */ }
  }

  const cupName = (m) => `${esc(teamOf(m) || nameOf(m))} <span class="pr-mgr">(${esc(nameOf(m))})</span>`;
  const cupPts = (x) => (x == null ? "–" : (Math.round(x * 10) / 10).toString());

  async function setupCup() {
    const C = data.cup;
    const box = $("cup-body");
    if (!C) { box.innerHTML = '<p class="an-note">No Das Cup this season.</p>'; return; }
    const draw = () => { box.innerHTML = cupHTML(C); };
    draw();
    await loadCupLive(C);
    if (cupLive) draw();
  }

  function cupHTML(C) {
    const left = C.alive.length;
    const B = C.bracket;
    const status = B.champion ? `🏆 ${esc(nameOf(B.champion))} won the Das Cup`
      : C.stage === "final" ? `Final: week ${C.final_week}`
      : C.stage === "semis" ? `Final Four: semifinals in week ${C.semis_week}, final in week ${C.final_week}`
      : C.stage === "upcoming" ? `Starts week ${C.start_week}`
      : `${left} teams alive · ${C.cuts_left} more cut${C.cuts_left === 1 ? "" : "s"} until the Final Four`;

    // week-by-week road: every cut week, then the semis and the final
    const road = [];
    for (let w = C.start_week; w <= C.final_week; w++) {
      const cut = C.cuts.find((c) => c.week === w);
      const live = cupLive && cupLive.week === w && !cupLive.waiting;
      const now = cupLive && cupLive.week === w;
      let label, cls;
      if (w <= C.last_cut_week) {
        label = cut ? `<i>❌</i>${esc(nameOf(cut.out))}` : live ? "🔴 LIVE" : now ? "this week" : w === C.next_cut ? "next cut" : "cut";
        cls = cut ? "done" : live ? "live" : now ? "now" : "";
      } else {
        label = w === C.semis_week ? "Semis" : "Final";
        cls = (w === C.semis_week && B.semis.length && B.semis.every((g) => g.winner)) || (w === C.final_week && B.champion) ? "done ko" : live ? "live ko" : "ko";
      }
      road.push(`<li class="${cls}"><small>Wk ${w}</small><span>${label}</span></li>`);
    }

    // live chopping block during a cut week
    let liveBlock = "";
    if (cupLive && cupLive.waiting) {
      liveBlock = `<div class="cup-live waiting"><span class="live-dot"></span> Week ${cupLive.week} is up next. The live chopping block shows up here once games tip off.</div>`;
    } else if (cupLive && cupLive.week <= C.last_cut_week && !C.pending) {
      const order = C.alive.map((m) => [m, cupLive.scores[m] || 0]).sort((a, b) => a[1] - b[1]);
      const share = weekPlayed(cupLive.week);
      const gap = order.length > 1 ? order[1][1] - order[0][1] : 0;
      liveBlock = `<div class="cup-live">
        <div class="cup-live-head"><span class="live-dot"></span><b>Week ${cupLive.week} chopping block</b>
          <small>${share != null ? `${Math.round(share * 100)}% of the week played · ` : ""}live from Sleeper, lock-ins still changing</small></div>
        <ol>${order.map(([m, p], i) => `<li class="${i === 0 ? "axe" : ""}${m === me ? " me" : ""}">
          <span class="cup-rank">${i === 0 ? "🪓" : order.length - i}</span><span class="cup-who">${cupName(m)}</span>
          <b>${cupPts(p)}</b>${i === 0 ? `<em>going home right now${gap ? ` · ${cupPts(gap)} behind ${esc(nameOf(order[1][0]))}` : ""}</em>` : ""}</li>`).join("")}</ol></div>`;
    }

    const pending = C.pending ? `<p class="cup-pending">⚖️ Week ${C.pending.week}: ${C.pending.teams.map(nameOf).join(" and ")} tied for the lowest score (${cupPts(C.pending.pts)}).
      The commissioner decides who goes home. The Cup is paused until then.</p>` : "";

    // the Final Four: real seeds once the cuts are over, otherwise "if it ended today"
    const seeds = B.seeds.length ? B.seeds
      : C.teams.filter((t) => t.alive).sort((a, b) => b.total - a.total).slice(0, 4).map((t, i) => ({ seed: i + 1, manager: t.manager, total: t.total }));
    const seedOf = (m) => (seeds.find((s) => s.manager === m) || {}).seed;
    const slot = (m, pts, won, w) => {
      if (!m) return `<div class="bk-slot tbd"><span>?</span></div>`;
      const live = pts == null && cupLive && cupLive.week === w && !cupLive.waiting ? cupLive.scores[m] : null;
      return `<div class="bk-slot${won === true ? " win" : won === false ? " lose" : ""}${m === me ? " me" : ""}">
        <i>${seedOf(m) || ""}</i><span>${esc(nameOf(m))}</span><b>${pts != null ? cupPts(pts) : live != null ? `${cupPts(live)}<sup>LIVE</sup>` : ""}</b></div>`;
    };
    const game = (g, a, b, w) => `<div class="bk-game">${slot(a, g && g.a_pts, g && g.winner ? g.winner === a : null, w)}${slot(b, g && g.b_pts, g && g.winner ? g.winner === b : null, w)}</div>`;
    const s1 = B.semis[0], s2 = B.semis[1], F = B.final;
    const proj = !B.seeds.length;
    const bracket = `<div class="cup-bracket${proj ? " proj" : ""}">
      <h3 class="cup-h">Final Four${proj ? ' <small>if the cuts ended today (seeded by Cup points)</small>' : ""}</h3>
      <div class="bk">
        <div class="bk-col"><small>Semis · week ${C.semis_week}</small>
          ${game(s1, s1 ? s1.a : seeds[0] && seeds[0].manager, s1 ? s1.b : seeds[3] && seeds[3].manager, C.semis_week)}
          ${game(s2, s2 ? s2.a : seeds[1] && seeds[1].manager, s2 ? s2.b : seeds[2] && seeds[2].manager, C.semis_week)}</div>
        <div class="bk-col"><small>Final · week ${C.final_week}</small>${game(F, F ? F.a : s1 && s1.winner, F ? F.b : s2 && s2.winner, C.final_week)}</div>
        <div class="bk-col bk-champ"><small>Champion</small>${cupSVG("gold", "star", "CUP", "bk-cup")}
          <span>${B.champion ? esc(nameOf(B.champion)) : "?"}</span></div>
      </div></div>`;

    // survivors board: alive teams glowing, eliminated ones crossed out
    const tiles = C.teams.map((t) => `<div class="cup-tile${t.alive ? " alive" : " out"}${t.manager === me ? " me" : ""}">
        ${t.alive ? "" : `<span class="cup-x">OUT · WK ${t.out_week}</span>`}
        <b>${esc(t.team)}</b><small>${esc(t.name)}</small>
        <div class="cup-tile-nums"><span><em>${cupPts(t.total)}</em>Cup pts</span><span><em>${cupPts(t.avg)}</em>per week</span></div>
        <p>${t.alive ? (t.closest != null ? `😰 Closest call: survived by ${cupPts(t.closest)}` : "😎 Never in danger")
          : `Went home with ${cupPts(t.out_pts)}`}${t.best ? ` · best ${cupPts(t.best.pts)} (wk ${t.best.week})` : ""}</p></div>`).join("");

    // elimination log, newest first
    const log = C.cuts.slice().reverse().map((c) => `<article class="cup-cut" id="cup-${c.week}">
        <header><span class="cup-wk">WEEK ${c.week}</span><span class="cup-left">${c.alive_before} → ${c.alive_before - 1} left</span></header>
        <div class="cup-out"><span>❌ ${cupName(c.out)}</span><b>${c.estimated ? "≈" : ""}${cupPts(c.pts)}</b></div>
        <div class="cup-safe"><span>Next lowest: ${cupName(c.next)}</span><b>${cupPts(c.next_pts)} <small>(+${cupPts(c.margin)})</small></b></div>
        ${c.tie ? '<p class="cup-ruling">⚖️ Tied for lowest; commissioner\'s ruling.</p>' : ""}
        <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span>${esc(c.line)}</p>
        <details><summary>Every Cup score that week</summary><ol class="cup-scores">${c.scores.map((x) =>
          `<li class="${x.manager === c.out ? "axe" : ""}${x.manager === me ? " me" : ""}"><span>${esc(nameOf(x.manager))}</span><b>${cupPts(x.pts)}</b></li>`).join("")}</ol></details>
      </article>`).join("");

    return `<div class="cup-hero">
        <div class="cup-hero-top"><span class="cup-flame" aria-hidden="true">🔥</span>
          <div><p class="cup-eyebrow">${esc(C.season)} · in-season tournament</p><h2 class="cup-title">DAS CUP</h2></div>
          <button type="button" class="share-btn" data-share="cup|${C.through_week}" aria-label="Share the Das Cup standings">📤</button></div>
        <p class="cup-status">${status}</p>
        <p class="cup-rules">Weeks ${C.start_week}–${C.last_cut_week}: the lowest score among the teams still alive goes home.
          Weeks ${C.semis_week}–${C.final_week}: Final Four, head to head, seeded by Cup points (#1 v #4, #2 v #3).</p>
        <ol class="cup-road">${road.join("")}</ol>
      </div>
      ${pending}${liveBlock}${bracket}
      <h3 class="cup-h">Survivors</h3><div class="cup-board">${tiles}</div>
      ${log ? `<h3 class="cup-h">Elimination log</h3>${log}` : ""}
      <p class="an-note">Scores are each team's official weekly score from Sleeper. Updated every night.</p>`;
  }

  /* ---------- Das Luck: luckiest to unluckiest (scripts/analytics_luck.py) ---------- */
  let luckKey = "all";
  const luckText = (x) => (x > 0 ? `+${x.toFixed(1)}` : x < 0 ? `−${Math.abs(x).toFixed(1)}` : "0.0");
  const luckLabel = (b) => (b.key === "all" ? "all seasons" : `${b.key}${b.final ? "" : ` (through week ${b.weeks})`}`);
  const luckTone = (x) => (x >= 0.05 ? "pos" : x <= -0.05 ? "neg" : "");

  function setupLuck() {
    const K = data.luck, box = $("luck-body");
    if (!K) { box.innerHTML = '<p class="an-note">Luck starts once week 1 is finished.</p>'; return; }
    const b = K.boards.find((x) => x.key === luckKey) || K.boards[0];
    luckKey = b.key;
    const all = b.key === "all", n = b.teams.length;
    const most = Math.max(0.1, ...b.teams.map((t) => Math.abs(t.luck)));
    const game = (g, text) => `<p class="lu-game">${text} ${all ? `${shortSeason(g.season)}, ` : ""}week ${g.week}: ${cupPts(g.points)}–${cupPts(g.opp_points)} vs ${esc(g.opponent)}, the ${ordinal(g.place)} best score of the week.</p>`;
    const rows = b.teams.map((t) => `<li class="lu ${luckTone(t.luck)}${t.manager === me ? " mine" : ""}" id="lu-${t.manager}">
        <button type="button" class="lu-top" aria-expanded="false">
          <span class="lu-rank">${t.rank === 1 ? "🍀" : t.rank === n ? "💀" : t.rank}</span>
          <span class="lu-main"><span class="lu-name">${esc(t.team)} <span class="pr-mgr">(${esc(t.name)})</span></span>
            <span class="lu-recs"><span><small>Record</small><b>${esc(t.record)}</b></span><span class="lu-arrow" aria-hidden="true">→</span><span class="should${t.should === t.record ? " same" : ""}"><small>Should be</small><b>${esc(t.should)}</b></span></span>
            <span class="lu-bar" aria-hidden="true"><i style="${t.luck >= 0 ? "left" : "right"}:50%;width:${(Math.abs(t.luck) / most * 50).toFixed(1)}%"></i></span></span>
          <span class="lu-num"><b>${luckText(t.luck)}</b><small>wins</small></span>
        </button>
        <div class="lu-more" hidden>
          <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span><span>${esc(t.line)}</span></p>
          <dl class="lu-stats"><div><dt>🍀 Lucky wins</dt><dd>${t.lucky_wins}</dd></div><div><dt>😤 Times robbed</dt><dd>${t.robbed}</dd></div></dl>
          ${t.gift ? game(t.gift, "<b>🎁 Luckiest win:</b>") : ""}
          ${t.heist ? game(t.heist, "<b>🔪 Worst robbery:</b>") : ""}
          ${t.seasons ? `<table class="lu-table"><thead><tr><th>Season</th><th>Record</th><th>Should be</th><th>Luck</th></tr></thead><tbody>${t.seasons.map((s) =>
            `<tr class="${luckTone(s.luck)}"><td>${shortSeason(s.season)}</td><td>${esc(s.record)}</td><td>${esc(s.should)}</td><td><b>${luckText(s.luck)}</b></td></tr>`).join("")}</tbody></table>` : ""}
        </div></li>`).join("");
    const single = (list, icon, title) => `<div class="lu-ex"><h4>${icon} ${title}</h4><ol>${list.map((t) =>
      `<li><span><b>${esc(t.team)}</b> (${esc(t.name)})<small>${esc(t.season)} · went ${esc(t.record)}, should be ${esc(t.should)}</small></span><em class="${luckTone(t.luck)}">${luckText(t.luck)}</em></li>`).join("")}</ol></div>`;
    box.innerHTML = `<div class="seg lu-pick" role="group" aria-label="Season">${K.boards.map((x) =>
        `<button type="button" data-k="${x.key}" class="${x === b ? "on" : ""}">${x.key === "all" ? "All" : shortSeason(x.key)}</button>`).join("")}</div>
      <div class="lu-head"><p>${all ? `<b>All seasons added up</b>, ${esc(K.boards[K.boards.length - 1].key)} to now` : `<b>${esc(b.key)}</b>${b.final ? "" : `, through week ${b.weeks}`}`}. Luckiest at the top. Tap a team for the evidence.</p>
        <button type="button" class="share-btn" data-share="luck|${b.key}" aria-label="Share this luck ranking">📤</button></div>
      <ol class="lu-list">${rows}</ol>
      ${all && K.luckiest.length ? `<div class="lu-extremes">${single(K.luckiest, "🍀", "Luckiest seasons ever")}${single(K.unluckiest, "💀", "Unluckiest seasons ever")}</div>
        <p class="an-note small">Finished seasons since Das League went dynasty.</p>` : ""}`;
    for (const x of box.querySelectorAll(".lu-pick button")) x.onclick = () => { luckKey = x.dataset.k; setupLuck(); };
    for (const x of box.querySelectorAll(".lu-top")) x.onclick = () => {
      const more = x.nextElementSibling;
      more.hidden = !more.hidden;
      x.setAttribute("aria-expanded", String(!more.hidden));
    };
  }

  /* ---------- Trade Trees: what every trade turned into (scripts/analytics_trees.py) ----------
     Each trade is stored once; a branch carries on through "next", the later trade that asset was sent away in. */
  let treeLimit = 12;
  const treeOf = (id) => data.trees && data.trees.trades.find((t) => t.id === id);

  const assetName = (a) => `${a.pick ? "🎟️ " : ""}${esc(a.n)}${a.as ? ` <em>→ ${esc(a.as)}</em>` : ""}`;
  const someOf = (xs, n) => xs.slice(0, n).map(esc).join(", ") + (xs.length > n ? ` +${xs.length - n} more` : "");

  // One step at a time: one manager's side, what they got, and a tap on a traded piece opens what they got back for it.
  // path = the pieces tapped so far, so the trail shows how you got here and Back goes one step up.
  function drawTree(box, t, mid, path) {
    const last = path[path.length - 1];
    const here = last ? treeOf(last.next) : t;
    const side = here.sides.find((s) => s.m === mid);
    const root = t.sides.find((s) => s.m === mid);
    const name = esc(nameOf(mid));
    const rows = side.got.map((a, i) => {
      if (a.f === "traded" && treeOf(a.next)) {
        const back = treeOf(a.next).sides.find((s) => s.m === mid);
        const got = back.got.length ? someOf(back.got.map((x) => x.as || x.n), 2) : back.faab ? `$${back.faab} waiver money` : "nothing";
        return `<li><button type="button" class="tt-row go" data-i="${i}"><span><b>${assetName(a)}</b><small>Traded to ${esc(nameOf(a.to))} for ${got}</small></span><i aria-hidden="true">›</i></button></li>`;
      }
      const [tag, cls] = { kept: ["🔒 Still here", "kept"], pending: ["⏳ Future pick", "pending"], dropped: ["✂️ Dropped", "gone"] }[a.f] || ["↪ Gone", "gone"];
      return `<li><div class="tt-row ${cls}"><span><b>${assetName(a)}</b>${a.pts ? `<small>${pts(a.pts)} pts</small>` : ""}</span><em class="tt-tag">${tag}</em></div></li>`;
    }).join("") + (side.faab ? `<li><div class="tt-row"><span><b>💵 $${side.faab} waiver money</b></span></div></li>` : "");
    const extra = last ? here.sides.flatMap((s) => s.got).filter((x) => x.from === mid && x.n !== last.n && x.n !== last.as).map((x) => x.n) : [];
    box.innerHTML = `<div class="seg tt-sides" role="group" aria-label="Whose side">${t.sides.map((s) =>
        `<button type="button" data-m="${s.m}" class="${s.m === mid ? "on" : ""}">${esc(nameOf(s.m))}'s side</button>`).join("")}</div>
      ${last ? `<button type="button" class="tt-back">‹ Back</button>
        <p class="tt-trail">${path.map((a) => `<span>${esc(a.as || a.n)}</span>`).join(" → ")}</p>` : ""}
      <p class="tt-step">${last ? `<small>${fmtDate(here.date)}</small>` : ""}${last
        ? `${name} sent <b>${esc(last.as || last.n)}</b>${extra.length ? ` (with ${someOf(extra, 3)})` : ""} to ${esc(nameOf(last.to))} and got:`
        : `${name} got:`}</p>
      <ul class="tt-rows">${rows || '<li><div class="tt-row"><span><b>Nothing</b></span></div></li>'}</ul>
      ${!last && root.trades ? `<p class="tt-today"><b>${root.trades} trade${root.trades === 1 ? "" : "s"} later, ${name} still has:</b> ${root.today.length ? someOf(root.today, 6) : "nothing"}</p>` : ""}`;
    const step = (next) => { drawTree(box, t, mid, next); if (box.getBoundingClientRect().top < 70) box.scrollIntoView({ block: "start" }); };
    for (const b of box.querySelectorAll(".tt-sides button")) b.onclick = () => drawTree(box, t, b.dataset.m, []);
    for (const b of box.querySelectorAll(".tt-row.go")) b.onclick = () => step([...path, side.got[Number(b.dataset.i)]]);
    const back = box.querySelector(".tt-back");
    if (back) back.onclick = () => step(path.slice(0, -1));
  }

  function renderTrees() {
    const who = $("tt-manager").value, sort = $("tt-sort").value, text = $("tt-search").value.trim().toLowerCase();
    const plain = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const list = data.trees.trades.filter((t) => (!who || t.sides.some((s) => s.m === who)) &&
      (!text || t.sides.some((s) => s.got.some((a) => plain(`${a.n} ${a.as || ""}`).includes(plain(text))))));
    if (sort === "big") list.sort((a, b) => b.grew - a.grew || (a.date < b.date ? 1 : -1));
    $("tt-count").textContent = `${list.length} trade${list.length === 1 ? "" : "s"}`;
    const short = (s) => { const n = s.got.map((a) => a.n); return n.length ? n.slice(0, 2).join(", ") + (n.length > 2 ? ` +${n.length - 2}` : "") : "waiver money"; };
    $("tt-list").innerHTML = list.slice(0, treeLimit).map((t) => `<article class="tt-card" id="tree-${t.id}">
        <button type="button" class="tt-top" aria-expanded="false" data-t="${t.id}">
          <span class="tt-main"><small>${fmtDate(t.date)}</small>${t.sides.map((s) => `<span><b>${esc(nameOf(s.m))}</b> got ${esc(short(s))}</span>`).join("")}</span>
          <span class="tt-num"><b>${t.grew}</b><small>more trade${t.grew === 1 ? "" : "s"}</small></span></button>
        <div class="tt-body" hidden></div></article>`).join("") || '<p class="an-note">No trades match.</p>';
    $("tt-more").hidden = list.length <= treeLimit;
    for (const b of $("tt-list").querySelectorAll(".tt-top")) b.onclick = () => toggleTree(b);
  }

  function toggleTree(b, open) {
    const body = b.nextElementSibling, t = treeOf(b.dataset.t);
    body.hidden = open ? false : !body.hidden;
    b.setAttribute("aria-expanded", String(!body.hidden));
    if (body.hidden || body.innerHTML) return;
    body.innerHTML = `<p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span><span>${esc(t.line)}</span>
        <button type="button" class="share-btn" data-share="trees|${t.id}" aria-label="Share this trade tree">📤</button></p>
      <div class="tt-view"></div>`;
    const start = t.sides.find((s) => s.m === me && s.got.length) || t.sides.find((s) => s.got.length);
    drawTree(body.querySelector(".tt-view"), t, start.m, []);
  }

  function showTree(id) {
    if (!treeOf(id)) return openTab("trees");
    $("tt-manager").value = ""; $("tt-search").value = ""; $("tt-sort").value = "big";
    const order = [...data.trees.trades].sort((a, b) => b.grew - a.grew || (a.date < b.date ? 1 : -1));
    treeLimit = Math.max(12, order.findIndex((t) => t.id === id) + 1);
    renderTrees();
    openTab("trees");
    const card = $(`tree-${id}`);
    toggleTree(card.querySelector(".tt-top"), true);
    card.scrollIntoView({ block: "start" });
  }

  function setupTrees() {
    const K = data.trees;
    if (!K) return;
    const big = treeOf(K.biggest), long = treeOf(K.longest), J = K.journeyman;
    const vs = (t) => t.sides.map((s) => esc(nameOf(s.m))).join(" ↔ ");
    $("tt-heads").innerHTML = `
      <button type="button" class="tt-head tt-open" data-tree="${big.id}"><small>🌳 Biggest tree</small><b>${big.grew} more trades</b><span>${vs(big)}, ${fmtDate(big.date)}</span></button>
      <button type="button" class="tt-head tt-open" data-tree="${long.id}"><small>🔗 Longest chain</small><b>${long.deep} trades deep</b><span>${vs(long)}, ${fmtDate(long.date)}</span></button>
      <button type="button" class="tt-head" id="tt-journey"><small>🧳 Most traded player</small><b>${esc(J.player)}, ${J.times} times</b><span>${J.stops.map((m) => esc(nameOf(m))).join(" → ")}</span></button>`;
    $("tt-journey").onclick = () => { $("tt-search").value = J.player; $("tt-sort").value = "new"; treeLimit = 12; renderTrees(); $("tt-search").scrollIntoView({ block: "center", behavior: "smooth" }); };
    $("tt-manager").innerHTML = `<option value="">All managers</option>` +
      data.managers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${m.manager}">${esc(m.name)}</option>`).join("");
    for (const id of ["tt-manager", "tt-sort"]) $(id).onchange = () => { treeLimit = 12; renderTrees(); };
    $("tt-search").oninput = () => { treeLimit = 12; renderTrees(); };
    $("tt-more").onclick = () => { treeLimit += 12; renderTrees(); };
    renderTrees();
  }

  /* ---------- tabs ---------- */
  const TABS = ["power", "cup", "recap", "luck", "seasons", "trades", "trees", "managers", "trophies", "rivals", "picks", "lockin", "ask"];
  function openTab(name) {
    if (!TABS.includes(name)) name = "power";
    for (const b of $("an-tabs").querySelectorAll("button")) {
      b.classList.toggle("on", b.dataset.tab === name);
      b.setAttribute("aria-selected", String(b.dataset.tab === name));
    }
    for (const p of document.querySelectorAll("[data-panel]")) p.hidden = p.dataset.panel !== name;
    const url = new URL(location.href);
    if (url.searchParams.get("tab") !== name) url.searchParams.delete("item");   // a shared link's item belongs to its own tab
    url.searchParams.set("tab", name);
    history.replaceState(null, "", url);
    if (name === "seasons") renderChart();   // needs to be visible to measure its width
    if (name === "ask") { const w = $("paywall"); w.classList.remove("shake"); void w.offsetWidth; w.classList.add("shake"); }
  }

  /* ---------- trade report cards ---------- */
  const GRADE_CLASS = (g) => (!g ? "none" : g[0] === "A" ? "a" : g[0] === "B" ? "b" : g[0] === "C" ? "c" : g[0] === "D" ? "d" : "f");
  const STATUS = {
    pending: "⏳ Waiting on future picks",
    early: "🕒 Too early to grade",
    minor: "🤏 Too small to grade",
  };
  const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const pts = (n) => Math.round(n).toLocaleString("en-US");
  let tradeLimit = 20;

  function tradeCard(t) {
    const sides = t.sides.map((s) => {
      const items = [
        ...s.players.map((p) => `<li><span>${esc(p.name)}${p.kept ? " 🔒" : ""}${!p.weeks ? ' <em class="moved">↪ moved on</em>' : ""}</span><b>${pts(p.pts)}</b></li>`),
        ...s.picks.map((p) => `<li><span>${esc(p.label)}${p.player ? ` <em>→ ${esc(p.player)}${p.kept ? " 🔒" : ""}</em>` : ""}` +
          `${p.status === "pending" ? ' <em class="moved">⏳ not drafted yet</em>' : p.status === "flipped" ? ' <em class="moved">↪ traded on</em>' : ""}</span><b>${p.status === "drafted" ? pts(p.pts) : "–"}</b></li>`),
        ...(s.faab ? [`<li><span>$${s.faab} FAAB</span><b>–</b></li>`] : []),
      ];
      if (!items.length) items.push(`<li><span class="moved">Nothing listed</span><b>–</b></li>`);
      return `<div class="tr-side">
        <div class="tr-side-head">
          <span class="grade g-${GRADE_CLASS(s.grade)}">${s.grade || "–"}</span>
          <span><b>${esc(s.team)}</b> <span class="pr-mgr">(${esc(s.name)})</span><small>got · ${pts(s.total)} pts</small></span>
        </div>
        <ul class="tr-items">${items.join("")}</ul>
      </div>`;
    }).join("");
    const share = t.sides.length === 2 && t.sides[0].total + t.sides[1].total > 0
      ? `<div class="tr-share" aria-hidden="true"><span style="width:${(t.sides[0].share * 100).toFixed(1)}%"></span></div>` : "";
    return `<article class="tr-card${t.status === "graded" ? "" : " ungraded"}" id="trade-${t.id}">
      <header><span>${fmtDate(t.date)} · ${esc(t.season)}</span>${STATUS[t.status] ? `<span class="tr-status">${STATUS[t.status]}</span>` : ""}
        ${treeOf(t.id) ? `<button type="button" class="tt-open" data-tree="${t.id}">🌳 Tree</button>` : ""}
        <button type="button" class="share-btn" data-share="trades|${t.id}" aria-label="Share this trade">📤</button></header>
      <div class="tr-sides">${sides}</div>
      ${share}
      <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span>${esc(t.take)}</p>
    </article>`;
  }

  function renderTraders() {
    $("traders").innerHTML = data.traders.map((b) => `<li class="${b.net >= 0 ? "plus" : "minus"}">
      <span class="tdr-rank">${b.rank}</span><span class="tdr-name">${esc(b.name)}</span>
      <span class="tdr-rec">${esc(b.record)}<small>${b.trades} trades</small></span>
      <span class="tdr-net">${b.net >= 0 ? "+" : "−"}${pts(Math.abs(b.net))}<small>pts net</small></span></li>`).join("");
  }

  function renderTrades() {
    const season = $("tr-season").value, who = $("tr-manager").value, sort = $("tr-sort").value;
    let list = data.trades.filter((t) => (!season || t.season === season) && (!who || t.sides.some((s) => s.manager === who)));
    if (sort === "fleece") list = list.filter((t) => t.status === "graded").sort((a, b) => b.edge - a.edge || b.margin - a.margin);
    $("tr-count").textContent = `${list.length} trade${list.length === 1 ? "" : "s"}${sort === "fleece" ? " (graded only)" : ""}`;
    $("tr-list").innerHTML = list.slice(0, tradeLimit).map(tradeCard).join("") || '<p class="an-note">No trades match.</p>';
    $("tr-more").hidden = list.length <= tradeLimit;
  }

  function setupTrades() {
    const seasons = [...new Set(data.trades.map((t) => t.season))].sort().reverse();
    $("tr-season").innerHTML = `<option value="">All seasons</option>` + seasons.map((s) => `<option>${s}</option>`).join("");
    $("tr-manager").innerHTML = `<option value="">All managers</option>` +
      data.managers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${m.manager}">${esc(m.name)}</option>`).join("");
    for (const id of ["tr-season", "tr-manager", "tr-sort"]) $(id).onchange = () => { tradeLimit = 20; renderTrades(); };
    $("tr-more").onclick = () => { tradeLimit += 20; renderTrades(); };
    renderTraders();
    renderTrades();
  }

  function showTrade(id) {   // from a manager profile: open that trade in the Trades tab
    $("tr-season").value = ""; $("tr-manager").value = ""; $("tr-sort").value = "new";
    const i = data.trades.findIndex((t) => t.id === id);
    tradeLimit = Math.max(20, i + 1);
    renderTrades();
    openTab("trades");
    const card = $(`trade-${id}`);
    if (card) { card.scrollIntoView({ block: "center" }); card.classList.add("flash"); setTimeout(() => card.classList.remove("flash"), 1600); }
  }

  /* ---------- manager profiles ---------- */
  let manager = null;
  function renderManagerChips() {
    $("mg-chips").innerHTML = data.managers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((m) =>
      `<button type="button" class="chip${m.manager === manager ? " on" : ""}" data-m="${m.manager}" style="--c:#ff7a1a"><span class="dot"></span>${esc(m.name)}</button>`).join("");
    for (const b of $("mg-chips").querySelectorAll(".chip")) b.onclick = () => { manager = b.dataset.m; renderManagerChips(); renderProfile(); };
  }

  function miniPath(seasons) {
    const W = 260, H = 70, n = seasons.length;
    if (!n) return "";
    const x = (i) => 14 + (n === 1 ? 0 : (i / (n - 1)) * (W - 28));
    const y = (f) => 8 + ((f - 1) / 11) * (H - 26);
    const solid = seasons.filter((s) => s.final);
    const line = (arr) => arr.map((s) => `${x(seasons.indexOf(s)).toFixed(1)},${y(s.finish).toFixed(1)}`).join(" ");
    const live = seasons.filter((s) => !s.final);
    return `<svg class="mini-path" viewBox="0 0 ${W} ${H}" role="img" aria-label="Finish by season: ${esc(seasons.map((s) => `${s.season} ${ordinal(s.finish)}`).join(", "))}">
      <line class="pl" x1="6" x2="${W - 6}" y1="${((y(6) + y(7)) / 2).toFixed(1)}" y2="${((y(6) + y(7)) / 2).toFixed(1)}"/>
      ${solid.length > 1 ? `<polyline points="${line(solid)}"/>` : ""}
      ${live.length && solid.length ? `<polyline class="live" points="${line([solid[solid.length - 1], ...live])}"/>` : ""}
      ${seasons.map((s, i) => `${s.champion ? `<circle class="champ" cx="${x(i)}" cy="${y(s.finish)}" r="8"/>` : ""}<circle class="${s.final ? "" : "open"}" cx="${x(i)}" cy="${y(s.finish)}" r="4.5"/>` +
        `<text x="${x(i)}" y="${(y(s.finish) - 9).toFixed(1)}">${ordinal(s.finish)}</text><text class="yr" x="${x(i)}" y="${H - 2}">${shortSeason(s.season)}${s.final ? "" : "*"}</text>`).join("")}
    </svg>`;
  }

  function tradeLink(t, label) {
    if (!t) return "";
    return `<button type="button" class="mg-trade" data-trade="${t.id}"><span class="grade g-${GRADE_CLASS(t.grade)}">${t.grade}</span>
      <span><small>${label} · ${fmtDate(t.date)} with ${esc(t.with)}</small>${esc(t.got.join(", ") || "nothing listed")} · ${pts(t.pts)} pts</span></button>`;
  }

  function renderProfile() {
    const m = data.managers.find((x) => x.manager === manager);
    if (!m) return;
    const tr = m.trades, dr = m.drafts, wv = m.waivers;
    const pick = (p, label) => p ? `<div class="mg-pick"><small>${label}</small><b>${esc(p.player)}</b>
      <span>${esc(p.draft)}, pick ${esc(p.pick)} · ${pts(p.pts)} pts (${p.voe >= 0 ? "+" : "−"}${pts(Math.abs(p.voe))} vs slot)</span></div>` : "";
    $("mg-profile").innerHTML = `
      <div class="mg-head">
        <div><h3>${esc(m.team)} <span class="pr-mgr">(${esc(m.name)})</span></h3>
          <p class="mg-names">${m.team_names.length > 1 ? `Also known as ${m.team_names.filter((n) => n !== m.team).map(esc).join(", ")}` : `${m.seasons_played} seasons in Das League`}</p></div>
        <div class="mg-trophies">${m.titles.map((s) => `<span title="Champion ${s}">🏆</span>`).join("")}${m.runner_ups.map((s) => `<span title="Runner-up ${s}">🥈</span>`).join("")}
          <button type="button" class="share-btn" data-share="managers|${m.manager}" aria-label="Share ${esc(m.name)}'s profile">📤</button></div>
      </div>
      <p class="pr-take"><span class="face say" role="img" aria-label="EquipoGPT says"><img src="images/host.webp" alt=""></span>${esc(m.take)}</p>
      <dl class="pr-stats mg-stats">
        <div><dt>All-time record</dt><dd>${esc(m.record)}</dd></div>
        <div><dt>Win %</dt><dd>${Math.round(m.win_pct)}%</dd></div>
        <div><dt>Playoff trips</dt><dd>${m.playoffs}</dd></div>
        <div><dt>Titles</dt><dd>${m.titles.length}</dd></div>
        <div><dt>Best finish</dt><dd>${m.best_season ? ordinal(m.best_season.finish) : "–"}</dd></div>
        <div><dt>Worst finish</dt><dd>${m.worst_season ? ordinal(m.worst_season.finish) : "–"}</dd></div>
      </dl>
      ${miniPath(m.seasons)}

      <h4 class="mg-h">🔄 Trading <span>#${tr.rank} of ${data.managers.length} by points gained</span></h4>
      <dl class="pr-stats mg-stats">
        <div><dt>Trades</dt><dd>${tr.count}</dd></div>
        <div><dt>Graded W-L</dt><dd>${esc(tr.record)}</dd></div>
        <div><dt>Net points</dt><dd>${tr.net >= 0 ? "+" : "−"}${pts(Math.abs(tr.net))}</dd></div>
      </dl>
      ${tr.partner ? `<p class="mg-line">Favourite trade partner: <b>${esc(tr.partner.name)}</b> (${tr.partner.count} trades)</p>` : ""}
      ${tradeLink(tr.best, "Best trade")}${tradeLink(tr.worst, "Worst trade")}

      <h4 class="mg-h">📋 Waiver wire</h4>
      <p class="mg-line"><b>${wv.count}</b> pickups.${wv.best ? ` Best ever: <b>${esc(wv.best.player)}</b> (${esc(wv.best.season)}), ${pts(wv.best.pts)} points over ${wv.best.weeks} weeks.` : ""}</p>

      <h4 class="mg-h">🎯 Draft grade <span class="grade g-${GRADE_CLASS(dr.grade)}">${dr.grade}</span> <span>#${dr.rank} of ${data.managers.length}</span></h4>
      <div class="mg-picks">${pick(dr.steal, "Biggest steal")}${pick(dr.bust, "Biggest bust (top 36 picks)")}</div>
      ${dr.by_draft.map((d) => `<details class="an-how mg-draft"><summary>${esc(d.draft)} <span class="${d.voe >= 0 ? "pos" : "neg"}">${d.voe >= 0 ? "+" : "−"}${pts(Math.abs(d.voe))} vs slot</span></summary>
        <table class="hist-table"><thead><tr><th>Pick</th><th>Player</th><th>Pts</th><th>vs slot</th></tr></thead><tbody>
        ${d.picks.map((p) => `<tr><td>${esc(p.pick)}</td><td>${esc(p.player)}${p.kept ? " 🔒" : ""}</td><td>${pts(p.pts)}</td>` +
          `<td class="${p.voe >= 0 ? "pos" : "neg"}">${p.voe >= 0 ? "+" : "−"}${pts(Math.abs(p.voe))}</td></tr>`).join("")}
        </tbody></table></details>`).join("")}
      <p class="an-note small">Points = what each player scored in ${esc(m.name)}'s starting lineup (bench weeks don't count). 🔒 still there. "vs slot" compares a pick with the
        picks made around the same spot in that draft.</p>`;
    for (const b of $("mg-profile").querySelectorAll(".mg-trade")) b.onclick = () => showTrade(b.dataset.trade);
  }

  async function start() {
    showHealth();
    try {
      const response = await fetch("data/analytics.json", { cache: "no-cache" });
      if (!response.ok) throw new Error(response.status);
      data = await response.json();
      findMe();
    } catch (error) {
      $("an-sub").textContent = "The analytics file didn't load. Try refreshing.";
      return;
    }
    $("an-sub").textContent = data.through_week
      ? `${data.season} · through week ${data.through_week} · updated every night`
      : `${data.season} · updated every night`;
    renderRankings();
    picked = data.rankings.slice(0, 3).map((t) => t.manager);   // start with this week's top 3
    if (!picked.length) picked = data.history.teams.slice(0, 3).map((t) => t.manager);
    renderChips();
    renderChart();
    renderTable();
    for (const b of $("hist-metric").querySelectorAll("button")) {
      b.onclick = () => {
        metric = b.dataset.metric;
        for (const o of $("hist-metric").querySelectorAll("button")) o.classList.toggle("on", o === b);
        renderChart();
      };
    }
    setupTrades();
    setupRivalries();
    setupLedger();
    setupLuck();
    setupLockin();
    setupRecap();
    setupTrophies();
    setupTrees();
    setupCup();
    $("ask-form").onsubmit = (event) => {   // the owner's joke: every question hits the paywall
      event.preventDefault();
      openTab("ask");
      $("paywall").scrollIntoView({ block: "center", behavior: "smooth" });
    };
    manager = me || (data.rankings[0] || data.managers[0]).manager;
    renderManagerChips();
    renderProfile();
    for (const b of $("an-tabs").querySelectorAll("button")) b.onclick = () => openTab(b.dataset.tab);
    openTab(params.get("tab"));
    renderChanges();
    setupShareSheet();
    document.addEventListener("click", (e) => {
      const tree = e.target.closest(".tt-open");
      if (tree) { showTree(tree.dataset.tree); return; }
      const b = e.target.closest(".share-btn");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const [kind, item] = b.dataset.share.split("|");
      openShare(kind, item);
    });
    if (params.get("item")) focusItem(params.get("tab"), params.get("item"));
    let wide = window.innerWidth;
    window.addEventListener("resize", () => { if (Math.abs(window.innerWidth - wide) > 30) { wide = window.innerWidth; renderChart(); } });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
