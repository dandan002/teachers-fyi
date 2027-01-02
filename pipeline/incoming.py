"""Places loaded by hand: a prepared file in PAY_DATA/records/incoming, already in the shared columns, with no names or staff ids.

    python3 -m pipeline.incoming MN DCPS          check and work out every figure, write nothing
    python3 -m pipeline.incoming MN DCPS --write  also add or replace them in PAY_DATA
"""
import re
import sys
from types import SimpleNamespace

import pandas as pd

from . import checks, published
from .common import DATA
from .records import PERSONAL, aggregates, schools, shape, text
from .run import RECORDS, swap

SAFE = {"district", "school"}
BLANK = ["school_id", "school", "level", "grade", "subject", "degree", "county"]


def dcps(d):
    """School names are cut at about 10 letters and the ids are shared by several schools, so keep a school only where one federal name fits."""
    c = pd.read_csv(sorted((DATA / "nces").glob("ccd_sch_029*.csv"))[-1], encoding="latin1", dtype=str, usecols=["LEAID", "SCH_NAME", "ST_SCHID"])
    c = c[c.LEAID == "1100030"]
    plain = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    known = [(plain(n), n, i.split("-")[-1]) for n, i in zip(c.SCH_NAME, c.ST_SCHID)]
    fits = {n: [k for k in known if k[0].startswith(plain(n))] for n in d.school.dropna().unique()}
    one = {n: k[0] for n, k in fits.items() if len(k) == 1}
    twice = pd.Series([k[2] for k in one.values()]).value_counts()
    one = {n: k for n, k in one.items() if twice[k[2]] == 1}
    print("DCPS schools named in full:", len(one), "of", len(fits))
    return d.assign(did="DC", school_id=d.school.map(lambda n: one[n][2] if n in one else None), school=d.school.map(lambda n: one[n][1] if n in one else None))


