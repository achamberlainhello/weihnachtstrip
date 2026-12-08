// Hero status, city stalls, Advent doors, bookings, food passport, tips.
import { $, esc, icon, now, store, fmt, rangeLabel, daysBetween, monthDE, zonedParts, zonedToUtc, toast, prefersReducedMotion } from "./util.js";
import { wxIcon, wxWords, temp } from "./weather.js";
import { stayLegs, isTravel, tripRange, legForDate, tonight, europeToday, legById, hereLeg, tzOf } from "./model.js";

const localToday = () => {
  const d = new Date(now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const placeTz = (trip, key) => trip.places[key]?.tz || "Europe/Berlin";
const hhmm = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

/* ==========================================================================
   Hero
   ========================================================================== */
export function createHero(ctx) {
  const { trip } = ctx;
  const el = $("#hero-status");
  const range = tripRange(trip);
  const fam = trip.legs.find((l) => l.family);
  const famAt = fam ? zonedToUtc(fam.start, fam.arrive || "12:00", placeTz(trip, fam.place)) : null;
  let state = "";

  $("#hero-sub").textContent = trip.subtitle || "";
  $("#hero-kicker").textContent = range ? `${rangeLabel(range.start, range.end)}, ${trip.year || range.start.slice(0, 4)}` : "Dezember";

  const tiles = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const parts = [[Math.floor(s / 86400), "Tage"], [Math.floor((s % 86400) / 3600), "Std"], [Math.floor((s % 3600) / 60), "Min"], [s % 60, "Sek"]];
    return parts.map(([v, l]) => `<div class="count-tile"><b>${String(v).padStart(2, "0")}</b><span>${l}</span></div>`).join("");
  };

  function flyOutLine() {
    const n = daysBetween(localToday(), range.start);
    const when = n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
    return `✈️ Austin &amp; Annabelle fly out <strong>${esc(fmt(range.start, { weekday: "long", month: "short", day: "numeric" }))}</strong>, ${when}`;
  }

  function render() {
    if (!range) { el.innerHTML = ""; return; }
    const today = europeToday();
    if (today < range.start) {
      state = "before";
      el.innerHTML = `
        ${famAt ? `<div class="count" role="timer" aria-label="Countdown to ${esc(fam.name)}">${tiles(famAt - now())}</div>
        <p class="count-label">until we’re all together in <strong>${esc(fam.name)}</strong> · ${esc(fmt(fam.start, { weekday: "short", month: "short", day: "numeric" }))}</p>` : ""}
        <p class="count-label">${flyOutLine()}</p>`;
      return;
    }
    if (today > range.end) {
      state = "after";
      el.innerHTML = `<div class="today-card"><p class="kicker">Bis bald</p><h3>Home again 🏔️</h3><p>Thanks for following along. Frohe Weihnachten!</p></div>`;
      return;
    }
    state = "during";
    const st = ctx.planner.todayStatus();
    const leg = st?.leg || legForDate(trip, today);
    const key = leg.place || st?.day?.place;
    const tz = st ? tzOf(trip, st.day) : key ? placeTz(trip, key) : "Europe/Berlin";
    const p = zonedParts(now(), tz);
    // Family following along from home also sees their own clock.
    let yours = "";
    try {
      const mine = zonedParts(now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
      if (mine.h !== p.h || mine.m !== p.m) yours = ` (${mine.h}:${String(mine.m).padStart(2, "0")} your time)`;
    } catch { /* unknown device zone */ }
    const wxNow = ctx.wx && key ? ctx.wx[key]?.now : null;
    const night = tonight(trip, today);
    const famSoon = famAt && now() < famAt
      ? `<p>⏳ Together in ${esc(fam.name)} in ${Math.floor((famAt - now()) / 864e5)} d ${Math.floor(((famAt - now()) % 864e5) / 36e5)} h</p>` : "";
    el.innerHTML = `
      <div class="today-card">
        <p class="kicker">Right now · ${p.h}:${String(p.m).padStart(2, "0")} in ${esc(key ? trip.places[key].name : leg.name)}${yours}${wxNow ? ` · ${wxIcon(wxNow.code, wxNow.day)} ${temp(wxNow.t, ctx.unit)}` : ""}</p>
        <h3>${icon(leg.flag)} ${esc(st ? st.day.title : leg.name)}</h3>
        ${st?.now ? `<p><span class="now">Now:</span> ${esc(st.now.item.title)} <span class="muted">(until ${hhmm(st.now.t.e)})</span></p>` : ""}
        ${st?.next ? `<p><span class="now">Next:</span> ${esc(st.next.item.title)} at ${hhmm(st.next.t.s)}</p>` : ""}
        ${night ? `<p>🛏️ Tonight: ${esc(night.text)}</p>` : ""}
        ${famSoon}
        <p style="margin-top:8px"><a class="btn btn-gold btn-small" href="#plan" data-today="${esc(st?.day?.date || today)}">📍 Show where we are in today’s plan</a></p>
      </div>`;
  }

  function tick() {
    if (state === "before" && famAt) {
      const box = el.querySelector(".count");
      if (box) box.innerHTML = tiles(famAt - now());
    }
  }

  el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-today]");
    if (!a) return;
    e.preventDefault();
    if (!ctx.goNow()) ctx.go(a.dataset.today);
  });

  return { render, tick };
}

