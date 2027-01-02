"""Wisconsin: Public All Staff Report, one row per assignment."""
import re

import numpy as np
import pandas as pd

from ..common import end_year, level, save, sheet, text, top

import subprocess
import time

PLACE, STATE, SOURCE, KIND = "WI", "WI", "wi-staff", "base"
PAGE = "https://publicstaffreports.dpi.wi.gov/PubStaffReport/Public/PublicReport/AllStaffReport"
DROP = ("Last Name", "First Name", "Entity ID", "Gender", "RaceEthnicity", ".*Mailing.*")


def find():
    y = max(re.findall(r'"Text":"(\d{4}) - \d{4}","Value":"(\d{4})"', text(PAGE)), key=lambda x: x[1])
    return f"{y[0]}-{y[1][2:]}", PAGE + "#" + y[1]


def fingerprint(url):
    return url          # the export is made on request, so only a new year counts as new


def fetch(url, work, year):
    """The site's own export button: open the page, keep its cookie, ask for the year with every filter empty."""
    e, jar = end_year(year), str(work / "jar")
    export = f"{PAGE}Download?selectedYear={e}&hiringLea=&workingLea=&position=&assignmentArea=&licenseType=&firstNameContains=&lastNameContains=&criteria=Selected%20Year:%20{e - 1}%20-%20{e}"
    for left in (2, 1, 0):      # the server sometimes drops the connection; a refusal is not retried
        try:
            save(PAGE, work / "page.html", "-c", jar)
            save(export, work / "wi.xlsx", "-b", jar)
            return
        except OSError:
            if not left:
                raise
            time.sleep(20)


def basis(year, work):
    return "total contract salary, full-time staff (0.95 FTE or more, 170 days or more)"


def staff(work):
    d = sheet(work / "wi.xlsx", drop=DROP)
    return d.apply(lambda c: c.str.strip()).where(lambda x: x != "None", None)


WR={'53':'teacher','54':'counselor','87':'librarian','75':'nurse','76':'nurse','55':'psychologist','84':'speech pathologist','50':'social worker','59':'physical therapist','63':'occupational therapist','51':'principal','52':'assistant principal','17':'reading specialist'}
def wsub(a):
    n=int(a[:4]);t=a.lower()
    if n==50: return 'Elementary classroom'
    if 800<=n<=899: return 'Special education'
    if n==395: return 'Bilingual/ESL'
    if n==325: return 'Arts/music'
    if 300<=n<=320: return 'English'
    if 340<=n<=394: return 'World languages'
    if n in(404,405): return 'Career/technical'
    if 400<=n<=420: return 'Math'
    if n in(530,910): return 'PE/health'
    if 500<=n<=560: return 'Arts/music'
    if 600<=n<=649: return 'Science'
    if 700<=n<=799 and n!=778: return 'Social studies'
    if 200<=n<=299 or n in(911,930): return 'Career/technical'
    return None if n==0 else 'Other'
