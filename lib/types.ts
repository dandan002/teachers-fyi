/** Posted schedule pay: new, 5, 10, 20 years and the top step. */
export type Steps = (number | null)[];
export type Posted = {
  y: string; // school year
  b: Steps; // bachelor's
  m?: Steps; // master's
  u: string; // source link
  f?: string; // s: years read off step order, l: bachelor's lane is a best guess
};
/** One paid figure: [pay, staff counted, 25th percentile, 75th percentile]. */
export type PaidCell = [number, number | null, number?, number?];
export type Band = "All" | "0" | "1-5" | "6-10" | "11-20" | "21-30" | "31+";
export type PaidDegree = "a" | "b" | "m";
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
};
export type StateData = {
  a: string;
  kind: "median" | "average";
  paidNote: string;
  paidUrl: string;
  postedNote: string;
  statewide?: Partial<Record<StaffRole, Posted & { n: string }>>;
  districts: District[];
};
export type StateRow = { n: string; a: string; avg: number; st: number; posted: number; paid: number; total: number };
/** name, state, id, city, lon, lat, schools */
export type IndexRow = [string, string, string, string, number | null, number | null, number];
export type SchoolRow = [string, string]; // name, district id

export type Role = StaffRole | "sped" | "biling";
export type Filters = {
  loc: string; // "us" or a state code
  near: string; // city, about 30 miles around it
  county: string;
  district: string;
  school: string;
  role: Role;
  degree: "" | "b" | "m";
  min: number;
  exp: number; // -1 is everyone (paid only), 0..4 follow STEPS
  kind: "" | "posted" | "paid"; // "" lets the state decide
  metric: "avg" | "st"; // national map
};
export type FilterKey = keyof Filters;
/** name, state, schools */
export type CountyRow = [string, string, number];
export type PlaceIndex = { districts: IndexRow[]; counties: CountyRow[] };
