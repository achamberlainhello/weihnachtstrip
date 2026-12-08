// Der Tagesplan: day tabs, version picker, timeline with add-ons, "now" marker, calendar export.
import { esc, icon, now, prefersReducedMotion, store, fmt, monthDE, parseTime, toMin, mapsUrl, zonedParts, zonedToUtc, toast } from "./util.js";
import { wxIcon, wxWords, temp } from "./weather.js";
import { downloadICS } from "./ics.js";
import { allDays, legById as findLeg, placeKeyOf, tzOf, tonight } from "./model.js";

const KIND_ICON = {
  drive: "🚗", train: "🚄", flight: "✈️", hotel: "🏨", food: "🍽️", cafe: "☕", market: "🎄",
  church: "⛪", castle: "🏰", museum: "🏛️", walk: "🚶", rest: "😴", shop: "🎁", photo: "📷",
  kids: "🎠", depart: "🧳", sight: "⭐", drink: "🍷", event: "🎟️",
};
const TICKET_ICON = { free: "✓", walkup: "🎟️", book: "📌", fee: "🅿️" };
export const kindIcon = (k) => KIND_ICON[k] || "•";

const hhmm = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const until = (mins) => (mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ""}`);
/** Words on the "you are here" line between stops. */
const hh2 = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const nowLineText = (next) => next
  ? `<b>📍 You are here</b><span>Next: ${esc(next.title)} in ${until(Math.max(1, Math.round((next.at - now()) / 60000)))}</span>`
  : `<b>📍 You are here</b><span>That’s everything planned for today. Gute Nacht!</span>`;

export function createPlanner(root, ctx) {
  const { trip } = ctx;
  const days = allDays(trip);
  const legOf = (day) => findLeg(trip, day.leg);
  const versions = store.get("versions", {});
  let showAll = store.get("addons", false);
  const expanded = new Set();
  let current = null;
  let nowSig = "";
  let renderedOn = "";

  const placeName = (day) => trip.places[placeKeyOf(trip, day)]?.name || legOf(day)?.name || "";
  const versionOf = (day) => {
    if (!day.versions?.length) return null;
    const id = versions[day.date] || day.chosen || day.versions[0].id;
    return day.versions.find((v) => v.id === id) || day.versions[0];
  };
  const itemsOf = (day) => versionOf(day)?.items || day.items || [];

  function groups(items) {
    const out = [];
    let cur = null;
    for (const it of items) {
      if (it.opt) {
        if (!cur) { cur = { core: null, opts: [] }; out.push(cur); }
        cur.opts.push(it);
      } else {
        cur = { core: it, opts: [] };
        out.push(cur);
      }
    }
    return out;
  }

  function schedule(gs) {
    const starts = gs.map((g) => (g.core ? parseTime(g.core.time) : null));
    return gs.map((g, i) => {
      const t = starts[i];
      if (!t) return null;
      const s = toMin(t.start);
      let e = t.end ? toMin(t.end) : null;
      if (e == null) {
        const nxt = starts.slice(i + 1).find(Boolean);
        e = nxt ? toMin(nxt.start) : s + 60;
      }
      if (e <= s) e = s + 30;
      return { s, e };
    });
  }

  /* Real moments for each stop. A stop can name its own zone (say, a flight landing in Idaho), so
     "now" is compared as an instant, the same wherever the phone happens to be. */
  function moments(day, gs, sched) {
    const dayTz = tzOf(trip, day);
    return gs.map((g, i) => {
      const t = sched[i];
      if (!g.core || !t) return null;
      const tz = g.core.tz || dayTz;
      const s = zonedToUtc(day.date, hh2(t.s), tz);
      let e = zonedToUtc(day.date, hh2(Math.min(t.e, 24 * 60 - 1)), tz);
      if (e <= s) e = s + 60 * 60 * 1000;
      return { s, e };
    });
  }

  function clock(day) {
    const p = zonedParts(now(), tzOf(trip, day));
    return { isToday: p.date === day.date, today: p.date, min: p.min };
  }

  /* ---------- small renderers ---------- */
  const meta = (it) => {
    const out = [];
    if (it.ticket && it.ticket.level !== "none") {
      out.push(`<span class="badge badge--${esc(it.ticket.level)}">${TICKET_ICON[it.ticket.level] || ""} ${esc(it.ticket.label)}</span>`);
    }
    for (const m of it.maps || []) out.push(`<a class="pill" href="${esc(mapsUrl(m))}" target="_blank" rel="noopener">📍 ${esc(m.label)}</a>`);
    for (const l of it.links || []) out.push(`<a class="pill pill--link" href="${esc(l.url)}" target="_blank" rel="noopener">↗ ${esc(l.label)}</a>`);
    return out.length ? `<div class="stop-meta">${out.join("")}</div>` : "";
  };

  const timeCol = (time) => {
    const raw = String(time || "");
    const hits = raw.match(/\d{1,2}:\d{2}/g);
    if (hits) {
      return `<div class="stop-time"><b>${esc(hits[0])}</b><small>${hits[1] ? "–" + esc(hits[1]) : raw.includes("~") ? "about" : ""}</small></div>`;
    }
    return `<div class="stop-time"><small>${esc(raw)}</small></div>`;
  };

  const addonInner = (o) => `
    <span class="addon-kicker">↳ Add-on${o.time ? " · " + esc(o.time) : ""}</span>
    <h5>${kindIcon(o.kind)} ${esc(o.title)}</h5>
    ${o.text ? `<p>${esc(o.text)}</p>` : ""}
    ${meta(o)}`;

  function stops(day) {
    const v = versionOf(day);
    const gs = groups(itemsOf(day));
    const sched = schedule(gs);
    const c = clock(day);
    const dayTz = tzOf(trip, day);
    const at = moments(day, gs, sched);
    const t0 = now();
    const states = gs.map((g, i) => {
      if (!c.isToday || !at[i]) return "";
      return t0 >= at[i].e ? "is-past" : t0 >= at[i].s ? "is-now" : "";
    });
    // Between stops, a "you are here" line sits before the next stop still to come (or after the last).
    let lineAt = -1;
    if (c.isToday && !states.includes("is-now") && at.some(Boolean)) {
      lineAt = at.findIndex((x) => x && t0 < x.s);
      if (lineAt < 0) lineAt = gs.length;
    }
    const nowLine = (i) => {
      const next = i < gs.length ? { title: gs[i].core.title, at: at[i].s } : null;
      return `
        <li class="now-line" id="now-marker" data-next-title="${esc(next?.title || "")}" data-next-at="${next ? next.at : ""}" data-tz="${esc(dayTz)}">
          <div class="stop-time"><b data-now-clock>${hhmm(c.min)}</b><small>now</small></div>
          <div class="now-dot" aria-hidden="true"></div>
          <div class="now-text" data-now-text>${nowLineText(next)}</div>
        </li>`;
    };
    let sig = lineAt >= 0 ? `L${lineAt}` : "";
    const html = gs.map((g, i) => {
      const before = i === lineAt ? nowLine(i) : "";
      if (!g.core) {
        return before + g.opts.map((o) => `
          <li class="stop stop--solo">
            ${timeCol(o.time)}
            <div class="stop-bulb" aria-hidden="true"></div>
            <div class="stop-card">${o.time ? `<div class="mtime">${esc(o.time)}</div>` : ""}${addonInner(o)}</div>
          </li>`).join("");
      }
      const t = sched[i];
      const state = states[i];
      sig += state[3] || "-";
      const key = `${day.date}:${v?.id || ""}:${i}`;
      const open = showAll || expanded.has(key);
      const n = g.opts.length;
      return `${before}
        <li class="stop ${state}"${state === "is-now" ? ' id="now-marker"' : ""}>
          ${timeCol(g.core.time)}
          <div class="stop-bulb" aria-hidden="true"></div>
          <div class="stop-card">
            ${g.core.time ? `<div class="mtime">${esc(g.core.time)}</div>` : ""}
            <div class="stop-top">
              <span class="stop-icon" aria-hidden="true">${kindIcon(g.core.kind)}</span>
              <div>
                <h4>${esc(g.core.title)}${state === "is-now" ? `<span class="now-flag">📍 Now · until ${hhmm(t.e)}</span>` : ""}</h4>
                ${g.core.text ? `<p>${esc(g.core.text)}</p>` : ""}
              </div>
            </div>
            ${meta(g.core)}
            ${n ? `
              <button type="button" class="addon-toggle" data-act="toggle" data-key="${esc(key)}" aria-expanded="${open}" data-n="${n}">
                ${open ? "− Hide add-ons" : `+ ${n} add-on${n > 1 ? "s" : ""} nearby`}
              </button>
              <ul class="addons" ${open ? "" : "hidden"}>${g.opts.map((o) => `<li class="addon">${addonInner(o)}</li>`).join("")}</ul>` : ""}
          </div>
        </li>`;
    }).join("") + (lineAt === gs.length ? nowLine(gs.length) : "");
    return { html, sig };
  }

  function versionsBlock(day) {
    if (!day.versions?.length) return "";
    const v = versionOf(day);
    const q = day.chosen
      ? "The plan (the other version is still here if plans change)"
      : `${day.versions.length === 2 ? "Two" : "A few"} ways to do it — pick one the night before`;
    return `
      <div class="versions">
        <p class="versions-q">${esc(q)}</p>
        <div class="compare" role="radiogroup" aria-label="Versions of this day">
          ${day.versions.map((x) => `
            <button type="button" class="cmp" role="radio" aria-checked="${x.id === v.id}" data-act="version" data-v="${esc(x.id)}">
              <span class="cmp-name"><span class="radio" aria-hidden="true"></span>${esc(x.name)}${day.chosen === x.id ? '<span class="picked">✓ Picked</span>' : ""}</span>
              <span class="cmp-label">${esc(x.label)}</span>
              <span class="cmp-dl">
                ${x.feel ? `<span class="dt">Feel</span><span class="dd">${esc(x.feel)}</span>` : ""}
                ${x.driving ? `<span class="dt">Driving</span><span class="dd">${esc(x.driving)}</span>` : ""}
                ${x.home ? `<span class="dt">Home by</span><span class="dd">${esc(x.home)}</span>` : ""}
              </span>
              ${x.note ? `<span class="cmp-note">${esc(x.note)}</span>` : ""}
            </button>`).join("")}
        </div>
        ${v.intro ? `<p class="version-intro">${esc(v.intro)}</p>` : ""}
      </div>`;
  }

  function tabsHtml() {
    return days.map((d) => {
      const leg = legOf(d);
      const today = clock(d).isToday;
      const cls = ["daytab", `c-${leg?.color || "red"}`, today ? "is-today" : "", d.placeholder ? "is-placeholder" : "", leg?.family ? "is-family" : ""].join(" ");
      return `
        <button type="button" class="${cls}" role="tab" id="tab-${d.date}"
                aria-selected="${d.date === current}" aria-controls="day-panel" tabindex="${d.date === current ? 0 : -1}" data-date="${d.date}">
          ${today ? '<span class="today-pill">Today</span>' : ""}
          <span class="n">${fmt(d.date, { day: "numeric" })}</span>
          <span class="wd">${fmt(d.date, { weekday: "short" })} · ${monthDE(d.date)}</span>
          <span class="lbl">${icon(d.icon)} ${esc(d.short || d.title)}</span>
          <span class="twx" data-wx-day="${d.date}"></span>
        </button>`;
    }).join("");
  }

  function headHtml(day, leg) {
    const legDays = days.filter((d) => d.leg === day.leg);
    const idx = legDays.indexOf(day);
    const night = tonight(trip, day.date);
    const nightTxt = night ? night.text : "";
    return `
      <header class="day-head">
        <div class="cal-page" aria-hidden="true">
          <span class="m">${monthDE(day.date)}</span>
          <span class="d">${fmt(day.date, { day: "numeric" })}</span>
          <span class="w">${fmt(day.date, { weekday: "long" })}</span>
        </div>
        <div>
          <p class="day-leg">${icon(leg.flag)} ${esc(leg.local || leg.name)}${legDays.length > 1 ? ` · Day ${idx + 1} of ${legDays.length}` : ""}${leg.family ? " · ♥ whole family" : ""}</p>
          <h3 class="day-title"><span aria-hidden="true">${icon(day.icon)}</span> ${esc(day.title)}</h3>
          <p class="sr-only">${esc(fmt(day.date, { weekday: "long", month: "long", day: "numeric" }))}</p>
          ${day.summary ? `<p class="day-summary">${esc(day.summary)}</p>` : ""}
          <div class="chips">
            ${nightTxt ? `<span class="chip"><span aria-hidden="true">🛏️</span><span><b>Tonight</b> ${esc(nightTxt)}</span></span>` : ""}
            ${day.nap ? `<span class="chip"><span aria-hidden="true">😴</span><span><b>Nap</b> ${esc(day.nap)}</span></span>` : ""}
            ${day.crowd ? `<span class="chip"><span aria-hidden="true">👥</span><span><b>Crowds</b> ${esc(day.crowd)}</span></span>` : ""}
            ${day.draft ? `<span class="chip chip--draft"><span aria-hidden="true">✏️</span><span><b>Sketch</b> more details coming</span></span>` : ""}
            <span class="chip" data-wx-chip="${day.date}"></span>
          </div>
        </div>
      </header>`;
  }

  function navHtml(day) {
    const i = days.indexOf(day);
    const btn = (d, dir) => d
      ? `<button type="button" class="btn btn-paper btn-small" data-act="go" data-date="${d.date}">${dir < 0 ? "←" : ""} <span>${esc(fmt(d.date, { weekday: "short", day: "numeric" }))} · ${esc(d.short || d.title)}</span> ${dir > 0 ? "→" : ""}</button>`
      : "<span></span>";
    return `<footer class="day-nav">${btn(days[i - 1], -1)}${btn(days[i + 1], 1)}</footer>`;
  }

  function dayHtml(day) {
    const leg = legOf(day);
    const open = `<article class="day-card stall c-${esc(leg.color)}" id="day-panel" role="tabpanel" aria-labelledby="tab-${day.date}">
        <div class="awning-wrap" aria-hidden="true"><div class="awning"></div></div>
        <div class="stall-body">${headHtml(day, leg)}`;
    if (day.placeholder) {
      nowSig = day.date;
      return `${open}
          <div class="soon-box"><span aria-hidden="true">🎁</span><div><b>This day is still being wrapped.</b><br>The plan for ${esc(leg.name)} is coming soon.</div></div>
          ${navHtml(day)}
        </div></article>`;
    }
    const v = versionOf(day);
    const all = itemsOf(day);
    const addons = all.filter((i) => i.opt).length;
    const timed = groups(all).some((g) => g.core && parseTime(g.core.time));
    const notes = [...(day.notes || []), ...(v?.notes || [])];
    const links = [...(day.links || []), ...(v?.links || [])];
    const { html, sig } = stops(day);
    nowSig = day.date + sig;
    return `${open}
          ${versionsBlock(day)}
          <div class="plan-toolbar">
            ${addons ? `<label class="switch"><input type="checkbox" data-act="addons" ${showAll ? "checked" : ""}><span class="track" aria-hidden="true"></span> Show all add-ons <small>(${addons} extra${addons > 1 ? "s" : ""})</small></label>` : "<span></span>"}
            ${timed ? `<button type="button" class="btn btn-paper btn-small" data-act="ics-day">📅 Add this day to my calendar</button>` : ""}
          </div>
          <ol class="timeline">${html}</ol>
          ${notes.length ? `<div class="day-notes">${notes.map((n) => `<p class="day-note"><span aria-hidden="true">💡</span><span>${esc(n)}</span></p>`).join("")}</div>` : ""}
          ${links.length ? `<div class="day-links"><span>Official pages</span>${links.map((l) => `<a class="pill pill--link" href="${esc(l.url)}" target="_blank" rel="noopener">↗ ${esc(l.label)}</a>`).join("")}</div>` : ""}
          ${navHtml(day)}
        </div>
      </article>`;
  }

  /* ---------- calendar export ---------- */
  function eventsFor(day) {
    if (day.placeholder) return [];
    const v = versionOf(day);
    const gs = groups(itemsOf(day));
    const sched = schedule(gs);
    const tz = tzOf(trip, day);
    const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return gs.flatMap((g, i) => {
      const t = sched[i];
      if (!g.core || !t) return [];
      const it = g.core;
      const desc = [
        it.text,
        it.ticket && it.ticket.level !== "none" ? `Tickets: ${it.ticket.label}` : "",
        ...(it.maps || []).map((m) => `${m.label}: ${mapsUrl(m)}`),
        ...(it.links || []).map((l) => `${l.label}: ${l.url}`),
        g.opts.length ? `Nearby add-ons: ${g.opts.map((o) => o.title).join("; ")}` : "",
        `${day.title}${v ? ` (${v.name})` : ""} · Weihnachtstrip`,
      ].filter(Boolean).join("\n");
      return [{
        uid: `${day.date}-${v?.id || "d"}-${i}`,
        start: zonedToUtc(day.date, hh(t.s), it.tz || tz),
        end: zonedToUtc(day.date, hh(Math.min(t.e, 23 * 60 + 59)), it.tz || tz),
        title: `${kindIcon(it.kind)} ${it.title}`,
        location: it.maps?.[0]?.q || placeName(day),
        description: desc,
      }];
    });
  }

  function exportDay(day) {
    const evs = eventsFor(day);
    if (!evs.length) return toast("Nothing with a set time on this day yet");
    downloadICS(`weihnachtstrip-${day.date}.ics`, `Weihnachtstrip · ${fmt(day.date, { month: "short", day: "numeric" })}`, evs);
    toast(`📅 ${evs.length} stops ready for your calendar`);
  }

  function exportLeg(legId) {
    const leg = findLeg(trip, legId);
    const evs = days.filter((d) => d.leg === legId).flatMap(eventsFor);
    if (!evs.length) return toast("Nothing with a set time here yet");
    downloadICS(`weihnachtstrip-${legId}.ics`, `Weihnachtstrip · ${leg.name}`, evs);
    toast(`📅 ${evs.length} stops across ${leg.name} ready for your calendar`);
  }

  /* ---------- render & events ---------- */
  function render() {
    if (!days.length) {
      root.innerHTML = `<div class="empty">The day plans are still being wrapped 🎁 Check back soon.</div>`;
      return;
    }
    const day = days.find((d) => d.date === current) || days[0];
    current = day.date;
    renderedOn = zonedParts(now(), "Europe/Berlin").date;
    const leg = legOf(day);
    const lede = document.getElementById("plan-lede");
    if (lede) lede.textContent = leg.overview || leg.blurb || "";
    const legHasTimes = days.some((d) => d.leg === leg.id && !d.placeholder && groups(itemsOf(d)).some((g) => g.core && parseTime(g.core.time)));
    root.innerHTML = `
      <div class="plan-intro">
        ${legHasTimes ? `<button type="button" class="btn btn-ghost btn-small" data-act="ics-leg" data-leg="${esc(leg.id)}">📅 Add all of ${esc(leg.name)} to my calendar</button>` : ""}
        ${!day.placeholder ? `<button type="button" class="btn btn-ghost btn-small" data-act="print">🖨️ Print this day</button>` : ""}
      </div>
      <div class="daytabs" role="tablist" aria-label="Days">${tabsHtml()}</div>
      ${dayHtml(day)}`;
    paint();
    const tab = root.querySelector(`#tab-${current}`);
    const strip = root.querySelector(".daytabs");
    if (tab && strip) strip.scrollLeft = tab.offsetLeft - strip.clientWidth / 2 + tab.clientWidth / 2;
  }

  function paint() {
    const wx = ctx.wx, unit = ctx.unit;
    const forecast = (d) => {
      const key = d && placeKeyOf(trip, d);
      return { key, f: wx && key ? wx[key]?.daily?.[d.date] : null };
    };
    root.querySelectorAll("[data-wx-day]").forEach((el) => {
      const { f } = forecast(days.find((x) => x.date === el.dataset.wxDay));
      el.textContent = f ? `${wxIcon(f.code)} ${temp(f.max, unit, false)} / ${temp(f.min, unit, false)}` : "";
    });
    root.querySelectorAll("[data-wx-chip]").forEach((el) => {
      const { key, f } = forecast(days.find((x) => x.date === el.dataset.wxChip));
      el.innerHTML = f
        ? `<span aria-hidden="true">${wxIcon(f.code)}</span><span><b>Forecast</b> ${esc(wxWords(f.code))}, ${temp(f.max, unit)} / ${temp(f.min, unit)}${f.pop != null ? ` · ${f.pop}% chance of rain or snow` : ""} <small>(${esc(trip.places[key].name)})</small></span>`
        : "";
    });
  }

  root.addEventListener("click", (e) => {
    const tab = e.target.closest(".daytab");
    if (tab) return select(tab.dataset.date);
    const act = e.target.closest("[data-act]");
    if (!act || act.matches("input")) return;
    const day = days.find((d) => d.date === current);
    switch (act.dataset.act) {
      case "go":
        select(act.dataset.date);
        document.getElementById("plan")?.scrollIntoView({ behavior: "smooth" });
        break;
      case "version":
        versions[day.date] = act.dataset.v;
        store.set("versions", versions);
        rerenderDay();
        updateHash(day);
        break;
      case "toggle": {
        const key = act.dataset.key;
        const open = !(expanded.has(key) || showAll);
        if (open) expanded.add(key); else expanded.delete(key);
        if (!open && showAll) {
          showAll = false;
          store.set("addons", false);
          return rerenderDay();
        }
        const ul = act.nextElementSibling;
        ul.hidden = !open;
        act.setAttribute("aria-expanded", String(open));
        const n = Number(act.dataset.n);
        act.textContent = open ? "− Hide add-ons" : `+ ${n} add-on${n > 1 ? "s" : ""} nearby`;
        break;
      }
      case "ics-day": exportDay(day); break;
      case "ics-leg": exportLeg(act.dataset.leg); break;
      case "print": window.print(); break;
      default: break;
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.matches('[data-act="addons"]')) {
      showAll = e.target.checked;
      store.set("addons", showAll);
      if (!showAll) expanded.clear();
      rerenderDay();
    }
  });
  root.addEventListener("keydown", (e) => {
    if (!e.target.classList.contains("daytab")) return;
    const i = days.findIndex((d) => d.date === e.target.dataset.date);
    let j = null;
    if (e.key === "ArrowRight") j = Math.min(days.length - 1, i + 1);
    if (e.key === "ArrowLeft") j = Math.max(0, i - 1);
    if (e.key === "Home") j = 0;
    if (e.key === "End") j = days.length - 1;
    if (j == null) return;
    e.preventDefault();
    select(days[j].date);
    root.querySelector(`#tab-${days[j].date}`)?.focus();
  });

  function rerenderDay() {
    const day = days.find((d) => d.date === current);
    const panel = root.querySelector("#day-panel");
    if (!panel) return render();
    panel.outerHTML = dayHtml(day);
    paint();
  }

  function updateHash(day) {
    const v = day.versions ? versionOf(day).id : "";
    history.replaceState(null, "", `#plan=${day.date}${v ? ":" + v : ""}`);
  }

  function select(date, versionId, { hash = true } = {}) {
    const day = days.find((d) => d.date === date);
    if (!day) return false;
    current = day.date;
    follow = current === defaultDay(); // picking today keeps following the clock
    if (versionId && day.versions?.some((v) => v.id === versionId)) {
      versions[day.date] = versionId;
      store.set("versions", versions);
    }
    render();
    if (hash) updateHash(day);
    return true;
  }

  function defaultDay() {
    const todays = days.find((d) => clock(d).isToday);
    if (todays) return todays.date;
    const upcoming = days.filter((d) => clock(d).today <= d.date);
    const planned = upcoming.find((d) => !d.placeholder && !d.draft);
    return (planned || upcoming[0] || days[days.length - 1])?.date;
  }

  /** What's happening right now, for the hero card. */
  function todayStatus() {
    const d = days.find((x) => clock(x).isToday);
    if (!d) return null;
    const gs = groups(itemsOf(d));
    const sched = schedule(gs);
    const at = moments(d, gs, sched);
    const t0 = now();
    let current = null, next = null;
    gs.forEach((g, i) => {
      if (!at[i]) return;
      if (t0 >= at[i].s && t0 < at[i].e) current = { item: g.core, t: sched[i] };
      else if (t0 < at[i].s && !next) next = { item: g.core, t: sched[i] };
    });
    return { day: d, leg: legOf(d), now: current, next };
  }

  current = defaultDay();
  let follow = true;

  /** Open today's plan and bring the "you are here" spot into view. */
  function showNow() {
    const d = days.find((x) => clock(x).isToday);
    if (!d) return false;
    if (current !== d.date) select(d.date);
    follow = true;
    const target = root.querySelector("#now-marker") || root.querySelector("#day-panel");
    if (!target) return false;
    target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
    target.classList.remove("flash");
    void target.offsetWidth;
    target.classList.add("flash");
    return true;
  }

  return {
    render,
    paint,
    select,
    showNow,
    todayStatus,
    days,
    tick() {
      // A new day: move along with it, unless someone is browsing another day.
      const want = defaultDay();
      if (follow && want && want !== current) { select(want, null, { hash: false }); return; }
      const today = zonedParts(now(), "Europe/Berlin").date;
      if (today !== renderedOn) { render(); return; } // moves the "Today" pill

      const day = days.find((d) => d.date === current);
      if (!day || day.placeholder) return;
      const { sig } = stops(day);
      if (day.date + sig !== nowSig) { rerenderDay(); return; }
      // Same layout: just refresh the clock on the "you are here" line.
      const line = root.querySelector(".now-line");
      if (line) {
        const min = zonedParts(now(), line.dataset.tz).min;
        const a = line.dataset.nextAt;
        line.querySelector("[data-now-clock]").textContent = hhmm(min);
        line.querySelector("[data-now-text]").innerHTML = nowLineText(a ? { title: line.dataset.nextTitle, at: +a } : null);
      }
    },
  };
}
