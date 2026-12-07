/**
 * Shared evaluation + reporting: the ranked shortlist / other / rejected
 * split and the table + JSON output used by both the plain leads-file
 * command and `ingest`.
 */
import { evaluateLead } from "./filter";
import { scoreLead } from "./scorer";
import { Evaluation, Lead } from "./types";

export interface Report {
  generatedAt: string;
  totals: { input: number; fits: number; other: number; rejected: number };
  shortlist: Evaluation[];
  other: Evaluation[];
  rejected: Evaluation[];
}

export function evaluateAll(leads: Lead[]): {
  shortlist: Evaluation[];
  other: Evaluation[];
  rejected: Evaluation[];
} {
  const evaluated = leads.map((lead) => {
    const ev = evaluateLead(lead);
    ev.score = scoreLead(ev);
    return ev;
  });
  const shortlist = evaluated
    .filter((ev) => ev.category === "fit")
    .sort((a, b) => b.score - a.score || a.lead.id.localeCompare(b.lead.id));
  const other = evaluated.filter(
    (ev) =>
      ev.category === "contract" ||
      ev.category === "freelance" ||
      ev.category === "dubai-onsite",
  );
  const rejected = evaluated.filter((ev) => ev.category === "reject");
  return { shortlist, other, rejected };
}

export function buildReport(leads: Lead[]): Report {
  const { shortlist, other, rejected } = evaluateAll(leads);
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      input: leads.length,
      fits: shortlist.length,
      other: other.length,
      rejected: rejected.length,
    },
    shortlist,
    other,
    rejected,
  };
}

function pad(s: string, width: number): string {
  return s.length >= width ? s.slice(0, width) : s + " ".repeat(width - s.length);
}

export function printTable(report: Report): void {
  const { shortlist, other, rejected } = report;
  const total = report.totals.input;
  console.log(`Job-search agent — ${total} leads checked`);
  console.log("");

  console.log(`Shortlist (${shortlist.length} fits)`);
  if (shortlist.length === 0) {
    console.log("  (none)");
  } else {
    const rows = shortlist.map((ev, i) => ({
      rank: String(i + 1),
      score: String(ev.score),
      role: `${ev.lead.title} — ${ev.lead.company}`,
      location: ev.lead.location,
      salary: ev.salaryDisplay,
      why: ev.notes.length > 0 ? ev.notes.join("; ") : "Fits all rules",
    }));
    const w = {
      rank: Math.max(1, ...rows.map((r) => r.rank.length)),
      score: Math.max(5, ...rows.map((r) => r.score.length)),
      role: Math.min(52, Math.max(4, ...rows.map((r) => r.role.length))),
      location: Math.min(22, Math.max(8, ...rows.map((r) => r.location.length))),
      salary: Math.min(18, Math.max(6, ...rows.map((r) => r.salary.length))),
    };
    console.log(
      `  ${pad("#", w.rank)}  ${pad("Score", w.score)}  ${pad("Role", w.role)}  ${pad("Location", w.location)}  ${pad("Salary", w.salary)}  Why`,
    );
    for (const r of rows) {
      console.log(
        `  ${pad(r.rank, w.rank)}  ${pad(r.score, w.score)}  ${pad(r.role, w.role)}  ${pad(r.location, w.location)}  ${pad(r.salary, w.salary)}  ${r.why}`,
      );
    }
  }
  console.log("");

  console.log(`Other — separate tracks, not full-time fits (${other.length})`);
  if (other.length === 0) {
    console.log("  (none)");
  } else {
    for (const ev of other) {
      console.log(
        `  - ${ev.lead.title} — ${ev.lead.company} [${ev.category}]: ${ev.reasons.join("; ")}`,
      );
    }
  }
  console.log("");

  console.log(`Rejected (${rejected.length})`);
  if (rejected.length === 0) {
    console.log("  (none)");
  } else {
    for (const ev of rejected) {
      console.log(
        `  - ${ev.lead.title} — ${ev.lead.company}: ${ev.reasons.join("; ")}`,
      );
    }
  }
}

export function printSummary(report: Report): void {
  console.log(
    `Summary: ${report.totals.fits} fit(s), ${report.totals.other} other, ${report.totals.rejected} rejected out of ${report.totals.input}.`,
  );
}
