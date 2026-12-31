"""Chicago Public Schools: employee position roster."""
import re

import numpy as np
import pandas as pd

from ..common import SE, links, save, school_year

from datetime import date

PLACE, STATE, SOURCE, KIND = "CHI", "IL", "il-cps", "base"
PAGE = "https://www.cps.edu/about/finance/employee-position-files/"


def when(url):
    m = re.search(r"employeepositionroster_(\d\d)(\d\d)(\d{4})\.xls", url)
    try:
        return m and date(int(m[3]), int(m[1]), int(m[2]))
    except ValueError:          # the page has a mistyped address or two
        return None


def find():
    """Rosters come out every quarter. The newest one wins."""
    day, url = max((when(u), u) for u in links(PAGE) if when(u))
    return school_year(day.year + (day.month >= 7)), url


def fetch(url, work, year):
    save(url, work / "cps.xls")
    (work / "url.txt").write_text(url)


def basis(year, work):
    day = when((work / "url.txt").read_text())
    return f"annual salary, full-time positions on {day:%B} {day.day}, {day.year}"


def load(work, year):
    d=pd.read_excel(work/'cps.xls',dtype=str,engine='xlrd');d['vac']=d.Name.fillna('').str.strip().eq('')|d.Name.fillna('').str.contains('vacan',case=False)
    t=d['Job Title'].str.strip();d['role']=t.map({'Regular Teacher':'teacher','Special Education Teacher':'teacher','Bilingual Teacher':'teacher','English Learner Prg Teacher':'teacher','Teacher-Citywide':'teacher','Class Size Teacher':'teacher','School Counselor':'counselor','Librarian':'librarian','School Librarian':'librarian','School Nurse':'nurse','Health Service Nurse':'nurse','School Psychologist':'psychologist','School Social Worker':'social worker','Teacher-Speech Pathologist':'speech pathologist','Occupational Therapist':'occupational therapist','Physical Therapist':'physical therapist','Principal':'principal','Assistant Principal':'assistant principal'})
    d['subject']=t.map({'Special Education Teacher':SE,'Bilingual Teacher':'Bilingual/ESL','English Learner Prg Teacher':'Bilingual/ESL'});d['pay']=pd.to_numeric(d['Annual Salary'],errors='coerce')
    print('CPS vacant',d.vac.sum(),'library titles',t[t.str.contains('ibrar|Nurse',na=False)].value_counts().to_dict(),d.FTE.value_counts().to_dict())
    d=d[d.role.notna()&~d.vac&(pd.to_numeric(d.FTE)==1)&(d.pay>=25000)].copy();print('CPS',len(d),d.role.value_counts().to_dict())
    return (d.assign(did='15-016-2990-25',district='Chicago Public Schools District 299',years=np.nan,school_id=d['Dept ID'],school=d.Department,title=d['Job Title'].str.strip())[['did','district','role','subject','pay','years','school_id','school','title']].copy())
