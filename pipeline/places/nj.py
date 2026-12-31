"""New Jersey: the state's staff data on its open data portal. A new dataset appears for each school year."""
import json
import re
import urllib.parse

import numpy as np
import pandas as pd

from ..common import save, text

PLACE, STATE, SOURCE, KIND = "NJ", "NJ", "nj-staff", "base"
HOST = "data.nj.gov"
CODES = "https://www.nj.gov/education/sleds/keydocs/docs/County_District_School_Code_List.xlsx"
JOBS = "https://www.nj.gov/education/sleds/keydocs/docs/Job%20Codes%20and%20Job%20Code%20Subcategories.xlsx"
# The scrambled staff id is never asked for.
COLUMNS = "sub_dist,status,staff_total_salary,prior_exp_years,years_nj,years_lea,cc_assigned_1,dist_assigned_1,sch_assigned_1,fte_1,jobcode_1,job_subcateg_1,agegrp_1,creden_1,jobcode_2,fte_2,sch_assigned_2,jobcode_3,fte_3"


def find():
    q = urllib.parse.urlencode({"domains": HOST, "q": "NJDOE", "limit": 100})
    hits = []
    for r in json.loads(text(f"https://api.us.socrata.com/api/catalog/v1?{q}"))["results"]:
        m = re.fullmatch(r"NJDOE_STAFFDATA_SchoolYear ?(\d\d)(\d\d)", r["resource"]["name"])
        if m:
            hits.append((f"20{m[1]}-{m[2]}", f"https://{HOST}/d/{r['resource']['id']}"))
    return max(hits)


def fingerprint(url):
    return str(json.loads(text(f"https://{HOST}/api/views/{url.rsplit('/', 1)[1]}.json"))["rowsUpdatedAt"])


def fetch(url, work, year):
    q = urllib.parse.urlencode({"$select": COLUMNS, "$limit": 1000000})
    save(f"https://{HOST}/resource/{url.rsplit('/', 1)[1]}.csv?{q}", work / "staff.csv")
    save(CODES, work / "codes.xlsx")
    save(JOBS, work / "jobs.xlsx")


def basis(year, work):
    return "annualized salary, public school staff active and full-time (0.95 FTE or more); private schools for students with disabilities left out; the state does not say whether stipends are included"


