"""Oklahoma: certified salary file. Site code series gives the school type (OCAS manual), subject code gives the subject."""
import re

import numpy as np
import pandas as pd

from ..common import level, links, num, save, school_year, sheet, top

PLACE, STATE, SOURCE, KIND = "OK", "OK", "ok-certified", "base"
PAGE = "https://oklahoma.gov/education/services/school-personnel-records/school-personnel-salary-information.html"
DROP = ("race", "race desc", "gender", "TeacherNumber")


def find():
    """Two files a year: an initial one in November and a final (EOY) one the next August. Final wins within a year."""
    hits = []
    for u in links(PAGE):
        m = re.search(r"FY(\d\d)%20(EOY|Initial)%20Certified%20Salary(%20Report)?\.xlsx", u, re.I)
        if m:
            hits.append((school_year(2000 + int(m[1])), m[2].upper() == "EOY", u))
    year, _, url = max(hits)
    return year, url


def fetch(url, work, year):
    save(url, work / "staff.xlsx")


def basis(year, work):
    """The file's first line says when it was made: "FY26-27  as of  11/3/2026"."""
    import openpyxl
    first = str(openpyxl.load_workbook(work / "staff.xlsx", read_only=True).worksheets[0]["A1"].value)
    m = re.search(r"FY(\d\d)-(\d\d)\s+as of\s+(\d+)/\d+/(\d{4})", first)
    assert m and f"20{m[1]}-{m[2]}" == year, "the file is for another year"
    early = int(m[4]) == int(year[:4])          # the final file comes out after the school year ends
    return "base salary, full-time staff" + (", as first reported for the year; final figures follow next summer" if early else "")


OKS={'Elementary classroom':'ELEM ED|KINDERGARTEN|TRANS\\. |TRANSITION/DEV','Special education':'Resource Teacher','Bilingual/ESL':'ENGLISH LEARNERS','Math':'^MATHEMATICS','English':'ENGLISH LANGUAGE ARTS|^SPEECH','Science':'^SCIENCE( |$)(?!/)','Social studies':'SOCIAL STUDIES','World languages':'WORLD LANG','Arts/music':'FINE ARTS|^MUSIC','PE/health':'HEALTH/PHYS|Health/Physical|HEALTH/NUT',
 'Career/technical':'COMPUTER|AGRICULTURE|CONSUMER|FAMILY|^BUS|BUISNESS|INDUS ARTS|Keyboarding|TRADE|TECHNOLOGY|HEALTH CAREERS|MARKETING|HOSPITALITY|AG/FOOD|HEALTH SCIENCE|ARCHITECTURE|MANUFACTURING|DISTRIBUTION|HUMAN SERV|Energy|EDUCATION AND TRAINING|CAREERS/EXPL'}
def load(work, year):
    o=sheet(work/'staff.xlsx',1,DROP)
    for c in('fte','base salary','Total Experience'): o[c]=num(o[c],errors='coerce')
    o['role']=o.jobdesc.str.strip().map({'TEACHER':'teacher','Charter School Teacher':'teacher','RESOURCE TEACHER':'teacher','COUNSELOR':'counselor','LIBRARIAN/MEDIA CONS':'librarian','REGISTERED NURSE':'nurse','PSYCHOLOGIST':'psychologist','SPEECH LANG PATHOLOGY':'speech pathologist','SPEECH LANG THERAPIST':'speech pathologist','SOCIAL WORKER':'social worker','OCCUPATIONAL THERAP':'occupational therapist','Teacher Trainer/Instructional Coach':'instructional coach','ASST/VICE PRINCIPAL':'assistant principal','Principal/Headmaster/Headmistress/Head of School':'principal'})
    o=o[o.role.notna()&(o['base salary']>0)].copy();o['did']=o.County.str.strip()+'-'+o.District.str.strip()
    n=num(o.Site,errors='coerce').fillna(0);o['lv']=None
    for a,b,v in((100,499,'Elementary'),(500,699,'Middle'),(700,799,'High'),(930,949,'Elementary'),(970,979,'Elementary'),(950,960,'Middle'),(980,985,'Middle'),(961,969,'High'),(986,996,'High')): o.loc[n.between(a,b),'lv']=v
    sd=o['subject desc'].fillna('').str.strip();T=o.role=='teacher'
    kk=sd.str.contains('^PREKIND|^KINDERG|^TRANS. KINDER')&T;o['g']=np.where(sd.str.contains('^PREKIND')&T,'PreK',np.where(kk,'K',None));o.loc[kk,'lv']='PreK-K'
    def su(x):
        if x in('','NONSUBJECT','Alternate Course Codes','Internship I','Internship II'): return None
        return next((k for k,p in OKS.items() if re.search(p,x)),'Other')
    o['su']=sd.map({x:su(x) for x in sd.unique()});o.loc[o['OCAS program code'].astype(str).str.strip()=='239','su']='Special education';o.loc[~T,'su']=None
    k=['staff id','did','role'];o['w']=o.fte.fillna(0)
    g=o.groupby(k).agg(fte=('fte','sum'),pay=('base salary','sum'),district=('District Name','first'),county=('County Name','first'),degree=('degree desc','first'),years=('Total Experience','max'))
    g['level']=level(o,k);a=top(o,k,'su','w');g['subject']=a.su.where(a.w>.5*a.tot);mx=(a.known>.5*a.tot)&~(a.w>.5*a.tot);g.loc[mx[mx].index,'subject']='Multiple subjects'
    a=top(o,k,'g','w');g['grade']=a.g.where(a.w>.5*a.tot);a=top(o,k,'Site','w');g['school_id']=a.Site;g['title']=top(o,k,'subject desc','w')['subject desc'];g=g.reset_index()
    sn=o.assign(school_id=o.Site).drop_duplicates(['did','school_id'])[['did','school_id','School Name']].rename(columns={'School Name':'school'});g=g.merge(sn,on=['did','school_id'],how='left');g['school']=g.school.str.strip().str.title()
    g=g[g.fte.between(.95,1.05)&(g.pay>=30000)]
    g['degree']=g.degree.str.strip().map({'Bachelor':'BA','Master':'MA','Doctor':'PHD','Ed Spec or Prof Dipl':'EDS'}).fillna('Other')
    g['district']=g.district.str.strip().str.title();g['county']=g.county.str.strip().str.title();return g.drop(columns=['staff id','fte'])
