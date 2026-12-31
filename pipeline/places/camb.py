"""Cambridge, Massachusetts: budgeted positions, not people."""
import re

import numpy as np
import pandas as pd

from ..common import end_year, school_year, soda

PLACE, STATE, SOURCE, KIND = "CAMB", "MA", "ma-cambridge-budget", "base"
HOST, SET = "data.cambridgema.gov", "ixg8-tyau"


def find():
    years = soda(HOST, SET, select="fiscal_year,count(*) as n", where="department='Cambridge Public Schools'", group="fiscal_year")
    return school_year(max(int(r["fiscal_year"]) for r in years if int(r["n"]) > 500)), f"https://{HOST}/d/{SET}"


def fingerprint(url):
    return url          # the city edits this dataset for every department, so only a new budget year counts as new


def fetch(url, work, year):
    got = soda(HOST, SET, select="job_title,total_salary", where=f"fiscal_year='{end_year(year)}' AND department='Cambridge Public Schools'", order=":id", limit=50000)
    pd.DataFrame(got).to_parquet(work / "camb.parquet", index=False)


def basis(year, work):
    return f"budgeted salary for each position in fiscal {end_year(year)}, not people, including any vacant positions; positions under $80,000 left out as part-time"


def load(work, year):
    d=pd.read_parquet(work/'camb.parquet');d['pay']=pd.to_numeric(d.total_salary)
    R=[(r'^Teacher Library Media$','librarian'),(r'^Teacher( Special Educator(-CoTeacher)?)?$|^Early Childhood Science Teacher$','teacher'),(r'^(Adjustment Counselor/Teacher|Teacher/Adjustment Counselor)$','counselor'),(r'^Social Worker','social worker'),(r'^Speech/Language Pathologist$','speech pathologist'),(r'^Psychologist$','psychologist'),(r'^Occupational Therapist$','occupational therapist'),(r'^Physical Therapist$','physical therapist'),(r'^Guidance Counselor$','counselor'),(r'^Assistant Principal','assistant principal'),(r'^Principal \(','principal'),(r'^(Literacy Coach|Math Coach|District Coach|Instructional Support Coach)$','instructional coach'),(r'^School Nurse$|^Nurse$','nurse')]
    d['role']=d.job_title.map(lambda t:next((v for r,v in R if re.search(r,t)),None));n=len(d);d=d[d.role.notna()];m=len(d)
    top=d.groupby('role').pay.transform('median');k=d.pay>=80000 # full-time teacher pay starts above this; smaller amounts are part-time positions
    print('cambridge',n,'positions',m,'tracked roles',int((~k).sum()),'under 80,000 dropped');d=d[k]
    o=pd.DataFrame(dict(role=d.role,title=d.job_title,pay=d.pay.round(2)));T=d.job_title
    o['subject']=np.where(T.str.contains('Special Educator'),'Special education',np.where(T=='Early Childhood Science Teacher','Science',None))
    o['level']=T.map({'Principal (PreK-5)':'Elementary','Principal (6-8)':'Middle','Assistant Principal 9-12':'High','Early Childhood Science Teacher':'PreK-K'})
    return o.assign(did='00490000',district='Cambridge Public Schools',county='Middlesex')
