"""Folders, downloads and small helpers shared by the loaders."""
import datetime, json, os, re, subprocess, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser
from pathlib import Path

import pandas as pd

DATA = Path(os.environ.get("PAY_DATA", "/mnt/project-files/pay-data"))
WORK = Path(os.environ.get("PAY_WORK", "/tmp/pay-work"))     # raw files hold names: temporary, never inside a repository
UA = "pay-source-checker/1.0"
NR = "Not reported"
SE, EC, CT = "Special education", "Elementary classroom", "Career/technical"
num = pd.to_numeric


class Refused(Exception):
    """The site said no. Never retried another way."""


_robots, _hours = {}, {}


def visiting(robots):
    """The hours (GMT, "HHMM") a site asks robots to keep to, or None."""
    m = re.search(r"^\s*visit-time:\s*(\d{2}):?(\d{2})\s*-\s*(\d{2}):?(\d{2})", robots, re.I | re.M)
    return m and (m[1] + m[2], m[3] + m[4])


def open_now(hours, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc).strftime("%H%M")
    return not hours or (hours[0] <= now <= hours[1] if hours[0] <= hours[1] else now >= hours[0] or now <= hours[1])


def allowed(url):
    host = urllib.parse.urlparse(url).netloc
    if host not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        for left in (2, 1, 0):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"https://{host}/robots.txt", headers={"User-Agent": UA}), timeout=30) as r:
                    rules = r.read().decode("utf8", "replace")
                rp.parse(rules.splitlines())
                _hours[host] = visiting(rules)
                break
            except urllib.error.HTTPError as e:
                rp.parse(["User-agent: *", "Disallow: /"] if e.code in (401, 403) else [])
                break
            except OSError:                  # a dropped connection is not an answer; a refusal above is
                if not left:
                    raise
                time.sleep(3)
        _robots[host] = rp
    if not open_now(_hours.get(host)):
        raise Refused("{} asks for visits between {} and {} GMT".format(host, *_hours[host]))
    return _robots[host].can_fetch(UA, url)


def ask(url, method="GET", timeout=60):
    if not allowed(url):
        raise Refused(f"robots.txt does not allow {url}")
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method, headers={"User-Agent": UA}), timeout=timeout) as r:
            return {k.lower(): v for k, v in r.headers.items()}, r.read() if method == "GET" else b""
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 429):
            raise Refused(f"{e.code} from {url}")
        raise


def text(url):
    return ask(url)[1].decode("utf8", "replace")


def links(page):
    return {urllib.parse.urljoin(page, h.replace("&amp;", "&")).replace(" ", "%20") for h in re.findall(r'href="([^"]+)"', text(page))}


def mark(url):
    """A fingerprint that changes when the file does."""
    h, _ = ask(url, "HEAD")
    return "|".join(h.get(k, "") for k in ("etag", "last-modified", "content-length"))


def save(url, path, *curl):
    if not allowed(url):
        raise Refused(f"robots.txt does not allow {url}")
    path.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["curl", "-sSL", "-m", "900", "-A", UA, "-w", "%{http_code}", "-o", str(path), *curl, url], capture_output=True, text=True)
    code = r.stdout[-3:]
    if code in ("401", "403", "429"):
        raise Refused(f"{code} from {url}")
    if r.returncode or code != "200":
        raise OSError(f"download failed ({code}, curl {r.returncode}): {url}")
    time.sleep(1)
    return path


def soda(host, dataset, **query):
    """An open data (Socrata) query, as rows. Ask only for the columns needed, never for names."""
    q = urllib.parse.urlencode({f"${k}": v for k, v in query.items()})
    return json.loads(text(f"https://{host}/resource/{dataset}.json?{q}"))


def school_year(end):
    """2026 -> 2025-26"""
    return f"{int(end) - 1}-{int(end) % 100:02d}"


def end_year(year):
    """2025-26 -> 2026; a calendar year stays as it is"""
    return int(year[:4]) + (1 if "-" in year else 0)


def sheet(path, header=0, drop=(), pick=None):
    """An Excel sheet as text columns. Columns in `drop` are never kept in memory."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = []
    for ws in [wb[pick]] if pick else wb.worksheets:
        ws.reset_dimensions()
        it = ws.iter_rows(values_only=True)
        for _ in range(header):
            next(it)
        h = [str(x).strip() if x else f"c{i}" for i, x in enumerate(next(it))]
        keep = [i for i, x in enumerate(h) if not any(re.fullmatch(p, x, re.I) for p in drop)]
        rows = [[r[i] if i < len(r) else None for i in keep] for r in it]
        out.append(pd.DataFrame(rows, columns=[h[i] for i in keep]).astype(str))
    return pd.concat(out)


def top(d, keys, val, w):
    """The value holding more than half of a person's weighted time, with every value seen and the known share."""
    t = d.groupby(keys)[w].sum()
    k = d[d[val].notna()]
    g = k.groupby(keys + [val])[w].sum().reset_index().sort_values(w, ascending=False)
    a = g.drop_duplicates(keys).set_index(keys)
    a["tot"] = t
    a["known"] = k.groupby(keys)[w].sum()
    a["set"] = g.groupby(keys)[val].agg(frozenset)
    return a


def level(d, keys, val="lv", w="w"):
    import numpy as np
    a = top(d, keys, val, w)
    ok = a.known > .5 * a.tot
    mixed = a["set"].map(lambda s: "Secondary" if s <= {"Middle", "High", "Secondary"} else "Multiple")
    return pd.Series(np.where(~ok, None, np.where(a[w] > .5 * a.known, a[val], mixed)), index=a.index, dtype=object)