def within(leaid, did=None):
    """These files name the school but give no id: keep the name, and add the federal id where exactly one school in the district has that name."""
    short = {"es": "elementary", "ms": "middle", "hs": "high", "elem": "elementary", "sch": "", "school": "", "ctr": "center"}
    plain = lambda s: frozenset(w for w in (short.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", re.sub(r"[-/]", " ", s.lower())).split()) if w)

    def change(d):
        c = pd.read_csv(sorted((DATA / "nces").glob("ccd_sch_029*.csv"))[-1], encoding="latin1", dtype=str, usecols=["LEAID", "SCH_NAME", "ST_SCHID"])
        c = c[c.LEAID == leaid]
        names = c.SCH_NAME.map(plain)
        found = {n: c[names == plain(n)].ST_SCHID.str.split("-").str[-1].tolist() for n in d.school.dropna().unique()}
        one = {n: v[0] for n, v in found.items() if len(v) == 1}
        ids = pd.Series(one).value_counts()
        one = {n: v for n, v in one.items() if ids[v] == 1}
        print(leaid, "schools matched:", len(one), "of", len(found))
        d = d.assign(school_id=d.school.map(one))
        return d.assign(did=did) if did else d
    return change


PEORIA = "48-072-1500-25"      # its own report layout, with its own pay cutoff, so it is kept as its own place


def only(year):
    return lambda d: d[(d.school_year == year) & (d.did != PEORIA)]


def one(source, did):
    return lambda d: d[d.source_id == source].assign(did=did)


FILES = {s: "wy-sd-salary-notices" for s in ("wy-sublette1-notice-2026", "wy-weston1-notice-2026", "sd-clark-notice-2026")}      # sources that share one file
PLACES = {      # code: state, source (also the file name, unless it is in FILES), kind, change, covers
    "MN": ("MN", "mn-pelsb-star-2025-26", "base", None, "Whole state"),
    "DCPS": ("DC", "dc-council-ga0-fy26", "base", dcps, "DC Public Schools only, no charters"),
    "HCPSS": ("MD", "md-hcpss-staff", "base", within("2400420"), "Howard County only"),
    "MNPS": ("TN", "tn-nashville-earnings", "base", within("4703180", "00190"), "Nashville only, regular pay received"),
    "SPFMA": ("MA", "ma-springfield-payroll", "base", None, "Springfield only"),
    "WORC": ("MA", "ma-worcester-earnings", "base", None, "Worcester only, regular pay received"),
    "WAUKEGAN": ("IL", "il-waukegan60-2026", "base", within("1741250"), "Waukegan only"),
    "ILPOST": ("IL", "il-eis-district-posts", "base", only("2025-26"), "64 districts that post their state salary report, not a sample of the state"),
    "ILPOST25": ("IL", "il-eis-district-posts", "base", only("2024-25"), "8 districts whose newest posted report is from 2024-25, not a sample of the state"),
    "PEORIA": ("IL", "il-eis-district-posts", "base", lambda d: d[d.did == PEORIA], "Peoria only, full-time staff paid $45,000 or more"),
    "WYSUB1": ("WY", "wy-sublette1-notice-2026", "base", one("wy-sublette1-notice-2026", "1801000"), "Sublette County SD 1 only, not a sample of the state"),
    "WYWES1": ("WY", "wy-weston1-notice-2026", "base", one("wy-weston1-notice-2026", "2301000"), "Weston County SD 1 only, not a sample of the state"),
    "SDCLARK": ("SD", "sd-clark-notice-2026", "base", one("sd-clark-notice-2026", "12-2"), "Clark SD 12-2 only, not a sample of the state"),
}


def load(code):
    state, source, kind, change, _ = PLACES[code]
    d = pd.read_parquet(RECORDS / "incoming" / f"{FILES.get(source, source)}.parquet")
    assert not [c for c in d.columns if PERSONAL.search(c) and c not in SAFE]
    d = d.assign(**{c: d[c].where(d[c].notna() & (d[c] != ""), None) for c in BLANK})
    assert d.pay.between(20000, 500000).all()
    if change:
        d = change(d)
    assert d.school_year.nunique() == 1 and d.basis.nunique() == 1 and d.did.ne("").all()
    year, basis = d.school_year.iloc[0], d.basis.iloc[0]
    d = schools(shape(d, SimpleNamespace(PLACE=code, STATE=state, SOURCE=source, KIND=kind), year, basis))
    r = aggregates(d)
    n, bad = checks.recount(d, r)
    print(code, len(d), "records", len(r), "figures;", n - bad, "of", n, "random figures match")
    assert not bad
    return d, r


def add(done, extra=()):
    """`extra`: {path: writer} to swap in at the same time. Rows of a place already there are replaced where they are; a new place goes at the end."""
    old = pd.read_parquet(RECORDS / "teacher-records.parquet")
    records = pd.concat([old[~old.place.isin(done)], *[d for d, _ in done.values()]], ignore_index=True)
    was = pd.read_csv(RECORDS / "pay-aggregates.csv.gz", dtype=str, keep_default_na=False)
    cover = pd.read_csv(RECORDS / "coverage.csv", dtype=str, keep_default_na=False)
    for code, (d, r) in done.items():
        was = published.swap(was, was.place == code, text(r)[list(was.columns)])
        if not (cover.place == code).any():
            cover = pd.concat([cover, pd.DataFrame([{c: "" for c in cover.columns} | dict(state=PLACES[code][0], place=code)])], ignore_index=True)
        at = cover.place == code
        if code in PLACES:
            cover.loc[at, ["covers", "records", "source_id", "next_step"]] = [PLACES[code][4], "loaded", PLACES[code][1], ""]
        cover = published.coverage(cover, code, d)
    return swap({**dict(extra),
        RECORDS / "teacher-records.parquet": lambda t: records.to_parquet(t, index=False),
        RECORDS / "pay-aggregates.csv.gz": lambda t: was.to_csv(t, index=False, compression={"method": "gzip", "mtime": 0}),
        RECORDS / "coverage.csv": lambda t: cover.to_csv(t, index=False)})


if __name__ == "__main__":
    codes = [a for a in sys.argv[1:] if a in PLACES]
    assert codes, "name a place: " + ", ".join(PLACES)
    got = {c: load(c) for c in codes}
    if "--write" in sys.argv:
        print("previous version kept in", add(got))
