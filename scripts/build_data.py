#!/usr/bin/env python3
"""Turn the collected pay files into the small JSON files the site loads.

    PAY_DATA=/path/to/pay-data python3 scripts/build_data.py

PAY_DATA holds official-2026-12/, district-schedules/ and nces/. Writes public/data/.
Posted schedules and paid salaries stay separate all the way through.
"""
import csv, gzip, json, os, re, statistics, sys, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(os.environ.get("PAY_DATA", "/mnt/project-files/pay-data"))
OUT = ROOT / "public" / "data"
YEARS = [0, 3, 5, 8, 10, 15, 20, 25, 30]   # plus the top of the schedule
OLDEST = "2023-24"                  # older posted schedules are left out
ROLES = ("teacher", "counselor", "librarian", "nurse")
PLAIN = ("LA",)                     # their split figures cover all teachers, so they belong with the plain ones
BANDS = ["All", "0", "1-5", "6-10", "11-20", "21-30", "31+", "21+", "early", "late"]
STATE_BANDS = {"LA": ["0", "1-5", "6-10", "11-20", "21+"], "NY": ["1-5", "6-10", "11-15", "16-20", "21-25", "26-30", "31-35", "36-40", "41+"]}
STATE_NAMES = json.loads((ROOT / "scripts/states.json").read_text())


def rows(path):
    op = gzip.open if str(path).endswith(".gz") else open
    with op(path, "rt", encoding="utf-8-sig", errors="replace", newline="") as f:
        yield from csv.DictReader(f)


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


# ---------- which district is this? ----------

NOISE = r"\b(public|schools?|districts?|sch|dist|system|the|of|city|cty|county|co|unified|independent|isd|usd|cisd|community|comm|consolidated|cons|area|sd|town|township|twp|borough|boro|division|corporation|corp|no|number|r|re|joint|jt|csd|local|unit|parish|administrative|supervisory|union|su|regional|reg|municipal|central|special|elementary|elem|high|exempted|village)\b"


def plain(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)", " ", s).replace("&", " and ").replace("saint ", "st ")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


def loose(s):
    return re.sub(r"\s+", " ", re.sub(NOISE, " ", plain(s))).strip()


def idkey(s):
    """State IDs differ only in punctuation and leading zeros between files."""
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper()).lstrip("0")


class Places:
    def __init__(self):
        folder = SRC / "nces"
        find = lambda pat: sorted(p for p in folder.rglob("*") if re.search(pat, p.name, re.I) and p.suffix.lower() in (".csv", ".txt"))
        geo, ccd = find(r"geocode.*lea"), find(r"ccd_lea_029")
        if not geo or not ccd:
            sys.exit(f"Need the NCES district geocodes and ccd_lea_029 directory in {folder}")
        self.leas, self.by_id = {}, defaultdict(dict)
        self.known = {}
        for r in rows(folder / "did-to-leaid.csv") if (folder / "did-to-leaid.csv").exists() else ():
            if r["LEAID"]:
                self.known[r["state"], r["did"]] = r["LEAID"].zfill(7)
        self.by_name, self.by_loose = defaultdict(lambda: defaultdict(set)), defaultdict(lambda: defaultdict(set))
        sep = "|" if "|" in geo[-1].open(errors="replace").readline() else ","
        with geo[-1].open(encoding="utf-8-sig", errors="replace", newline="") as f:
            for r in csv.DictReader(f, delimiter=sep):
                r = {k.upper(): v for k, v in r.items() if k}
                lat, lon = num(r.get("LAT")), num(r.get("LON"))
                if lat is None or lon is None:
                    continue
                self.leas[r["LEAID"].zfill(7)] = dict(name=r["NAME"], state=r["STATE"], city=r.get("CITY", ""), county=r.get("NMCNTY", ""), lat=lat, lon=lon, type="", schools=0)
        for r in rows(ccd[-1]):
            i = r["LEAID"].zfill(7)
            if i not in self.leas:
                continue
            self.leas[i]["type"] = r.get("LEA_TYPE", "")
            self.leas[i]["schools"] = int(num(r.get("OPERATIONAL_SCHOOLS")) or 0)
            st = r.get("ST_LEAID", "")
            self.by_id[r["ST"]][idkey(st.split("-", 1)[1] if "-" in st else st)] = i
        # New York City files its schools under 32 geographic districts but pays on one schedule.
        self.part_of = {i: NYC for i, p in self.leas.items() if p["name"].upper().startswith("NEW YORK CITY GEOGRAPHIC")}
        self.known["NY", "NYC"] = NYC
        self.numbered = {k for k, i in self.known.items() if i in self.part_of}
        if NYC in self.leas:
            self.leas[NYC]["schools"] = sum(self.leas[i]["schools"] for i in self.part_of)
        for i, p in self.leas.items():
            self.by_name[p["state"]][plain(p["name"])].add(i)
            self.by_loose[p["state"]][loose(p["name"])].add(i)

    def close(self, a, b):
        """Same place name once words like 'district' are gone."""
        a, b = set(loose(a).split()), set(loose(b).split())
        return bool(a & b) or not a or not b

    def pick(self, ids, county):
        ids = [i for i in ids if self.leas[i]["type"] in ("1", "2", "")] or list(ids)
        if len(ids) > 1 and county:
            ids = [i for i in ids if plain(county).split(" county")[0] in plain(self.leas[i]["county"])] or ids
        return ids[0] if len(ids) == 1 else None

    def match(self, state, did, name, county=""):
        did = did.strip()
        if self.known.get((state, did)) in self.leas:
            return self.known[state, did]
        if re.fullmatch(r"\d{7}", did) and did in self.leas and self.leas[did]["state"] == state and self.close(name, self.leas[did]["name"]):
            return did
        keys = [idkey(did)]
        if state == "MA":
            keys.append(idkey(did[:4]))
        for k in keys:
            i = self.by_id[state].get(k)
            if i and self.close(name, self.leas[i]["name"]):
                return i
        for table, key in ((self.by_name, plain(name)), (self.by_loose, loose(name))):
            if key and table[state].get(key):
                i = self.pick(table[state][key], county)
                if i:
                    return i
        return None


# ---------- lanes: which column does a bachelor's or master's sit in? ----------

NOT_CREDENTIALED = re.compile(r"intern|emerg|permit|non-?\s?cred|waiver|prov|below|under|uncert|non-cert|sub\b|cte|voc|<\s*ba", re.I)
BA = re.compile(r"^(level i\s+)?(class ii \()?(rank iii(?!\s*\+)|t-?\s?4\b|b(a|s|se|\.a\.)?(chelor'?s?)?( degree)?)(\s*(/|or)\s*bs)?(\s*\+\s*0|00)?(\s*\((ba|initial[^)]*|bac1|iii)\))*\)?\s*(bachelor'?s?)?$", re.I)
MA = re.compile(r"^(level i\s+)?(rank ii(?!i)(\s*\(ma\))?|t-?\s?5\b|m(a|s|se|ed|\.a\.)?(aster'?s?)?( degree)?)(\s*(/|or)\s*ms)?(\s*\+\s*0|00)?(\s*\((ma|iv)\))*\s*(master'?s?)?$", re.I)
MA_OR = re.compile(r"\b(or|/)\s*ma(?!\s*\+)\b|^ma\s*(or|/)|\bclass iii \(ba\+30 or ma\)|/ma$|\+ma$", re.I)
BASE = re.compile(r"^(base( pay)?|all|salary|single|teacher|certified|new hire)$", re.I)


