"""Keeps the pay data current.

    python3 -m pipeline.run check            what is new at each place we load from records
    python3 -m pipeline.run update           load what is new, check it, publish what passes
    python3 -m pipeline.run update OK WA     only these places, even if nothing looks new
    python3 -m pipeline.run update --try     do everything except write

PAY_DATA is the private data folder. Nothing here writes to this repository; scripts/build_data.py does that next.
"""
import argparse, json, shutil, sys, tempfile, traceback
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from . import checks, medians, published
from .common import DATA, WORK, Refused, end_year, mark
from .places import ALL as PLACES
from .records import aggregates, schools, shape, text

ALL = {**PLACES, **medians.ALL}
RECORDS = DATA / "records"
LOADED = DATA / "sources/loaded.json"


def loaded():
    return json.loads(LOADED.read_text()) if LOADED.exists() else {}


def look(place):
    """What the source has now, against what we loaded."""
    m, was = ALL[place], loaded().get(place, {})
    try:
        year, url = m.find()
        print_ = m.fingerprint(url) if hasattr(m, "fingerprint") else mark(url)
    except Refused as e:
        return dict(place=place, state="refused", why=str(e))
    except Exception as e:
        return dict(place=place, state="problem", why=f"{type(e).__name__}: {e}"[:300])
    now = dict(place=place, year=year, url=url, fingerprint=print_, was=was.get("year"))
    if not was:
        return {**now, "state": "new"}
    if end_year(year) < end_year(was["year"]):
        return {**now, "state": "problem", "why": f"the newest file found is {year}, older than the {was['year']} we use"}
    if year != was["year"]:
        return {**now, "state": "new"}
    if url != was["url"] or print_ != was["fingerprint"]:
        return {**now, "state": "revised"}
    return {**now, "state": "same"}


def load(found, file=None):
    """Download and read one place in a scratch folder that is always deleted: the raw files hold names."""
    m, year = ALL[found["place"]], found["year"]
    WORK.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix=m.PLACE + "-", dir=WORK))
    try:
        m.fetch(found["url"], work, year)
        if m.PLACE in medians.ALL:
            fresh = m.tables(work, year)
            return None, fresh, checks.compare_own(m, fresh, published.read)
        d = m.load(work, year)
        basis = m.basis(year, work)
        d = schools(shape(d, m, year, basis))
        old = pd.read_parquet(RECORDS / "teacher-records.parquet")
        old = old[old.place == m.PLACE]
        r = aggregates(d)
        result = checks.compare(old, d) if len(old) else []
        n, bad = checks.recount(d, r)
        result.append(("figures", bad == 0, f"{n - bad} of {n} random figures match the records"))
        return d, r, result
    finally:
        shutil.rmtree(work, ignore_errors=True)


def safe_load(found):
    try:
        return load(found)
    except Refused as e:
        return e
    except Exception as e:
        # Only where it broke, never the message: it could quote a row.
        where = traceback.extract_tb(e.__traceback__)[-1]
        ours = [f for f in traceback.extract_tb(e.__traceback__) if "pipeline" in f.filename]
        return RuntimeError(f"{type(e).__name__} at {Path((ours or [where])[-1].filename).name}:{(ours or [where])[-1].lineno}")


KEEP = 6            # versions


def swap(files):
    """Keep the version being replaced, then put every new file in place."""
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d-%H%M")
    keep = RECORDS / "previous" / stamp
    keep.mkdir(parents=True, exist_ok=True)
    for path in files:
        if path.exists():
            shutil.copyfile(path, keep / path.name)
    for extra in sorted(p for p in keep.parent.iterdir() if p.is_dir())[:-KEEP]:
        shutil.rmtree(extra)
    for path, write in files.items():
        tmp = path.with_name("." + path.name + ".new")
        write(tmp)
        tmp.replace(path)
    return keep


