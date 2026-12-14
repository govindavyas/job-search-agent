/**
 * v0.4 — outreach drafting.
 *
 * `draft <lead-id>` turns a lead that already passed the filter (the
 * same gate `tailor` uses) into a ready-to-send email in Govind's
 * voice, and holds it for his approval. It never sends anything:
 * the output carries status "held-for-approval" plus a checklist of
 * what a human still has to confirm (recipient, resume attached,
 * salary figure if a form forces one).
 *
 * Voice rules, from the drafts Govind actually approved:
 *   - first person, plain, short; presents him as an individual
 *     developer only — no company, founder or automation mention
 *   - stack sentence drawn from the tailored matched stack, never
 *     claiming depth the profile does not support (cautions ride
 *     along outside the body, for the approver, not the recipient)
 *   - salary never appears in the body; the figure to state if asked
 *     is reported separately under his midpoint / Negotiable rule,
 *     with USD flagged for his decision
 *   - availability is "glad to discuss the expected joining
 *     timeline", never a committed start date
 */
import { PROFILE } from "./profile";
import { SalaryAdvice, tailorLead } from "./tailor";
import { Lead } from "./types";

export type DraftKind = "application" | "follow-up";

export interface DraftOptions {
  kind?: DraftKind;
  /** For follow-ups: when he applied, as he would write it,
   *  e.g. "7 December". Required for a follow-up draft. */
  appliedOn?: string;
}

export interface OutreachDraft {
  lead: Lead;
  kind: DraftKind;
  /** Always held — drafting never sends. */
  status: "held-for-approval";
  subject: string;
  body: string;
  /** Figure to state only if asked / a form forces one. Not in body. */
  salary: SalaryAdvice;
  /** Do-not-claim notes for the approver; never part of the body. */
  cautions: string[];
  /** What a human confirms before this can be sent. */
  checklist: string[];
}

function stackSentence(matchedStack: string[]): string {
  if (matchedStack.length === 0) {
    return (
      "I work across the full stack with Vue.js, Node.js and " +
      "TypeScript, and I'd love the chance to contribute to the team."
    );
  }
  const list =
    matchedStack.length === 1
      ? matchedStack[0]
      : matchedStack.slice(0, -1).join(", ") +
        " and " +
        matchedStack[matchedStack.length - 1];
  return (
    `I work across the full stack with ${list}, and I'd love the ` +
    `chance to contribute to the team.`
  );
}

export function draftLead(
  leads: Lead[],
  leadId: string,
  options: DraftOptions = {},
): OutreachDraft {
  const kind = options.kind ?? "application";
  if (kind === "follow-up" && !options.appliedOn) {
    throw new Error(
      "A follow-up draft needs the date he applied (--applied-on \"7 December\") " +
        "so the draft can reference it accurately.",
    );
  }
  // tailorLead is the gate: it throws for non-fits, so a rejected,
  // contract, freelance or Dubai-on-site lead can never be drafted.
  const tailored = tailorLead(leads, leadId);
  const { lead } = tailored;
  const stack = stackSentence(tailored.matchedStack);
  const closing =
    `My portfolio is at ${PROFILE.portfolio}. ` +
    `I'd be glad to discuss the expected joining timeline and ` +
    `working arrangements if there's a fit.`;

  let subject: string;
  let body: string;
  if (kind === "follow-up") {
    subject = `Following up — ${lead.title} application`;
    body =
      `Hi team,\n\n` +
      `I applied on ${options.appliedOn} for the ${lead.title} role ` +
      `(${lead.location}) and wanted to follow up on my application. ` +
      `${stack} ${closing} I'm happy to share my resume again if ` +
      `helpful.\n\nThanks,\n${PROFILE.name}`;
  } else {
    subject = `Application — ${lead.title} — ${PROFILE.name}`;
    body =
      `Hi team,\n\n` +
      `I'm applying for the ${lead.title} role (${lead.location}). ` +
      `${stack} I've attached my resume. ${closing}\n\n` +
      `Thanks,\n${PROFILE.name}`;
  }

  const checklist = [
    "Confirm the recipient address from the posting or thread — never guess one.",
    kind === "application"
      ? "Attach the tailored resume before sending."
      : "Send in the original application thread, to the original recipient.",
    tailored.salary.needsDecision
      ? `Salary: ${tailored.salary.note}`
      : `If asked for a figure, state ${tailored.salary.display} (${tailored.salary.note})`,
    "Check the thread for a reply first — skip the draft if one arrived.",
  ];

  return {
    lead,
    kind,
    status: "held-for-approval",
    subject,
    body,
    salary: tailored.salary,
    cautions: tailored.cautions,
    checklist,
  };
}

export function printDraft(d: OutreachDraft): void {
  console.log(
    `Draft (${d.kind}) — ${d.lead.title} — ${d.lead.company} — ${d.status}`,
  );
  console.log(`Subject: ${d.subject}`);
  console.log("");
  console.log(d.body);
  console.log("");
  console.log(`Salary if asked: ${d.salary.display} — ${d.salary.note}`);
  if (d.cautions.length > 0) {
    console.log("Cautions — for the approver, not the recipient:");
    for (const c of d.cautions) console.log(`  - ${c}`);
  }
  console.log("Before sending:");
  for (const item of d.checklist) console.log(`  [ ] ${item}`);
}
