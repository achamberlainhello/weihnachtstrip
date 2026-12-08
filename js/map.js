// The route map (cities as Christmas baubles on a rail line, with a little train)
// and a zoomed-in Franconia view of the day trips around Nürnberg.
import { esc, rangeLabel, fmt, prefersReducedMotion } from "./util.js";
import { stayLegs, isTravel } from "./model.js";

/** Stay legs show arrival → departure dates; nights = end − start. */
const legDates = (leg) => rangeLabel(leg.start, leg.end);

const BALL = {
  gold: ["#ffe3a0", "#d89a25", "#8a5a0c"],
  red: ["#ff8a75", "#c62f24", "#6d120d"],
  green: ["#8fd3a6", "#2f7a4f", "#123d26"],
  blue: ["#9cc7f0", "#2f669a", "#12324f"],
  plum: ["#e2a6e2", "#7a447a", "#3a1a3a"],
};
const DAY_COLORS = ["gold", "green", "blue", "plum", "red"];

function gradients() {
  return Object.entries(BALL).map(([k, [a, b, c]]) => `
    <radialGradient id="ball-${k}" cx="36%" cy="32%" r="75%">
      <stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/>
    </radialGradient>`).join("");
}

function bauble(cx, cy, r, color) {
  return `
    <line x1="${cx}" y1="${cy - r - 16}" x2="${cx}" y2="${cy - r - 4}" stroke="#8a7258" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy - r - 18}" r="3.5" fill="none" stroke="#8a7258" stroke-width="2"/>
    <rect x="${cx - r * 0.32}" y="${cy - r - 6}" width="${r * 0.64}" height="9" rx="2" fill="#d4ac52" stroke="#8a6a24" stroke-width="1"/>
    <circle class="ball" cx="${cx}" cy="${cy}" r="${r}" fill="url(#ball-${color})"/>
    <path d="M${cx - r * 0.96} ${cy + r * 0.12} Q${cx} ${cy + r * 0.55} ${cx + r * 0.96} ${cy + r * 0.12}" fill="none" stroke="#fbf4e6" stroke-width="${Math.max(2, r * 0.12)}" opacity=".85" pointer-events="none"/>
    <ellipse cx="${cx - r * 0.38}" cy="${cy - r * 0.38}" rx="${r * 0.26}" ry="${r * 0.16}" fill="#fff" opacity=".55" transform="rotate(-35 ${cx - r * 0.38} ${cy - r * 0.38})" pointer-events="none"/>`;
}

const tree = (x, y, s = 1) =>
  `<path class="tree" d="M${x} ${y - 26 * s} L${x + 13 * s} ${y} L${x - 13 * s} ${y} Z M${x} ${y - 40 * s} L${x + 9 * s} ${y - 18 * s} L${x - 9 * s} ${y - 18 * s} Z"/>`;
const flake = (x, y, s = 7) =>
  `<path class="flake" d="M${x - s} ${y} H${x + s} M${x - s / 2} ${y - s * 0.87} L${x + s / 2} ${y + s * 0.87} M${x - s / 2} ${y + s * 0.87} L${x + s / 2} ${y - s * 0.87}"/>`;