/* ==========================================================================
   City stalls
   ========================================================================== */
export function renderLegs(root, ctx) {
  const { trip } = ctx;
  const travel = trip.legs.filter(isTravel);
  const nights = (l) => Math.max(0, daysBetween(l.start, l.end));
  /* A one-night stop (Würzburg) may have no days of its own: use the day you arrive. */
  const legFirstDay = (l) => l && (ctx.planner.days.find((d) => d.leg === l.id) || ctx.planner.days.find((d) => d.date >= l.start && d.date <= l.end));
  const ticket = (l) => `
    <div class="ticket c-${esc(l.color)}">
      <span class="ticket-icon" aria-hidden="true">${icon(l.flag || "✈️")}</span>
      <span><b>${esc(l.name)}</b><small>${esc(fmt(l.start, { weekday: "short", month: "short", day: "numeric" }))} · ${esc(l.blurb || "")}</small></span>
    </div>`;
  root.innerHTML = `
    ${travel.length ? `<div class="tickets">${travel.map(ticket).join('<span class="tickets-dots" aria-hidden="true"></span>')}</div>` : ""}
    <div class="legs-grid">
      ${stayLegs(trip).map((l) => {
        const firstDay = legFirstDay(l);
        const hasDays = firstDay && !firstDay.placeholder;
        const n = nights(l);
        return `
        <article class="leg c-${esc(l.color)} ${l.status === "soon" ? "is-soon" : ""}" data-leg="${esc(l.id)}">
          <div class="stall">
            <div class="awning-wrap" aria-hidden="true"><div class="awning"></div></div>
            <div class="stall-body">
              <div class="leg-top"><h3>${icon(l.flag)} ${esc(l.name)}</h3><span class="here-badge" data-here hidden>📍 Here now</span></div>
              ${l.family ? '<span class="ribbon ribbon--family">♥ The whole family</span>' : `<span class="ribbon">${esc(l.who || "")}</span>`}
              ${l.local && l.local !== l.name ? `<p class="local">${esc(l.local)}</p>` : ""}
              <p class="dates">${esc(rangeLabel(l.start, l.end))}${n ? ` · ${n} night${n > 1 ? "s" : ""}` : ""}</p>
              ${l.blurb ? `<p class="blurb">${esc(l.blurb)}</p>` : ""}
              ${l.stay ? `<div class="stay"><b>🏨 ${esc(l.stay.name)}</b>${l.stay.note ? esc(l.stay.note) : ""}</div>` : ""}
              <p class="wx" data-wx-now="${esc(l.place)}"></p>
              <div class="actions">
                <button type="button" class="btn btn-red btn-small" data-goleg="${esc(l.id)}">${hasDays ? "See the days" : "Coming soon"}</button>
              </div>
            </div>
          </div>
        </article>`;
      }).join("")}
    </div>`;

  root.addEventListener("click", (e) => {
    const go = e.target.closest("[data-goleg]");
    if (go) {
      const first = legFirstDay(legById(trip, go.dataset.goleg));
      if (first) ctx.go(first.date);
      return;
    }
    const card = e.target.closest(".leg");
    if (card && !e.target.closest("a")) ctx.map?.selectLeg(card.dataset.leg);
  });

  function markHere() {
    const id = hereLeg(trip)?.id;
    root.querySelectorAll(".leg").forEach((c) => {
      const on = c.dataset.leg === id;
      c.classList.toggle("is-here", on);
      c.querySelector("[data-here]").hidden = !on;
    });
  }
  markHere();

  return {
    markHere,
    highlight(id) {
      root.querySelectorAll(".leg").forEach((c) => c.classList.toggle("is-sel", c.dataset.leg === id));
      const card = root.querySelector(`.leg[data-leg="${CSS.escape(id)}"]`);
      card?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest", inline: "nearest" });
    },
  };
}