def choose_lanes(lanes):
    """(bachelor lane, bachelor is a guess, master lane, master is a guess)"""
    good = [l for l in lanes if not NOT_CREDENTIALED.search(l) or l.lower().startswith("rank iii")]
    ba = next((l for l in good if BA.match(l.strip())), None)
    ma = next((l for l in good if MA.match(l.strip())), None)
    ma_guess = ba_guess = False
    if not ba:
        ba = next((l for l in good if BASE.match(l.strip())), None)
    if not ba and good:
        ba = next((l for l in good if re.match(r"b", l.strip(), re.I)), None) or good[0]
        ba_guess = True
    if not ma:
        ma = next((l for l in good if MA_OR.search(l)), None)
    return ba, ba_guess, ma, ma_guess


DOCTOR = re.compile(r"^(t-?\s?7\b.*|ph\.?\s?d\.?|ed\.?\s?d\.?|ph\.?d\.?\s*/\s*ed\.?d\.?|doc|dr|doctorate|doctoral|doctor'?s?)( degree)?$", re.I)
SPECIALIST = re.compile(r"^(t-?\s?6\b.*|ed\.?\s?s\.?|(education(al)? )?specialist|6th yr|6th year)( degree)?$", re.I)


def credits(lane, degree):
    """BA+30, B30, Bachelor's + 30 CRED -> 30. Lanes that mix degrees don't count."""
    word = {"b": r"(?:b|ba|bs|b\.a\.|bachelor'?s?)", "m": r"(?:m|ma|ms|m\.a\.|master'?s?)"}[degree]
    if degree == "m" and re.match(r"rank i\b(?!.*step)", lane, re.I):   # Kentucky: master's plus 30 hours
        return 30
    m = re.match(rf"^{word}\s*\+?\s*(\d{{1,3}})\s*(\+?\s*cred|hours|hrs|credits)?$", lane.strip(), re.I)
    return int(m[1]) if m else None


def extra_lanes(lanes):
    """Lanes past a plain bachelor's or master's. With 30 credits you sit in the highest lane that asks for 30 or fewer."""
    good = [l for l in lanes if not NOT_CREDENTIALED.search(l)]
    out = {}
    for key, degree in (("b30", "b"), ("m30", "m")):
        reach = [(c, l) for l in good if (c := credits(l, degree)) and 15 <= c <= 30]
        if reach:
            out[key] = max(reach)[1]
    for key, pattern in (("s", SPECIALIST), ("d", DOCTOR)):
        hit = next((l for l in good if pattern.match(l.strip())), None)
        if hit:
            out[key] = hit
    return out


def rising(v):
    """Drop steps that pay less than an earlier one: they were misread or mislabelled."""
    for i in range(1, len(v) - 1):
        if v[i] and any(x and x > v[i] + 1 for x in v[:i]):
            v[i] = None
    return v


def points(steps):
    """[(years|None, position, pay)] -> pay at 0, 5, 10, 20 years and the top, and whether years were read off step order."""
    known = [(y, p) for y, _, p in steps if y is not None]
    if known and len(known) >= len([s for s in steps if s[0] is None]):
        known.sort()
        by = {}
        for y, p in known:
            by.setdefault(y, p)
        first = next((p for y, t, p in steps if y is None and re.match(r"min|start|first", str(t), re.I)), None)
        if first and first <= min(by.values()):
            by.setdefault(0, first)
        ys = sorted(by)
        top = max(p for _, _, p in steps)
        if len(ys) < 6:                      # a few benchmark years, not a full schedule
            return [by.get(y) for y in YEARS] + [top if len(steps) > 1 else None], False
        return [by[max(z for z in ys if z <= max(y, ys[0]))] for y in YEARS] + [top], False
    pays = [p for _, _, p in steps]
    if len(pays) < 6:
        return [pays[0], *[None] * (len(YEARS) - 1), max(pays) if len(pays) > 1 else None], False
    return [pays[min(y, len(pays) - 1)] for y in YEARS] + [max(pays)], True


# Link to the page that explains a file, not to a program someone has to run.
PAGES = {"https://www3.cde.ca.gov/ds-downloads/fd/cs/j902425.exe": "https://www.cde.ca.gov/ds/fd/cs/"}


# Teacher unions compiled these two collections. Left out until their reuse terms are settled.
UNION_COMPILED = {"MO", "CT"}


NYC = "3620580"


def posted():
    """Best posted schedule for each (state, did, role)."""
    groups = defaultdict(lambda: defaultdict(list))
    meta = {}

    def add(r, origin, covers=()):
        pay = num(r["pay"])
        role = r["role"]
        year = r["school_year"] or ""
        if role not in ROLES or not pay or not 25000 <= pay <= 260000 or not OLDEST <= year <= "2026-27":
            return
        days = num(r.get("contract_days"))
        if days and days > 215:              # eleven and twelve month versions
            return
        for ro in (role, *covers):
            key = (r["state"], r["did"], r["district"], ro, year, origin)
            groups[key][r["lane"].strip()].append((num(r["years"]), r["step"] or r["years"], pay))
            meta.setdefault(key, (r.get("county") or "", r["source_url"]))

    for r in rows(SRC / "official-2026-12/schedules.csv.gz"):
        if not r["flag"] and r["state"] not in UNION_COMPILED:
            covers = [x for x in ("counselor", "librarian", "nurse") if r.get("covers_" + x) == "Y"]
            add(r, "state" if r["basis"] == "state collection" else "district", covers)
    for r in rows(SRC / "district-schedules/district-schedules.csv"):
        if not r["check"].startswith("unchecked"):
            add(r, "district")

    best = {}
    for key, lanes in groups.items():
        state, did, name, role, year, origin = key
        ba, ba_guess, ma, ma_guess = choose_lanes(list(lanes))
        if not ba:
            continue
        b, step_b = points(lanes[ba])
        m, step_m = points(lanes[ma]) if ma else (None, False)
        # Only a first and last step is still useful; nothing at all is not.
        if not any(b):
            continue
        # Some sources print an old master's column that sits under the state minimum.
        if m and m[0] and b[0] and m[0] < b[0]:
            m = None
        rising(b)
        if m:
            rising(m)
        rec = {"y": year, "b": [round(x) if x else None for x in b], "u": PAGES.get(meta[key][1], meta[key][1])}
        if m and any(m):
            rec["m"] = [round(x) if x else None for x in m]
        for k, lane in extra_lanes(list(lanes)).items():
            v, step = points(lanes[lane])
            floor = m if k in ("m30", "s", "d") and m else b
            if v[0] and floor[0] and v[0] < floor[0]:     # below the degree it builds on: not the lane it looks like
                continue
            rec[k] = [round(x) if x else None for x in rising(v)]
            step_b = step_b or step
        flags = ("s" if step_b or step_m else "") + ("l" if ba_guess else "") + ("m" if ma_guess else "")
        if flags:
            rec["f"] = flags
        size = sum(len(v) for v in lanes.values())
        best[key] = (rec, size, meta[key][0], lanes)
    return best


