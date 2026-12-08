#!/usr/bin/env python3
"""Validate the private trip data and encrypt it for the public site.

The readable itinerary never lives in this repo. It sits in a private folder
(--src) holding:

    trip.json             the itinerary (see README for the shape)
    family-password.txt   the shared family password (first line)
    blocklist.txt         optional: private terms that must never reach the site,
                          one regular expression per line (# for comments)

Usage:
    python tools/build.py --src <private folder>            # validate + encrypt
    python tools/build.py --src <private folder> --check    # validate only
    python tools/build.py --src <private folder> --new-password
                                                            # write a fresh random password file

The output (data/trip.enc.json) is AES-256-GCM encrypted with a key derived
from the password via PBKDF2-SHA256. The salt is reused between builds so
family devices that remember the password keep working after each update.
"""
import argparse
import base64
import datetime as dt
import json
import os
import re
import secrets
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

REPO = Path(__file__).resolve().parent.parent
DEFAULT_OUT = REPO / "data" / "trip.enc.json"
ITERATIONS = 600_000

KINDS = {"drive", "train", "flight", "hotel", "food", "cafe", "market", "church", "castle",
         "museum", "walk", "rest", "shop", "photo", "kids", "depart", "sight", "drink", "event"}
TICKET_LEVELS = {"free", "walkup", "book", "fee", "none"}
NEED_LEVELS = {"now", "recommended", "confirm", "optional", "no"}
LEG_STATUS = {"soon", "planning", "planned", "done"}
LEG_KINDS = {"stay", "travel"}
MAP_LABELS = {"above", "below", "left", "right", "above-left", "above-right"}
COLORS = {"gold", "red", "green", "blue", "plum"}

# Street addresses stay off the site (hotel names are fine). Anything more specific
# lives in the private folder's blocklist.txt, so the list itself is never published.
ADDRESS_RE = r"\b[\w\u00c0-\u017f-]+(stra(ß|ss)e|str\.|gasse|weg|allee|ring|ufer)\s+\d+[a-z]?\b"


def load_blocklist(src):
    f = src / "blocklist.txt"
    if not f.exists():
        return [ADDRESS_RE], False
    pats = [ln.strip() for ln in f.read_text(encoding="utf-8").splitlines()]
    return [ADDRESS_RE] + [p for p in pats if p and not p.startswith("#")], True

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"(\d{1,2}):(\d{2})")
TZ_RE = re.compile(r"^[A-Za-z]+(/[A-Za-z0-9_+\-]+)+$")


