export type WorkMode = "remote" | "onsite" | "hybrid";
export type EmploymentType = "full-time" | "contract" | "freelance";

/** Salary as stated on the posting. Values are in the stated units
 *  (e.g. INR/year is in LPA, AED/month is monthly dirhams).
 *  Never invent a salary — leave it off and it renders as "Negotiable". */
export interface SalaryRange {
  min: number;
  max: number;
  currency: string; // e.g. "INR", "AED", "USD"
  period: "year" | "month" | "hour";
}

export interface Lead {
  id: string;
  title: string;
  company: string;
  /** Free text, e.g. "India (Remote)", "Dubai, UAE", "Pune (Remote)". */
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  /** Years of experience the posting asks for. Omit when unknown. */
  experienceMinYears?: number;
  experienceMaxYears?: number;
  /** Tech named in the posting. Empty array = not stated / unverified. */
  stack: string[];
  salary?: SalaryRange;
  source?: string;
  url?: string;
  notes?: string;
}

/** fit: full-time role worth applying to.
 *  reject: fails a hard rule, with the reason recorded.
 *  contract / freelance: separate tracks — flagged, never counted as fits.
 *  dubai-onsite: Dubai/UAE on-site — separate category, needs his relocation call. */
export type Category =
  | "fit"
  | "reject"
  | "contract"
  | "freelance"
  | "dubai-onsite";

export interface Evaluation {
  lead: Lead;
  category: Category;
  /** Hard reasons: why a lead was rejected or flagged into another track. */
  reasons: string[];
  /** Soft caveats for fits: things to verify or pitch carefully. */
  notes: string[];
  /** 0 for anything that is not a fit. 0–100 for fits, higher is better. */
  score: number;
  salaryDisplay: string;
}