/* ---------------- Europe view ---------------- */
function europeSvg(trip) {
  const W = 1000, H = 440;
  const lon0 = 0.9, lon1 = 15.9, lat0 = 48.2, lat1 = 50.95;
  const px = (lon) => ((lon - lon0) / (lon1 - lon0)) * W;
  const py = (lat) => ((lat1 - lat) / (lat1 - lat0)) * H;
  const pts = stayLegs(trip).map((leg) => {
    const p = trip.places[leg.place];
    return { leg, x: px(p.lon), y: py(p.lat) };
  });

  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const bend = (i % 2 ? -1 : 1) * len * 0.16;
    const cx = mx + (-dy / len) * bend, cy = my + (dx / len) * bend;
    const seg = ` Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    segs.push(`M${a.x.toFixed(1)} ${a.y.toFixed(1)}${seg}`);
    d += seg;
  }

  const cities = pts.map(({ leg, x, y }) => {
    const big = leg.family;
    const r = big ? 30 : 22;
    const cls = ["city", big ? "is-family" : "", leg.status === "soon" ? "is-soon" : ""].join(" ");
    const label = `${leg.name}, ${legDates(leg)}${leg.family ? ", the whole family" : ""}`;
    const pos = leg.mapLabel || "below";
    const lines = [
      `<tspan class="city-name">${esc(leg.name)}</tspan>`,
      `<tspan class="city-date">${esc(legDates(leg))}</tspan>`,
      leg.family ? `<tspan class="city-date" style="fill:#8f1b15">♥ whole family</tspan>` : "",
    ].filter(Boolean);
    let tx = x, ty, anchor = "middle";
    if (pos === "below") ty = y + r + 34;
    if (pos === "above") ty = y - r - 30 - (lines.length - 1) * 21;
    if (pos === "left" || pos === "right") {
      anchor = pos === "left" ? "end" : "start";
      tx = pos === "left" ? x - r - 14 : x + r + 14;
      ty = y + 4 - ((lines.length - 1) * 21) / 2;
    }
    if (pos === "above-left" || pos === "above-right") {
      anchor = pos === "above-left" ? "end" : "start";
      tx = pos === "above-left" ? x - r + 2 : x + r - 2;
      ty = y - r - 10 - (lines.length - 1) * 21;
    }
    const text = lines.map((l, i) => l.replace("<tspan", `<tspan x="${tx.toFixed(1)}" ${i ? 'dy="21"' : ""}`)).join("");
    return `
      <g class="${cls}" data-leg="${esc(leg.id)}" tabindex="0" role="button" aria-label="${esc(label)}">
        <circle class="halo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r + 16}"/>
        ${bauble(+x.toFixed(1), +y.toFixed(1), r, leg.color || "red")}
        <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}">${text}</text>
      </g>`;
  }).join("");

  // Day trips of the non-zoomed legs, drawn as little ornaments
  const at = (k) => ({ x: px(trip.places[k].lon), y: py(trip.places[k].lat) });
  const minis = trip.legs.filter((l) => !l.zoomMap && l.daytrips?.length).flatMap((leg) => leg.daytrips.map((t, i) => {
    const a = at(t.from || leg.place), b = at(t.place);
    const right = i % 2 === 0;
    const name = trip.places[t.place].name + (t.maybe ? "?" : "");
    return `
      <path class="road" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)} L${b.x.toFixed(1)} ${b.y.toFixed(1)}"/>
      <g class="town" data-day="${esc(t.day)}" data-version="${esc(t.version || "")}" tabindex="0" role="button"
         aria-label="${esc(`${trip.places[t.place].name}${t.maybe ? " (maybe)" : ""}, day trip on ${fmt(t.day, { weekday: "long" })}`)}">
        ${bauble(+b.x.toFixed(1), +b.y.toFixed(1), 9, leg.color || "green")}
        <text class="town-name" style="font-size:17px" x="${(b.x + (right ? 16 : -16)).toFixed(1)}" y="${(b.y + 5).toFixed(1)}" text-anchor="${right ? "start" : "end"}">${esc(name)}</text>
      </g>`;
  })).join("");

  // Flights in and out
  const first = pts[0], last = pts[pts.length - 1];
  const outbound = trip.legs.find((l) => isTravel(l) && l.end === first?.leg.start);
  const homebound = trip.legs.find((l) => isTravel(l) && l.start === last?.leg.end);
  const flights = [
    outbound && first ? `
      <path class="flight" d="M${(first.x + 70).toFixed(1)} 6 Q${(first.x + 60).toFixed(1)} ${(first.y - 70).toFixed(1)} ${(first.x + 14).toFixed(1)} ${(first.y - 34).toFixed(1)}"/>
      <text class="flight-label" x="${(first.x + 76).toFixed(1)}" y="26" text-anchor="end">✈ ${esc(fmt(outbound.end, { month: "short", day: "numeric" }))}</text>` : "",
    homebound && last ? `
      <path class="flight" d="M${(last.x - 10).toFixed(1)} ${(last.y - 26).toFixed(1)} Q${(last.x - 40).toFixed(1)} ${(last.y - 120).toFixed(1)} 4 ${(last.y - 150).toFixed(1)}"/>
      <text class="flight-label" x="8" y="${(last.y - 160).toFixed(1)}">✈ ${esc(homebound.name.replace(/^Home to /, "to "))} · ${esc(fmt(homebound.start, { month: "short", day: "numeric" }))}</text>` : "",
  ].join("");

  return `
  <svg class="map-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map of the route">
    <defs>${gradients()}</defs>
    <text class="country" x="${px(4.4)}" y="${py(49.0)}" text-anchor="middle">FRANCE</text>
    <text class="country" x="${px(9.9)}" y="${py(48.45)}" text-anchor="middle">DEUTSCHLAND</text>
    <text class="country" x="${px(14.2)}" y="${py(49.3)}" text-anchor="middle">ČESKO</text>
    ${tree(px(4.3), py(50.55))}${tree(px(4.9), py(50.45), 0.8)}${tree(px(12.9), py(50.7), 0.9)}
    ${tree(px(6.2), py(48.7), 0.85)}${tree(px(13.2), py(48.8))}${tree(px(13.8), py(48.75), 0.7)}
    ${flake(px(6.9), py(50.7))}${flake(px(11.6), py(50.6), 6)}${flake(px(3.2), py(48.45), 6)}${flake(px(15.4), py(48.9), 5)}
    <g transform="translate(${W - 46} ${H - 46})" opacity=".55">
      <circle r="22" fill="none" stroke="#8a7258" stroke-width="1.5"/>
      <path d="M0 -18 L6 0 L0 18 L-6 0 Z" fill="#8a7258"/><path d="M0 -18 L6 0 L-6 0 Z" fill="#b4271f"/>
      <text y="-27" text-anchor="middle" style="font:800 13px var(--f-body);fill:#8a7258">N</text>
    </g>
    ${flights}
    <path class="rail-bed" d="${d}"/>
    <path class="rail" d="${d}"/>
    ${segs.map((s) => `<path class="seg" d="${s}" fill="none" stroke="none"/>`).join("")}
    <path class="route-path" d="${d}" fill="none" stroke="none"/>
    ${minis}
    ${cities}
    <g class="train" aria-hidden="true"><g class="train-flip"><text x="0" y="0" text-anchor="middle" dominant-baseline="central" style="font-size:38px">🚂</text></g></g>
  </svg>
  <p class="map-hint">Tap a city ornament.${trip.legs.some((l) => l.zoomMap) ? ` ${esc(trip.legs.find((l) => l.zoomMap).name)} opens its day-trip map.` : ""}</p>`;
}

/* ---------------- Franconia view ---------------- */
function franconiaSvg(trip, leg) {
  const W = 760, H = 860;
  const lon0 = 9.95, lon1 = 11.55, lat0 = 48.95, lat1 = 50.4;
  const px = (lon) => ((lon - lon0) / (lon1 - lon0)) * W;
  const py = (lat) => ((lat1 - lat) / (lat1 - lat0)) * H;
  const P = (k) => ({ x: px(trip.places[k].lon), y: py(trip.places[k].lat) });
  const dayOrder = [...new Set(leg.daytrips.map((t) => t.day))];
  const colorOf = (day) => DAY_COLORS[dayOrder.indexOf(day) % DAY_COLORS.length];
  const leftLabel = new Set(["erlangen", "bamberg"]);

  const roads = leg.daytrips.map((t, i) => {
    const a = P(t.from || leg.place), b = P(t.place);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const bend = (i % 2 ? 1 : -1) * Math.min(40, len * 0.12);
    const cx = (a.x + b.x) / 2 + (-dy / len) * bend, cy = (a.y + b.y) / 2 + (dx / len) * bend;
    const mx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x, my = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
    const label = len > 150 ? `<text class="drive" x="${mx.toFixed(1)}" y="${(my - 8).toFixed(1)}" text-anchor="middle">🚗 ${esc(t.drive)}</text>` : "";
    return `<path class="road" data-road="${esc(t.place)}" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"/>${label}`;
  }).join("");

  const towns = leg.daytrips.map((t) => {
    const { x, y } = P(t.place);
    const pl = trip.places[t.place];
    const day = trip.days.find((d) => d.date === t.day);
    const ver = t.version && day?.versions?.find((v) => v.id === t.version);
    const when = `${fmt(t.day, { weekday: "short" })} ${fmt(t.day, { day: "numeric" })}${ver ? " · " + ver.name.replace("Version ", "V") : ""}`;
    const left = leftLabel.has(t.place);
    const tx = left ? x - 24 : x + 24;
    const anchor = left ? "end" : "start";
    const color = colorOf(t.day);
    return `
      <g class="town" data-day="${esc(t.day)}" data-version="${esc(t.version || "")}" data-place="${esc(t.place)}" tabindex="0" role="button" aria-label="${esc(`${pl.name}, ${when}. Open the day plan.`)}">
        ${bauble(+x.toFixed(1), +y.toFixed(1), 14, color)}
        <text class="town-name" x="${tx.toFixed(1)}" y="${(y + 2).toFixed(1)}" text-anchor="${anchor}">${esc(pl.name)}</text>
        <text class="town-day" x="${tx.toFixed(1)}" y="${(y + 20).toFixed(1)}" text-anchor="${anchor}" style="fill:${BALL[color][2]}">${esc(when)}</text>
      </g>`;
  }).join("");

  const home = P(leg.place);
  const legend = dayOrder.map((d, i) => `
      <g transform="translate(24 ${H - 80 + i * 28})">
        <circle r="9" cx="9" cy="-5" fill="url(#ball-${colorOf(d)})"/>
        <text x="26" y="0" style="font:800 15px var(--f-body);fill:#5b4634">${esc(fmt(d, { weekday: "long", month: "short", day: "numeric" }))}</text>
      </g>`).join("");

  return `
  <svg class="map-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map of the day trips from ${esc(leg.name)}">
    <defs>${gradients()}</defs>
    <text class="country" x="${W / 2}" y="40" text-anchor="middle" style="font-size:20px">FRANKEN</text>
    ${tree(70, 200)}${tree(96, 214, 0.75)}${tree(660, 720)}${tree(690, 736, 0.8)}${tree(330, 760, 0.9)}${tree(290, 420, 0.8)}${tree(680, 300, 0.85)}
    ${flake(200, 120)}${flake(690, 520, 6)}${flake(380, 610, 5)}${flake(120, 470, 6)}
    ${roads}
    ${towns}
    <g class="city is-family" data-leg="${esc(leg.id)}">
      <circle class="halo" cx="${home.x.toFixed(1)}" cy="${home.y.toFixed(1)}" r="40"/>
      ${bauble(+home.x.toFixed(1), +home.y.toFixed(1), 24, leg.color || "red")}
      <text class="city-name" x="${(home.x + 36).toFixed(1)}" y="${(home.y + 4).toFixed(1)}">${esc(leg.name)}</text>
      <text class="city-date" x="${(home.x + 36).toFixed(1)}" y="${(home.y + 26).toFixed(1)}">🏨 home base</text>
    </g>
    ${legend}
  </svg>`;
}