class Problems:
    def __init__(self):
        self.errors, self.warnings = [], []
        self.untimed = 0
        self.unmapped = []

    def err(self, where, msg):
        self.errors.append(f"  ✗ {where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"  ! {where}: {msg}")


def walk_strings(node, path="trip"):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from walk_strings(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk_strings(v, f"{path}[{i}]")


def valid_date(s):
    if not isinstance(s, str) or not DATE_RE.match(s):
        return False
    try:
        dt.date.fromisoformat(s)
        return True
    except ValueError:
        return False


def check_links(p, where, links):
    for j, ln in enumerate(links or []):
        if not isinstance(ln, dict) or not str(ln.get("url", "")).startswith(("http://", "https://")):
            p.err(f"{where}.links[{j}]", "needs a label and an http(s) url")


def check_maps(p, where, maps):
    for j, m in enumerate(maps or []):
        if not isinstance(m, dict) or not m.get("q") or not m.get("label"):
            p.err(f"{where}.maps[{j}]", "needs a label and a q (search text)")


def check_items(p, where, items):
    if not isinstance(items, list) or not items:
        p.err(where, "needs a non-empty items list")
        return
    for i, it in enumerate(items):
        w = f"{where}.items[{i}]"
        if not it.get("title"):
            p.err(w, "missing title")
        if it.get("kind") and it["kind"] not in KINDS:
            p.warn(w, f"unknown kind '{it['kind']}' (shows a generic icon)")
        if not it.get("opt") and not TIME_RE.search(it.get("time") or ""):
            p.untimed += 1
        t = it.get("ticket")
        if t is not None and (not isinstance(t, dict) or t.get("level") not in TICKET_LEVELS):
            p.err(w, f"ticket.level must be one of {sorted(TICKET_LEVELS)}")
        check_maps(p, w, it.get("maps"))
        check_links(p, w, it.get("links"))
        if not it.get("maps"):
            p.unmapped.append(it.get("title", w))
        if it.get("tz") and not TZ_RE.match(str(it["tz"])):
            p.err(w, "tz must look like America/Boise or Europe/Paris")


def validate(trip, blocked):
    p = Problems()
    places = trip.get("places") or {}
    legs = trip.get("legs") or []
    days = trip.get("days") or []
    if not legs:
        p.err("trip", "needs at least one leg")

    for key, pl in places.items():
        if not isinstance(pl.get("lat"), (int, float)) or not isinstance(pl.get("lon"), (int, float)):
            p.err(f"places.{key}", "needs numeric lat and lon")
        if not pl.get("tz"):
            p.err(f"places.{key}", "needs a tz like Europe/Berlin")

    leg_ids = set()
    for i, leg in enumerate(legs):
        w = f"legs[{i}] ({leg.get('id', '?')})"
        if not leg.get("id") or leg["id"] in leg_ids:
            p.err(w, "needs a unique id")
        leg_ids.add(leg.get("id"))
        kind = leg.get("kind", "stay")
        if kind not in LEG_KINDS:
            p.err(w, f"kind must be one of {sorted(LEG_KINDS)}")
        if kind == "stay" and leg.get("place") not in places:
            p.err(w, f"place '{leg.get('place')}' is not in places")
        if leg.get("mapLabel") and leg["mapLabel"] not in MAP_LABELS:
            p.err(w, f"mapLabel must be one of {sorted(MAP_LABELS)}")
        if leg.get("arrive") and not TIME_RE.fullmatch(leg["arrive"]):
            p.err(w, "arrive must look like 16:30")
        for k in ("start", "end"):
            if leg.get(k) is not None and not valid_date(leg[k]):
                p.err(w, f"{k} must be YYYY-MM-DD or null")
        if leg.get("start") and leg.get("end") and leg["start"] > leg["end"]:
            p.err(w, "start is after end")
        if leg.get("status") not in LEG_STATUS:
            p.err(w, f"status must be one of {sorted(LEG_STATUS)}")
        if leg.get("color") not in COLORS:
            p.warn(w, f"color should be one of {sorted(COLORS)}")
        for j, b in enumerate(leg.get("bookings") or []):
            if b.get("need") not in NEED_LEVELS:
                p.err(f"{w}.bookings[{j}]", f"need must be one of {sorted(NEED_LEVELS)}")
            check_links(p, f"{w}.bookings[{j}]", b.get("links"))
        food_ids = set()
        for j, f in enumerate((leg.get("food") or {}).get("items") or []):
            if not f.get("id") or f["id"] in food_ids:
                p.err(f"{w}.food[{j}]", "needs a unique id")
            food_ids.add(f.get("id"))

    seen_dates = {}
    for i, day in enumerate(days):
        w = f"days[{i}] ({day.get('date', '?')})"
        if not valid_date(day.get("date")):
            p.err(w, "date must be YYYY-MM-DD")
        if day.get("date") in seen_dates:
            p.err(w, "duplicate date")
        seen_dates[day.get("date")] = day
        leg = next((l for l in legs if l.get("id") == day.get("leg")), None)
        if not leg:
            p.err(w, f"leg '{day.get('leg')}' does not exist")
        elif leg.get("start") and leg.get("end") and valid_date(day.get("date")):
            if not (leg["start"] <= day["date"] <= leg["end"]):
                p.warn(w, f"date is outside leg {leg['id']} ({leg['start']} → {leg['end']})")
        if day.get("place") and day["place"] not in places:
            p.err(w, f"place '{day['place']}' is not in places")
        if day.get("tz") and not TZ_RE.match(str(day["tz"])):
            p.err(w, "tz must look like America/Boise or Europe/Paris")
        if not day.get("title"):
            p.err(w, "missing title")
        check_links(p, w, day.get("links"))
        has_items, has_versions = "items" in day, "versions" in day
        if has_items == has_versions:
            p.err(w, "needs exactly one of items or versions")
        if has_items:
            check_items(p, w, day["items"])
        if has_versions:
            vids = set()
            for j, v in enumerate(day["versions"]):
                vw = f"{w}.versions[{j}]"
                if not v.get("id") or v["id"] in vids:
                    p.err(vw, "needs a unique id")
                vids.add(v.get("id"))
                check_items(p, vw, v.get("items"))
                check_links(p, vw, v.get("links"))
            if day.get("chosen") and day["chosen"] not in vids:
                p.err(w, f"chosen '{day['chosen']}' is not one of the version ids")

    for leg in legs:
        for j, t in enumerate(leg.get("daytrips") or []):
            w = f"legs.{leg['id']}.daytrips[{j}]"
            if t.get("place") not in places:
                p.err(w, f"place '{t.get('place')}' is not in places")
            if t.get("from") and t["from"] not in places:
                p.err(w, f"from '{t['from']}' is not in places")
            d = seen_dates.get(t.get("day"))
            if not d:
                p.err(w, f"day '{t.get('day')}' has no entry in days")
            elif t.get("version") and t["version"] not in {v.get("id") for v in d.get("versions", [])}:
                p.err(w, f"version '{t['version']}' is not a version of {t['day']}")

    for path, s in walk_strings(trip):
        for pat in blocked:
            if re.search(pat, s, re.IGNORECASE):
                p.err(path, f"matches /{pat}/ (a private blocklist term or a street address); keep it off the site")

    return p


def b64(b):
    return base64.b64encode(b).decode("ascii")


def derive_key(password, salt, iterations):
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations)
    return kdf.derive(password.encode("utf-8"))


WORDS = """lebkuchen gluehwein stollen zimt nelke kerze stern engel schnee tanne glocke krippe
rentier nussknacker lametta mandel punsch marzipan strudel brezel laterne schlitten mistel
apfel honig vanille kakao winter frost flocke eiszapfen kamin geschenk schleife kranz advent
kugel lichter markt bude karussell orgel trompete chor mond schneeball bratwurst weggla
burg brunnen christkind rauchbier bocksbeutel schaeufele krapfen kipferl spekulatius
pfeffernuss zuckerstange tannenzapfen holzpferd strohstern zinnsoldat schaukelpferd
rodel schal handschuh muetze ofen kachelofen pferdeschlitten waldweihnacht nachtwaechter
turm tor gasse platz fluss bruecke dom kapelle""".split()


def new_password():
    words = [secrets.choice(WORDS) for _ in range(3)]
    return "-".join(words) + "-" + str(secrets.randbelow(900) + 100)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", required=True, help="private folder with trip.json and family-password.txt")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="encrypted output file")
    ap.add_argument("--check", action="store_true", help="validate only")
    ap.add_argument("--new-password", action="store_true", help="write a new random family-password.txt")
    ap.add_argument("--password", help="override the password (for local preview builds only)")
    args = ap.parse_args()

    src = Path(args.src)
    pw_file = src / "family-password.txt"

    if args.new_password:
        if pw_file.exists():
            sys.exit(f"{pw_file} already exists; delete it first if you really want a new password.")
        pw_file.write_text(new_password() + "\n", encoding="utf-8")
        print(f"Wrote a new password to {pw_file}")
        return

    trip = json.loads((src / "trip.json").read_text(encoding="utf-8"))
    blocked, have_list = load_blocklist(src)
    if not have_list:
        print("Note: no blocklist.txt in --src, so only street addresses are checked.")
    p = validate(trip, blocked)
    n_days = len(trip.get("days", []))
    n_items = sum(len(d.get("items", [])) + sum(len(v.get("items", [])) for v in d.get("versions", []))
                  for d in trip.get("days", []))
    print(f"trip.json: {len(trip.get('legs', []))} legs, {n_days} days, {n_items} schedule rows"
          f" ({p.untimed} without a clock time, so left out of calendar exports)")
    if p.unmapped:
        print(f"{len(p.unmapped)} without a map link: " + "; ".join(p.unmapped))
    for line in p.warnings:
        print(line)
    if p.errors:
        print("\n".join(p.errors))
        sys.exit(f"\n{len(p.errors)} problem(s); nothing was written.")
    if args.check:
        print("OK (check only)")
        return

    password = args.password or (pw_file.read_text(encoding="utf-8").splitlines() or [""])[0].strip()
    if len(password) < 6:
        sys.exit("The family password is missing or shorter than 6 characters.")

    out = Path(args.out)
    salt = None
    if out.exists() and not args.password:
        try:
            prev = json.loads(out.read_text(encoding="utf-8"))
            if prev.get("kdf", {}).get("iterations") == ITERATIONS:
                salt = base64.b64decode(prev["kdf"]["salt"])
        except (ValueError, KeyError):
            salt = None
    salt = salt or os.urandom(16)
    iv = os.urandom(12)

    key = derive_key(password, salt, ITERATIONS)
    plaintext = json.dumps(trip, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ct = AESGCM(key).encrypt(iv, plaintext, None)

    payload = {
        "v": 1,
        "built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "kdf": {"name": "PBKDF2", "hash": "SHA-256", "iterations": ITERATIONS, "salt": b64(salt)},
        "cipher": {"name": "AES-GCM", "iv": b64(iv)},
        "data": b64(ct),
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
    print(f"Encrypted {len(plaintext):,} bytes → {out}")


if __name__ == "__main__":
    main()