def whole(rec, lanes):
    """The schedule as printed: a row for each step, a column for each lane."""
    by_year = sum(y is not None for v in lanes.values() for y, _, _ in v) * 2 > sum(map(len, lanes.values()))
    counted = not by_year and not any(str(s).strip() for v in lanes.values() for _, s, _ in v)
    if counted:                              # the source prints no step names: number them in its order
        lanes = {l: [(y, i, p) for i, (y, _, p) in enumerate(v, 1)] for l, v in lanes.items()}
    cols, order = {}, []
    for lane, steps in sorted(lanes.items(), key=lambda x: -len(x[1])):
        col = cols[lane] = {}
        for years, step, pay in steps:
            label = (str(int(years)) if years is not None and years == int(years) else str(step).strip() or str(years)) if by_year else str(step).strip()
            col[label] = min(round(pay), col.get(label, 10**9)) if by_year else col.get(label, round(pay))   # a year printed twice: the lower, as in points()
            if label not in order:
                order.append(label)
    lead = lambda t: float(m[0]) if (m := re.match(r"\d+(\.\d+)?", t)) else None
    if all(lead(t) is not None for t in order):
        order.sort(key=lead)                 # stable, so 14, 14A, 14B keep their order
    names = [l for l in lanes]               # columns in the order the source lists them
    return {"y": rec["y"], "u": rec["u"], **({"yrs": 1} if by_year else {}), **({"counted": 1} if counted else {}), "r": order, "l": [[l, [cols[l].get(t) for t in order]] for l in names]}


def stipends():
    """Flat extras printed with a schedule."""
    with open(SRC / "district-schedules/district-schedules.jsonl") as f:
        for line in f:
            r = json.loads(line)
            adds = [[a["name"], a["amount"]] for a in r.get("stipends") or [] if isinstance(a["amount"], int) and "not in figures" not in a["name"]]
            if adds and not r["check"].startswith("unchecked") and OLDEST <= (r["school_year"] or "") <= "2026-27":
                yield r["state"], r["did"], r["district"], adds


AGGREGATES = SRC / "records/pay-aggregates.csv.gz"
FROM_RECORDS = ("WI", "NJ", "MN", "DC")            # districts read from the aggregates of staff records, not the state's own averages

# What those states publish themselves, shown beside the records. Only: roles the records don't name.
OWN = {"WI": {"kind": "average", "note": "Average contract salary of teachers at 95% time or more.", "only": [],
              "url": "https://publicstaffreports.dpi.wi.gov/PubStaffReport/Public/PublicReport/TeacherSalaryReport"},
       "NJ": {"kind": "median", "note": "Published by the state.", "only": ["admin", "support"], "url": "https://nj.gov/education/guide/2026tges.shtml"},
       "MN": {"kind": "average", "note": "Average contract salary, with part-time pay raised to full time.", "only": [], "url": "https://mn.gov/pelsb/board/data/"}}


