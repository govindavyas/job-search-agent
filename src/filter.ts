import {
  CORE_LANG,
  HEAVY_BACKEND,
  HIS_EXPERIENCE_YEARS,
  isDubaiLocation,
  normalizeToken,
} from "./keywords";
import { Evaluation, Lead } from "./types";

/** Titles that signal a bar beyond ~2.3 years of experience. */
const SENIOR_TITLE =
  /\b(senior|sr\.?|lead|principal|staff|architect|founding|founder|head of|director|manager)\b/i;

/** Titles that are ML/LLM engineering, not full-stack work.
 *  AI-adjacent full-stack roles (AI agents, automation, LLM APIs) are fine. */
const ML_TITLE =
  /\b(ml engineer|machine learning engineer|llm engineer|data scientist|ai researcher|deep learning engineer)\b/i;

export function salaryDisplay(lead: Lead): string {
  const s = lead.salary;
  if (!s) return "Negotiable";
  const fmt = (n: number): string => n.toLocaleString("en-IN");
  const range = s.min === s.max ? fmt(s.min) : `${fmt(s.min)}–${fmt(s.max)}`;
  if (s.currency === "INR" && s.period === "year") return `₹${range} LPA`;
  if (s.currency === "AED" && s.period === "month")
    return `AED ${range}/month`;
  return `${s.currency} ${range}/${s.period}`;
}

function base(lead: Lead): Evaluation {
  return {
    lead,
    category: "fit",
    reasons: [],
    notes: [],
    score: 0,
    salaryDisplay: salaryDisplay(lead),
  };
}

function rejected(lead: Lead, reason: string): Evaluation {
  const ev = base(lead);
  ev.category = "reject";
  ev.reasons = [reason];
  return ev;
}

/**
 * Judge one lead against Govind's real rules.
 *
 * Order matters: employment type and location are checked first because
 * they route a lead into a separate track, then hard rejects (seniority,
 * experience, stack), and only then is a lead a fit — possibly with notes.
 */
export function evaluateLead(lead: Lead): Evaluation {
  // Employment type: contracts and freelance are a separate track.
  if (lead.employmentType === "contract") {
    const ev = base(lead);
    ev.category = "contract";
    ev.reasons = ["Contract role — separate track, not counted in full-time fits"];
    return ev;
  }
  if (lead.employmentType === "freelance") {
    const ev = base(lead);
    ev.category = "freelance";
    ev.reasons = ["Freelance project — separate track, not counted in full-time fits"];
    return ev;
  }

  const ev = base(lead);

  // Work mode / location.
  if (lead.workMode === "onsite") {
    if (isDubaiLocation(lead.location)) {
      ev.category = "dubai-onsite";
      ev.reasons = [
        "Dubai/UAE on-site — separate category, not a remote-first fit; needs his relocation call",
      ];
      return ev;
    }
    return rejected(lead, "On-site role — remote-first filter");
  }
  if (lead.workMode === "hybrid") {
    ev.notes.push("Hybrid — check on-site days before applying");
  }

  // Seniority in the title.
  const seniorMatch = lead.title.match(SENIOR_TITLE);
  if (seniorMatch) {
    const word = seniorMatch[0].toLowerCase();
    if (word === "founding" || word === "founder") {
      return rejected(
        lead,
        "Founding role — broad ownership / senior bar beyond ~2.3 yrs experience",
      );
    }
    return rejected(
      lead,
      `Title signals a ${word} bar beyond ~2.3 yrs experience`,
    );
  }

  // ML/LLM engineering is not his profile.
  if (ML_TITLE.test(lead.title)) {
    return rejected(
      lead,
      "ML/LLM engineer role — not his profile (AI-adjacent full-stack only)",
    );
  }

  // Experience band.
  const min = lead.experienceMinYears;
  const max = lead.experienceMaxYears;
  if (min !== undefined && min >= 5) {
    return rejected(
      lead,
      `Requires ${min}+ years' experience — senior bar`,
    );
  }
  if (min === undefined && max === undefined) {
    ev.notes.push("Experience band unknown — verify before applying");
  } else {
    if (max !== undefined && max < HIS_EXPERIENCE_YEARS) {
      ev.notes.push(
        `Experience band tops out at ${max} yrs, just below his ~${HIS_EXPERIENCE_YEARS} yrs — borderline`,
      );
    }
    if (min !== undefined && min > HIS_EXPERIENCE_YEARS) {
      ev.notes.push(
        `Minimum ${min} yrs is above his ~${HIS_EXPERIENCE_YEARS} yrs — stretch`,
      );
    }
  }

  // Stack. Only a core *language/framework* counts as a fit — naming a
  // database he knows (e.g. PostgreSQL under Django) does not save a
  // Python-heavy role.
  const tokens = lead.stack.map(normalizeToken);
  const coreHits = [...new Set(tokens.filter((t) => CORE_LANG.has(t)))];
  const heavyHits = [...new Set(tokens.filter((t) => HEAVY_BACKEND.has(t)))];
  if (lead.stack.length === 0) {
    ev.notes.push("Stack unverified — check the posting before applying");
  } else if (coreHits.length === 0 && heavyHits.length > 0) {
    return rejected(
      lead,
      `${heavyHits.join("/")} heavy backend with no Vue/Node/TypeScript fit`,
    );
  } else if (coreHits.length === 0) {
    ev.notes.push("No Vue/Node/TypeScript stack listed — verify fit");
  }
  if (coreHits.length > 0 && heavyHits.length > 0) {
    ev.notes.push(
      `Includes ${heavyHits.join(", ")} backend — pitch frontend depth, do not claim production depth there`,
    );
  }

  return ev;
}