def load(work, year):
    d=staff(work);d['did']=d['Hire Agency'].str[:4];d['w']=pd.to_numeric(d['Assignment FTE'],errors='coerce').fillna(0);k=['Research Id','did']
    c=d[d['Total Salary'].notna()&(d['Contract Hire Agency']==d['Hire Agency'])].assign(pay=lambda x:pd.to_numeric(x['Total Salary'].str.replace(r'[$,]','',regex=True)),days=lambda x:pd.to_numeric(x['Contract Days'],errors='coerce'))
    one=c.groupby(k).pay.nunique();print('WI people with two contracts in one district',(one>1).sum());c=c[c.set_index(k).index.isin(one[one==1].index)].drop_duplicates(k)
    pos=d['Assignment Position'].str[:2];a=d[d['Assignment Staff Category'].str[:1].isin(['0','1'])&(d['Assignment Subcontracted']!='Y')&(d['Assignment Long Term Substitute']!='Y')].copy();a['role']=a['Assignment Position'].str[:2].map(WR)
    area=a['Assignment Area'].fillna('').str[7:]
    a.loc[a.role.isin(['occupational therapist','physical therapist'])&area.str.contains('Assistant'),'role']=None          # therapy assistants are another job
    a.loc[(a.role=='teacher')&area.str.contains('Substitute|^Intern$'),'role']=None
    tot=a.groupby(k).w.sum();r=a[a.role.notna()].groupby(k+['role']).w.sum().reset_index().sort_values('w',ascending=False).drop_duplicates(k).set_index(k);r['tot']=tot
    r=r[(r.w>.5*r.tot)&r.tot.between(.95,1.1)];a=a.merge(r.reset_index()[k+['role']],on=k+['role'])
    LV={'K3':'PreK-K','K4':'PreK-K','PK':'PreK-K','KG':'PreK-K',**{f'{i:02d}':'Elementary' if i<6 else 'Middle' if i<9 else 'High' for i in range(1,13)}};SL={'6':'Elementary','5':'Middle','4':'Middle','3':'High'}
    def lv(g,s):
        z={LV.get(x.strip()) for x in g.split(',')}-{None} if isinstance(g,str) else set()
        if len(z)==1: return next(iter(z))
        if z=={'PreK-K','Elementary'}: return 'Elementary'
        if z=={'Middle','High'}: return 'Secondary'
        return SL.get(s[:1]) if isinstance(s,str) else None
    a['lv']=[lv(g,s) for g,s in zip(a['Assignment Grades Served'],a['Assignment Work School Level'])]
    a['g']=a['Assignment Grades Served'].where(a['Assignment Grades Served'].str.fullmatch(r'\w\w',na=False)).replace({'KG':'K','K4':'PreK','K3':'PreK','PK':'PreK'}).str.lstrip('0')
    T=a.role=='teacher';a['su']=np.where(~T,None,np.where(a['Assignment Staff Category'].str[:1]=='0','Special education',a['Assignment Area'].map(lambda x:wsub(x) if isinstance(x,str) else None)));a['su']=a.su.where(a.su.notna(),None)
    a['sid']=a['Assignment Work School'].str[:4].where(a['Assignment Work School'].str.match(r'\d{4} - ',na=False)&(a['Assignment Work Agency']==a['Hire Agency']));a['title']=a['Assignment Position'].str[5:]+': '+a['Assignment Area'].fillna('').str[7:]
    a.loc[a.w==0,'w']=.001;r['level']=level(a,k)
    x=top(a,k,'su','w');r['subject']=x.su.where(x.w>.5*x.tot);m=(x.known>.5*x.tot)&~(x.w>.5*x.tot);r.loc[r.index.isin(m[m].index),'subject']='Multiple subjects'
    x=top(a,k,'g','w');r['grade']=x.g.where(x.w>.5*x.tot);x=top(a,k,'sid','w');r['school_id']=x.sid.where(x.w>.5*x.tot);r['title']=top(a,k,'title','w').title
    r=r.join(c.set_index(k)[['pay','days','Contract High Degree','Contract Local Experience','Contract Total Experience','Hire Agency']],how='inner').reset_index()
    n0=len(r);r=r[(r.pay.between(30000,250000))&(r.days>=170)];print('WI',n0,'full time, kept',len(r))
    sn=a.drop_duplicates(['did','sid']).set_index(['did','sid'])['Assignment Work School'].str[7:];r['school']=[sn.get((x,y)) if isinstance(y,str) else None for x,y in zip(r.did,r.school_id)]
    cy=d[d['Work Agency Type'].str[:2]=='03'].drop_duplicates('did').set_index('did')['Assignment Work County'].str[5:]
    return pd.DataFrame(dict(did=r.did,district=r['Hire Agency'].str[7:],county=r.did.map(cy),role=r.role,title=r.title,level=r.level,subject=r.subject,grade=r.grade,school_id=r.school_id,school=r.school,degree=r['Contract High Degree'].str[:1].map({'5':'MA','4':'BA','7':'PHD','6':'EDS'}).fillna('Other'),years=pd.to_numeric(r['Contract Total Experience'],errors='coerce'),here=pd.to_numeric(r['Contract Local Experience'],errors='coerce'),pay=r.pay))