function townList(trip, leg) {
  const dayOrder = [...new Set(leg.daytrips.map((t) => t.day))];
  const colorOf = (day) => DAY_COLORS[dayOrder.indexOf(day) % DAY_COLORS.length];
  return `
    <div>
      <h3 class="towns-title">Day trips from ${esc(leg.name)}</h3>
      <ul class="towns">
        ${leg.daytrips.map((t) => {
          const day = trip.days.find((d) => d.date === t.day);
          const ver = t.version && day?.versions?.find((v) => v.id === t.version);
          return `<li><button type="button" data-day="${esc(t.day)}" data-version="${esc(t.version || "")}" class="c-${colorOf(t.day)}">
            <span class="dot"></span>
            <span><b>${esc(trip.places[t.place].name)}</b><small>🚗 ${esc(t.drive)}${ver ? ` · ${esc(ver.name)}` : ""}</small></span>
            <span class="when">${esc(fmt(t.day, { weekday: "short", day: "numeric" }))}</span>
          </button></li>`;
        }).join("")}
      </ul>
      <p class="map-hint" style="text-align:left;margin-top:10px">Tap a town to jump to that day’s plan.</p>
    </div>`;
}

/* ---------------- Mount ---------------- */
export function mountMap(root, trip, { onLeg, onDay, start }) {
  const fLeg = trip.legs.find((l) => l.zoomMap && l.daytrips?.length);
  root.innerHTML = `
    <div class="mapcard">
      ${fLeg ? `<div class="map-tabs" role="tablist" aria-label="Map view">
        <button type="button" role="tab" aria-selected="true" data-view="europe">🚂 The route</button>
        <button type="button" role="tab" aria-selected="false" data-view="franconia">🚗 ${esc(fLeg.name)} day trips</button>
      </div>` : ""}
      <div class="map-view" data-view="europe"><div class="map-pan">${europeSvg(trip)}</div><p class="map-swipe" aria-hidden="true">⟵ swipe the map ⟶</p></div>
      ${fLeg ? `<div class="map-view" data-view="franconia" hidden><div class="franconia">${franconiaSvg(trip, fLeg)}${townList(trip, fLeg)}</div></div>` : ""}
    </div>`;

  const svg = root.querySelector('[data-view="europe"] svg');
  const route = svg.querySelector(".route-path");
  const train = svg.querySelector(".train");
  const flip = svg.querySelector(".train-flip");
  const segLens = [...svg.querySelectorAll(".seg")].map((p) => p.getTotalLength());
  const cum = [0];
  segLens.forEach((l, i) => cum.push(cum[i] + l));
  const legIdx = Object.fromEntries(stayLegs(trip).map((l, i) => [l.id, i]));
  let at = 0, anim = 0, selected = null;

  const place = (len) => {
    const p = route.getPointAtLength(len);
    train.setAttribute("transform", `translate(${p.x.toFixed(1)} ${(p.y - 2).toFixed(1)})`);
    return p;
  };
  place(0);

  function moveTo(len) {
    cancelAnimationFrame(anim);
    const from = at, to = len;
    if (prefersReducedMotion() || Math.abs(to - from) < 1) { at = to; place(at); return; }
    const p0 = route.getPointAtLength(from), p1 = route.getPointAtLength(to);
    flip.setAttribute("transform", p1.x > p0.x ? "scale(-1 1)" : "");
    const dur = Math.min(1800, 500 + Math.abs(to - from) * 1.6);
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      at = from + (to - from) * e;
      place(at);
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  function selectLeg(id, { quiet = false } = {}) {
    if (!(id in legIdx)) return;
    selected = id;
    svg.querySelectorAll(".city").forEach((g) => g.classList.toggle("is-sel", g.dataset.leg === id));
    moveTo(cum[legIdx[id]] ?? 0);
    centerOn(id, !quiet);
    if (!quiet) onLeg?.(id);
  }

  // On phones the route map is wider than the screen and pans sideways.
  const pan = root.querySelector(".map-pan");
  function centerOn(id, smooth) {
    if (!pan || pan.scrollWidth <= pan.clientWidth + 2) return;
    const halo = svg.querySelector(`.city[data-leg="${CSS.escape(id)}"] .halo`);
    if (!halo) return;
    const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const left = +halo.getAttribute("cx") * k - pan.clientWidth / 2;
    pan.scrollTo({ left, behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
  }

  function showView(view) {
    root.querySelectorAll(".map-tabs [role=tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === view)));
    root.querySelectorAll(".map-view").forEach((v) => {
      const on = v.dataset.view === view;
      v.hidden = !on;
      v.classList.toggle("zoom-in", on);
    });
  }

  root.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-view][role=tab]");
    if (tab) return showView(tab.dataset.view);
    const town = e.target.closest("[data-day]");
    if (town) return onDay?.(town.dataset.day, town.dataset.version || null);
    const city = e.target.closest(".city[data-leg]");
    if (city) {
      const leg = trip.legs.find((l) => l.id === city.dataset.leg);
      if (city.closest('[data-view="franconia"]')) return showView("europe");
      selectLeg(leg.id);
      if (leg.daytrips?.length) setTimeout(() => showView("franconia"), prefersReducedMotion() ? 0 : 900);
    }
  });
  root.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[tabindex][role=button]")) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
  });

  // The train chugs to its starting city when the map first scrolls into view.
  // During the trip the train waits wherever we are today; before it, at the family week.
  const startLeg = () => stayLegs(trip).find((l) => l.id === start) || stayLegs(trip).find((l) => l.family) || stayLegs(trip)[0];
  requestAnimationFrame(() => centerOn(startLeg().id, false));
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) {
        io.disconnect();
        if (!selected) selectLeg(startLeg().id, { quiet: true });
      }
    }, { threshold: 0.4 });
    io.observe(svg);
  } else {
    selectLeg(startLeg().id, { quiet: true });
  }

  return { selectLeg, showView };
}