PLAUSIBLE = 30000, 150000
# States first covered by the search of December 2026. Each also has one statewide figure in state-averages.csv.
REPORTED_FIRST = {"AL", "AK", "AR", "CO", "CT", "DC", "FL", "HI", "IL", "IN", "KS", "KY", "ME", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NM", "NC", "OR", "RI", "SC", "TN", "WV", "WY"}
SCHOOL_PAY = SRC / "records/incoming" / "us-slfs-2022-23-school-averages.csv"
TOTAL = set()                          # states whose district averages include extra pay


def averages(places):
    """Published district averages, without the federal ones whose salaries and staff counts don't belong together.

    Those show in small districts far from the rest of their state.
    """
    new, whole = [], defaultdict(list)
    for r in official("district-averages.csv", places):
        if r["state"] not in REPORTED_FIRST:
            yield r
        else:
            new.append(r)
            whole[r["state"]].append(num(r["average_pay"]) or num(r["average_total"]))
    for r in new:
        if num(r["average_pay"]) or (num(r["fte"]) or 0) >= 200 or 0.65 <= num(r["average_total"]) / statistics.median(whole[r["state"]]) <= 1.5:
            yield r


def official(file, places):
    """New York City is shown citywide. Its numbered districts repeat the same staff from another year."""
    for r in rows(SRC / "official-2026-12" / file):
        if (r["state"], r["did"]) not in places.numbered and (r["state"] not in FROM_RECORDS or file == "actual-pay-by-assignment.csv"):
            yield r
    if file in ("actual-pay.csv", "actual-pay-by-assignment.csv"):
        plain = file == "actual-pay.csv"
        for r in rows(AGGREGATES):
            if r["geography"] != "district" or r["state"] not in FROM_RECORDS:
                continue
            whole = r["level"] == r["subject"] == "All"
            fine = r["subject"] != "All" and r["level"] != "All" and (r["degree"] != "All" or r["band"] != "All")
            if (whole and r["role"] in ROLES) if plain else not whole or r["role"] not in ROLES:
                if not fine:                 # as in the other states, a subject within grades isn't split further
                    yield r


def paid(places):
    """Actual pay: state staff files (medians) and state-published district averages."""
    out = defaultdict(dict)
    names = {}
    degree = DEGREE
    for r in official("actual-pay.csv", places):
        v, d = num(r["median"]), degree.get(r["degree"])
        if v and d and r["role"] in ROLES and r["band"] in BANDS:
            k = (r["state"], r["did"])
            names[k] = (r["district"], r["county"], r["school_year"])
            out[k].setdefault(r["role"], {}).setdefault(d, {})[r["band"]] = [round(v), int(float(r["n"])) if num(r["n"]) else None, *([round(num(r["p25"])), round(num(r["p75"]))] if num(r["p25"]) and num(r["p75"]) else [])]
    for r in averages(places):
        v = num(r["average_pay"])
        band = {"early career": "early", "experienced": "late"}.get(r["years_band"], r["years_band"] or "All")
        if r["state"] in REPORTED_FIRST and not v and num(r["average_total"]):
            v = num(r["average_total"])
            TOTAL.add(r["state"])
        if r["state"] in REPORTED_FIRST and v and not PLAUSIBLE[0] <= v <= PLAUSIBLE[1]:
            continue                       # a full-time teacher isn't paid this: the salaries and the staff count don't match
        if v and r["role"] in ROLES and band in BANDS:
            k = (r["state"], r.get("leaid") or r["did"])
            names.setdefault(k, (r["district"], r["county"], r["school_year"]))
            n = num(r["staff"]) or num(r["fte"])
            out[k].setdefault(r["role"], {}).setdefault("a", {})[band] = [round(v), round(n) if n else None]
    # Louisiana splits its plain teacher averages by degree and by years, never both at once, and stops at 21 years.
    for r in official("actual-pay-by-assignment.csv", places):
        k, d, v = (r["state"], r["did"]), degree.get(r["degree"]), num(r["mean"])
        if r["state"] in PLAIN and k in out and d and v and 18500 <= v <= 400000:
            n = num(r["fte"])
            out[k]["teacher"].setdefault(d, {})[r["band"]] = [round(v), max(1, round(n)) if n else None]
    # New York's medians are split by education and years together, with no total for either.
    for r in official("average-pay-by-degree-and-year.csv", places):
        k, d, v = (r["state"], r["did"]), degree.get(r["degree"]), num(r["median"])
        if r["state"] == "NY" and k in out and d and v and r["role"] in out[k] and r["years"] in STATE_BANDS["NY"]:
            p25, p75 = num(r["p25"]), num(r["p75"])
            out[k][r["role"]].setdefault(d, {})[r["years"]] = [round(v), round(num(r["n"])) if num(r["n"]) else None, *([round(p25), round(p75)] if p25 and p75 and p25 < p75 else [])]
    return out, names


SMALL = {"of", "the", "and", "in", "at", "for"}
KEEP = {"ISD", "CISD", "SD", "USD", "CSD", "RSD", "CS", "SU", "SAU", "UHSD", "ESD", "CUSD", "CCSD", "R-I", "R-II", "R-III", "R-IV", "II", "III", "IV", "VI", "VII", "VIII", "KIPP", "IDEA", "YES", "MSD", "JT", "IU", "CTC", "AVTS", "RE", "STEM"}


# Federal names that say nothing on their own: Denver's district, and the one school of its expeditionary co-op.
CALLED = {"0803360": "Denver Public Schools", "0800004": "Rocky Mountain School of Expeditionary Learning"}


def tidy(name):
    """Title-case names that arrive in capitals."""
    name = name.replace(" (single statewide district)", "").replace(" (citywide)", "").replace(" (10-month)", "")
    name = re.sub(r"\s+", " ", re.sub(r" in the county of .*", "", name)).strip()
    if name.upper() != name:
        return name
    words = []
    for i, w in enumerate(name.split(" ")):
        if w in KEEP or re.search(r"\d", w):
            words.append(w)
        elif i and w.lower() in SMALL:
            words.append(w.lower())
        else:
            words.append(re.sub(r"(^|[-/(.])([a-z])", lambda m: m[1] + m[2].upper(), w.lower()).replace("Mc", "Mc", 1))
    s = " ".join(words)
    return re.sub(r"\bMc([a-z])", lambda m: "Mc" + m[1].upper(), s)


PAID_KIND = {"PA": "median", "WA": "median", "OK": "median", "ND": "median", "NJ": "median", "GA": "median", "NY": "median", "IL": "median", "WI": "median", "MN": "median", "DC": "median", "TN": "median"}
PAID_NOTE = {
    "WA": "Base contract only. Most Washington districts add extra pay on top.",
    "TX": "Average base pay.",
    "CA": "Average place on the schedule, weighted by teachers.",
    "MA": "Total salaries divided by full-time positions.",
    "NJ": "Yearly salary of staff at 95% time or more. The state doesn't say whether stipends are included.",
    "GA": "Total pay from {date}, including extra pay, so it isn't comparable with states that report base pay. Staff paid under $40,000 (nurses $25,000) are left out as part-year.",
    "NY": "Annual salary of full-time staff.",
    "IL": "Only the districts whose staff records we have, so not a picture of Illinois.",
    "DE": "Total salary of full-time staff.",
    "SD": "From the state's district profiles.",
    "PA": "Annual salary of full-time staff.",
    "ID": "Base salaries divided by full-time positions.",
    "IA": "Regular salary of full-time teachers, including teacher leaders.",
    "WI": "Total contract salary of staff at 95% time or more.",
    "MD": "As of October 2025.",
    "UT": "Full-time classroom teachers. Administrators are school administrators.",
    "LA": "Leaves out extra pay. Louisiana gives no staff counts by education, so some of those averages may cover very few people.",
    "VT": "Some figures cover a whole supervisory union.",
    "VA": "Includes librarians and counselors.",
    "OK": "Base salary, without extra duties.",
    "ND": "Base salary, without extra duties.",
    "AR": "Includes librarians, counselors and other licensed staff who aren't administrators.",
    "KY": "Base pay only.",
    "MN": "Contract salary of full-time staff.",
    "DC": "Base salary of full-time DC Public Schools staff in April 2026. Charter schools aren't in it.",
    "MT": "Base salary of full-time general education teachers. The state covers about 200 of its 250 school systems.",
    "NM": "Salary of returning teachers. The state gives no staff counts.",
    "NV": "Salaries divided by full-time positions, without extra-duty pay.",
    "SC": "Salary of full-time teachers.",
    **dict.fromkeys(("CO", "CT", "ME", "MI", "MO", "MS", "NC", "NE", "OR", "RI", "WV", "WY"), "Estimated from federal school finance data: teacher salaries divided by full-time positions. Includes extra pay and substitutes."),
}
POSTED_NOTE = {
    "NC": "Districts add a local supplement to the state schedule.",
    "WV": "Each county's own schedule.",
    "SC": "Each district's own minimum schedule.",
    "VA": "Starting pay only.",
    "CA": "2024–25 for most districts. Newer figures are due in February 2027.",
}
STATEWIDE = {"NC": "State schedule", "AL": "State minimum", "MS": "State minimum", "OH": "State minimum", "OK": "State minimum", "SC": "State minimum", "TN": "State minimum"}


# Where each state publishes what staff are paid.
PAID_URL = json.loads((ROOT / "scripts/paid-sources.json").read_text())


# Teachers by subject and grades, and other staff. File codes match ROLES and GRADES in lib/pay.ts.
SUBJECTS = {"Elementary classroom": "elemclass", "Special education": "sped", "Bilingual/ESL": "biling", "Math": "math", "Science": "science",
            "English": "english", "Social studies": "social", "World languages": "languages", "Arts/music": "arts", "PE/health": "pe", "Career/technical": "cte"}
STAFF = {"principal": "principal", "assistant principal": "asstprincipal", "psychologist": "psychologist", "speech pathologist": "speech",
         "social worker": "socialworker", "occupational therapist": "ot", "physical therapist": "pt", "instructional coach": "coach",
         "reading specialist": "reading", "administrator": "admin", "principal or assistant principal": "prinap", "student support staff": "support"}
LEVELS = {"PreK-K": "prek", "Elementary": "elem", "Middle": "middle", "High": "high", "Secondary": "secondary"}
DEGREE = {"All": "a", "BA": "b", "MA": "m", "BA+30": "b30", "MA+30": "m30", "EDS": "s", "PHD": "d"}


def assignments(district, places):
    """state -> code -> district id -> grades ("" is all of them) -> degree -> band -> cell"""
    out, medians = defaultdict(lambda: defaultdict(dict)), defaultdict(set)
    for r in official("actual-pay-by-assignment.csv", places):
        if r["state"] in PLAIN:
            continue
        teacher = r["role"] == "teacher"
        code = "teacher" if teacher and r["subject"] == "All" else SUBJECTS.get(r["subject"]) if teacher else STAFF.get(r["role"])
        level = "" if r["level"] == "All" else LEVELS.get(r["level"])
        deg, v = DEGREE.get(r["degree"]), num(r["median"]) or num(r["mean"])
        if not code or level is None or not deg or not v or r["band"] not in BANDS or (level and not teacher) or not 18500 <= v <= 400000:
            continue
        medians[r["state"], code].add(bool(num(r["median"])))
        n = num(r["n"]) or num(r["fte"])
        cell = [round(v), max(1, round(n)) if n else None]
        if num(r["p25"]) and num(r["p75"]) and num(r["p25"]) < num(r["p75"]):
            cell += [round(num(r["p25"])), round(num(r["p75"]))]
        d = district(r["state"], r["did"], r["district"], r["county"], r["school_year"])
        out[r["state"]][code].setdefault(d["i"], {}).setdefault(level, {}).setdefault(deg, {})[r["band"]] = cell
    mixed = [k for k, v in medians.items() if len(v) > 1]
    if mixed:
        sys.exit(f"Medians and averages mixed in one list: {mixed}")
    return out, {k: "median" if True in v else "average" for k, v in medians.items()}


# Places whose individual staff records we hold. A city district opens its own page.
RECORDS = {"PA": ("Pennsylvania", "PA"), "WA": ("Washington", "WA"), "OK": ("Oklahoma", "OK"), "ND": ("North Dakota", "ND"), "GA": ("Georgia", "GA"),
           "NYC": ("New York City", "NY"), "CHI": ("Chicago", "IL"), "WI": ("Wisconsin", "WI"), "NJ": ("New Jersey", "NJ"), "MN": ("Minnesota", "MN"), "DCPS": ("DC Public Schools", "DC"),
           "HCPSS": ("Howard County, MD", "MD"), "MNPS": ("Nashville", "TN"), "SPFMA": ("Springfield, MA", "MA"), "WORC": ("Worcester, MA", "MA")}
CITIES = ("NYC", "CHI", "HCPSS", "MNPS", "SPFMA", "WORC")      # one district, so never its state's figure


def record_dates():
    """The day or months each place's records cover, as its basis says, so the notes follow each new file."""
    day = r"[A-Z][a-z]+ (?:\d{1,2}, )?20\d\d"
    found = {}
    for r in rows(AGGREGATES):
        if r["geography"] == "place" and r["place"] not in found:
            m = re.search(f"{day}(?: to {day})?", r["basis"])
            found[r["place"]] = m.group(0) if m else ""
            if "as first reported" in r["basis"]:
                found[r["place"], "first"] = " As first reported for the year. Final figures come later."
    for id in ("GA", "CHI", "NYC"):
        if not found.get(id):
            sys.exit(f"No date in the basis of {id}'s records")
    return found


WHO = json.loads((ROOT / "scripts/reported.json").read_text())   # state -> [who reports the figure, what it covers, 1 if it is rough]


def own_averages(D):
    """Each state's average and starting pay for teachers, worked out here. A state we can't cover gets neither.

    avg: from individual records where we hold them, else from district figures weighted by teachers. Where the state
    gives no staff counts the weights are schools, and New York's districts report medians, so those are marked g.
    Where neither gives a figure counted by teachers, or a statewide one from state-averages.csv is newer, that one shows (by: state).
    st: the first step of posted schedules, weighted by schools, where they cover half the state's public schools.
    """
    out = {a: {} for a in STATE_NAMES}
    for r in rows(AGGREGATES):
        if r["geography"] == "place" and r["place"] in STATE_NAMES and r["role"] == "teacher" and r["subject"] == r["level"] == r["degree"] == r["band"] == "All":
            out[r["place"]]["avg"] = {"v": round(num(r["mean"])), "y": [r["school_year"]], "n": int(float(r["n"])), "by": "teachers", **({"x": 1} if "total" in r["pay_kind"] else {})}
    official = SRC / "official-2026-12/state-averages.csv"   # one row per state and role; average_total only where the state gives no base pay
    reported = {r["state"]: r for r in rows(official) if r["role"] == "teacher"} if official.exists() else {}
    schools_in = Counter()
    geo = sorted(p for p in (SRC / "nces").rglob("*") if re.search(r"geocode.*sch", p.name, re.I) and p.suffix.lower() in (".csv", ".txt"))[-1]
    sep = "|" if "|" in geo.open(errors="replace").readline() else ","
    with geo.open(encoding="utf-8-sig", errors="replace", newline="") as f:
        for r in csv.DictReader(f, delimiter=sep):
            schools_in[r.get("STATE") or r.get("state")] += 1
    years = lambda ys: sorted({min(ys), max(ys)})
    for a in STATE_NAMES:
        paid = [(d["a"]["teacher"]["a"]["All"], d["ay"], max(d.get("z", 0), 1)) for d in D[a].values() if d.get("a", {}).get("teacher", {}).get("a", {}).get("All")]
        seen = sum(z for _, _, z in paid)
        if "avg" not in out[a] and seen * 2 >= schools_in[a] > 0:
            counted = [(c[0], c[1], y) for c, y, _ in paid if c[1]]
            if len(counted) * 10 >= len(paid) * 9:
                n = sum(k for _, k, _ in counted)
                out[a]["avg"] = {"v": round(sum(v * k for v, k, _ in counted) / n), "y": years([y for *_, y in counted]), "n": n, "by": "teachers", **({"g": 1} if PAID_KIND.get(a) == "median" or a in TOTAL else {}), **({"x": 1} if a in TOTAL else {})}
            else:
                out[a]["avg"] = {"v": round(sum(c[0] * z for c, _, z in paid) / seen), "y": years([y for _, y, _ in paid]), "n": len(paid), "by": "districts", "g": 1}
        mine, r = out[a].get("avg"), reported.get(a)
        if r and a in WHO and (not mine or mine["by"] != "teachers" or mine["y"][-1] < r["school_year"]):
            base, (who, note, *guess) = num(r["average_pay"]), WHO[a]
            out[a]["avg"] = {"v": round(base or num(r["average_total"])), "y": [r["school_year"]], "n": round(num(r["staff"]) or 0), "by": "state", "w": who, "note": note, "u": r["page_url"],
                             **({"g": 1} if guess else {}), **({} if base else {"x": 1})}
        first = [(d["p"]["teacher"]["b"][0], d["p"]["teacher"]["y"], max(d.get("z", 0), 1)) for d in D[a].values() if d.get("p", {}).get("teacher") and d["p"]["teacher"]["b"][0]]
        seen = sum(z for *_, z in first)
        if first and seen * 2 >= schools_in[a]:
            out[a]["st"] = {"v": round(sum(v * z for v, _, z in first) / seen), "y": years([y for _, y, _ in first]), "n": len(first), "by": "districts"}
        print(a, "covers", schools_in[a], "schools:", round(100 * seen / max(schools_in[a], 1)), "% posted", out[a])
    return out


ROLE_WHO = json.loads((ROOT / "scripts/role-sources.json").read_text())   # source, or source/role or source/year -> the same three


def role_code(role):
    return STAFF.get(role) or (role if role in ROLES and role != "teacher" else None)


def about_source(r):
    """Who reports a figure for a role and what it covers. An unknown source stops the build, so none goes unlabelled."""
    for key in (f"{r['source_id']}/{r['role']}", f"{r['source_id']}/{r['school_year']}", r["source_id"]):
        if key in ROLE_WHO:
            who, note, *guess = ROLE_WHO[key]
            break
    else:
        sys.exit(f"No words for source {r['source_id']} in scripts/role-sources.json")
    if "{people}" in note:                   # twice the survey's standard error
        people, error = re.search(r"from ([\d,]+) people", r["basis"]), re.search(r"standard error of the average \$([\d,]+)", r["basis"])
        note = note.format(people=f"{int(people[1].replace(',', '')):,} people", margin=f"${round(2 * int(error[1].replace(',', '')), -2):,}")
    return who, note, bool(guess)


def role_averages():
    """role -> state -> a statewide figure somebody else reports for a job other than teacher. Shown, never ranked."""
    out, file = defaultdict(dict), SRC / "records/incoming/role-state-averages.csv"
    for r in rows(file) if file.exists() else ():
        code, base, middle = role_code(r["role"]), num(r["average_pay"]), num(r["median_pay"])
        v = base or num(r["average_total"]) or middle
        if not code or not v or r["state"] not in STATE_NAMES:
            sys.exit(f"Can't read this statewide figure: {r}")
        who, note, guess = about_source(r)
        out[code][r["state"]] = {"v": round(v), "y": [r["school_year"]], "n": 0, "by": "state", "w": who, "note": note, "u": r["page_url"],
                                 **({"g": 1} if guess else {}), **({"x": 1} if not base and num(r["average_total"]) else {}), **({"m": 1} if v == middle and not base else {})}
    return out


# Single districts whose staff records we hold: where each comes from and what it covers.
# beside: the state already gives averages for the same jobs, and medians can't join that list, so the records show beside them.
LOCAL = json.loads((ROOT / "scripts/local-records.json").read_text())


def local_records(D, detail, detail_kind, agency):
    """Returns place -> district id, and state -> the lists only these records fill."""
    at, only, skipped, unsourced = {}, defaultdict(set), {(a, code) for a in detail for code in detail[a]}, set()
    links = SRC / "records/incoming/il-eis-sources.csv"   # the page, never the file: the files name people
    posts = {r["did"]: r["page_url"] for r in rows(links)} if links.exists() else {}
    for r in rows(AGGREGATES):
        if r["geography"] != "district" or r["place"] not in LOCAL:
            continue
        teacher, whole, a = r["role"] == "teacher", r["subject"] == r["level"] == "All", r["state"]
        code = ("teacher" if r["subject"] == "All" else SUBJECTS.get(r["subject"])) if teacher else role_code(r["role"])
        level, deg, v = "" if r["level"] == "All" else LEVELS.get(r["level"]), DEGREE.get(r["degree"]), num(r["median"])
        fine = r["subject"] != "All" and r["level"] != "All" and (r["degree"] != "All" or r["band"] != "All")
        if not code or level is None or not deg or not v or r["band"] not in BANDS or fine or (level and not teacher):
            continue
        about, p25, p75 = LOCAL[r["place"]], num(r["p25"]), num(r["p75"])
        beside = "beside" in about
        cell = [round(v), int(float(r["n"])), *([round(p25), round(p75)] if p25 and p75 and p25 < p75 else [])]
        url = about.get("url") or posts.get(r["did"])
        if not url:                          # no figure goes on the site without its source
            unsourced.add(r["district"])
            continue
        d = agency(a, r["did"], r["district"], r["county"], r["school_year"])
        at[r["place"]] = d["i"]
        if beside:
            d.setdefault("l", {"y": r["school_year"], "url": url, "note": about["note"]})
        else:
            d["ay"], d["au"], d["an"] = r["school_year"], url, about["note"]
        if whole and code in ROLES:
            (d["l"] if beside else d).setdefault("a", {}).setdefault(code, {}).setdefault(deg, {})[r["band"]] = cell
            if beside and not any(code in x.get("a", {}) for x in D[a].values()):
                only[a].add(code)
            continue
        if beside:
            d["l"].setdefault("j", {}).setdefault(code, {}).setdefault(level, {}).setdefault(deg, {})[r["band"]] = cell
            if (a, code) in skipped:
                continue                     # the state's own averages fill this list
            only[a].add(code + "." if code == "teacher" else code)
        if detail_kind.setdefault((a, code), "median") != "median":
            sys.exit(f"{a} already has averages for {code}")
        detail[a][code].setdefault(d["i"], {}).setdefault(level, {}).setdefault(deg, {})[r["band"]] = cell
    if unsourced:
        print("left out, no source page:", len(unsourced), sorted(unsourced))
    return at, {a: sorted(codes) for a, codes in only.items()}


SAME = {("MD", "Baltimore"): "Baltimore County", ("MD", "SEED School"): "SEED"}   # how the other Maryland file names them


def role_districts(D, detail, detail_kind, agency):
    """District averages for jobs the state's main file leaves out. Returns state -> role -> where they come from."""
    source, file = defaultdict(dict), SRC / "records/incoming/role-district-averages.csv"
    for r in rows(file) if file.exists() else ():
        code, v = role_code(r["role"]), num(r["average_pay"]) or num(r["average_total"])
        if not code or not v:
            sys.exit(f"Can't read this district figure: {r}")
        did = SAME.get((r["state"], r["did"]), r["did"])
        d, n = agency(r["state"], did, did if did != r["did"] else r["district"], r["county"], r["school_year"]), num(r["staff"]) or num(r["fte"])
        cell = {"a": {"All": [round(v), round(n) if n else None]}}
        if code in ROLES:
            d.setdefault("a", {}).setdefault(code, cell)
        else:
            if detail_kind.setdefault((r["state"], code), "average") != "average":
                sys.exit(f"{r['state']} already has medians for {code}")
            detail[r["state"]][code].setdefault(d["i"], {"": cell})
        source[r["state"]][code] = {"y": r["school_year"], "url": r["page_url"], "note": about_source(r)[1]}
    return source


def by_place(district_of, detail, D):
    """One figure per role and place, straight from the aggregates of individual records. Published averages are only named."""
    places, pay = {}, defaultdict(lambda: defaultdict(dict))
    for r in rows(AGGREGATES):
        if r["geography"] != "place" or r["place"] not in RECORDS or r["band"] != "All":
            continue
        teacher = r["role"] == "teacher"
        code = "teacher" if teacher and r["subject"] == "All" else SUBJECTS.get(r["subject"]) if teacher else STAFF.get(r["role"]) or (r["role"] if r["role"] in ROLES else None)
        splits = [f"g:{LEVELS.get(r['level'])}"] * (r["level"] != "All") + [f"d:{DEGREE.get(r['degree'])}"] * (r["degree"] != "All")
        v, p25, p75 = num(r["median"]), num(r["p25"]), num(r["p75"])
        if not code or not v or any(s.endswith("None") for s in splits):
            continue
        id = r["place"]
        name, a = RECORDS[id]
        places[id] = {"id": id, "n": name, "a": a, "y": r["school_year"], "note": r["basis"]}
        if id in district_of:
            places[id]["d"] = district_of[id]
        if "total" in r["pay_kind"]:
            places[id]["x"] = 1
        pay[code][" ".join(splits)][id] = [round(v), int(float(r["n"])), *([round(p25), round(p75)] if p25 and p75 and p25 < p75 else [])]
    have = {code: {places[i]["a"] for i in by.get("", {}) if i not in CITIES} for code, by in pay.items()}
    published = defaultdict(list)
    ranked = set(district_of.values())       # a city with its own row
    for a, ds in sorted(D.items()):
        plain = {code for i, d in ds.items() if i not in ranked for code in d.get("a", {})}
        plain |= {code for code, by in detail.get(a, {}).items() if set(by) - ranked}
        for code in sorted(plain):
            if code != "teacher" and a not in have.get(code, ()):
                published[code].append(a)
    stated = {code: {a: s for a, s in by.items() if a not in have.get(code, ())} for code, by in role_averages().items()}
    return {"places": [places[i] for i in RECORDS if i in places], "pay": pay, "published": published, "stated": stated}


def main():
    places = Places()
    best, (pay, names) = posted(), paid(places)
    D = defaultdict(dict)                    # state -> key -> district
    missed = Counter(); matched = Counter()
    statewide = defaultdict(dict)

    def district(state, did, name, county, own=False):
        i = None if own else places.match(state, did, name, county) or (did if places.leas.get(did, {}).get("state") == state else None)
        if state in ("HI", "DC") and did == state:
            i = i or next((k for k, p in places.leas.items() if p["state"] == state and p["type"] in ("1", "2")), None)
        (matched if i else missed)[state] += 1
        key = i or f"{state}-{did}"
        if key not in D[state]:
            p = places.leas.get(i)
            d = {"i": key, "n": CALLED.get(key) or tidy(name)}
            if p:
                d["c"] = p["county"].replace(" Planning Region", "")
                d["z"] = p["schools"]
                d["t"], d["x"], d["y"] = tidy(p["city"].upper()), round(p["lon"], 4), round(p["lat"], 4)
            elif county:
                d["c"] = tidy(county) + ("" if re.search(r"county|parish|city", county, re.I) else " County")
            D[state][key] = d
        return D[state][key]

    dates = record_dates()
    for k in pay:
        name, county, year = names[k]
        d = district(k[0], k[1], name, county)
        if "a" in d:                         # a second agency landed on the same place: keep both
            d = district(k[0], k[1], name, county, own=True)
        d["a"], d["ay"] = pay[k], year
        if k[0] == "IL":                     # Chicago, whose records the state's file doesn't hold
            d["au"], d["an"] = PAID_URL["IL"], f"Annual salary of full-time positions on {dates['CHI']}."
        if k == ("NY", "NYC"):
            d["au"], d["an"] = "https://data.cityofnewyork.us/d/k397-673e", f"Base salary of staff active on {dates['NYC']}, citywide."

    state_sheets = defaultdict(dict)
    owner = {}                               # state file id -> the district it became
    for k in pay:
        for key in (places.match(k[0], k[1], names[k][0], names[k][1]), f"{k[0]}-{k[1]}"):
            if key in D[k[0]] and (k[0], key) not in owner.values():
                owner[k] = (k[0], key)
                break

    def agency(state, did, name, county, year):
        if (state, did) not in owner:
            owner[state, did] = (state, district(state, did, name, county)["i"])
        d = D[state][owner[state, did][1]]
        d.setdefault("ay", year)
        return d

    detail, detail_kind = assignments(agency, places)
    role_source = role_districts(D, detail, detail_kind, agency)
    local, local_only = local_records(D, detail, detail_kind, agency)
    for r in rows(SRC / "official-2026-12/district-averages.csv"):
        if r["state"] in OWN and r["role"] == "teacher" and r["years_band"] in ("All", "") and (num(r["average_pay"]) or 0) >= PLAUSIBLE[0]:
            if OWN[r["state"]].setdefault("y", r["school_year"]) != r["school_year"]:
                sys.exit(f"{r['state']} publishes more than one year at once")
            agency(r["state"], r["did"], r["district"], r["county"], r["school_year"]).setdefault("o", {})["teacher"] = round(num(r["average_pay"]))
    for a, own in OWN.items():
        for code in own["only"]:
            for i, levels in detail[a][code].items():
                D[a][i].setdefault("o", {})[code] = levels[""]["a"]["All"][0]

    chosen = {}
    for (state, did, name, role, year, origin), (rec, size, county, lanes) in best.items():
        if did in STATEWIDE and did == state:
            statewide[state][role] = {**rec, "n": STATEWIDE[state]}
            state_sheets[state][role] = whole(rec, lanes)
            continue
        d = district(state, did, name, county)
        if state in TOTAL:                   # the federal names are long and cut short
            d["n"] = CALLED.get(d["i"]) or tidy(name)
        # Newest year first, then the fuller schedule.
        rank = (year, "l" not in rec.get("f", ""), sum(x is not None for x in rec["b"]), "m" in rec, size)
        slot = (state, d["i"], role)
        if slot not in chosen or rank > chosen[slot][0]:
            chosen[slot] = (rank, rec, lanes)
    full = defaultdict(lambda: defaultdict(dict))        # state -> district id -> its whole page
    for (state, key, role), (_, rec, lanes) in sorted(chosen.items(), key=lambda x: x[0][2] != "teacher"):
        page = full[state][key].setdefault("s", {})
        sheet = whole(rec, lanes)
        page[role] = "teacher" if sheet == page.get("teacher") else sheet
    for state, did, name, adds in stipends():
        i = places.match(state, did, name)
        if i in full[state]:
            full[state][i]["x"] = adds
    for state, codes in detail.items():
        for code, by in codes.items():
            for i, levels in by.items():
                if "l" in D[state][i] and (code in local_only[state] or code == "teacher"):
                    continue                 # its page shows these with the records they come from
                for level, degrees in levels.items():
                    cell = degrees.get("a", {}).get("All")
                    if cell and (not level or code == "teacher") and code not in OWN.get(state, {}).get("only", ()):
                        full[state][i].setdefault("j", {})[f"{code}.{level}" if level else code] = cell[:2]
    for state in local_only:
        for i, d in D[state].items():
            for code, levels in d.get("l", {}).pop("j", {}).items():
                for level, degrees in levels.items():
                    cell = degrees.get("a", {}).get("All")
                    if cell and (not level or code == "teacher"):
                        full[state][i].setdefault("k", {})[f"{code}.{level}" if level else code] = cell[:2]
    for (state, key, role), (_, rec, _) in chosen.items():
        D[state][key].setdefault("p", {})[role] = rec

    # Oklahoma lists the districts that simply use the state minimum.
    if "teacher" in statewide["OK"]:
        for r in rows(SRC / "official-2026-12/ok-districts-on-state-minimum.csv"):
            d = district("OK", r["did"], r["district"], "")
            if "teacher" not in d.get("p", {}):
                d.setdefault("p", {})["teacher"] = {k: v for k, v in statewide["OK"]["teacher"].items() if k != "n"}

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "d").mkdir(exist_ok=True)
    averages = own_averages(D)
    index, summary, counties = [], [], Counter()
    chicago = next((d["i"] for d in D["IL"].values() if d["n"].startswith("Chicago Public Schools")), None)
    roles = by_place({"NYC": NYC, "CHI": chicago, "DCPS": next(iter(D["DC"])), **{i: k for i, k in local.items() if i in RECORDS}}, detail, D)
    _, towns = schools(places, D)
    dump = lambda p, o: p.write_text(json.dumps(o, separators=(",", ":"), ensure_ascii=False))
    for a, name in STATE_NAMES.items():
        ds = sorted(D[a].values(), key=lambda d: d["n"])
        np, na = sum("p" in d for d in ds), sum("a" in d for d in ds)
        meta = {"a": a, "kind": PAID_KIND.get(a, "average"), "paidNote": PAID_NOTE.get(a, "").replace("{date}", dates.get({"IL": "CHI"}.get(a, a), "")) + dates.get((a, "first"), ""), "paidUrl": "" if a == "IL" else PAID_URL.get(a, ""), "postedNote": POSTED_NOTE.get(a, "")}
        if a in OWN:
            meta["own"] = OWN[a]
        if a in TOTAL:
            meta["est"] = 1
        if averages[a].get("avg", {}).get("by") == "state":
            meta["avg"] = averages[a]["avg"]
        said = {code: by[a] for code, by in sorted(roles["stated"].items()) if a in by}
        if said:
            meta["roles"] = said
        if a in local_only:
            meta["local"] = local_only[a]
        if a in role_source:
            meta["from"] = role_source[a]
        (OUT / "f").mkdir(exist_ok=True)
        if state_sheets[a]:                  # for districts that simply use the state's
            full[a]["*"] = {"s": state_sheets[a]}
        dump(OUT / "f" / f"{a}.json", full[a])
        if detail[a]:
            meta["detail"] = {}
            (OUT / "r").mkdir(exist_ok=True)
            for code, by in sorted(detail[a].items()):
                meta["detail"][code] = detail_kind[a, code]
                dump(OUT / "r" / f"{a}-{code}.json", by)
        if a in STATE_BANDS:
            meta["bands"] = STATE_BANDS[a]
        if statewide[a]:
            meta["statewide"] = statewide[a]
        dump(OUT / "d" / f"{a}.json", {**meta, "towns": [[t, x, y] for t, x, y, _ in towns[a]], "districts": ds})
        summary.append({"n": name, "a": a, **averages[a], "posted": np, "paid": na, "total": len(ds)})
        index += [[d["n"], a, d["i"], d.get("t", ""), d.get("x"), d.get("y"), d.get("z", 0)] for d in ds]
    dump(OUT / "states.json", summary)
    dump(OUT / "places.json", roles)
    for a, ds in D.items():
        for d in ds.values():
            if d.get("c"):
                counties[d["c"], a] += d.get("z", 0) + 1
    # Everything the place search can find, most schools first among equals.
    dump(OUT / "index.json", {"districts": index, "counties": [[c, a, n] for (c, a), n in sorted(counties.items())], "towns": [[t, a, n] for a in towns for t, _, _, n in towns[a]]})
    size = sum(p.stat().st_size for p in OUT.rglob("*.json"))
    print("districts", len(index), "posted", sum(s["posted"] for s in summary), "paid", sum(s["paid"] for s in summary), "MB", round(size / 1e6, 1))
    print("located", sum("x" in d for s in D.values() for d in s.values()))
    print("not located by state", {k: (v, matched[k]) for k, v in missed.most_common()})


