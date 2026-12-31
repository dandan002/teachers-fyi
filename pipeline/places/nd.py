"""North Dakota: Employee Compensation Report."""
import re

import numpy as np
import pandas as pd

from ..common import links, num, save, school_year

PLACE, STATE, SOURCE, KIND = "ND", "ND", "nd-ecr", "base"
PAGE = "https://www.nd.gov/dpi/districtsschools/finance-operations/finance/teacher-compensation"


def find():
    hits = [(school_year(m[1]), u) for u in links(PAGE) if (m := re.search(r"(20\d\d)ECR\.xlsx", u))]
    return max(hits)


def fetch(url, work, year):
    save(url, work / "ecr.xlsx")


def basis(year, work):
    return "base salary, full-time staff; median_total adds extra duty and other pay"


def rows(path, tab):
    import openpyxl
    return list(openpyxl.load_workbook(path, read_only=True, data_only=True)[tab].iter_rows(values_only=True))


def extra(X):
    q=pd.DataFrame(X('nd/ecr.xlsx','Teachers'));h=[i for i in range(4) if q.iloc[i,0]=='County'][0];q.columns=q.iloc[h];q=q.iloc[h+1:].iloc[:,:26]
    t=pd.DataFrame(dict(c=q.County,l=q.LEA,district=q.DistrictName,pay=q.Base,total=q['Total Salary'],role=q.MajorPositionName.map({'Speech-Language Pathologist':'speech pathologist','School Psychologist':'psychologist'})))
    m=X('nd/ecr.xlsx','Administrators');m=pd.DataFrame([r[:26] for r in m[2:]],columns=m[1][:26]);m=m[(num(m.FTEs,errors='coerce')>=.95)&(num(m.P1_Time,errors='coerce')>50)]
    u=pd.DataFrame(dict(c=m.Co,l=m.Dist,district=m.DistrictName,pay=m.Base,total=m.T_SAL,role=m.P1_Desc.map({'Principal':'principal','Assistant Principal':'assistant principal'})))
    d=pd.concat([t,u]);d=d[d.role.notna()&(num(d.pay,errors='coerce')>=25000)].copy();d['did']=d.c.astype(str).str.zfill(2)+'-'+d.l.astype(str).str.zfill(3)
    d['district']=d.district.str.strip().str.replace(r'\s+\d+$','',regex=True);d['pay']=d.pay.astype(float);d['total']=d.total.astype(float)
    return d.assign(county=None,degree='All',years=np.nan,level=None,subject=None,grade=None).drop(columns=['c','l'])
def load(work, year):
    X=lambda _,s:rows(work/'ecr.xlsx',s)
    q=pd.DataFrame(X('nd/ecr.xlsx','Teachers'));h=[i for i in range(4) if q.iloc[i,0]=='County'][0];q.columns=q.iloc[h];q=q.iloc[h+1:].iloc[:,:26]
    r=q.MajorPositionName.map({'Teacher':'teacher','School Counselor':'counselor','Library Media Specialist':'librarian'})
    t=pd.DataFrame(dict(did=q.County.astype(str).str.zfill(2)+'-'+q.LEA.astype(str).str.zfill(3),district=q.DistrictName.str.strip().str.replace(r'\s+\d+$','',regex=True),role=r,pay=pd.to_numeric(q.Base,errors='coerce'),total=pd.to_numeric(q['Total Salary'],errors='coerce'),title=q.MajorPositionName))
    return pd.concat([t[t.role.notna()&(t.pay>=25000)],extra(X)])
