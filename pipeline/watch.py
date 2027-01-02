"""Watches every other state source: averages, schedules and state minimums that have no automatic loader.

    python3 -m pipeline.watch            what changed since the last look
    python3 -m pipeline.watch --quiet    remember today's state without listing first looks

Asks for headers and pages only. Obeys robots.txt and never tries a refusal another way.
"""
import argparse, functools, json, re, sys, urllib.parse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from . import medians
from .common import DATA, Refused, links, mark, text
from .places import ALL

SOURCES = DATA / "sources/source-registry.jsonl"
SEEN = DATA / "sources/watched.json"
AUTOMATIC = {m.SOURCE for m in (*ALL.values(), *medians.ALL.values())} | {"nj-csg17", "nj-csg18"}


def registry():
    rows = [json.loads(x) for x in SOURCES.read_text().splitlines() if x.strip()]
    for r in rows:
        if isinstance(r["file_url"], list):
            r["file_url"] = " ; ".join(r["file_url"])
    return [r for r in rows if r["scope"] == "state" and r["status"].startswith("loaded") and r["id"] not in AUTOMATIC]


def one_file(r):
    """The file's address, if the entry names exactly one file and not a set or a pattern of them."""
    u = r["file_url"] or ""
    return u if u and not re.search(r"[\s{}]", u) and not u.endswith("/") else None


def pattern(r):
    """What next year's link should look like: the entry's own pattern, or its file names with any other numbers in them."""
    if r["link_pattern"]:
        return r["link_pattern"]
    names = [u.split("?")[0].rsplit("/", 1)[-1] for u in (r["file_url"] or "").split(" ; ")]
    names = [n for n in names if re.search(r"\d", n.replace("%20", " ")) and re.search(r"[a-z]{3}.*\.(xlsx?|pdf|csv|zip)$", n, re.I) and not re.search(r"[\s{}]", n)]
    if not (r["page_url"] or "").startswith("http") or r["page_url"] == r["file_url"]:
        return None
    return "|".join("/" + "%20".join(re.sub(r"\d+", r"\\d+", re.escape(w)) for w in n.split("%20")) for n in names) or None


@functools.lru_cache(None)
def page(url):
    """A page shared by several sources is asked for once in a run."""
    return links(url)


def see(r):
    """{file: fingerprint, page: matching links}, or why not."""
    out, bad = {}, []
    if one_file(r):
        try:
            u = r["file_url"]
            if "/resource/" in u or "/api/views/" in u:
                p = urllib.parse.urlparse(u)
                sid = re.search(r"\w{4}-\w{4}", p.path)[0]
                out["file"] = str(json.loads(text(f"https://{p.netloc}/api/views/{sid}.json"))["rowsUpdatedAt"])
            elif "arcgis.com/home/item.html" in r["page_url"]:       # the catalog entry says when the table last changed
                item = re.search(r"id=(\w+)", r["page_url"])[1]
                out["file"] = str(json.loads(text(f"https://www.arcgis.com/sharing/rest/content/items/{item}?f=json"))["modified"])
            else:
                out["file"] = mark(u)
                if not re.search(r"[1-9a-z]", out["file"]):
                    del out["file"]
                    bad.append("file: the site gives no date or size")
        except Refused as e:
            bad.append(f"file: refused ({e})")
        except Exception as e:
            bad.append(f"file: {type(e).__name__} {getattr(e, 'code', '')}".strip())
    if pattern(r):
        try:
            found = sorted({u.split("#")[0] for u in page(r["page_url"]) if re.search(pattern(r), u, re.I)})
            if found:
                out["page"] = found
            else:                            # a changed page or a bot check: say so, and keep the last good list
                bad.append("page: no matching links")
        except Refused as e:
            bad.append(f"page: refused ({e})")
        except Exception as e:
            bad.append(f"page: {type(e).__name__} {getattr(e, 'code', '')}".strip())
    return out, bad


def same(a, b):
    """Copies of one file on several servers carry times minutes apart, so the day and the size decide when both are given."""
    day = lambda x: (x.split("|")[1][:16], x.split("|")[2]) if x.count("|") == 2 and all(x.split("|")[1:]) else x
    return day(a) == day(b)


def news(r, now, was, bad, today=None):
    today = today or date.today().isoformat()
    say = []
    if "file" in now and "file" in was and not same(now["file"], was["file"]):
        say.append("the file changed")
    say += [f"new link {u}" for u in sorted(set(now.get("page", [])) - set(was.get("page", now.get("page", []))))]
    due = r.get("next_expected")
    monthly = today[8:10] <= "07"            # reminders come once a month, not every week
    if monthly and due and due <= today[:len(due)] and not say:
        say.append(f"a new file was expected by {due}; look at {r['page_url']}")
    elif monthly and not due and not ({"file", "page"} & {*now, *was}):
        say.append(f"can't be watched automatically; look at {r['page_url']}")
    lost = [b for b in bad if b not in was.get("bad", [])]      # say so once, not every week
    return say, lost


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--quiet", action="store_true")
    o = a.parse_args(argv)
    seen = json.loads(SEEN.read_text()) if SEEN.exists() else {}
    hosts = defaultdict(list)                # one request at a time to each site
    for r in registry():
        hosts[urllib.parse.urlparse(one_file(r) or r["page_url"]).netloc].append(r)
    with ThreadPoolExecutor(8) as ex:
        results = [x for part in ex.map(lambda rs: [(r, *see(r)) for r in rs], hosts.values()) for x in part]
    changed = 0
    for r, now, bad in sorted(results, key=lambda x: x[0]["id"]):
        say, lost = news(r, now, seen.get(r["id"], {}), bad)
        if (say or lost) and not o.quiet:
            changed += bool(say)
            print(f"- **{r['id']}** ({r['title']}, {r['newest_year']} in use): " + "; ".join(say + lost))
        # Keep the last good answer, so a site that is down one week isn't "new" the next.
        seen[r["id"]] = {**seen.get(r["id"], {}), **now, "bad": bad}
    tmp = SEEN.with_name(".watched.new")
    tmp.write_text(json.dumps(seen, indent=1) + "\n")
    tmp.replace(SEEN)
    print(f"Watched {len(results)} sources, {changed} with something new.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
