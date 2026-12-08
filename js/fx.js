// Atmosphere: falling snow, string lights, stars, and a Nürnberg-ish skyline.
import { seeded, prefersReducedMotion } from "./util.js";

const NS = "http://www.w3.org/2000/svg";
const node = (tag, attrs = {}, parent) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
};

/* ---------------- Snow ---------------- */
export function createSnow(canvas) {
  const ctx = canvas.getContext("2d");
  let flakes = [], w = 0, h = 0, raf = 0, on = false, last = 0;

  const make = (anywhere) => ({
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : -8,
    r: Math.random() * 2.3 + 0.6,
    v: Math.random() * 0.55 + 0.35,
    ph: Math.random() * Math.PI * 2,
    a: Math.random() * 0.5 + 0.35,
  });

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(170, (w * h) / 8500));
    while (flakes.length < n) flakes.push(make(true));
    flakes.length = n;
  }

  function frame(t) {
    const dt = Math.min(3, (t - (last || t)) / 16.7);
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    const wind = Math.sin(t / 5000) * 0.35;
    for (const f of flakes) {
      f.y += f.v * (f.r * 0.55 + 0.6) * dt;
      f.x += (Math.sin(t / 1100 + f.ph) * 0.3 + wind) * dt;
      if (f.y > h + 6) Object.assign(f, make(false));
      if (f.x > w + 6) f.x = -6; else if (f.x < -6) f.x = w + 6;
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf && on && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  resize();

  return {
    set(enabled) {
      on = enabled;
      if (on) start(); else { stop(); ctx.clearRect(0, 0, w, h); }
    },
    get enabled() { return on; },
  };
}

/* ---------------- String lights ---------------- */
const BULBS = ["#ffd88a", "#ff6b5b", "#fff0c9", "#7fd18b", "#ffb347", "#ffe08a", "#ff8f7a"];

export function drawLights(svg) {
  const w = Math.max(320, Math.round(svg.getBoundingClientRect().width || window.innerWidth));
  const h = 84;
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  const id = "glow" + Math.random().toString(36).slice(2, 7);
  const defs = node("defs", {}, svg);
  const filter = node("filter", { id, x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
  node("feGaussianBlur", { stdDeviation: "3", result: "b" }, filter);
  const merge = node("feMerge", {}, filter);
  node("feMergeNode", { in: "b" }, merge);
  node("feMergeNode", { in: "SourceGraphic" }, merge);

  const span = w < 640 ? 190 : 290;
  const n = Math.max(2, Math.round(w / span));
  const seg = w / n;
  const sag = w < 640 ? 34 : 46;
  let d = "";
  const segs = [];
  for (let i = 0; i < n; i++) {
    const x0 = i * seg, x1 = (i + 1) * seg;
    const c = { x: (x0 + x1) / 2, y: 2 + sag * 2 };
    d += `M${x0.toFixed(1)},2 Q${c.x.toFixed(1)},${c.y.toFixed(1)} ${x1.toFixed(1)},2 `;
    segs.push([{ x: x0, y: 2 }, c, { x: x1, y: 2 }]);
  }
  node("path", { d, class: "wire" }, svg);

  const g = node("g", { filter: `url(#${id})` }, svg);
  const rand = seeded(11);
  let k = 0;
  const per = Math.max(5, Math.round(seg / 36));
  for (const [p0, c, p1] of segs) {
    for (let j = 0; j < per; j++) {
      const t = (j + 0.5) / per;
      const x = (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x;
      const y = (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y;
      const dx = 2 * (1 - t) * (c.x - p0.x) + 2 * t * (p1.x - c.x);
      const dy = 2 * (1 - t) * (c.y - p0.y) + 2 * t * (p1.y - c.y);
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI * 0.35;
      const b = node("g", { transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${ang.toFixed(1)})` }, g);
      node("rect", { x: -2.6, y: -1, width: 5.2, height: 5, rx: 1, fill: "#231c16" }, b);
      const color = BULBS[k++ % BULBS.length];
      const bulb = node("ellipse", { cx: 0, cy: 9.5, rx: 4.2, ry: 6.2, fill: color, class: "bulb" }, b);
      bulb.style.animationDelay = `${(rand() * 2.8).toFixed(2)}s`;
      bulb.style.animationDuration = `${(2.2 + rand() * 1.8).toFixed(2)}s`;
    }
  }
}

/* ---------------- Stars ---------------- */
export function drawStars(svg) {
  const r = svg.getBoundingClientRect();
  const w = Math.max(320, Math.round(r.width)), h = Math.max(300, Math.round(r.height));
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  const rand = seeded(3);
  const n = Math.round((w * h) / 9000);
  for (let i = 0; i < n; i++) {
    const c = node("circle", {
      cx: (rand() * w).toFixed(1),
      cy: (rand() * h * 0.62).toFixed(1),
      r: (rand() * 1.1 + 0.35).toFixed(2),
    }, svg);
    c.style.animationDelay = `${(rand() * 4).toFixed(2)}s`;
    c.style.opacity = (0.4 + rand() * 0.6).toFixed(2);
  }
}

/* ---------------- Skyline ---------------- */
export function drawSkyline(svg, seed = 5) {
  const W = 1440, H = 260;
  const uid = Math.random().toString(36).slice(2, 7);
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMax slice");
  const rand = seeded(seed);
  const defs = node("defs", {}, svg);
  const glow = node("radialGradient", { id: "sky-glow-" + uid, cx: "50%", cy: "100%", r: "60%" }, defs);
  node("stop", { offset: "0", "stop-color": "#f3b94d", "stop-opacity": ".35" }, glow);
  node("stop", { offset: "1", "stop-color": "#f3b94d", "stop-opacity": "0" }, glow);
  const pat = node("pattern", { id: "stripe-" + uid, width: 10, height: 10, patternUnits: "userSpaceOnUse" }, defs);
  node("rect", { width: 5, height: 10, fill: "#a5241c" }, pat);
  node("rect", { x: 5, width: 5, height: 10, fill: "#e9dfcd" }, pat);

  node("ellipse", { cx: 720, cy: 260, rx: 760, ry: 190, fill: `url(#sky-glow-${uid})` }, svg);

  const far = node("g", { class: "far" }, svg);
  const near = node("g", { class: "near" }, svg);
  const wins = node("g", {}, svg);
  const snow = node("g", { class: "snowcap" }, svg);
  const stalls = node("g", {}, svg);

  const win = (x, y, w = 7, h = 10, into = wins) => {
    if (rand() < 0.3) return;
    node("rect", { x: x.toFixed(1), y: y.toFixed(1), width: w, height: h, rx: 1, class: rand() < 0.35 ? "win dim" : "win" }, into)
      .style.animationDelay = `${(rand() * 7).toFixed(2)}s`;
  };
  const cap = (pts) => node("polyline", { points: pts.map((p) => p.join(",")).join(" ") }, snow);

  // Far rooftops
  for (let x = -20; x < W + 20;) {
    const w = 50 + rand() * 50, top = 150 + rand() * 40, roof = 22 + rand() * 26;
    node("rect", { x, y: top, width: w + 1, height: H - top }, far);
    node("polygon", { points: `${x},${top} ${x + w / 2},${top - roof} ${x + w},${top}` }, far);
    x += w;
  }

  // Castle on its hill (Kaiserburg-ish)
  node("path", { d: "M360 260 C420 200 470 150 560 140 C650 132 710 150 770 196 L810 260 Z" }, far);
  const castle = node("g", { class: "far" }, svg);
  svg.insertBefore(castle, near);
  node("rect", { x: 470, y: 116, width: 232, height: 42 }, castle);
  for (let x = 470; x < 700; x += 15) node("rect", { x, y: 108, width: 9, height: 9 }, castle);
  node("rect", { x: 540, y: 48, width: 34, height: 78 }, castle);
  node("polygon", { points: "533,50 557,6 581,50" }, castle);
  node("rect", { x: 632, y: 76, width: 28, height: 46 }, castle);
  node("polygon", { points: "626,78 646,50 666,78" }, castle);
  node("rect", { x: 478, y: 86, width: 58, height: 34 }, castle);
  node("polygon", { points: "473,88 507,62 541,88" }, castle);
  const castleWins = node("g", {}, svg);
  const castleSnow = node("g", { class: "snowcap" }, svg);
  svg.insertBefore(castleWins, near);
  svg.insertBefore(castleSnow, near);
  [[[535, 50], [557, 8], [579, 50]], [[628, 78], [646, 52], [664, 78]], [[475, 88], [507, 64], [539, 88]]]
    .forEach((pts) => node("polyline", { points: pts.map((p) => p.join(",")).join(" ") }, castleSnow));
  [[551, 70], [551, 92], [641, 92], [496, 100], [514, 100], [600, 128], [672, 128]].forEach(([x, y]) => win(x, y, 6, 9, castleWins));

  // St. Lorenz (twin spires) and the Frauenkirche gable
  const church = (g) => {
    node("rect", { x: 846, y: 90, width: 26, height: 170 }, g);
    node("rect", { x: 898, y: 90, width: 26, height: 170 }, g);
    node("polygon", { points: "842,92 859,18 876,92" }, g);
    node("polygon", { points: "894,92 911,18 928,92" }, g);
    node("rect", { x: 872, y: 104, width: 26, height: 156 }, g);
    node("polygon", { points: "872,104 885,84 898,104" }, g);
    node("rect", { x: 924, y: 142, width: 74, height: 118 }, g);
    node("polygon", { points: "922,142 961,110 1000,142" }, g);
    node("path", { d: "M1022 260 V150 H1028 V132 H1038 V116 H1046 V100 L1054 92 L1062 100 V116 H1070 V132 H1080 V150 H1086 V260 Z" }, g);
    node("polygon", { points: "1050,95 1054,66 1058,95" }, g);
  };
  church(near);
  cap([[844, 92], [859, 20], [874, 92]]);
  cap([[896, 92], [911, 20], [926, 92]]);
  cap([[924, 142], [961, 112], [998, 142]]);
  node("circle", { cx: 885, cy: 124, r: 8, class: "win dim" }, wins);
  node("circle", { cx: 1054, cy: 126, r: 6, class: "win" }, wins);
  [[853, 150], [905, 150], [853, 190], [905, 190]].forEach(([x, y]) => win(x, y, 8, 14));

  // Near houses, leaving room for the churches
  const gaps = [[838, 1002], [1016, 1092]];
  for (let x = -10; x < W + 10;) {
    const gap = gaps.find(([a, b]) => x + 40 > a && x < b);
    if (gap) { x = gap[1]; continue; }
    const w = 44 + rand() * 40;
    const top = 168 + rand() * 38;
    const kind = rand();
    node("rect", { x: x.toFixed(1), y: top.toFixed(1), width: (w + 0.6).toFixed(1), height: (H - top).toFixed(1) }, near);
    if (kind < 0.62) {
      const roof = w * (0.55 + rand() * 0.35);
      const pts = [[x, top], [x + w / 2, top - roof], [x + w, top]];
      node("polygon", { points: pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ") }, near);
      cap(pts.map(([a, b]) => [+a.toFixed(1), +(b + 0.5).toFixed(1)]));
      win(x + w / 2 - 3.5, top - roof * 0.45, 7, 9);
    } else {
      // stepped gable
      const steps = 3, sw = w / (steps * 2), sh = 12;
      let d = `M${x.toFixed(1)} ${top.toFixed(1)}`;
      for (let i = 0; i < steps; i++) d += ` V${(top - sh * (i + 1)).toFixed(1)} H${(x + sw * (i + 1)).toFixed(1)}`;
      for (let i = steps - 1; i >= 0; i--) d += ` H${(x + w - sw * (i + 1)).toFixed(1)} V${(top - sh * i).toFixed(1)}`;
      d += ` H${(x + w).toFixed(1)} Z`;
      node("path", { d }, near);
      cap([[x + sw * steps, top - sh * steps], [x + w - sw * steps, top - sh * steps]]);
    }
    const cols = w > 66 ? 3 : 2, rows = Math.max(1, Math.floor((H - top - 50) / 20));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      win(x + 7 + c * ((w - 14) / cols) + ((w - 14) / cols - 7) / 2, top + 10 + r * 20);
    }
    x += w;
  }

  // Market stalls with striped roofs and glowing counters
  for (let x = -24; x < W + 24; x += 74) {
    const w = 64, y = 222;
    node("polygon", { points: `${x},${y} ${x + w / 2},${y - 17} ${x + w},${y}`, fill: `url(#stripe-${uid})` }, stalls);
    node("rect", { x: x + 4, y, width: w - 8, height: 30, class: "near" }, stalls);
    node("rect", { x: x + 9, y: y + 7, width: w - 18, height: 10, rx: 2, class: "counter", opacity: (0.75 + rand() * 0.25).toFixed(2) }, stalls);
    node("polyline", { points: `${x + 2},${y - 1} ${x + w / 2},${y - 17} ${x + w - 2},${y - 1}`, class: "snowcap" }, stalls);
  }

  // Snowy ground
  let g = "M0 248";
  for (let x = 0; x <= W; x += 120) g += ` Q${x + 60} ${240 + rand() * 6} ${x + 120} ${247 + rand() * 3}`;
  node("path", { d: g + ` L${W} ${H} L0 ${H} Z`, class: "ground" }, svg);
}

/* ---------------- Wire everything up ---------------- */
export function initFx() {
  const redraw = () => {
    document.querySelectorAll("[data-lights]").forEach(drawLights);
    document.querySelectorAll("[data-stars]").forEach(drawStars);
  };
  document.querySelectorAll("[data-skyline]").forEach((s, i) => drawSkyline(s, 5 + i));
  redraw();
  let t;
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(redraw, 200); });
  return { redraw, reducedMotion: prefersReducedMotion() };
}
