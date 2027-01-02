"""From a loader's rows to the shared record format, and from records to every figure.

Records can identify people. They live only in PAY_DATA/records and never in this repository.
"""
import re

import numpy as np
import pandas as pd

from .common import DATA, NR, num

COLUMNS = ["place", "state", "school_year", "did", "district", "county", "school_id", "school", "role", "title", "level", "grade", "subject", "degree", "band",
           "years", "years_in_district", "pay", "total_pay", "pay_kind", "basis", "source_id"]
NUMBERS = ("years", "years_in_district", "pay", "total_pay")
PERSONAL = re.compile(r"name|staff_?\s?id|employee|birth|gender|sex|race|ethnic|email|phone|^cert$|licen[cs]e|public id", re.I)
ROLES = {"teacher", "counselor", "librarian", "nurse", "psychologist", "social worker", "speech pathologist", "occupational therapist", "physical therapist",
         "instructional coach", "reading specialist", "ESL specialist", "principal", "assistant principal"}


def band(years):
    return pd.cut(years, [-1, .999, 5.999, 10.999, 20.999, 30.999, 99], labels=["0", "1-5", "6-10", "11-20", "21-30", "31+"]).astype(str)


def shape(d, place, year, basis):
    """One row per person per job, in the shared columns and nothing else."""
    d = d.rename(columns={"here": "years_in_district", "total": "total_pay"}).assign(
        place=place.PLACE, state=place.STATE, school_year=year, basis=basis, pay_kind=place.KIND, source_id=place.SOURCE)
    if place.KIND == "total":
        d["total_pay"] = d.pay
    for x in COLUMNS:
        if x not in d:
            d[x] = None
    d["years"] = num(d.years, errors="coerce").where(lambda s: s <= 60)
    d["band"] = band(d.years)
    for x in ("level", "subject", "degree", "band"):
        d[x] = d[x].astype(object).where(d[x].notna() & ~d[x].isin(["nan", "All"]), NR)
    d.loc[d.role != "teacher", "subject"] = NR
    for x in COLUMNS:
        d[x] = num(d[x], errors="coerce") if x in NUMBERS else d[x].map(lambda v: None if v is None or v != v else str(v))
    for x in ("district", "county"):         # one name per district: its most common one, never a blank
        seen = d[d[x].notna() & (d[x] != "")].groupby("did")[x].agg(lambda s: s.mode().iloc[0])
        odd = d.groupby("did")[x].nunique(dropna=False)
        fix = d.did.isin(odd[odd > 1].index)
        d.loc[fix, x] = d.did[fix].map(seen)
    assert d.pay.notna().all() and d.did.notna().all(), "a record without pay or district"
    assert not [c for c in COLUMNS if PERSONAL.search(c)]
    return d[COLUMNS].reset_index(drop=True)


NAMED = {"HCPSS": "2400420", "MNPS": "4703180", "WAUKEGAN": "1741250"}      # one district each; school ids come from its school names


def schools(d):
    """Add federal school ids: by state school id, or by name for Chicago."""
    f = sorted((DATA / "nces").glob("ccd_sch_029*.csv"))[-1]
    c = pd.read_csv(f, encoding="latin1", dtype=str, usecols=["ST", "SCH_NAME", "ST_LEAID", "LEAID", "ST_SCHID", "NCESSCH", "LEVEL"])
    place = d.place.iloc[0]
    c = c[c.ST == d.state.iloc[0]]
    if place == "CHI":
        return chicago(d, c)
    if place not in ("PA", "WA", "OK", "WI", "NJ", "MN", "DCPS", *NAMED):
        d["ncessch"] = None
        return d
    if place in ("MN", "DCPS", *NAMED):           # the school id alone is enough
        c = c.assign(k=c.ST_SCHID.str.split("-").str[-1])
        c = c[c.LEAID == NAMED.get(place, "1100030")] if place != "MN" else c
        d["ncessch"] = d.school_id.map(c.drop_duplicates("k").set_index("k").NCESSCH)
        return d
    key = d.did + "-" + d.school_id.fillna("").str.strip()
    c = c.assign(k=c.ST_LEAID.str[5 if place == "NJ" else 3:] + "-" + c.ST_SCHID.str.split("-").str[-1]).drop_duplicates("k").set_index("k")
    d["ncessch"] = key.map(c.NCESSCH)
    d["school"] = d.school.where(d.school.notna(), key.map(c.SCH_NAME))
    return d


