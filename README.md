# weihnachtstrip

Itinerary hub for the Chamberlain Europe Christmas trip: a static, Christmas-market-themed
site (GitHub Pages, no build step) with a family password.

## How it works

- **The itinerary is encrypted.** `data/trip.enc.json` is AES-256-GCM ciphertext. The page asks for
  the family password, derives the key in the browser (PBKDF2-SHA256, 600k rounds), and decrypts it there.
  The readable itinerary is never committed to this repo.
- **The source data lives privately**, outside the repo, as `trip.json` + `family-password.txt`
  (+ an optional `blocklist.txt` of terms that must never appear).
- **Personal details stay out.** Hotel names are fine, street addresses are not: `tools/build.py` refuses to
  build if the data contains an address or anything on the private blocklist.

## Updating the itinerary

```sh
python tools/build.py --src "<private data folder>" --check   # validate
python tools/build.py --src "<private data folder>"           # validate + encrypt → data/trip.enc.json
git add data/trip.enc.json && git commit -m "Update itinerary" && git push
```

Family devices that ticked “Remember me” stay unlocked across updates, because the salt is kept between builds.
Changing the password makes everyone type the new one once.

## Data shape (trip.json)

- `places`: `{ key: { name, lat, lon, tz } }`, used for the map, weather and local times.
- `legs`: in trip order. A *stay* leg has `place`, `start` (arrival date) and `end` (departure date), plus optional
  `stay`, `overview`, `bookings`, `food`, `notes`, `sources` and `daytrips`. Use `kind: "travel"` for flights.
  `family: true` marks the leg everyone is together for. `zoomMap: true` gives a leg its own day-trip map.
- `days`: one entry per planned date, with either `items` or `versions` (each with its own `items`).
  An item has `time`, `kind`, `title`, `text`, `ticket {label, level}`, `maps [{label, q}]` and `links [{label, url}]`.
  `opt: true` makes it an add-on to the stop before it. Dates without an entry show up as “coming soon”.
- A `maps` entry opens Google Maps with directions to `q`; add `search: true` for a search instead (e.g. restaurants nearby).
  The build lists any stop without one.
- Times are local to the day’s city. A day or a single stop can set its own `tz` (e.g. `America/Boise` for a landing).

## During the trip

Today’s plan opens by itself, a “you are here” marker moves through the timeline, and a 📍 button jumps to it.
To see that ahead of time, use the footer’s “Preview the trip on a given day”, or a link like
`?time=2026-12-16T14:20` (Europe time).

## Site structure

```
index.html          page shell + password gate
css/style.css       the whole look (awnings, doors, timeline…)
js/main.js          boot, gate, wiring
js/crypto.js        decrypt / remember key
js/model.js         trip helpers (legs per date, nights, placeholders)
js/planner.js       day plans, versions, add-ons, calendar export
js/map.js           route map + day-trip map
js/sections.js      hero, city stalls, Advent doors, bookings, food pass, tips
js/fx.js            snow, string lights, stars, skyline
js/santa.js         the lavender Santa companion (🎅 button in the nav turns him off)
js/weather.js       Open-Meteo forecast (city coordinates only)
js/ics.js           .ics calendar files
tools/build.py      validate + encrypt
```
