"""python3 -m unittest discover tests/pipeline. Made-up people only."""
import json, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from pipeline import checks, common, medians, places, published, records, run, watch
from pipeline.places import chi, ga, ok, wa

PLACE = SimpleNamespace(PLACE="WI", STATE="WI", SOURCE="made-up", KIND="base")


def people(raise_=1.0, year="2025-26", n=1200, seed=1):
    g = np.random.default_rng(seed)
    d = pd.DataFrame(dict(did=[f"{i % 20:04d}" for i in range(n)], district=[f"District {i % 20}" for i in range(n)], role=np.where(np.arange(n) % 12 == 0, "nurse", "teacher"),
                          subject=np.where(np.arange(n) % 3 == 0, "Math", "Special education"), level=np.where(np.arange(n) % 2 == 0, "High", None), degree=np.where(np.arange(n) % 5 < 2, "MA", "BA"),
                          years=np.arange(n) % 35, pay=(50000 + g.integers(0, 30000, n)) * raise_, school_id=[f"{i % 40:03d}" for i in range(n)], school=[f"School {i % 40}" for i in range(n)]))
    r = records.shape(d, PLACE, year, "made up")
    r["ncessch"] = None
    return r


def failed(old, new):
    return [name for name, good, _ in checks.compare(old, new) if not good]


class Checks(unittest.TestCase):
    old = people()

    def test_a_normal_new_year_passes(self):
        self.assertEqual(failed(self.old, people(1.04, "2026-27")), [])

    def test_what_must_be_held_back(self):
        new = people(1.03, "2026-27")
        self.assertIn("year", failed(self.old, people(1, "2024-25")))
        self.assertIn("teachers", failed(self.old, new[new.index % 2 == 0]))
        self.assertIn("districts", failed(self.old, new[new.did > "0002"]))
        self.assertIn("median", failed(self.old, people(12 / 10, "2026-27")))
        self.assertIn("detail", failed(self.old, new.assign(degree="Not reported")))
        self.assertIn("jobs", failed(self.old, new[new.role == "teacher"]))
        self.assertIn("district medians", failed(self.old, new.assign(pay=new.pay.where(new.did > "0004", new.pay * 2))))
        self.assertIn("subject mix", failed(self.old, new.assign(subject="Math")))
        self.assertIn("base under total", failed(self.old, new.assign(total_pay=new.pay / 2)))

    def test_names_never_get_through(self):
        d = pd.DataFrame(dict(did=["1"], district=["D"], role=["teacher"], pay=[50000.0], years=[3], **{"Last Name": ["X"], "Public ID": ["9"]}))
        self.assertEqual(list(records.shape(d, PLACE, "2025-26", "b").columns), records.COLUMNS)
        for c in ("Last Name", "staff id", "TeacherNumber", "race desc", "Employee"):
            self.assertTrue(records.PERSONAL.search(c) or c in ok.DROP, c)


class Figures(unittest.TestCase):
    def test_figures_match_the_records(self):
        d = people()
        r = records.aggregates(d)
        self.assertEqual(checks.recount(d, r)[1], 0)
        whole = r[(r.geography == "place") & (r.role == "teacher") & (r[["subject", "level", "degree", "band"]] == "All").all(axis=1)]
        self.assertEqual(int(whole.n.iloc[0]), int((d.role == "teacher").sum()))
        r.loc[r.index[r.geography == "place"], "median"] += 5
        self.assertGreater(checks.recount(d, r)[1], 0)


class Finding(unittest.TestCase):
    def pick(self, module, *urls):
        with mock.patch.object(module, "links", return_value=set(urls)):
            return module.find()

    def test_newest_file(self):
        self.assertEqual(self.pick(wa, "https://x/2024-2025_Final_S-275_Personnel_Database.zip", "https://x/2025-2026-final-s-275-personnel-database.zip")[0], "2025-26")
        self.assertEqual(self.pick(ga, "https://x/SalaryTravelDataExport2025.zip", "https://x/SalaryTravelDataExport2026.zip")[0], "2025-26")
        year, url = self.pick(chi, "https://x/employeepositionroster_12312026.xls", "https://x/employeepositionroster_09302026.xls", "https://x/employeepositionroster_03331026.xls")
        self.assertEqual((year, url[-12:]), ("2026-27", "12312026.xls"))

    def test_oklahoma_prefers_the_final_file_within_a_year(self):
        initial, final = "https://x/FY27%20Initial%20Certified%20Salary%20Report.xlsx", "https://x/FY27%20EOY%20Certified%20Salary.xlsx"
        self.assertEqual(self.pick(ok, initial, "https://x/FY26%20EOY%20Certified%20Salary.xlsx"), ("2026-27", initial))
        self.assertEqual(self.pick(ok, initial, final), ("2026-27", final))

    def test_new_revised_same_and_older(self):
        def state(was, year="2025-26", url="u", mark="m"):
            fake = SimpleNamespace(find=lambda: (year, url), fingerprint=lambda u: mark)
            with mock.patch.dict(run.ALL, {"PA": fake}), mock.patch.object(run, "loaded", return_value={"PA": was} if was else {}):
                return run.look("PA")["state"]
        was = dict(year="2025-26", url="u", fingerprint="m")
        self.assertEqual([state(was), state(was, mark="n"), state(was, year="2026-27"), state(was, year="2024-25"), state(None)], ["same", "revised", "new", "problem", "new"])


