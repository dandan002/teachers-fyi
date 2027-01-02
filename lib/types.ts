/** Posted schedule pay at each of YEARS (lib/pay.ts), then the top step. */
export type Steps = (number | null)[];
export type Posted = {
  y: string; // school year
  b: Steps; // bachelor's
  b30?: Steps; // bachelor's and 30 credits
  m?: Steps; // master's
  m30?: Steps; // master's and 30 credits
  s?: Steps; // specialist
  d?: Steps; // doctorate
  u: string; // source link
  f?: string; // s: years read off step order, l: bachelor's lane is a best guess
};
/** One paid figure: [pay, staff counted, 25th percentile, 75th percentile]. */
export type PaidCell = [number, number | null, number?, number?];
/** Years taught, as the state groups them: "0", "6-10" or "31+". early and late are Delaware's, which gives no years. */
export type Band = "All" | "early" | "late" | `${number}` | `${number}-${number}` | `${number}+`;
export type Degree = "b" | "b30" | "m" | "m30" | "s" | "d";
export type PaidDegree = "a" | "b" | "b30" | "m" | "m30" | "s" | "d";
export type PaidRole = Partial<Record<PaidDegree, Partial<Record<Band, PaidCell>>>>;
export type StaffRole = "teacher" | "counselor" | "librarian" | "nurse";

export type District = {
  i: string;
  n: string;
  c?: string; // county
  t?: string; // city
  x?: number;
  y?: number;
  z?: number; // schools, used to decide which pins show first
  p?: Partial<Record<StaffRole, Posted>>;
  a?: Partial<Record<StaffRole, PaidRole>>;
  ay?: string;
  au?: string; // source of the paid figures, when it isn't the state's
  an?: string; // and what they cover
  l?: { y: string; url: string; note: string; a?: Partial<Record<StaffRole, PaidRole>> }; // medians from its own staff records, beside the state's averages
  o?: Partial<Record<"teacher" | "admin" | "support", number>>; // the state's own published figure for the whole district
};
export type StateData = {
  a: string;
  kind: "median" | "average";
  paidNote: string;
  paidUrl: string;
  postedNote: string;
  /** Where paid figures come from staff records, what the state publishes itself. only: roles the records don't name. */
  own?: { kind: "median" | "average"; y: string; note: string; url: string; only: Role[] };
  est?: 1; // paid figures are worked out from federal finance data
  roles?: Partial<Record<Role, StatePay>>; // statewide figures somebody else reports for other jobs
  local?: string[]; // lists filled only by single districts' staff records, as medians ("teacher." is teachers by grades)
  from?: Partial<Record<Role, { y: string; url: string; note: string }>>; // jobs whose district figures have their own source
  avg?: StatePay; // the statewide figure, where it isn't worked out from the districts below
  bands?: Band[]; // where the state groups years its own way
  statewide?: Partial<Record<StaffRole, Posted & { n: string }>>;
  /** Lists in r/{state}-{code}.json, and whether each holds medians or averages. */
  detail?: Partial<Record<Role, "median" | "average">>;
  towns: [string, number, number][]; // places with schools but no district office
  districts: District[];
};
/** A schedule as printed: r is the row labels, l the lanes with one figure per row. */
export type Sheet = { y: string; u: string; yrs?: 1; counted?: 1; r: string[]; l: [string, (number | null)[]][] };
/** A district's own page: schedules, flat extras, and pay with staff counts by job, subject and grades. */
export type Full = {
  s?: Partial<Record<StaffRole, Sheet | "teacher">>;
  x?: [string, number][];
  j?: Record<string, [number, number | null]>;
  k?: Record<string, [number, number | null]>; // the same, from the district's own staff records
};
/** district id, then grades ("" is every grade) */
export type Detail = Record<string, Partial<Record<Grades, PaidRole>>>;
/** Pay for a role across a whole place, worked out from individual staff records. d: it is one district. x: extra pay is included. */
export type RolePlace = { id: string; n: string; a: string; d?: string; y: string; note: string; x?: 1 };
export type RolePlaces = {
  places: RolePlace[];
  /** role, then "" or the split, such as "g:elem", "d:m" or "g:elem d:m", then place */
  pay: Partial<Record<Role, Record<string, Record<string, PaidCell>>>>;
  /** states that publish their own figure for the role, with no records behind it */
  published: Partial<Record<Role, string[]>>;
  /** role, then state: figures the state or a survey gives, which can't be ranked with records */
  stated: Partial<Record<Role, Record<string, StatePay>>>;
};
/** Our own state figure, or by "state", one somebody else reports: who (w), what it covers (note) and its page (u). y: first and last school year. n: 0 when nobody says. g: a rougher estimate. x: extra pay is included. m: a median, not an average. */
export type StatePay = { v: number; y: string[]; n: number; by: "teachers" | "districts" | "state"; g?: 1; x?: 1; m?: 1; w?: string; note?: string; u?: string };
export type StateRow = { n: string; a: string; avg?: StatePay; st?: StatePay; posted: number; paid: number; total: number };
/** name, state, id, city, lon, lat, schools */
export type IndexRow = [string, string, string, string, number | null, number | null, number];
export type SchoolRow = [string, string, number?, number?]; // name, district id, then average teacher pay and teachers where federal data has them

export type Subject = "elemclass" | "sped" | "biling" | "math" | "science" | "english" | "social" | "languages" | "arts" | "pe" | "cte";
export type Role = StaffRole | Subject | "principal" | "asstprincipal" | "psychologist" | "speech" | "socialworker" | "ot" | "pt" | "coach" | "reading" | "support" | "admin" | "prinap";
export type Grades = "" | "prek" | "elem" | "middle" | "high" | "secondary";
export type Filters = {
  loc: string; // "us" or a state code
  near: string; // city, about 30 miles around it
  county: string;
  district: string;
  school: string;
  role: Role;
  grades: Grades; // teachers only
  degree: "" | Degree;
  min: number;
  exp: number; // years taught; -1 is everyone (paid only), 99 the top step
  kind: "" | "posted" | "paid"; // "" lets the state decide
  metric: "avg" | "st"; // national map
  open: string; // the district whose page is showing
};
export type FilterKey = keyof Filters;
/** name, state, schools */
export type CountyRow = [string, string, number];
export type PlaceIndex = { districts: IndexRow[]; counties: CountyRow[]; towns: CountyRow[] };
