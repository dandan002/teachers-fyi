"""Georgia: Open Georgia salary file. The title gives role, level and sometimes subject. Unclear titles are left out."""
import re

import numpy as np
import pandas as pd

from ..common import CT, EC, SE, end_year, links, save, school_year

import subprocess

PLACE, STATE, SOURCE, KIND = "GA", "GA", "ga-open", "total"
PAGE = "https://open.ga.gov/download.html"


def find():
    hits = [(school_year(m[1]), u) for u in links(PAGE) if (m := re.search(r"SalaryTravelDataExport(20\d\d)\.zip", u))]
    return max(hits)


def fetch(url, work, year):
    save(url, work / "ga.zip")
    subprocess.run(["unzip", "-oq", str(work / "ga.zip"), "-d", str(work / "ga")], check=True)


def basis(year, work):
    e = end_year(year)
    return f"total pay received July {e - 1} to June {e}, including extra pay; staff paid under $40,000 (nurses $25,000) left out as part-year"


def ga_title(t):
    t=re.sub(r'\s+',' ',t)
    m=re.fullmatch(r'GRADE (\d+) TEACHER',t)
    if m: g=int(m[1]);return('teacher','Elementary' if g<6 else 'Middle' if g<9 else 'High',EC if g<6 else None,str(g))
    return {'KINDERGARTEN TEACHER':('teacher','PreK-K',EC,'K'),'KINDERGARTEN REGULAR EDUCATION TEACHER':('teacher','PreK-K',EC,'K'),
    'LOTTERY PRE-SCHOOL TEACHER':('teacher','PreK-K',EC,'PreK'),'PRE-SCHOOL REGULAR EDUCATION TEACHER':('teacher','PreK-K',EC,'PreK'),
    'GRADES K-5 TEACHER':('teacher','Elementary',None,None),'GRADES 6-8 TEACHER':('teacher','Middle',None,None),'GRADES 9-12 TEACHER':('teacher','High',None,None),
    'EARLY INTERVENTION PRIMARY TEACHER':('teacher','Elementary',None,None),'EIP 4TH AND 5TH GRADE TEACHER':('teacher','Elementary',None,None),'EARLY INTERVENTION TEACHER':('teacher','Elementary',None,None),
    'GIFTED ELEMENTARY TEACHER P-5':('teacher','Elementary','Other',None),'GIFTED':('teacher',None,'Other',None),'GIFTED HIGH':('teacher','High','Other',None),
    'MIDDLE SCHOOL EXPLOR TEACHER':('teacher','Middle',None,None),'ESOL TEACHER':('teacher',None,'Bilingual/ESL',None),
    'VOCATIONAL':('teacher',None,CT,None),'MIDDLE SCHOOL CAREER, TECHNICAL AND AGRICULTURAL TEACHER':('teacher','Middle',CT,None),'ELEMENTARY SCHOOL CAREER, TECHNICAL AND AGRICULTURAL TEACHER':('teacher','Elementary',CT,None),
    'WORK BASED LEARNING (WBL)TEACHER (SCHOOL LEVEL)':('teacher',None,CT,None),'YOUNG FARMER TEACHER':('teacher',None,CT,None),'MILITARY SCIENCE TEACHER':('teacher','High','Other',None),
    'CROSSROADS ALT SCHOOL TEACHER':('teacher',None,None,None),'SPECIAL EDUCATION INTERRELATED':('teacher',None,SE,None),'PRESCHOOL SPECIAL ED TEACHER':('teacher','PreK-K',SE,None),
    'ADAPTED PHYS ED TEACHER':('teacher',None,SE,None),'PSYCHO-EDUCATIONAL TEACHER':('teacher',None,SE,None),
    'ELEMENTARY COUNSELOR':('counselor','Elementary',None,None),'MIDDLE SCHOOL COUNSELOR':('counselor','Middle',None,None),'HIGH SCHOOL COUNSELOR':('counselor','High',None,None),
    'LIBRARIAN/MEDIA SPECIALIST':('librarian',None,None,None),'SCHOOL NURSE':('nurse',None,None,None),'SPECIAL EDUCATION NURSE':('nurse',None,None,None),
    'SCHOOL PSYCHOLOGIST':('psychologist',None,None,None),'SPEECH-LANGUAGE PATHOLOGIST':('speech pathologist',None,None,None),'SCHOOL SOCIAL WORKER':('social worker',None,None,None),
    'OCCUPATIONAL THERAPIST':('occupational therapist',None,None,None),'PHYSICAL THERAPIST':('physical therapist',None,None,None),'LITERACY COACH':('instructional coach',None,None,None),
    'PRINCIPAL':('principal',None,None,None),'ASSISTANT PRINCIPAL':('assistant principal',None,None,None)}.get(t) or (('teacher',None,SE,None) if t.startswith('TEACHER OF ') or t=='TEACHER FOR DEAF/BLIND STUDENTS' else None)
def ga_name(o):
    if o=='GWINNETT COUNTY BOARD OF EDUCATION': return 'Gwinnett County Public Schools' # same id as its posted schedule
    if o=='ATLANTA INDEPENDENT SCHOOL SYSTEM': return 'Atlanta Public Schools'
    m=re.fullmatch(r'CITY OF (.+) BOARD OF EDUCATION',o)
    n=(m[1]+' City') if m else re.sub(r' (BOARD OF EDUCATION|SCHOOL DISTRICT)$','',o)
    return re.sub(r'\bMc([a-z])',lambda z:'Mc'+z[1].upper(),n.title()).replace('Dekalb','DeKalb')
def load(work, year):
    r=pd.read_csv(next((work/'ga').glob('*.txt')),encoding='latin1',dtype=str,usecols=['TITLE','SALARY','ORGANIZATION','FISCAL_YEAR'],quotechar='"',keep_default_na=False)
    assert set(r.FISCAL_YEAR.str.strip("'"))=={str(end_year(year))}
    k=r[r.TITLE.str.fullmatch(r'GRADES? .*TEACHER')].ORGANIZATION.unique();r=r[r.ORGANIZATION.isin(k)].copy()
    r['x']=r.TITLE.map({t:ga_title(t) for t in r.TITLE.unique()});r=r[r.x.notna()].copy()
    for i,c in enumerate(['role','level','subject','grade']): r[c]=r.x.str[i]
    r['pay']=r.SALARY.str.strip("'").astype(float);n0=len(r)
    r=r[(r.pay>=np.where(r.role=='nurse',25000,40000))&(r.pay<=np.where(r.role.str.contains('principal'),400000,250000))];print('GA',n0,'listed,',len(r),'kept',len(k),'districts')
    r['did']=r['district']=r.ORGANIZATION.map(ga_name);r['years']=np.nan
    return (r[['did','district','role','level','subject','grade','pay','years','TITLE']].rename(columns={'TITLE':'title'}).copy())