class Publishing(unittest.TestCase):
    def test_only_the_updated_place_changes_and_the_old_version_is_kept(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            (t / "records").mkdir(), (t / "sources").mkdir()
            wi, nj = people(), people(seed=2).assign(place="NJ", state="NJ")
            pd.concat([wi, nj]).to_parquet(t / "records/teacher-records.parquet", index=False)
            figures = pd.concat([records.text(records.aggregates(x)) for x in (wi, nj)])
            figures.to_csv(t / "records/pay-aggregates.csv.gz", index=False)
            pd.DataFrame(dict(place=["WI", "NJ"], school_year="2025-26", people="1", teachers="1", districts="1", basis="made up", pct_teachers_with_subject="1", pct_teachers_with_level="1",
                              pct_teachers_with_degree="1", pct_teachers_with_experience="1", pct_teachers_with_school="1")).to_csv(t / "records/coverage.csv", index=False)
            new = people(1.04, "2026-27")
            with mock.patch.object(run, "RECORDS", t / "records"), mock.patch.object(run, "LOADED", t / "sources/loaded.json"):
                run.publish([("WI", new, records.aggregates(new), dict(year="2026-27", url="u", fingerprint="m"))])
            after = pd.read_csv(t / "records/pay-aggregates.csv.gz", dtype=str, keep_default_na=False)
            self.assertEqual(set(after[after.place == "WI"].school_year), {"2026-27"})
            self.assertTrue(after[after.place == "NJ"].reset_index(drop=True).equals(figures[figures.place == "NJ"].reset_index(drop=True)))
            self.assertEqual(len(list((t / "records/previous").glob("*/teacher-records.parquet"))), 1)
            self.assertEqual(json.loads((t / "sources/loaded.json").read_text())["WI"]["year"], "2026-27")

    def test_a_states_own_medians_replace_the_old_year(self):
        was = pd.DataFrame(dict(state=["NJ", "TX"], school_year="2025-26", did=["0010", "1"], district="D", county="", role="teacher", years_band="All", staff="", fte="", average_pay=["70000", "60000"], average_total="", basis="b"))
        new = pd.DataFrame([dict(state="NJ", school_year="2026-27", did="0010", district="D", county="C", role="teacher", basis="b", years_band="All", average_pay=72000)])
        with mock.patch.object(published, "read", return_value=was):
            got = published.own(medians.NewJersey, {"district-averages.csv": new}, {})[published.OFFICIAL / "district-averages.csv"]
        self.assertEqual(dict(zip(got.state, got.school_year)), {"NJ": "2026-27", "TX": "2025-26"})


    def test_rows_go_back_where_the_old_ones_were(self):
        was = pd.DataFrame(dict(state=["TX", "NJ", "NJ", "AL"], did=["9", "1", "2", "3"]))
        got = published.swap(was, was.state == "NJ", pd.DataFrame(dict(state=["NJ", "NJ", "NJ"], did=["3", "1", "2"])))
        self.assertEqual(list(got.state + got.did), ["TX9", "NJ1", "NJ2", "NJ3", "AL3"])


class Watching(unittest.TestCase):
    row = dict(id="x", file_url="f", page_url="p", link_pattern="l", next_expected=None)

    def test_next_years_file_name_is_recognised(self):
        two = dict(page_url="https://a.gov/data/", link_pattern=None, file_url="https://a.gov/x/Staff%20Employment%2025-26_tcm1-759.xlsx ; https://a.gov/x/Staff%20Assignment%2025-26_tcm1-758.xlsx")
        self.assertIsNone(watch.one_file(two))
        self.assertRegex("https://a.gov/x/Staff%20Assignment%2026-27_tcm1-9001.xlsx", watch.pattern(two))
        self.assertNotRegex("https://a.gov/x/Staff%20Ethnicity%2026-27_tcm1-9001.xlsx", watch.pattern(two))
        self.assertIsNone(watch.pattern({**two, "file_url": "https://a.gov/media/11403"}))

    def test_a_second_server_is_not_a_new_file(self):
        a = "|Wed, 10 Jun 2026 22:10:29 GMT|190030"
        self.assertTrue(watch.same(a, a.replace("22:10", "22:15")))
        self.assertFalse(watch.same(a, a.replace("190030", "190031")))
        self.assertFalse(watch.same(a, a.replace("10 Jun", "11 Jun")))
        self.assertFalse(watch.same("e1||", "e2||"))

    def test_visiting_hours(self):
        hours = common.visiting("User-agent: *\nVisit-time: 0000-1200\n")
        self.assertEqual([common.open_now(hours, t) for t in ("0000", "1053", "1201", "2300")], [True, True, False, False])
        self.assertTrue(common.open_now(common.visiting("User-agent: *"), "2300"))

    def test_news(self):
        self.assertEqual(watch.news(self.row, dict(file="a", page=["1"]), {}, []), ([], []))
        self.assertEqual(watch.news(self.row, dict(file="b", page=["1", "2"]), dict(file="a", page=["1"]), [])[0], ["the file changed", "new link 2"])
        self.assertEqual(watch.news(self.row, {}, dict(file="a", bad=["file: refused"]), ["file: refused"]), ([], []))
        due = {**self.row, "next_expected": "2027-02"}
        self.assertTrue(watch.news(due, dict(file="a"), dict(file="a"), [], "2027-02-03")[0])
        self.assertFalse(watch.news(due, dict(file="a"), dict(file="a"), [], "2027-02-20")[0])
        self.assertTrue(watch.news(self.row, {}, dict(bad=["file: refused"]), ["file: refused"], "2027-02-03")[0])       # never seen: a reminder each month
        self.assertFalse(watch.news(self.row, {}, dict(file="a"), ["file: refused"], "2027-02-03")[0])
        self.assertFalse(watch.news(due, {}, {}, [], "2027-01-03")[0])      # nothing to watch, but we know when to look


if __name__ == "__main__":
    unittest.main()