def chicago(d, c):
    import collections
    W = set("school elementary high hs es academy chicago of the and charter community magnet ele elem college prep preparatory career military classical fine performing arts science math technology".split())
    f = lambda s, w={"school", "of", "the", "and"}: frozenset(re.sub(r"[^a-z0-9 ]", " ", str(s).lower().replace("'", "").replace(".", "")).split()) - w
    c = c[(c.LEAID == "1709930") & ~c.SCH_NAME.str.contains("Chtr|Charter", case=False)]
    known = [(f(x.SCH_NAME), f(x.SCH_NAME, W), x.NCESSCH, x.LEVEL) for x in c.itertuples()]
    found = {}
    for n in d.school.dropna().unique():
        a, k = f(n), f(n, W)
        h = [x for x in known if x[0] == a] or [x for x in known if a <= x[0] and k] or [x for x in known if k and k == x[1]]
        if len(h) != 1:         # "Albert G Lane Tech High School" and "Lane Technical High School"
            lv = "High" if a & {"high", "hs"} or "High" in n else "Elementary" if a & {"elementary", "es"} else None
            h = [x for x in known if x[1] and x[1] <= a and (lv is None or x[3] == lv)]
        if len(h) == 1:
            found[n] = h[0]
    times = collections.Counter(v[2] for v in found.values())
    found = {n: v for n, v in found.items() if times[v[2]] == 1}       # two departments for one school means a wrong match
    d["ncessch"] = d.school.map(lambda n: found[n][2] if n in found else None)
    lv = d.school.map(lambda n: found[n][3] if n in found else None)
    d["level"] = np.where((d.level == NR) & lv.isin(["Elementary", "Middle", "High"]), lv, d.level)
    return d


AXES = ["level", "degree", "band"]
GEO = {"place": [], "district": ["did"], "school": ["did", "school_id"]}
KEY = ["geography", "place", "did", "school_id", "role", "subject", "level", "degree", "band"]
OUT = ["geography", "state", "place", "school_year", "did", "district", "county", "school_id", "school", "ncessch", "role", "subject", "level", "degree", "band", "n", "districts",
       "p25", "median", "mean", "p75", "median_total", "pay_kind", "basis", "source_id"]


def stats(d, by):
    g = d.groupby(by, dropna=False, observed=True)
    q = g.pay.quantile([.25, .5, .75]).unstack()
    return pd.DataFrame(dict(n=g.size(), districts=g.did.nunique(), p25=q[.25], median=q[.5], mean=g.pay.mean(), p75=q[.75], median_total=g.total_pay.median())).reset_index()


def aggregates(d):
    """Every figure for one place, straight from its records. 'All' is not split; 'Not reported' is what the record doesn't say."""
    assert d.place.nunique() == 1
    teacher = d.role == "teacher"
    can = {k: bool((d[teacher][k] != NR).any()) for k in AXES + ["subject"]}
    out = []
    for geo, g in GEO.items():
        base = d if geo != "school" else d[d.school_id.notna()]
        for subject in (0, 1):
            if subject and not can["subject"]:
                continue
            x = base[base.role == "teacher"] if subject else base
            combos = [()] + [(k,) for k in AXES]
            if geo != "school":
                combos += [("level", "degree"), ("level", "band"), ("degree", "band")]
            if geo == "place":
                combos += [("level", "degree", "band")]
            if geo == "school" and subject:
                combos = [()]
            for c in combos:
                if len(x) and all(can[k] for k in c):
                    r = stats(x, ["place", "role"] + g + (["subject"] if subject else []) + list(c)).assign(geography=geo)
                    for k in AXES + ["subject"]:
                        if k not in r:
                            r[k] = "All"
                    out.append(r)
    r = pd.concat(out, ignore_index=True)
    r = r.merge(d.drop_duplicates("did")[["did", "district", "county"]], on="did", how="left")
    named = d[d.school_id.notna()].drop_duplicates(["did", "school_id"])[["did", "school_id", "school", "ncessch"]]
    if "school_id" in r:
        r = r.merge(named, on=["did", "school_id"], how="left")
    r = r.merge(d.drop_duplicates("place")[["place", "state", "school_year", "pay_kind", "basis", "source_id"]], on="place")
    r["districts"] = r.districts.where(r.geography == "place")
    for c in OUT:
        if c not in r:
            r[c] = None
    for c in ("p25", "median", "mean", "p75", "median_total", "districts"):
        r[c] = num(r[c]).round().astype("Int64")
    assert not r.duplicated(KEY).any()
    return r[OUT].sort_values(KEY)


def text(frame):
    """As it reads from the csv file: blank for nothing."""
    return frame.astype(object).where(frame.notna(), "").astype(str)