/* ==========================================================================
   Advent calendar
   ========================================================================== */
export function renderDoors(root, ctx) {
  const { trip } = ctx;
  const days = ctx.planner.days;
  const opened = new Set(store.get("doors", []));
  const today = europeToday();

  root.innerHTML = days.map((d) => {
    const leg = legById(trip, d.leg);
    const isOpen = opened.has(d.date);
    const long = fmt(d.date, { weekday: "long", month: "long", day: "numeric" });
    const cls = ["door", `c-${leg.color}`, isOpen ? "is-open" : "", d.date === today ? "is-today" : "", d.placeholder ? "is-placeholder" : ""].join(" ");
    return `
      <button type="button" class="${cls}" data-date="${d.date}"
              aria-label="${esc(isOpen ? `${long}: ${d.title}. Show the plan.` : `Door for ${long}. Open it.`)}">
        <span class="door-back">
          <span class="emoji" aria-hidden="true">${icon(d.icon || leg.flag || "🎁")}</span>
          <b>${esc(d.placeholder ? leg.name : d.title)}</b>
          <small>${esc(leg.name)}${leg.family ? " · ♥" : ""}</small>
          <span class="go">${d.placeholder ? "🎁 Still being wrapped" : "See the plan →"}</span>
        </span>
        <span class="door-front" aria-hidden="true">
          <span class="tag">${esc(leg.name)}</span>
          <span class="num">${fmt(d.date, { day: "numeric" })}</span>
          <span class="mon">${monthDE(d.date)}</span>
          <span class="wd">${fmt(d.date, { weekday: "short" })}</span>
          ${leg.family ? '<span class="heart">♥ Familie</span>' : ""}
        </span>
      </button>`;
  }).join("");

  const sparkle = (door) => {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < 10; i++) {
      const s = document.createElement("span");
      s.className = "sparkle";
      const a = (Math.PI * 2 * i) / 10, r = 50 + Math.random() * 30;
      s.style.setProperty("--dx", `${Math.cos(a) * r}px`);
      s.style.setProperty("--dy", `${Math.sin(a) * r}px`);
      door.appendChild(s);
      setTimeout(() => s.remove(), 900);
    }
  };

  root.addEventListener("click", (e) => {
    const door = e.target.closest(".door");
    if (!door) return;
    const date = door.dataset.date;
    const d = days.find((x) => x.date === date);
    if (!door.classList.contains("is-open")) {
      door.classList.add("is-open");
      opened.add(date);
      store.set("doors", [...opened]);
      sparkle(door);
      door.setAttribute("aria-label", `${fmt(date, { weekday: "long", month: "long", day: "numeric" })}: ${d.title}. Show the plan.`);
      return;
    }
    ctx.go(date);
  });

  $("#doors-reset")?.addEventListener("click", () => {
    opened.clear();
    store.set("doors", []);
    root.querySelectorAll(".door.is-open").forEach((dr) => {
      dr.classList.remove("is-open");
      dr.setAttribute("aria-label", `Door for ${fmt(dr.dataset.date, { weekday: "long", month: "long", day: "numeric" })}. Open it.`);
    });
    toast("All the doors are closed again 🚪");
  });
}

