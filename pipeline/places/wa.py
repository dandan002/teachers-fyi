"""Washington: S-275 final personnel database. Grade group, duty and program are on every assignment."""
import re

import numpy as np
import pandas as pd

from ..common import DATA, level, links, num, save, top

import subprocess

PLACE, STATE, SOURCE, KIND = "WA", "WA", "wa-s275", "base"
PAGE = "https://ospi.k12.wa.us/safs-data-files"
KEEP = ["codist", "cert", "hdeg", "exp", "certfte", "certbase", "tfinsal", "prog", "droot", "grade", "bldgn", "assfte"]


def find():
    hits = [(f"{m[1]}-{m[2][2:]}", u) for u in links(PAGE) if (m := re.search(r"(20\d\d)-(20\d\d).?final.?s-?275", u, re.I))]
    return max(hits)


def fetch(url, work, year):
    save(url, work / "s275.zip")
    subprocess.run(["unzip", "-oq", str(work / "s275.zip"), "-d", str(work / "db")], check=True)


def basis(year, work):
    return "base contract at 1.0 FTE; median_total adds supplemental pay"


def staff(work):
    db = next((work / "db").rglob("*.accdb"))
    table = subprocess.run(["mdb-tables", "-1", str(db)], capture_output=True, text=True, check=True).stdout.split("\n")[0]
    p = subprocess.Popen(["mdb-export", str(db), table], stdout=subprocess.PIPE)
    return pd.read_csv(p.stdout, dtype=str, usecols=KEEP)     # names, sex and race are never read


def names():
    """District names: as already used here, then the federal directory for new districts."""
    old = pd.read_parquet(DATA / "records/teacher-records.parquet", columns=["place", "did", "district", "county"])
    old = old[old.place == PLACE].drop_duplicates("did")[["did", "district", "county"]]
    f = sorted((DATA / "nces").glob("ccd_lea_029*.csv"))[-1]
    c = pd.read_csv(f, dtype=str, encoding="latin1", usecols=["ST", "LEA_NAME", "ST_LEAID"])
    c = c[c.ST == STATE]
    new = pd.DataFrame(dict(did=c.ST_LEAID.str[3:], district=c.LEA_NAME, county=None))
    return pd.concat([old, new[~new.did.isin(old.did)]]).drop_duplicates("did")


def wrong_base(d):
    """Districts whose base pay is far above total pay for most staff. Hoquiam (14028) in 2025-26 listed about twice total pay."""
    r = (d.pay / d.total).replace(np.inf, np.nan).groupby(d.did).median()
    bad = sorted(r[r > 1.3].index)
    print("WA districts left out, base pay above total pay:", bad)
    return bad


def load(work, year):
    w=staff(work)
    for c in('certbase','certfte','assfte','exp','tfinsal'): w[c]=num(w[c],errors='coerce')
    w=w[w.cert.notna()&(w.cert.str.strip()!='')]
    w['role']=w.droot.map({'31':'teacher','32':'teacher','33':'teacher','34':'teacher','41':'librarian','42':'counselor','47':'nurse','43':'occupational therapist','44':'social worker','45':'speech pathologist','46':'psychologist','48':'physical therapist','21':'principal','23':'principal','22':'assistant principal','24':'assistant principal'})
    k=['cert','codist'];z=w[w.role.notna()].copy()
    s=z.groupby(k+['role']).assfte.sum().reset_index().sort_values('assfte',ascending=False).drop_duplicates(k)
    f=w.drop_duplicates(k)[k+['certbase','certfte','exp','hdeg','tfinsal']];s=s.merge(f,on=k);s=s[(s.assfte>0.5*s.certfte)&s.certfte.between(.95,1.05)&(s.certbase>20000)]
    z=z.merge(s[k+['role']],on=k+['role']);z['w']=z.assfte
    G=z.grade.fillna('').str.strip();z['g']=G.map({'P':'PreK','T':'TK','K':'K','E':'1-6','M':'7-8','H':'9-12',**{str(i):str(i) for i in range(1,7)}})
    z['lv']=z.g.map(lambda g:None if not isinstance(g,str) else {'PreK':'PreK-K','TK':'PreK-K','K':'PreK-K','7-8':'Middle','9-12':'High'}.get(g,'Elementary'))
    z.loc[z.droot.isin(['21','22']),'lv']='Elementary';z.loc[z.droot.isin(['23','24']),'lv']='Secondary'
    pr=z['prog'].str.strip();z['su']=None
    z.loc[z.droot=='31','su']='Elementary classroom';z.loc[pr.isin(['31','34','38','39','45','46']),'su']='Career/technical';z.loc[pr.isin(['64','65']),'su']='Bilingual/ESL';z.loc[pr.isin(['21','22','23','24','25','26','29']),'su']='Special education'
    z.loc[z.role!='teacher','su']=None
    s=s.set_index(k);s['level']=level(z,k)
    a=top(z,k,'su','w');s['subject']=a.su.where(a.w>.5*a.tot)
    a=top(z,k,'g','w');s['grade']=a.g.where(a.w>.5*a.tot);a=top(z,k,'bldgn','w');s['school_id']=a.bldgn;s=s.reset_index()
    d=pd.DataFrame(dict(did=s.codist,role=s.role,degree=s.hdeg.str.strip().str.upper().map({'M':'MA','B':'BA','D':'PHD'}).fillna('Other'),years=s.exp,pay=s.certbase/s.certfte,total=s.tfinsal,level=s.level,subject=s.subject,grade=s.grade,school_id=s.school_id))
    d=d.merge(names(),on='did')
    d=d[~d.did.isin(wrong_base(d))]
    return d[(d.pay<=250000)|(d.role.isin(['principal','assistant principal'])&(d.pay<=1.2*d.total))]