def load(work, year):
    d=pd.read_csv(work/'staff.csv',dtype=str); n0=len(d)
    J=pd.read_excel(work/'jobs.xlsx',dtype=str,header=None).dropna(how='all'); T={}
    for r in J.values.tolist():
        s=[x.strip() for x in r if x==x]
        if len(s)>1 and re.fullmatch(r'\d{3,4}',s[0]):
            t=s[2] if re.fullmatch(r'\d{4}',s[1]) else s[1]
            T[s[0].zfill(4)]=re.sub(r'\s+',' ',t)
            if re.fullmatch(r'\d{4}',s[1]): T.setdefault(s[1],re.sub(r'\s+',' ',t)) # codes renumbered after 2023-24
    ROLE={'3101':'counselor','0002':'counselor','3105':'librarian','3106':'librarian','0003':'librarian','0044':'librarian','3111':'occupational therapist','0004':'occupational therapist','3112':'physical therapist','0005':'physical therapist',
    '3114':'nurse','3115':'nurse','0007':'nurse','0008':'nurse','3116':'psychologist','0009':'psychologist','3117':'social worker','0010':'social worker','3119':'reading specialist','0012':'reading specialist','3120':'speech pathologist','0013':'speech pathologist','2410':'instructional coach'}
    def role(c):
        if c!=c: return None
        if c in ROLE: return ROLE[c]
        n=int(c)
        if 201<=n<=262: return 'principal' if n%10==1 else 'assistant principal'
        if 1000<=n<=2799 or 707<=n<=710 or c in('3136','0038','3140','0045'): return 'teacher'
        return None
    def subj(c,k):
        n=int(c)
        if k in('3','4','5') or 707<=n<=710: return 'Special education'
        if k=='2' or n in(1485,1486): return 'Bilingual/ESL'
        if n in(1000,1001,1003,1004,1007): return 'Elementary classroom'
        if n in(1015,1106,1401,1405,1408,1411,1412,1500): return 'English'
        if n in(1016,1102,1901,1904,1907): return 'Math'
        if n in(1017,1103) or n in(2202,2205,2206,2214,2231,2235,2236): return 'Science'
        if n in(1018,1104,1308) or 2302<=n<=2391: return 'Social studies'
        if 1105<=n<=1191 or 1505<=n<=1599: return 'World languages'
        if 1200<=n<=1286 or n in(1441,1451) or 2100<=n<=2130: return 'Arts/music'
        if 1607<=n<=1645: return 'PE/health'
        if 1301<=n<=1387 or 1700<=n<=1897 or 2501<=n<=2721: return 'Career/technical'
        if n in(2400,2401,2405,2406,2411,2412): return None
        return 'Other'
    def lvl(c):
        n=int(c)
        if n in(1000,1003): return 'PreK-K'
        if n in(1001,1004,1015,1016,1017,1018,231,232): return 'Elementary'
        if 1102<=n<=1191 or n in(211,212,221,222): return 'Middle'
        if n in(201,202): return 'High'
    GR={1000:'PreK',1001:'K-8',1003:'K',1004:'K-5'}
    C=pd.read_excel(work/'codes.xlsx',sheet_name='CDS Codes',dtype=str,header=1).dropna(subset=['DistrictCode'])
    def glev(g):
        if not isinstance(g,str): return None
        z=set()
        for x in g.split():
            z.add('PreK-K' if x[-1] in 'FH' else ('Elementary' if int(x)<6 else 'Middle' if int(x)<9 else 'High') if x.isdigit() else None)
        z-={None}
        if len(z)==1: return z.pop()
        if z=={'PreK-K','Elementary'}: return 'Elementary'
        if z=={'Middle','High'}: return 'Secondary'
        return 'Multiple' if z else None
    C['L']=C.OFFICIAL_GRADE_LEVEL.map(glev)
    C['DistrictCode']=C.DistrictCode.str.zfill(4); C['SchoolCode']=C.SchoolCode.str.zfill(3)
    S=C.drop_duplicates(['DistrictCode','SchoolCode']).set_index(['DistrictCode','SchoolCode']); DN=C.drop_duplicates('DistrictCode').set_index('DistrictCode')
    log={'rows in file':n0}
    d=d[d.status=='A'].copy(); log['active']=len(d)
    for i in(1,2,3): d[f'r{i}']=d[f'jobcode_{i}'].map(role); d[f'f{i}']=pd.to_numeric(d[f'fte_{i}'],errors='coerce').fillna(0)
    d['tot']=d.f1+d.f2+d.f3
    d=d[d.r1.notna()]; log['main job is a role we track']=len(d)
    same=d.f1+np.where(d.r2==d.r1,d.f2,0)+np.where(d.r3==d.r1,d.f3,0)
    d=d[(d.tot.between(.95,1.1))&(same>.5*d.tot)]; log['full time (0.95 to 1.1 FTE) and mostly in that role']=len(d)
    d['pay']=pd.to_numeric(d.staff_total_salary,errors='coerce'); log['no salary']=int(d.pay.isna().sum()); d=d[d.pay.notna()]
    log['under $30,000']=int((d.pay<30000).sum()); log['over $300,000']=int((d.pay>300000).sum()); d=d[d.pay.between(30000,300000)]
    o=pd.DataFrame(index=d.index); 
    o['did']=d.sub_dist.str.zfill(4);o['district']=o.did.map(DN.DistrictName);o['county']=o.did.map(DN.CountyName).str.title()
    U=pd.read_excel(work/'codes.xlsx',sheet_name='Updates',dtype=str,header=1).dropna(subset=['District Name']); U=U.drop_duplicates('District Code').set_index('District Code')
    for a,b in(('district','District Name'),('county','County Name')): o[a]=o[a].fillna(o.did.map(U[b]))
    o['county']=o.county.str.title()
    o['district']=o.district.fillna('District '+o.did)
    own=d.dist_assigned_1.str.zfill(4)==o.did; sc=d.sch_assigned_1.str.zfill(3)
    ok=own&sc.notna()&~sc.isin(['000','900'])
    k=pd.MultiIndex.from_arrays([o.did,sc.fillna('')])
    nm=S.SchoolName.reindex(k).values; o['school_id']=np.where(ok&pd.notna(nm),sc,None);o['school']=np.where(ok,nm,None)
    o['role']=d.r1;o['title']=d.jobcode_1.map(T)
    T1=d.r1=='teacher'
    o['level']=[lvl(c) or (g if a and isinstance(g,str) else None) for c,g,a in zip(d.jobcode_1,S.L.reindex(k).values,ok)]
    o['grade']=[GR.get(int(c)) if t else None for c,t in zip(d.jobcode_1,T1)]
    s1=[subj(c,x) if t else None for c,x,t in zip(d.jobcode_1,d.job_subcateg_1,T1)]
    o['subject']=np.where(d.f1>.5*d.tot,s1,None)
    o['degree']=None
    for a,b in(('years','prior_exp_years'),('years_in_district','years_lea')):
        v=pd.to_numeric(d[b],errors='coerce'); o[a]=v.where(v<=60)
    o['pay']=d.pay;o['total_pay']=np.nan
    log['rows written']=len(o); log['no district name']=int(o.district.isna().sum())
    for a,b in log.items(): print(a,b)
    assert not (set(o.columns)&{'deidentifier','name'})
    o=o[~pd.to_numeric(o.did,errors='coerce').between(8200,8499)].copy() # private special education schools; charters stay
    m=o.did=='6183';o.loc[m,'district']='Trenton STEM-to-Civics Charter School';o.loc[m,'county']='Charters'
    print('public only',len(o));return o
