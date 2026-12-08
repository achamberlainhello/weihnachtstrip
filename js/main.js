// Boot: atmosphere → password gate → decrypt → render the market.
import { $, $$, store, toast, prefersReducedMotion } from "./util.js";
import { initFx, createSnow } from "./fx.js";
import { loadEnvelope, cryptoAvailable, deriveKey, decrypt, rememberKey, recalledKey, forgetKey } from "./crypto.js";
import { loadWeather } from "./weather.js";
import { mountMap } from "./map.js";
import { createPlanner } from "./planner.js";
import { createHero, renderLegs, renderDoors, renderBookings, renderPassport, renderTips, paintLive } from "./sections.js";

const fx = initFx();
const snow = createSnow($("#snow"));
const snowOn = store.get("snow", !prefersReducedMotion());
snow.set(snowOn);

const gate = $("#gate");
const form = $("#gate-form");
const msg = $("#gate-msg");
const btn = $("#gate-btn");
let envelope = null;

async function boot() {
  if (!cryptoAvailable()) {
    document.documentElement.classList.remove("has-key");
    msg.textContent = "This browser can’t unlock the trip. Try a recent Safari, Chrome or Edge.";
    btn.disabled = true;
    return;
  }
  try {
    envelope = await loadEnvelope();
  } catch (err) {
    document.documentElement.classList.remove("has-key");
    msg.textContent = err.message || "Couldn’t load the trip. Check your connection and reload.";
    btn.disabled = true;
    return;
  }
  const key = await recalledKey(envelope);
  if (key) {
    try {
      const trip = await decrypt(envelope, key);
      return unlock(trip, { instant: true });
    } catch {
      forgetKey(); // password changed since this device last visited
    }
  }
  document.documentElement.classList.remove("has-key");
  gate.querySelector("#gate-pw").focus({ preventScroll: true });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!envelope) return;
  const pw = $("#gate-pw").value.trim();
  if (!pw) return;
  btn.disabled = true;
  btn.textContent = "Unlocking…";
  msg.textContent = "";
  try {
    const key = await deriveKey(envelope, pw);
    const trip = await decrypt(envelope, key);
    await rememberKey(envelope, key, $("#gate-remember").checked);
    unlock(trip, { instant: false });
  } catch {
    btn.disabled = false;
    btn.textContent = "Open the door";
    msg.textContent = "That’s not quite it. Try again?";
    const stall = gate.querySelector(".gate-stall");
    stall.classList.remove("shake");
    void stall.offsetWidth;
    stall.classList.add("shake");
    $("#gate-pw").select();
  }
});

function unlock(trip, { instant }) {
  const app = $("#app");
  app.hidden = false;
  start(trip);
  fx.redraw();
  if (instant || prefersReducedMotion()) {
    if (instant) gate.classList.add("instant");
    document.body.classList.remove("is-locked");
    return;
  }
  gate.classList.add("opening");
  setTimeout(() => {
    gate.classList.remove("opening");
    gate.classList.add("opened");
    document.body.classList.remove("is-locked");
    window.scrollTo(0, 0);
  }, 450);
}

function start(trip) {
  const ctx = { trip, wx: null, unit: store.get("unit", "F") };

  ctx.planner = createPlanner($("#planner"), ctx);
  ctx.go = (date, version) => {
    if (ctx.planner.select(date, version)) {
      $("#plan").scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
  };

  const legs = renderLegs($("#route-legs"), ctx);
  ctx.map = mountMap($("#route-map"), trip, {
    onLeg: (id) => legs.highlight(id),
    onDay: (date, version) => ctx.go(date, version),
  });
  const hero = createHero(ctx);
  renderDoors($("#doors"), ctx);
  ctx.planner.render();
  renderBookings($("#bookings"), trip);
  renderPassport($("#passport"), trip);
  renderTips($("#tips-body"), ctx);
  hero.render();
  paintLive(ctx);

  // Deep links like #plan=2026-12-17:v2
  const m = location.hash.match(/^#plan=(\d{4}-\d{2}-\d{2})(?::([\w-]+))?/);
  if (m && ctx.planner.select(m[1], m[2], { hash: false })) {
    requestAnimationFrame(() => $("#plan").scrollIntoView());
  }

  // Weather
  const refreshWeather = () => loadWeather(trip).then((wx) => {
    ctx.wx = wx;
    ctx.planner.paint();
    paintLive(ctx);
    hero.render();
  }).catch(() => { /* weather is a nice-to-have */ });
  refreshWeather();
  setInterval(refreshWeather, 30 * 60 * 1000);

  // Clocks: countdown every second, "now" markers every minute
  setInterval(() => hero.tick(), 1000);
  setInterval(() => {
    hero.render();
    ctx.planner.tick();
    paintLive(ctx);
  }, 60 * 1000);

  // Toolbar toggles
  const unitBtn = $("#unit-toggle");
  unitBtn.textContent = `°${ctx.unit}`;
  unitBtn.addEventListener("click", () => {
    ctx.unit = ctx.unit === "F" ? "C" : "F";
    store.set("unit", ctx.unit);
    unitBtn.textContent = `°${ctx.unit}`;
    ctx.planner.paint();
    paintLive(ctx);
    hero.render();
    toast(ctx.unit === "F" ? "Temperatures in Fahrenheit" : "Temperatures in Celsius");
  });
  const snowBtn = $("#snow-toggle");
  snowBtn.setAttribute("aria-pressed", String(snow.enabled));
  snowBtn.addEventListener("click", () => {
    snow.set(!snow.enabled);
    store.set("snow", snow.enabled);
    snowBtn.setAttribute("aria-pressed", String(snow.enabled));
  });

  $("#lock-btn").addEventListener("click", () => {
    forgetKey();
    toast("Locked. This device will ask for the password next time.");
    setTimeout(() => location.reload(), 900);
  });

  // Highlight the section in view
  const links = $$(".navlinks a");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === `#${en.target.id}`));
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("main > section").forEach((s) => io.observe(s));
  }
}

boot();
