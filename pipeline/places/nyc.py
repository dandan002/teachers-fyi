"""New York City: citywide payroll, Department of Education pedagogical staff (payroll 742)."""
import re

import numpy as np
import pandas as pd

from ..common import SE, end_year, mark, school_year, soda

import time

PLACE, STATE, SOURCE, KIND = "NYC", "NY", "nyc-payroll", "base"
HOST, SET = "data.cityofnewyork.us", "k397-673e"
COLUMNS = "title_description,pay_basis,leave_status_as_of_june_30,agency_start_date,base_salary"     # names are never asked for


def find():
    years = soda(HOST, SET, select="fiscal_year,count(*) as n", where="payroll_number='742'", group="fiscal_year")
    return school_year(max(int(r["fiscal_year"]) for r in years if int(r["n"]) > 50000)), f"https://{HOST}/d/{SET}"


def fingerprint(url):
    from ..common import text
    import json
    return str(json.loads(text(f"https://{HOST}/api/views/{SET}.json"))["rowsUpdatedAt"])


def fetch(url, work, year):
    out, step = [], 50000
    while True:
        got = soda(HOST, SET, select=COLUMNS, where=f"fiscal_year='{end_year(year)}' AND payroll_number='742'", order=":id", limit=step, offset=len(out))
        out += got
        if len(got) < step:
            break
        time.sleep(1)
    d = pd.DataFrame(out)
    d["base_salary"] = pd.to_numeric(d.base_salary)
    d.to_parquet(work / "nyc.parquet", index=False)


def basis(year, work):
    return f"annual base salary, staff active on June 30, {end_year(year)}"


def load(work, year):
    d=pd.read_parquet(work/'nyc.parquet')
    d=d[(d.leave_status_as_of_june_30=='ACTIVE')&(d.pay_basis=='per Annum')].copy();t=d.title_description
    d['role']=t.map({'TEACHER':'teacher','TEACHER SPECIAL EDUCATION':'teacher','GUIDANCE COUNSELOR':'counselor','SCHOOL SOCIAL WORKER':'social worker','SCHOOL PSYCHOLGIST':'psychologist','SCHOOL PSYCHOLOGIST':'psychologist','PRINCIPAL':'principal','ASSISTANT PRINCIPAL':'assistant principal','12 MONTH SPECIAL EDUCATION ASST. PRINCIPAL':'assistant principal'})
    d['subject']=np.where(t=='TEACHER SPECIAL EDUCATION',SE,None);d=d[d.role.notna()&(d.base_salary>=25000)].copy();d['pay']=d.base_salary.astype(float)
    d['here']=((pd.Timestamp(f'{end_year(year)}-06-30')-pd.to_datetime(d.agency_start_date.str[:10],errors='coerce')).dt.days/365.25).astype(int)
    print('NYC',len(d));return (d.assign(did='NYC',district='New York City Public Schools (citywide)',years=np.nan)[['did','district','role','subject','pay','years','here','title_description']].rename(columns={'title_description':'title'}).copy())
