"""Pennsylvania: Professional Personnel Individual Staff Report. Grades and subject are in the assignment title."""
import re

import numpy as np
import pandas as pd

from ..common import links, num, save, sheet, school_year, end_year

PLACE, STATE, SOURCE, KIND = "PA", "PA", "pa-staff", "base"
PAGE = "https://www.pa.gov/agencies/education/data-and-reporting/school-staff/professional-and-support-personnel"
DROP = ("Last Name", "First Name", "Middle Name", "Suffix", "Gender", "Race.*")


def find():
    hits = [(m[1], u) for u in links(PAGE) if (m := re.search(r"individual/(20\d\d-\d\d)[^/]*individual%20staff\.xlsx", u, re.I))]
    return max(hits)


def fetch(url, work, year):
    save(url, work / "staff.xlsx")


def basis(year, work):
    return "annual salary, full-time active staff"


def load(work, year):
    p=sheet(work/'staff.xlsx',drop=DROP);p['pay']=num(p['Annual Salary'],errors='coerce')
    p=p[(p['Primary Assignment']=='Yes')&(p.Status=='Active')&(p['FT/PT']=='Full Time')&(p.pay>=18500)].copy()
    a=p['Assignment Description'].str.strip();cat=p['Category Description'];pos=p['Position Description'].fillna('')
    r=pd.Series(None,index=p.index,dtype=object);r[cat=='Classroom Teachers']='teacher'
    r[a.str.startswith('Speech Correction')]='speech pathologist'
    for k,v in {'Secondary School Counselor':'counselor','Elementary School Counselor':'counselor','School Nurse':'nurse','School Psychologist':'psychologist','School Social Worker':'social worker','Occupational Therapist':'occupational therapist','Physical Therapist':'physical therapist'}.items(): r[a==k]=v
    r[a.str.startswith('Library Sciences')]='librarian';r[a.str.startswith('Diagnostic/Prescriptive Reading')]='reading specialist'
    r[a.str.startswith('English as Second Language, K-12 Resource')]='teacher'      # the state files them outside classroom teachers; other states' ESL teachers count as teachers
    r[a.str.contains('Staff Coach')]='instructional coach'
    r[a.str.fullmatch('(Elementary|Secondary|Middle School) Principal')]='principal';r[a.str.startswith('Assistant or Vice')]='assistant principal'
    def gr(x):
        for k,g in((r'\bPre ?K(indergarten)? ?-? ?12|K-12','PreK-12'),(r'age 4|Pre Kindergarten','PreK'),(r'age 5','K'),(r'1-3','1-3'),(r'Grades 4-6','4-6'),(r'7-9|Middle (Level|School)','7-9'),(r'10-12','10-12'),(r'\b[67]-12|Secondary','7-12'),(r'PreK-6|K-6|Elementary','PreK-6')):
            if re.search(k,x): return g
    p['role']=r;p=p[p.role.notna()].drop_duplicates(['Public ID','AUN','role']).copy();a=p['Assignment Description'].str.strip()
    um={x:gr(x) for x in a.unique()};p['grade']=a.map(um)
    p.loc[a.str.contains('Middle School Principal|Middle School Principal'),'grade']=None
    L={'PreK-12':'Multiple','PreK':'PreK-K','K':'PreK-K','1-3':'Elementary','4-6':'Elementary','PreK-6':'Elementary','7-9':'Middle','10-12':'High','7-12':'Secondary'}
    p['level']=p.grade.map(L);p.loc[a.str.contains('Middle School Principal'),'level']='Middle'
    ps=p['Position Description'].fillna('');no=p.level.isna()&(p.role=='teacher')&~a.str.startswith('Special Ed, Life Skills')
    p.loc[no&ps.str.startswith('Secondary'),'level']='Secondary';p.loc[no&ps.str.startswith('Elementary'),'level']='Elementary'
    def su(x):
        for k,s in((r'^Special Ed|Hearing Impaired|Visually Impaired','Special education'),(r'English as Second','Bilingual/ESL'),(r'Blue Print','Career/technical'),(r'^(Kindergarten|Pre Kindergarten|Elementary, )','Elementary classroom'),(r'Gifted|Instructional Support|Alternative Education|Alternate Education Program|Driver|Environmental Ed|ROTC|Safety|Citizenship$^','Other'),
          (r'^(Business Education|Family/Consumer|Technology Education|Industrial|Home Economics|Agricultur|Accounting|Office Tech|Other Business)','Career/technical'),(r'Computer Science','Career/technical'),
          (r'Math','Math'),(r'English|Reading|^Speech$|Journalism','English'),(r'Social S|History|Government|Economics|Psychology, Social|Geography|Sociology|Anthropology|Citizenship|Philosophy','Social studies'),
          (r'^(Biology|Chemistry|Physics|General Science|Earth and|Physical Science|Life Science|Science|Middle Level Science|Alternate Education, .*Science|Planetarium|Psychology, Interdis)','Science'),
          (r'^(Spanish|French|German|Latin|Chinese|Italian|Japanese|Arabic|Russian|Portuguese)','World languages'),(r'^(Art|Music|Dance|Drama)\b','Arts/music'),(r'Physical Education|^Health$','PE/health')):
            if re.search(k,x): return s
        return 'Career/technical'
    p['subject']=np.where(p.role=='teacher',a.map({x:su(x) for x in a.unique()}),None)
    dg={"Master's degree":'MA',"Bachelor's (Baccalaureate) degree":'BA','Doctoral degree':'PHD',"Specialist's degree (Ed.S.)":'EDS'}
    return pd.DataFrame(dict(did=p.AUN,district=p.LEAName,county=p.LEACounty,role=p.role,degree=p['Degree Description'].str.strip().map(dg).fillna('Other'),years=num(p['Years In ED'],errors='coerce'),here=num(p['Years In LEA'],errors='coerce'),pay=p.pay,level=p.level,subject=p.subject,grade=p.grade,school_id=p['School Location  Number'],school=p.School,title=p['Assignment Description'].str.strip()))
