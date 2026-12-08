// A little lavender Santa on a cloud who keeps you company: he trails your cursor (or your taps),
// flies over to each new section with a bit of lag, and ducks out of the way while you read a day plan.
import { $, store, prefersReducedMotion } from "./util.js";

const ART = `
<svg class="santa-art" viewBox="0 0 100 100" aria-hidden="true">
  <g class="santa-cloud">
    <ellipse cx="50" cy="89" rx="31" ry="8" fill="#e6ddf6"/>
    <circle cx="28" cy="85" r="9" fill="#fffaf2"/>
    <circle cx="42" cy="80.5" r="11.5" fill="#fffaf2"/>
    <circle cx="58" cy="81" r="10.5" fill="#fffaf2"/>
    <circle cx="72" cy="85.5" r="8.5" fill="#fffaf2"/>
    <ellipse cx="50" cy="87" rx="29" ry="6.5" fill="#fffaf2"/>
  </g>
  <g class="santa-legs">
    <rect x="40" y="76" width="7.5" height="10" rx="3" fill="#a88bdc"/>
    <rect x="52.5" y="76" width="7.5" height="10" rx="3" fill="#a88bdc"/>
    <ellipse cx="42.5" cy="88" rx="5.6" ry="3.4" fill="#3b2b3e"/>
    <ellipse cx="57.5" cy="88" rx="5.6" ry="3.4" fill="#3b2b3e"/>
  </g>
  <path d="M35.5 79 C35.5 61 40 47.5 50 46.5 C60 47.5 64.5 61 64.5 79 Z" fill="#b79ce6" stroke="#8d72c9" stroke-width=".9"/>
  <rect x="47" y="50" width="6" height="29" fill="#fffaf2"/>
  <rect x="36.2" y="65" width="27.6" height="5" fill="#3b2b3e"/>
  <rect x="46.6" y="64.2" width="6.8" height="6.6" rx="1" fill="none" stroke="#f3b94d" stroke-width="1.7"/>
  <rect x="34" y="76.5" width="32" height="6.5" rx="3.2" fill="#fffaf2"/>
  <g class="santa-rest-arm">
    <path d="M39.5 51 Q33 58 39.5 65" stroke="#b79ce6" stroke-width="7" fill="none" stroke-linecap="round"/>
    <circle cx="40.8" cy="66.5" r="3.7" fill="#6f58a8"/>
  </g>
  <g class="santa-wave-arm">
    <path d="M60.5 51.5 Q68 48 70 41" stroke="#b79ce6" stroke-width="7" fill="none" stroke-linecap="round"/>
    <rect x="66.2" y="38.6" width="7.6" height="3" rx="1.5" fill="#fffaf2" transform="rotate(-14 70 40)"/>
    <ellipse cx="70.8" cy="35" rx="3.8" ry="4.4" fill="#6f58a8"/>
    <circle cx="67.4" cy="36.6" r="1.7" fill="#6f58a8"/>
  </g>
  <circle cx="50" cy="35" r="10.5" fill="#f7d5bf"/>
  <g fill="#fffaf2">
    <path d="M38.2 32.5 C36.8 42 40.5 48 44 50 L56 50 C59.5 48 63.2 42 61.8 32.5 C58 40 42 40 38.2 32.5 Z"/>
    <circle cx="43.2" cy="47" r="5.4"/>
    <circle cx="50" cy="50.2" r="6"/>
    <circle cx="56.8" cy="47" r="5.4"/>
  </g>
  <ellipse cx="46.4" cy="38.6" rx="4.2" ry="2.2" fill="#fffaf2" stroke="#efe6d6" stroke-width=".5" transform="rotate(10 46.4 38.6)"/>
  <ellipse cx="53.6" cy="38.6" rx="4.2" ry="2.2" fill="#fffaf2" stroke="#efe6d6" stroke-width=".5" transform="rotate(-10 53.6 38.6)"/>
  <circle cx="50" cy="36.2" r="2.1" fill="#eda08c"/>
  <circle cx="43.6" cy="35.6" r="2" fill="#f3a3a0" opacity=".55"/>
  <circle cx="56.4" cy="35.6" r="2" fill="#f3a3a0" opacity=".55"/>
  <path d="M43.6 32.6 q2 -2.2 4 0 M52.4 32.6 q2 -2.2 4 0" stroke="#3b2b3e" stroke-width="1.4" fill="none" stroke-linecap="round"/>
  <path d="M39.6 25 C40 13 54 7.5 63 12 C67 14 69.4 18 70.4 22.5 C66.5 20.5 63.5 20 61 25 Z" fill="#b79ce6" stroke="#8d72c9" stroke-width=".9"/>
  <circle cx="70.6" cy="23" r="3.8" fill="#fffaf2"/>
  <rect x="37.6" y="22.6" width="24.8" height="6.4" rx="3.2" fill="#fffaf2"/>
</svg>`;

