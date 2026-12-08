/* The load-in clip (owner, 2026-12-07): EquipoGPT gets into his flying car and flies it into the EquipoLLC tower,
   then the site appears on its own. The frames come from the owner's GIF (media/intro.gif), saved side by side in
   images/intro-frames.jpg (16 frames, 266 x 354 each). Each frame cross-fades into the next with a slow zoom, so the
   choppy GIF plays smoothly. Plays once per visit (per browser tab); "Skip", a tap or Esc ends it early.
   Skipped for people whose phone asks for less motion, and if the picture takes too long to load. */
(() => {
  "use strict";
  const FRAMES = 16, FW = 266, FH = 354;
  const PER = 340;            // ms each frame is on screen
  const FADE = 0.45;          // the last 45% of each frame cross-fades into the next
  const HOLD = 900;           // ms on the last frame (EquipoLLC) with the title
  const SEEN = "das-trivia:intro-seen";

  const box = document.getElementById("intro");
  if (!box) return;
  const params = new URLSearchParams(location.search);
  let seen = false;
  try { seen = sessionStorage.getItem(SEEN) === "1"; } catch (e) { /* private browsing */ }
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!params.has("intro") && (seen || reduced)) { box.remove(); return; }
  try { sessionStorage.setItem(SEEN, "1"); } catch (e) { /* private browsing */ }
  document.documentElement.classList.add("intro-on");

  const main = box.querySelector(".intro-main"), back = box.querySelector(".intro-back");
  const bar = box.querySelector(".intro-bar i"), title = box.querySelector(".intro-title");
  const total = FRAMES * PER + HOLD;
  let started = 0, finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    box.classList.add("out");
    document.documentElement.classList.remove("intro-on");
    setTimeout(() => box.remove(), 650);
  }
  box.querySelector(".intro-skip").onclick = (e) => { e.stopPropagation(); finish(); };
  box.addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });

  const sheet = new Image();
  const giveUp = setTimeout(finish, 4000);    // slow connection: don't keep people waiting
  sheet.onerror = finish;
  sheet.onload = () => {
    if (finished) return;
    clearTimeout(giveUp);
    box.classList.add("playing");
    requestAnimationFrame(draw);
  };
  sheet.src = "images/intro-frames.jpg";

  function size(canvas) {
    const r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }

  // draw frame i into a canvas, zoomed by z, covering it (cropping what doesn't fit)
  function paint(ctx, w, h, i, z, alpha) {
    const s = Math.max(w / FW, h / FH) * z;
    const dw = FW * s, dh = FH * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sheet, i * FW, 0, FW, FH, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }

  function draw(now) {
    if (finished) return;
    if (!started) started = now;
    const t = now - started;
    if (t >= total) { finish(); return; }
    const pos = Math.min(t / PER, FRAMES - 1);
    const i = Math.floor(pos), f = pos - i;
    const mix = i < FRAMES - 1 && f > 1 - FADE ? (f - (1 - FADE)) / FADE : 0;
    const ease = mix * mix * (3 - 2 * mix);
    const zoom = (k) => 1.02 + 0.06 * Math.min(1, (t - k * PER) / (PER * 1.6));   // each frame drifts in a little
    for (const [canvas, blur] of [[back, true], [main, false]]) {
      const [w, h] = size(canvas);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.globalAlpha = 1; ctx.fillStyle = "#03050c"; ctx.fillRect(0, 0, w, h);
      paint(ctx, w, h, i, blur ? 1.15 : zoom(i), 1);
      if (ease) paint(ctx, w, h, i + 1, blur ? 1.15 : zoom(i + 1), ease);
      ctx.globalAlpha = 1;
    }
    bar.style.width = `${(t / total) * 100}%`;
    if (pos >= FRAMES - 1.6) title.classList.add("show");
    requestAnimationFrame(draw);
  }
})();
