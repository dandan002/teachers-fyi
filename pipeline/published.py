"""Rewrites the shared files in official-2026-12/ and coverage.csv for a place that has just been updated."""
import pandas as pd

from .common import DATA, NR, num
from .records import band

OFFICIAL = DATA / "official-2026-12"
CORE = ["teacher", "counselor", "librarian", "nurse"]
IN_OFFICIAL = {"PA", "WA", "OK", "ND", "GA", "NYC", "CHI"}      # New Jersey's and Wisconsin's rows there are the states' own averages, shown beside ours
BASE = ["state", "school_year", "did", "district", "county", "role"]


def read(name):
    return pd.read_csv(OFFICIAL / name, dtype=str, keep_default_na=False)


def cube(d, dims):
    """District figures split by `dims`, then again by degree and by years taught, alone and together."""
    out = []
    for by_degree in (0, 1):
        for by_band in (0, 1):
            x = d.assign(degree=d.degree if by_degree else "All", band=d.band if by_band else "All")
            x = x[(x.degree != NR) & (x.band != NR)]
            if len(x):
                keys = BASE + ["basis"] + dims + ["degree", "band"]
                x = x.assign(county=x.county.fillna(""))
                g = x.groupby(keys)
                q = g.pay.quantile([.25, .5, .75]).unstack()
                out.append(pd.DataFrame({"n": g.size(), "p25": q[.25], "median": q[.5], "mean": g.pay.mean(), "p75": q[.75], "median_total": g.total_pay.median()}).reset_index())
    return pd.concat(out) if out else pd.DataFrame()


def tables(d):
    whole = lambda f, **k: f.assign(**k) if len(f) else f
    lv, su = d[(d.level != NR)], d[(d.role == "teacher") & (d.subject != NR)]
    both = su[su.level != NR]
    pair = cube(both, ["level", "subject"])
    here = d.assign(years_in_district=band(d.years_in_district.where(d.years_in_district <= 60)))
    here = here[here.years_in_district.notna() & (here.years_in_district != "nan")]
    tenure = cube(here, ["years_in_district"])
    return {
        "actual-pay.csv": cube(d[d.role.isin(CORE)], []),
        "actual-pay-by-assignment.csv": pd.concat([
            whole(cube(d[~d.role.isin(CORE)], []), level="All", subject="All"),
            whole(cube(lv, ["level"]), subject="All"),
            whole(cube(su, ["subject"]), level="All"),
            pair[(pair.degree == "All") & (pair.band == "All")] if len(pair) else pair]),
        "actual-pay-by-grade.csv": cube(d[(d.role == "teacher") & d.grade.notna()], ["grade"]),
        "actual-pay-by-years-in-district.csv": tenure[tenure.band == "All"] if len(tenure) else tenure,
    }


def tidy(frame, columns):
    """Whole numbers and blanks, in the file's own columns."""
    frame = frame.copy()
    for c in ("n", "p25", "median", "mean", "p75", "median_total", "average_pay"):
        if c in frame:
            frame[c] = num(frame[c]).round().astype("Int64")
    for c in columns:
        if c not in frame:
            frame[c] = ""
    return frame[list(columns)].astype(object).where(lambda x: x.notna(), "").astype(str)


def swap(was, gone, new):
    """`new` goes exactly where the rows it replaces were. The site's build lets the first of two agencies win a spot, so order matters."""
    at = int(gone.to_numpy().argmax()) if gone.any() else len(was)
    key = [c for c in ("geography", "state", "did", "school_id", "role", "level", "subject", "grade", "years_in_district", "degree", "band", "years", "years_band", "basis") if c in new]
    rest = ~gone
    return pd.concat([was[:at], new.sort_values(key, kind="stable"), was[at:][rest[at:]]], ignore_index=True)


def own(source, fresh, have):
    """A state's own published figures: the old year's rows go, the new year's come in."""
    for name, rows in fresh.items():
        was = have.get(OFFICIAL / name, None)
        was = read(name) if was is None else was
        gone = (was.state == source.STATE) & (was.did != "NYC") & was.role.isin(set(rows.role))
        have[OFFICIAL / name] = swap(was, gone, tidy(rows, was.columns))
    return have


def official(records, names, out):
    """Add to `out` {file: its new content}, with only the updated places' rows replaced."""
    d = records[records.place.isin(names) & records.place.isin(IN_OFFICIAL)]
    if not len(d):
        return out
    fresh = [tables(g) for _, g in d.groupby("place")]
    for name in fresh[0]:
        was = out.get(OFFICIAL / name, None)
        was = read(name) if was is None else was
        new = pd.concat([f[name] for f in fresh])
        if "median_total" in new:               # where pay is already the total there is nothing to add
            new.loc[new.basis.str.startswith("total"), "median_total"] = None
        if name == "actual-pay-by-assignment.csv":
            new.loc[new.state == "OK", "basis"] += "; level is the type of school"
        new = tidy(new, was.columns)
        assert not new.duplicated([c for c in new if c not in ("n", "p25", "median", "mean", "p75", "median_total", "fte", "mean_total", "district", "county", "basis")]).any(), name
        for state, dids in d.groupby("state").did.agg(set).items():
            gone = was.state == state
            if state in ("NY", "IL"):           # one city's rows among the state's
                gone &= was.did.isin(dids)
            was = swap(was, gone, new[new.state == state])
        out[OFFICIAL / name] = was
    return out


def coverage(cover, place, d):
    t = d[d.role == "teacher"]
    share = lambda c: str(round(100 * float((~t[c].fillna("").isin(["", NR])).mean())))
    row = dict(school_year=t.school_year.iloc[0], people=str(len(d)), teachers=str(len(t)), districts=str(t.did.nunique()), basis=t.basis.iloc[0],
               pct_teachers_with_subject=share("subject"), pct_teachers_with_level=share("level"), pct_teachers_with_degree=share("degree"),
               pct_teachers_with_experience=share("band"), pct_teachers_with_school=share("school"))
    at = cover.place == place
    assert at.sum() == 1, f"{place} is not in coverage.csv; a brand-new place needs its page added by hand"
    for k, v in row.items():
        cover.loc[at, k] = v
    return cover
