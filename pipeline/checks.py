"""Decides whether a newly loaded place may replace the one in use.

A failed check never publishes. It means the layout moved, the file is partial, or something real needs a person to look.
"""
import random

import pandas as pd

from .common import NR, end_year
from .records import COLUMNS, ROLES


def teachers(d):
    return d[d.role == "teacher"]


def compare(old, new):
    """[(name, passed, what was seen)]. `old` is the place's records in use, `new` the ones just loaded."""
    out = []
    say = lambda name, good, seen: out.append((name, bool(good), seen))
    a, b = teachers(old), teachers(new)
    ya, yb = end_year(old.school_year.iloc[0]), end_year(new.school_year.iloc[0])
    gap = yb - ya
    say("columns", list(new.columns)[:len(COLUMNS)] == COLUMNS, "only the shared columns, no names or staff ids")
    say("year", gap >= 0, f"{old.school_year.iloc[0]} to {new.school_year.iloc[0]}")
    change = len(b) / len(a) - 1
    say("teachers", abs(change) <= .12, f"{len(a):,} to {len(b):,} ({change:+.1%})")
    kept = len(set(a.did) & set(b.did)) / a.did.nunique()
    say("districts", kept >= .95, f"{a.did.nunique()} to {b.did.nunique()}, {kept:.0%} of the old ones still there")
    m = b.pay.median() / a.pay.median() - 1
    say("median", -.02 <= m <= .06 + .05 * max(gap, 0), f"${a.pay.median():,.0f} to ${b.pay.median():,.0f} ({m:+.1%})")
    odd = [r for r in ROLES if (n := (old.role == r).sum()) >= 50 and not .6 <= (new.role == r).sum() / n <= 1.5]
    say("jobs", not odd and set(new.role) <= ROLES, "each job's headcount is in line" if not odd else "headcount jumped for " + ", ".join(sorted(odd)))
    lost = []
    for c in ("subject", "level", "degree", "band", "school"):
        known = lambda d: float((d[c].notna() & (d[c] != NR)).mean())
        if known(b) < known(a) - .05:
            lost.append(f"{c} {known(a):.0%} to {known(b):.0%}")
    say("detail", not lost, "subject, grades, degree, experience and school are as complete as before" if not lost else "less complete: " + ", ".join(lost))
    for c in ("subject", "degree", "level"):
        sa, sb = a[c].value_counts(normalize=True), b[c].value_counts(normalize=True)
        gone = [k for k in sa.index if sa[k] >= .01 and not .6 <= sb.get(k, 0) / sa[k] <= 1.67]
        say(f"{c} mix", not gone, "steady" if not gone else "share moved a lot for " + ", ".join(gone))
    g = pd.DataFrame(dict(a=a.groupby("did").pay.agg(lambda s: s.median() if len(s) >= 10 else None), b=b.groupby("did").pay.median())).dropna()
    r = g.b / g.a - 1
    wild = r[(r > .15 + .05 * max(gap, 0)) | (r < -.1)]
    say("district medians", len(wild) <= max(3, .03 * len(g)), f"{len(wild)} of {len(g)} districts moved more than expected" + (": " + ", ".join(f"{i} {x:+.0%}" for i, x in wild.head(8).items()) if len(wild) else ""))
    if b.total_pay.notna().mean() > .5 and new.pay_kind.iloc[0] == "base":
        t = (b.pay / b.total_pay).groupby(b.did).median()
        say("base under total", not (t > 1.3).any(), "base pay is not above total pay in any district" if not (t > 1.3).any() else "base above total in " + ", ".join(t[t > 1.3].index[:8]))
    return out


def middle(x, p):
    x = sorted(x)
    i = p * (len(x) - 1)
    a = int(i)
    return x[a] + (x[min(a + 1, len(x) - 1)] - x[a]) * (i - a)


def recount(d, r, each=20, seed=11):
    """Work out random figures again from the records in plain Python. Returns how many were checked and how many were wrong."""
    rng = random.Random(seed)
    R = d.to_dict("records")
    n = bad = 0
    for geo in ("place", "district", "school"):
        pool = r[r.geography == geo].to_dict("records")
        for a in rng.sample(pool, min(each, len(pool))):
            x = [q["pay"] for q in R if q["role"] == a["role"] and all(a[k] in ("All", q[k]) for k in ("subject", "level", "degree", "band"))
                 and (geo == "place" or q["did"] == a["did"]) and (geo != "school" or q["school_id"] == a["school_id"])]
            n += 1
            want = dict(p25=middle(x, .25), median=middle(x, .5), p75=middle(x, .75), mean=sum(x) / len(x)) if x else {}
            if len(x) != int(a["n"]) or any(abs(float(a[k]) - v) > .51 for k, v in want.items()):
                bad += 1
    return n, bad


def compare_own(source, fresh, read):
    """The same idea for a state's own medians, against the rows in use."""
    out = []
    for name, new in fresh.items():
        was = read(name)
        was = was[(was.state == source.STATE) & (was.did != "NYC") & was.role.isin(set(new.role))]
        pay = "average_pay" if "average_pay" in new else "median"
        flat = [c for c in ("did", "role", "level", "subject", "degree", "band", "years", "years_band") if c in new and c in was]
        a, b = (pd.to_numeric(d.assign(**{c: d[c].astype(str) for c in flat}).set_index(flat)[pay]) for d in (was, new))
        both = pd.DataFrame(dict(a=a, b=b)).dropna()
        gap = max(end_year(new.school_year.iloc[0]) - end_year(was.school_year.iloc[0]), 0)
        kept = len(set(was.did) & set(new.did)) / was.did.nunique()
        out.append((f"{name}: districts", kept >= .95 and gap >= 0, f"{was.did.nunique()} to {new.did.nunique()}, {kept:.0%} of the old ones still there"))
        r = both.b / both.a - 1
        m = r.median()
        wild = ((r - m).abs() > .3).mean()
        out.append((f"{name}: figures", bool(len(r) and -.02 <= m <= .06 + .05 * gap and wild <= .06), f"typical change {m:+.1%} over {len(r):,} figures, {wild:.1%} far from it"))
    return out