def schools(places, D):
    """Schools of the districts we have, for the School filter, and towns that have schools but no district office."""
    files = sorted(p for p in (SRC / "nces").rglob("*") if re.search(r"geocode.*sch", p.name, re.I) and p.suffix.lower() in (".csv", ".txt"))
    (OUT / "s").mkdir(exist_ok=True)
    by, spots = defaultdict(list), defaultdict(list)
    pay, near = {}, {i: d["a"]["teacher"]["a"]["All"][0] for a in TOTAL for i, d in D[a].items() if d.get("a", {}).get("teacher")}
    for r in rows(SCHOOL_PAY):
        v = float(r["average_total"])
        # A school far from its own district has salaries and staff counts that don't belong together.
        if r["leaid"] in near and PLAUSIBLE[0] <= v <= PLAUSIBLE[1] and 0.65 <= v / near[r["leaid"]] <= 1.5:
            pay[r["ncessch"]] = [round(v), round(float(r["fte"]))]
    have = {i for s in D.values() for i in s}
    if files:
        sep = "|" if "|" in files[-1].open(errors="replace").readline() else ","
        with files[-1].open(encoding="utf-8-sig", errors="replace", newline="") as f:
            for r in csv.DictReader(f, delimiter=sep):
                r = {k.upper(): v for k, v in r.items() if k}
                lea = r["LEAID"].zfill(7)
                lea = places.part_of.get(lea, lea)
                if lea in have:
                    by[r["STATE"]].append([tidy(r["NAME"]), lea, *pay.get(r["NCESSCH"].zfill(12), [])])
                if num(r["LAT"]) and num(r["LON"]):
                    spots[r["STATE"], tidy(r["CITY"].upper())].append((num(r["LON"]), num(r["LAT"])))
    for a in STATE_NAMES:
        (OUT / "s" / f"{a}.json").write_text(json.dumps(sorted(by[a]), separators=(",", ":"), ensure_ascii=False))
    offices = {(a, d.get("t", "").lower()) for a, ds in D.items() for d in ds.values()}
    towns = defaultdict(list)
    for (a, town), at in sorted(spots.items()):
        if a in STATE_NAMES and D[a] and len(at) >= 3 and (a, town.lower()) not in offices:
            mid = lambda v: sorted(v)[len(v) // 2]    # the middle school, so one bad point can't move a town
            towns[a].append((town, round(mid([x for x, _ in at]), 3), round(mid([y for _, y in at]), 3), len(at)))
    return by, towns


if __name__ == "__main__":
    main()
