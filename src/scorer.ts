import {
  CORE_STACK,
  HIS_EXPERIENCE_YEARS,
  isDubaiLocation,
  isIndiaLocation,
  normalizeToken,
} from "./keywords";
import { Evaluation } from "./types";

/**
 * Score a fit from 0–100. Non-fits always score 0.
 *
 *   base 50
 *   +25 Dubai remote · +20 international remote · +15 India remote
 *   +10 remote, region unstated · +5 hybrid
 *   +3 per distinct core-stack match, capped at +15
 *   +10 experience band covers ~2.3 yrs · +5 borderline (0–2 yrs)
 *   +5 "full stack" or "frontend" in the title
 */
export function scoreLead(ev: Evaluation): number {
  if (ev.category !== "fit") return 0;
  const lead = ev.lead;
  let score = 50;

  if (lead.workMode === "remote") {
    if (isDubaiLocation(lead.location)) score += 25;
    else if (isIndiaLocation(lead.location)) score += 15;
    else score += 10;
  } else if (lead.workMode === "hybrid") {
    score += 5;
  }

  const tokens = lead.stack.map(normalizeToken);
  const coreHits = new Set(tokens.filter((t) => CORE_STACK.has(t)));
  score += Math.min(15, coreHits.size * 3);

  const min = lead.experienceMinYears;
  const max = lead.experienceMaxYears;
  if (min !== undefined || max !== undefined) {
    const covers =
      (min === undefined || min <= HIS_EXPERIENCE_YEARS) &&
      (max === undefined || max >= HIS_EXPERIENCE_YEARS);
    if (covers) score += 10;
    else if (max !== undefined && max < HIS_EXPERIENCE_YEARS) score += 5;
  }

  if (/full[\s-]?stack/i.test(lead.title)) score += 5;
  else if (/front[\s-]?end/i.test(lead.title)) score += 5;

  return Math.min(100, score);
}