def publish(done):
    """Replace only what was updated. Everything else stays exactly as it was."""
    frames, files = {}, {}
    for p, d, fresh, _ in done:
        if d is None:
            published.own(ALL[p], fresh, frames)
    done_records = [x for x in done if x[1] is not None]
    if done_records:
        names = [x[0] for x in done_records]
        old = pd.read_parquet(RECORDS / "teacher-records.parquet")
        records = pd.concat([old[~old.place.isin(names)], *[x[1] for x in done_records]], ignore_index=True)
        was = pd.read_csv(RECORDS / "pay-aggregates.csv.gz", dtype=str, keep_default_na=False)
        for p, _, figures, _ in done_records:
            was = published.swap(was, was.place == p, text(figures)[list(was.columns)])
        frames[RECORDS / "pay-aggregates.csv.gz"] = was
        cover = pd.read_csv(RECORDS / "coverage.csv", dtype=str, keep_default_na=False)
        for p, d, _, _ in done_records:
            cover = published.coverage(cover, p, d)
        frames[RECORDS / "coverage.csv"] = cover
        published.official(records, names, frames)
        files[RECORDS / "teacher-records.parquet"] = lambda t: records.to_parquet(t, index=False)
    for path, frame in frames.items():
        zipped = {"compression": {"method": "gzip", "mtime": 0}} if path.suffix == ".gz" else {}
        files[path] = lambda t, frame=frame, zipped=zipped: frame.to_csv(t, index=False, **zipped)
    log = loaded()
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for p, _, _, f in done:
        log[p] = dict(source_id=ALL[p].SOURCE, year=f["year"], url=f["url"], fingerprint=f["fingerprint"], loaded=today)
    files[LOADED] = lambda t: t.write_text(json.dumps(log, indent=1) + "\n")
    return swap(files)


def report(found, results, kept):
    L = []
    for f in found:
        p, got = f["place"], results.get(f["place"])
        if f["state"] in ("refused", "problem"):
            L.append(f"- **{p}**: {f['state']}. {f['why']}")
        elif got is None:
            L.append(f"- **{p}**: nothing new, still {f['year']}.")
        elif isinstance(got, Exception):
            L.append(f"- **{p}**: {f['year']} could not be read ({got}). The current figures stay.")
        else:
            bad = [c for c in got[2] if not c[1]]
            L.append(f"- **{p}**: {f['was'] or 'not loaded'} to {f['year']}, " + ("**passed every check**." if not bad else f"**held back**: {len(bad)} of {len(got[2])} checks failed. The current figures stay."))
            L += [f"  - {'ok' if good else 'FAILED'} {name}: {seen}" for name, good, seen in got[2]]
            if f["place"] not in kept and not bad:
                L.append("  - not written (trial run)")
    return "\n".join(L)


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", choices=["check", "update"])
    a.add_argument("places", nargs="*", help="place codes; all if none")
    a.add_argument("--try", dest="trial", action="store_true", help="load and check, write nothing")
    a.add_argument("--report", type=Path, help="also write the summary here")
    o = a.parse_args(argv)
    if set(o.places) - set(ALL):
        a.error("unknown place: " + ", ".join(sorted(set(o.places) - set(ALL))))
    with ThreadPoolExecutor(8) as ex:
        found = list(ex.map(look, o.places or ALL))
    results, kept = {}, []
    if o.what == "update":
        todo = [f for f in found if f["state"] in ("new", "revised") or (o.places and f["state"] == "same")]
        with ProcessPoolExecutor(3) as ex:
            results = dict(zip([f["place"] for f in todo], ex.map(safe_load, todo)))
        by = {f["place"]: f for f in found}
        done = [(p, x[0], x[1], by[p]) for p, x in results.items() if not isinstance(x, Exception) and all(c[1] for c in x[2])]
        if done and not o.trial:
            publish(done)
            kept = [d[0] for d in done]
        out = report(found, results, kept)
    else:
        out = "\n".join(f"- **{f['place']}**: {f['state']}" + (f" ({f['was']} to {f['year']})" if f["state"] in ("new", "revised") else f", {f['year']}" if f["state"] == "same" else f". {f['why']}") for f in found)
    print(out)
    if o.report:
        o.report.write_text(out + "\n")
    stuck = any(f["state"] == "problem" for f in found) or any(isinstance(x, Exception) or not all(c[1] for c in x[2]) for x in results.values())
    return 2 if stuck else 0


if __name__ == "__main__":
    sys.exit(main())