// What he says when you arrive somewhere new (once a minute at most per spot).
const QUIPS = {
  top: "Hallo! 👋",
  route: "Off we go! 🚗",
  advent: "Open today’s door!",
  book: "Don’t forget these!",
  pass: "Lebkuchen? 🍪",
  tips: "Bundle up! 🧣",
};

export function createSanta() {
  const reduced = prefersReducedMotion();
  const el = document.createElement("div");
  el.className = "santa";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<div class="santa-bubble"></div><div class="santa-tilt"><div class="santa-flip"><div class="santa-bob">${ART}</div></div></div>`;
  document.body.appendChild(el);
  const tilt = el.querySelector(".santa-tilt");
  const flipEl = el.querySelector(".santa-flip");
  const bubble = el.querySelector(".santa-bubble");

  let on = store.get("santa", true);
  let away = false;
  let size = 72;
  const vw = () => document.documentElement.clientWidth;
  const vh = () => window.innerHeight;
  const measure = () => { size = el.offsetWidth || 72; };

  // Where he is, how fast he's going, and what he's heading for.
  const pos = { x: vw() + 80, y: -60 };
  const vel = { x: 0, y: 0 };
  let flip = 1;
  let goal = { kind: "perch" }; // {kind:"point", x, y} | {kind:"el", el, spot} | {kind:"perch"}
  let lastPointer = 0;

  function topLimit() {
    const nav = document.querySelector(".topnav");
    const r = nav && nav.offsetParent !== null ? nav.getBoundingClientRect() : null;
    // The nav sits under the hero until it sticks to the top; only then is it in his way.
    return r && r.top < 4 ? Math.max(0, r.bottom) : 0;
  }
  const perch = () => ({ x: vw() - size / 2 - 10, y: Math.round(vh() * 0.7) });

  /** Beside an element: just after the end of its text, or on its top-right corner. */
  function besideEl(target, spot) {
    const r = target.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    if (r.bottom < topLimit() + 10 || r.top > vh() - 10) return null; // scrolled away
    if (spot === "text") {
      const range = document.createRange();
      range.selectNodeContents(target);
      const t = range.getBoundingClientRect();
      if (t.width) return { x: t.right + size / 2 + 6, y: t.top + t.height / 2 - size * 0.1 };
    }
    return { x: r.right - size * 0.2, y: r.top - size * 0.3 };
  }

  function targetPoint() {
    let p = null;
    if (goal.kind === "point") p = goal;
    else if (goal.kind === "el" && goal.el.isConnected) p = besideEl(goal.el, goal.spot);
    if (!p) p = perch();
    const half = size / 2;
    return {
      x: Math.min(Math.max(p.x, half + 6), vw() - half - 6),
      y: Math.min(Math.max(p.y, topLimit() + half + 4), vh() - half - 6),
    };
  }

  // ---- motion: a soft spring, stepped at 60 Hz so it feels the same on every screen ----
  let raf = 0;
  let last = 0;
  let acc = 0;
  let lastSpark = 0;
  function frame(t) {
    raf = 0;
    if (!on) return;
    const dt = last ? Math.min(t - last, 100) : 16.7;
    last = t;
    acc += dt;
    const tp = targetPoint();
    while (acc >= 16.7) {
      // ~half a second to catch up, with a small floaty overshoot
      vel.x = (vel.x + (tp.x - pos.x) * 0.008) * 0.9;
      vel.y = (vel.y + (tp.y - pos.y) * 0.008) * 0.9;
      pos.x += vel.x;
      pos.y += vel.y;
      acc -= 16.7;
    }
    const speed = Math.hypot(vel.x, vel.y);
    if (vel.x > 0.6) flip = -1;       // the floppy hat trails behind him
    else if (vel.x < -0.6) flip = 1;
    const lean = Math.max(-18, Math.min(18, vel.x * 2.6));
    el.style.transform = `translate3d(${(pos.x - size / 2).toFixed(1)}px, ${(pos.y - size / 2).toFixed(1)}px, 0)`;
    tilt.style.transform = `rotate(${lean.toFixed(1)}deg)`;
    flipEl.style.transform = `scaleX(${flip})`;
    el.classList.toggle("is-flying", speed > 2);
    if (speed > 3.5 && !away && t - lastSpark > 55) { lastSpark = t; sparkle(pos.x - vel.x * 3, pos.y + size * 0.28); }
    const settled = speed < 0.03 && Math.abs(tp.x - pos.x) < 0.4 && Math.abs(tp.y - pos.y) < 0.4;
    if (!settled) raf = requestAnimationFrame(frame);
    else { last = 0; acc = 0; }
  }
  function wake() {
    if (!on || raf) return;
    if (reduced) { // no flying: just appear where he's going
      const tp = targetPoint();
      pos.x = tp.x; pos.y = tp.y;
      el.style.transform = `translate3d(${pos.x - size / 2}px, ${pos.y - size / 2}px, 0)`;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  let sparks = 0;
  function sparkle(x, y) {
    if (sparks > 14) return;
    const s = document.createElement("span");
    s.className = "santa-spark";
    s.textContent = Math.random() < 0.5 ? "✦" : "✧";
    s.style.left = `${x + (Math.random() * 16 - 8)}px`;
    s.style.top = `${y + (Math.random() * 10 - 5)}px`;
    s.style.setProperty("--hue", Math.random() < 0.5 ? "#f3b94d" : "#d9c8ff");
    document.body.appendChild(s);
    sparks++;
    setTimeout(() => { s.remove(); sparks--; }, 750);
  }

  // ---- speech bubble ----
  let bubbleTimer = 0;
  const said = new Map();
  function say(text, ms = 2600) {
    if (!text || away || !on) return;
    bubble.textContent = text;
    const side = pos.x < vw() * 0.3 ? "left" : pos.x > vw() * 0.7 ? "right" : "mid";
    bubble.dataset.side = side;
    el.classList.add("is-talking");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => el.classList.remove("is-talking"), ms);
  }
  function quip(key) {
    const t = Date.now();
    if (t - (said.get(key) || 0) < 60_000) return;
    said.set(key, t);
    setTimeout(() => say(QUIPS[key]), reduced ? 0 : 700); // let him get there first
  }

  // ---- what he follows ----
  const pointerIdle = () => Date.now() - lastPointer > 1800;
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    lastPointer = Date.now();
    const right = e.clientX + 46 + size / 2 < vw();
    goal = { kind: "point", x: e.clientX + (right ? 46 : -46), y: e.clientY + 34 };
    wake();
  }, { passive: true });
  // On phones there's no cursor, so he hops over to whatever you tap (a tap, not a scroll swipe).
  let lastType = "mouse";
  window.addEventListener("pointerdown", (e) => { lastType = e.pointerType; }, { passive: true });
  document.addEventListener("click", (e) => {
    if (lastType === "mouse" || !e.isTrusted) return;
    const hit = e.target.closest && e.target.closest("button, a, summary, label, .door, .leg, .stall, .stamp, li");
    goal = hit && hit !== document.body
      ? { kind: "el", el: hit, spot: "corner" }
      : { kind: "point", x: e.clientX + 40, y: e.clientY - 40 };
    wake();
  }, true);
  document.addEventListener("focusin", (e) => {
    let keyboard = false;
    try { keyboard = e.target.matches(":focus-visible"); } catch { /* older browsers */ }
    if (!keyboard || e.target === document.body) return;
    goal = { kind: "el", el: e.target, spot: "corner" };
    wake();
  });
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", () => { measure(); wake(); });

  /** Called when a new section scrolls into view. */
  function visit(section) {
    if (!pointerIdle()) return;
    const head = section.querySelector(".sec-kicker, .kicker") || section;
    goal = { kind: "el", el: head, spot: "text" };
    wake();
    quip(section.id);
  }

  /** Called for a big moment, like the gate opening: fly to an element and say something. */
  function greet(target, text) {
    goal = { kind: "el", el: target, spot: "text" };
    wake();
    if (text) setTimeout(() => say(text, 3200), reduced ? 0 : 900);
  }

  /** Steps aside (fades out) while the day plans fill the middle of the screen. */
  function hideOver(node) {
    if (!node || !("IntersectionObserver" in window)) return;
    new IntersectionObserver(([en]) => {
      if (en.isIntersecting === away) return;
      away = en.isIntersecting;
      if (away) {
        el.classList.remove("is-talking");
        if (on && !reduced) for (let i = 0; i < 6; i++) sparkle(pos.x, pos.y);
      }
      el.classList.toggle("is-away", away);
      wake();
    }, { rootMargin: "-38% 0px -38% 0px" }).observe(node);
  }

  function set(v) {
    on = v;
    store.set("santa", on);
    el.hidden = !on;
    if (on) { measure(); wake(); }
    else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; acc = 0; }
  }

  /** Puts a mini Santa face on a toolbar button that turns him on and off. */
  function bindToggle(btn) {
    if (!btn) return;
    btn.innerHTML = `<svg class="santa-face" viewBox="36 6 38 38" aria-hidden="true">${ART.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "")}</svg>`;
    btn.setAttribute("aria-label", "Santa companion on / off");
    btn.setAttribute("aria-pressed", String(on));
    btn.addEventListener("click", () => {
      set(!on);
      btn.setAttribute("aria-pressed", String(on));
      if (on) say("I’m back! 🎅", 2000);
    });
  }

  el.hidden = !on;
  measure();
  if (reduced) { const p = perch(); pos.x = p.x; pos.y = p.y; }
  wake();

  return { visit, greet, hideOver, bindToggle, say, set, get enabled() { return on; } };
}
