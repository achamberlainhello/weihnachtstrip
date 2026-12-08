// Small shared helpers: DOM, escaping, storage, dates & time zones.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/* The site's clock: real time, unless a preview link (?time=2026-12-16T14:20) shifts it to a moment
   of the trip. Everything that asks "what's happening now" goes through now(). */
let clockOffset = 0;
export const now = () => Date.now() + clockOffset;
export const setNow = (ms) => { clockOffset = ms - Date.now(); };
export const isPreviewClock = () => clockOffset !== 0;

/* Windows has no flag emoji (it shows “CZ”, “DE”…), so draw the common ones as tiny SVGs. */
const FLAGS = {
  DE: '<rect width="9" height="6" fill="#ffce00"/><rect width="9" height="4" fill="#dd0000"/><rect width="9" height="2" fill="#000"/>',
  FR: '<rect width="9" height="6" fill="#ef4135"/><rect width="6" height="6" fill="#fff"/><rect width="3" height="6" fill="#0055a4"/>',
  CZ: '<rect width="9" height="6" fill="#d7141a"/><rect width="9" height="3" fill="#fff"/><path d="M0 0 4.5 3 0 6Z" fill="#11457e"/>',
  AT: '<rect width="9" height="6" fill="#c8102e"/><rect y="2" width="9" height="2" fill="#fff"/>',
  IT: '<rect width="9" height="6" fill="#ce2b37"/><rect width="6" height="6" fill="#fff"/><rect width="3" height="6" fill="#009246"/>',
  BE: '<rect width="9" height="6" fill="#ef3340"/><rect width="6" height="6" fill="#fdda24"/><rect width="3" height="6" fill="#000"/>',
  NL: '<rect width="9" height="6" fill="#21468b"/><rect width="9" height="4" fill="#fff"/><rect width="9" height="2" fill="#ae1c28"/>',
  CH: '<rect width="9" height="6" fill="#da291c"/><path d="M3.9 1.2h1.2v1.2h1.2v1.2H5.1v1.2H3.9V3.6H2.7V2.4h1.2z" fill="#fff"/>',
  US: '<rect width="9" height="6" fill="#fff"/><path d="M0 .45h9M0 1.35h9M0 2.25h9M0 3.15h9M0 4.05h9M0 4.95h9M0 5.85h9" stroke="#b22234" stroke-width=".46"/><rect width="3.8" height="3.2" fill="#3c3b6e"/>',
};

/** An emoji for display. Country flags come back as inline SVG so they work everywhere. */
export function icon(s) {
  const cps = [...String(s ?? "")].map((c) => c.codePointAt(0));
  if (cps.length === 2 && cps.every((c) => c >= 0x1f1e6 && c <= 0x1f1ff)) {
    const code = String.fromCharCode(...cps.map((c) => c - 0x1f1e6 + 65));
    if (FLAGS[code]) return `<svg class="flag" viewBox="0 0 9 6" aria-hidden="true">${FLAGS[code]}</svg>`;
  }
  return esc(s);
}

/** localStorage that never throws (private mode, blocked storage, previews). */
export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem("wt." + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem("wt." + key, JSON.stringify(value)); } catch { /* ignore */ }
  },
  del(key) {
    try { localStorage.removeItem("wt." + key); } catch { /* ignore */ }
  },
};

/* ---------- Calendar dates ("YYYY-MM-DD"), formatted without time-zone drift ---------- */
export function dateObj(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
export function fmt(iso, opts) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(dateObj(iso));
}
export function addDays(iso, n) {
  const d = dateObj(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((dateObj(b) - dateObj(a)) / 864e5);
}
export function rangeLabel(start, end) {
  if (!start) return "Dates coming soon";
  if (!end || start === end) return fmt(start, { weekday: "short", month: "short", day: "numeric" });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return sameMonth
    ? `${fmt(start, { month: "short", day: "numeric" })}–${fmt(end, { day: "numeric" })}`
    : `${fmt(start, { month: "short", day: "numeric" })} – ${fmt(end, { month: "short", day: "numeric" })}`;
}

const MONTHS_DE = ["Jan", "Feb", "März", "Apr", "Mai", "Juni", "Juli", "Aug", "Sep", "Okt", "Nov", "Dez"];
export const monthDE = (iso) => MONTHS_DE[Number(iso.slice(5, 7)) - 1];

/* ---------- Wall-clock time in a given IANA zone ---------- */
const partsCache = new Map();
export function zonedParts(ms, tz) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    partsCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const h = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, h, m: Number(p.minute), s: Number(p.second), min: h * 60 + Number(p.minute) };
}

/** Convert a wall-clock date + "HH:MM" in `tz` to a UTC timestamp. */
export function zonedToUtc(iso, hhmm, tz) {
  const [y, mo, d] = iso.split("-").map(Number);
  const [h, mi] = (hhmm || "00:00").split(":").map(Number);
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let guess = want;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const [py, pm, pd] = p.date.split("-").map(Number);
    const seen = Date.UTC(py, pm - 1, pd, p.h, p.m);
    if (seen === want) break;
    guess += want - seen;
  }
  return guess;
}

/** "10:00–10:45" → {start:"10:00", end:"10:45"}; "~16:00" → {start:"16:00", approx:true}; "Late afternoon" → null */
export function parseTime(str) {
  const hits = [...String(str || "").matchAll(/(\d{1,2}):(\d{2})/g)].map((x) => x[1].padStart(2, "0") + ":" + x[2]);
  if (!hits.length) return null;
  return { start: hits[0], end: hits[1] || null, approx: /~/.test(str) };
}
export const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function mapsUrl(m) {
  const q = encodeURIComponent(m.q);
  return m.search
    ? `https://www.google.com/maps/search/?api=1&query=${q}`
    : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}

/** Deterministic pseudo-random numbers so decorations look the same on every visit. */
export function seeded(seed = 7) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

export const prefersReducedMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