/* ==========================================================================
   Bookings
   ========================================================================== */
const NEED_ORDER = { now: 0, recommended: 1, confirm: 2, optional: 3, no: 4 };

export function renderBookings(root, trip) {
  const legs = trip.legs.filter((l) => l.bookings?.length);
  if (!legs.length) { root.closest("section").hidden = true; return; }
  const row = (b) => {
    const done = b.status === "done";
    return `
      <article class="booking ${done ? "is-done" : ""}">
        <span class="need need--${done ? "done" : esc(b.need)}">${done ? "Booked ✓" : esc(b.needLabel || b.need)}</span>
        <div>
          <h4>${esc(b.item)}</h4>
          ${b.when && b.when !== "—" ? `<p class="when">${esc(b.when)}</p>` : ""}
          ${b.notes ? `<p>${esc(b.notes)}</p>` : ""}
          ${b.links?.length ? `<div class="links">${b.links.map((l) => `<a class="pill pill--link" href="${esc(l.url)}" target="_blank" rel="noopener">↗ ${esc(l.label)}</a>`).join("")}</div>` : ""}
        </div>
      </article>`;
  };
  root.innerHTML = legs.map((leg) => {
    const sorted = [...leg.bookings].sort((a, b) => (a.status === "done") - (b.status === "done") || NEED_ORDER[a.need] - NEED_ORDER[b.need]);
    const act = sorted.filter((b) => b.need !== "no");
    const walk = sorted.filter((b) => b.need === "no");
    return `
      <div class="bookings">
        ${legs.length > 1 ? `<h3 class="pass-town">${esc(leg.name)}</h3>` : ""}
        ${act.map(row).join("")}
        ${walk.length ? `<details class="bookings-more"><summary>No booking needed (${walk.length}) ▾</summary><div class="bookings">${walk.map(row).join("")}</div></details>` : ""}
      </div>`;
  }).join("");
}

/* ==========================================================================
   Markt-Pass
   ========================================================================== */
