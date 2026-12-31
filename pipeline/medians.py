"""Medians that states publish themselves. They are shown beside the figures from records, never mixed with them."""
import re
import urllib.error
from datetime import date

import openpyxl
import pandas as pd

from .common import ask, end_year, links, save, sheet as read_sheet

CORE = ["teacher", "counselor", "librarian", "nurse"]


def rows(path):
    return list(openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True))


class NewJersey:
    """Taxpayers' Guide to Education Spending, indicators 16 to 18."""
    PLACE, STATE, SOURCE = "NJ-GUIDE", "NJ", "nj-csg16"
    SHEETS = {16: ("teacher", "MEDIAN teacher salary, not an average"),
              17: ("student support staff", "MEDIAN salary of educational support personnel, not an average"),
              18: ("administrator", "MEDIAN administrator salary, not an average")}

    @staticmethod
    def find():
        for y in range(date.today().year + 1, 2025, -1):        # the year is in the page's address
            page = f"https://nj.gov/education/guide/{y}tges.shtml"
            try:
                hit = [u for u in links(page) if u.endswith("CSG16.xlsx")]
            except urllib.error.HTTPError:
                continue
            if hit:
                return f"{y - 1}-{y % 100:02d}", hit[0]
        raise LookupError("no guide page found")

    @classmethod
    def fetch(cls, url, work, year):
        for i in cls.SHEETS:
            save(url.replace("CSG16", f"CSG{i}"), work / f"{i}.xlsx")

    @classmethod
    def tables(cls, work, year):
        avg, other = [], []
        for i, (role, basis) in cls.SHEETS.items():
            r = rows(work / f"{i}.xlsx")
            h = next(x for x in r if x[2] == "District Code")
            want = f"{year[:4]}\u2013{year[5:]}"
            col = [k for k, x in enumerate(h) if x and x.startswith(want) and "Median" in x and "Salary" in x]
            assert len(col) == 1, f"no single median column for {want}"
            for x in r:
                pay = x[col[0]]
                if x[2] and str(x[2]).strip().isdigit() and isinstance(pay, (int, float)) and 25000 <= pay <= 400000:
                    base = dict(state="NJ", school_year=year, did=str(x[2]).strip().zfill(4), district=x[3].strip(), county=x[1], role=role, basis=basis)
                    if role == "teacher":
                        avg.append({**base, "years_band": "All", "average_pay": round(pay)})
                    else:
                        other.append({**base, "level": "All", "subject": "All", "degree": "All", "band": "All", "median": round(pay)})
        return {"district-averages.csv": pd.DataFrame(avg), "actual-pay-by-assignment.csv": pd.DataFrame(other)}


# ---- New York State Personnel Master File: percentiles for full-time staff, by district
NY_ROLES={'Classroom Teacher':'teacher','Guidance Counselors':'counselor','Nurses':'nurse','Psychologists & Psychiatrists':'psychologist','Social Workers':'social worker','Principals & Asst. Principals':'principal or assistant principal','Librarians':'librarian','Library Media Specialists':'librarian'}
ok=lambda x,hi=250000:25000<=x<=hi
def ny(sheet, year):
    "rows for actual-pay (core roles) and the by-assignment file (others)"
    P,A,D=sheet('SALARY_PERCENTILES_BY_DIST'),sheet('AVG_SALARY'),sheet('SAL_PER_TEACHERS_EXP_DEGREE')
    D['TOTAL_COUNT']=D.TOTAL_COUNT.astype(float).astype(int);k=['STATE_DISTRICT_ID','STAFF_IND_DESC'];av=A.set_index(k);assert av.index.is_unique
    pt=set(map(tuple,P[P['FT/PT_STATUS']!='Full Time'][k].values));full=D[D['FT/PT_STATUS']=='Full Time'].groupby('STATE_DISTRICT_ID').TOTAL_COUNT.sum()
    al=D.groupby('STATE_DISTRICT_ID').TOTAL_COUNT.sum();t=A[A.STAFF_IND_DESC=='Classroom Teacher'].set_index('STATE_DISTRICT_ID').TOTAL_STAFF_COUNT.astype(float)
    print('NY teacher counts agree between sheets',(al.reindex(t.index)==t).sum(),'of',len(t));V=[];bad=[]
    for r in P[P['FT/PT_STATUS']=='Full Time'].to_dict('records'):
        ro=NY_ROLES.get(r['STAFF_IND_DESC'])
        if not ro: continue
        q=[float(r[c]) for c in('25th','50th','75th')];key=(r['STATE_DISTRICT_ID'],r['STAFF_IND_DESC']);hi=400000 if 'principal' in ro else 250000
        if not ok(q[1],hi): bad.append(ro);continue
        only=key not in pt and key in av.index;n=float(av.loc[key].TOTAL_STAFF_COUNT) if only else full.get(key[0]) if ro=='teacher' else None
        V.append(dict(state='NY',school_year=year,did=key[0],district=r['DISTRICT_NAME'],county=r['COUNTY_DESC'].title(),role=ro,level='All',subject='All',degree='All',band='All',n=n,p25=q[0],median=q[1],mean=float(av.loc[key].AVG_SAL) if only else None,p75=q[2],median_total=None,fte=None,mean_total=None,basis='annual salary, full-time staff (state percentiles)'))
    print('NY left out, not a plausible salary',len(bad));return pd.DataFrame(V)
def ny_degree(sheet, year):
    D=sheet('SAL_PER_TEACHERS_EXP_DEGREE');D=D[D['FT/PT_STATUS']=='Full Time'];L={'Bachelors degree':'BA','Bachelors+30 or more hours':'BA+30','Masters degree':'MA','Masters+30 or more hours':'MA+30','Doctorate':'PHD','Less than Bachelors':'Other'}
    d=pd.DataFrame(dict(state='NY',school_year=year,did=D.STATE_DISTRICT_ID,district=D.DISTRICT_NAME,role='teacher',degree=D.STAFF_EDUC_LEVEL_DESC.map(L),years=D.YRS_EXP.replace('Over_40','41+'),fte=None,mean=None,mean_total=None,basis='annual salary, full-time teachers (state percentiles); median, not an average',n=D.TOTAL_COUNT.astype(float),p25=D['25th'].astype(float),median=D['50th'].astype(float),p75=D['75th'].astype(float)))
    assert d.degree.notna().all();return d[d['median'].map(ok)]


class NewYork:
    """Outside New York City, whose own payroll records we use."""
    PLACE, STATE, SOURCE = "NY-PMF", "NY", "ny-pmf"

    @staticmethod
    def find():
        hits = [(m[1], u) for u in links("https://www.p12.nysed.gov/irs/pmf/") if (m := re.search(r"statistical-run-(20\d\d-\d\d)\.xlsx", u))]
        return max(hits)

    @staticmethod
    def fetch(url, work, year):
        save(url, work / "ny.xlsx")

    @staticmethod
    def tables(work, year):
        have = {}

        def tab(n):
            if n not in have:
                have[n] = read_sheet(work / "ny.xlsx", pick=n)
            return have[n].copy()
        y, d = ny(tab, year), ny_degree(tab, year)
        return {"actual-pay.csv": y[y.role.isin(CORE)], "actual-pay-by-assignment.csv": y[~y.role.isin(CORE)], "average-pay-by-degree-and-year.csv": d}


ALL = {m.PLACE: m for m in (NewJersey, NewYork)}