export function renderPassport(root, trip) {
  const legs = trip.legs.filter((l) => l.food?.items?.length);
  if (!legs.length) { root.closest("section").hidden = true; return; }
  const stamps = store.get("stamps", {});
  const items = legs.flatMap((l) => l.food.items);
  const lede = $("#pass-lede");
  if (lede) lede.textContent = legs[0].food.intro || "";

  const mug = () => {
    const n = items.filter((i) => stamps[i.id]).length;
    const h = (34 * n) / items.length;
    return `
      <div class="mug" aria-live="polite">
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <defs><clipPath id="mugclip"><path d="M12 18h30v30a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z"/></clipPath></defs>
          <path d="M42 24h5a7 7 0 0 1 0 14h-5" fill="none" stroke="#7b4a2a" stroke-width="4"/>
          <path d="M12 18h30v30a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z" fill="#fff" stroke="#7b4a2a" stroke-width="3"/>
          <rect class="level" x="10" y="${(56 - h).toFixed(1)}" width="34" height="${h.toFixed(1)}" fill="#b4271f" clip-path="url(#mugclip)"/>
          <path d="M18 34c6-3 12 3 18 0" stroke="#fff" stroke-width="2" fill="none" opacity=".6"/>
          <path d="M20 12c-2-3 2-5 0-8M28 12c-2-3 2-5 0-8M36 12c-2-3 2-5 0-8" stroke="#c9b9a0" stroke-width="2" fill="none" stroke-linecap="round"/>
        </svg>
        <div><b>${n} / ${items.length}</b><small>stamped</small></div>
      </div>`;
  };

  const towns = [];
  for (const it of items) if (!towns.includes(it.town)) towns.push(it.town);

  root.innerHTML = `
    <div class="passport">
      <div class="pass-head">
        <div><h3>Probiert! — tried it</h3><p>Tap a treat once you’ve had it to stamp your passport. ★ marks the must-dos.</p></div>
        <div id="mug">${mug()}</div>
      </div>
      ${towns.map((town) => `
        <h4 class="pass-town">${esc(town)}</h4>
        <div class="pass-grid">
          ${items.filter((i) => i.town === town).map((i, k) => `
            <button type="button" class="treat ${stamps[i.id] ? "is-stamped no-anim" : ""}" data-id="${esc(i.id)}" aria-pressed="${!!stamps[i.id]}" style="--rot:${(k % 2 ? 1 : -1) * (8 + (k * 7) % 12)}deg">
              <span class="ti" aria-hidden="true">${icon(i.icon || "🍴")}</span>
              <span class="tx">
                ${i.must ? '<span class="must">★ Must-do</span>' : ""}
                <b lang="de">${esc(i.name)}</b>
                <span class="what">${esc(i.what || "")}</span>
                <span class="tip">${esc(i.tip || "")}</span>
              </span>
              <span class="stamp" aria-hidden="true"><span>Probiert<span>${stamps[i.id] ? esc(fmt(stamps[i.id], { day: "numeric", month: "short" })) : ""}</span></span></span>
            </button>`).join("")}
        </div>`).join("")}
      <p class="pass-foot">Your stamps are saved on this device.</p>
    </div>`;

  root.addEventListener("click", (e) => {
    const t = e.target.closest(".treat");
    if (!t) return;
    const id = t.dataset.id;
    if (stamps[id]) {
      delete stamps[id];
      t.classList.remove("is-stamped", "no-anim");
    } else {
      stamps[id] = europeToday();
      t.classList.remove("no-anim");
      t.classList.add("is-stamped");
      t.querySelector(".stamp > span > span").textContent = fmt(stamps[id], { day: "numeric", month: "short" });
    }
    t.setAttribute("aria-pressed", String(!!stamps[id]));
    store.set("stamps", stamps);
    $("#mug").innerHTML = mug();
    const must = items.filter((i) => i.must);
    if (stamps[id] && must.every((i) => stamps[i.id])) toast("Prost! 🍻 Every must-do is stamped.");
  });
}

/* ==========================================================================
   Tips
   ========================================================================== */
const PHRASES = [
  { lang: "🇩🇪", say: "Einen Glühwein, bitte", means: "One mulled wine, please", sound: "EYE-nen GLUE-vine, BIT-uh" },
  { lang: "🇩🇪", say: "Einen Kinderpunsch, bitte", means: "One alcohol-free punch, please", sound: "EYE-nen KIN-der-poonsh, BIT-uh" },
  { lang: "🇩🇪", say: "Drei im Weggla", means: "Three sausages in a roll (Franconian)", sound: "dry im VEG-lah" },
  { lang: "🇩🇪", say: "Mit Schuss?", means: "With a shot of liquor in it?", sound: "mit SHOOSS" },
  { lang: "🇩🇪", say: "Ich möchte das Pfand zurück", means: "I’d like my mug deposit back", sound: "ikh MERKH-tuh dahs PFAHNT tsoo-RUEK" },
  { lang: "🇩🇪", say: "Die Rechnung, bitte", means: "The bill, please", sound: "dee REKH-noong, BIT-uh" },
  { lang: "🇩🇪", say: "Prost!", means: "Cheers!", sound: "PROHST" },
  { lang: "🇩🇪", say: "Frohe Weihnachten!", means: "Merry Christmas!", sound: "FRO-uh VY-nahkh-ten" },
  { lang: "🇨🇿", say: "Dobrý den", means: "Hello (good day)", sound: "DOH-bree den" },
  { lang: "🇨🇿", say: "Děkuji", means: "Thank you", sound: "DYEH-koo-yee" },
  { lang: "🇨🇿", say: "Veselé Vánoce!", means: "Merry Christmas!", sound: "VEH-seh-leh VAH-noh-tseh" },
  { lang: "🇫🇷", say: "Merci beaucoup", means: "Thank you very much", sound: "mair-SEE boh-KOO" },
  { lang: "🇫🇷", say: "Joyeux Noël !", means: "Merry Christmas!", sound: "zhwah-YUH noh-EL" },
];

export function renderTips(root, ctx) {
  const { trip } = ctx;
  const legs = stayLegs(trip);
  const noteLegs = trip.legs.filter((l) => l.notes?.length);
  const srcLegs = trip.legs.filter((l) => l.sources?.length);
  root.innerHTML = `
    <div class="tips-grid">
      <article class="tip-card tip-card--wx">
        <h3><span aria-hidden="true">🌍</span> Right now in…</h3>
        <div class="cities">
          ${legs.map((l) => `
            <div class="wxrow">
              <div><b>${icon(l.flag)} ${esc(l.name)}</b><small data-clock="${esc(placeTz(trip, l.place))}"></small></div>
              <span class="t" data-wx-temp="${esc(l.place)}">–</span>
            </div>`).join("")}
        </div>
      </article>
      ${noteLegs.flatMap((l) => l.notes.map((n) => `
        <article class="tip-card">
          <h3><span aria-hidden="true">${icon(n.icon || "📝")}</span> ${esc(n.title)}${noteLegs.length > 1 ? ` <small class="muted">· ${esc(l.name)}</small>` : ""}</h3>
          <ul>${n.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
        </article>`)).join("")}
    </div>

    <div class="phrases">
      <h3>Handy phrases</h3>
      <p>Tap a card to flip it for the meaning and how to say it.</p>
      <div class="phrase-grid">
        ${PHRASES.map((p) => `
          <button type="button" class="flip" aria-pressed="false" aria-label="${esc(`${p.say}: ${p.means}. Say it: ${p.sound}`)}">
            <span class="flip-inner">
              <span class="flip-face flip-front"><small>${p.lang}</small><b>${esc(p.say)}</b><small>tap to flip</small></span>
              <span class="flip-face flip-back"><b>${esc(p.means)}</b><small>“${esc(p.sound)}”</small></span>
            </span>
          </button>`).join("")}
      </div>
    </div>

    ${srcLegs.map((l) => `
      <details class="sources">
        <summary>📚 Sources for ${esc(l.name)} (${l.sources.length})</summary>
        ${l.sourcesNote ? `<p>${esc(l.sourcesNote)}</p>` : ""}
        <ul>${l.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join("")}</ul>
      </details>`).join("")}`;

  root.addEventListener("click", (e) => {
    const f = e.target.closest(".flip");
    if (!f) return;
    f.classList.toggle("is-flipped");
    f.setAttribute("aria-pressed", String(f.classList.contains("is-flipped")));
  });
}

/* ==========================================================================
   Live bits that repaint: weather and local clocks
   ========================================================================== */
export function paintLive(ctx) {
  const { trip, wx, unit } = ctx;
  document.querySelectorAll("[data-wx-now]").forEach((el) => {
    const n = wx?.[el.dataset.wxNow]?.now;
    el.textContent = n ? `${wxIcon(n.code, n.day)} ${temp(n.t, unit)} right now · ${wxWords(n.code)}` : "";
  });
  document.querySelectorAll("[data-wx-temp]").forEach((el) => {
    const n = wx?.[el.dataset.wxTemp]?.now;
    el.textContent = n ? `${wxIcon(n.code, n.day)} ${temp(n.t, unit)}` : "–";
  });
  document.querySelectorAll("[data-clock]").forEach((el) => {
    const p = zonedParts(now(), el.dataset.clock);
    el.textContent = `${p.h}:${String(p.m).padStart(2, "0")} local time`;
  });
  const up = $("#footer-updated");
  if (up && trip.updated) up.textContent = `Itinerary last updated ${fmt(trip.updated, { month: "long", day: "numeric", year: "numeric" })}`;
}
