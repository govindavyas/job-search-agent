/**
 * v0.5 — applications tracker: log outcomes and compute follow-up due dates.
 *
 * Offline and local: the tracker is a plain JSON file (default
 * data/applications.json, git-ignored — it holds his real applications).
 * It records what happened; it never sends anything.
 *
 * Follow-up cadence, from his real outreach: first follow-up 4 calendar
 * days after applying, second 7 days after the first, each rolled forward
 * to Monday when it lands on a weekend. Two follow-ups is the maximum —
 * after that the thread is left alone. A reply, rejection or interview
 * stops the follow-up clock: the next move is theirs, or a conversation,
 * not another nudge.
 */
import { Lead } from "./types";

export type TrackEvent =
  | "applied"
  | "follow-up"
  | "reply"
  | "rejection"
  | "interview";

export const TRACK_EVENTS: TrackEvent[] = [
  "applied",
  "follow-up",
  "reply",
  "rejection",
  "interview",
];

export interface LoggedEvent {
  event: TrackEvent;
  /** ISO date, YYYY-MM-DD. */
  on: string;
  note?: string;
}

export interface ApplicationRecord {
  leadId: string;
  title: string;
  company: string;
  events: LoggedEvent[];
}

export interface Tracker {
  version: 1;
  applications: ApplicationRecord[];
}

export function emptyTracker(): Tracker {
  return { version: 1, applications: [] };
}

/** Strict YYYY-MM-DD → UTC Date. Throws on anything else. */
export function parseDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`Date must be YYYY-MM-DD, got "${value}"`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (
    d.getUTCFullYear() !== +m[1] ||
    d.getUTCMonth() !== +m[2] - 1 ||
    d.getUTCDate() !== +m[3]
  ) {
    throw new Error(`Not a real calendar date: "${value}"`);
  }
  return d;
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

/** Roll a Saturday/Sunday forward to Monday. */
export function nextWeekday(d: Date): Date {
  const day = d.getUTCDay();
  if (day === 6) return addDays(d, 2);
  if (day === 0) return addDays(d, 1);
  return d;
}

/**
 * Log one outcome for a lead, creating its record on first use.
 * Guards learned the hard way: the same event on the same date is a
 * duplicate and is refused, a follow-up needs an application before it,
 * and a third follow-up is refused — two is the maximum.
 */
export function logEvent(
  tracker: Tracker,
  lead: Lead,
  event: TrackEvent,
  on: string,
  note?: string,
): ApplicationRecord {
  parseDate(on); // validate before mutating
  let record = tracker.applications.find((a) => a.leadId === lead.id);
  if (!record) {
    record = {
      leadId: lead.id,
      title: lead.title,
      company: lead.company,
      events: [],
    };
    tracker.applications.push(record);
  }
  if (record.events.some((e) => e.event === event && e.on === on)) {
    throw new Error(
      `Duplicate: "${event}" for ${lead.company} is already logged on ${on}`,
    );
  }
  if (event === "follow-up") {
    if (!record.events.some((e) => e.event === "applied")) {
      throw new Error(
        `Cannot log a follow-up for ${lead.company} before an application`,
      );
    }
    const sent = record.events.filter((e) => e.event === "follow-up").length;
    if (sent >= 2) {
      throw new Error(
        `${lead.company} already has 2 follow-ups — that is the maximum, leave the thread alone`,
      );
    }
  }
  const logged: LoggedEvent = note ? { event, on, note } : { event, on };
  record.events.push(logged);
  record.events.sort((a, b) => a.on.localeCompare(b.on));
  return record;
}

/**
 * Next follow-up due date (YYYY-MM-DD), or null when none is owed:
 * no application yet, a reply/rejection/interview is the latest word,
 * or both follow-ups are already sent.
 */
export function nextFollowUp(record: ApplicationRecord): string | null {
  const applied = record.events.filter((e) => e.event === "applied");
  if (applied.length === 0) return null;
  const followUps = record.events.filter((e) => e.event === "follow-up");
  if (followUps.length >= 2) return null;

  const lastOutbound =
    followUps.length > 0
      ? followUps[followUps.length - 1]
      : applied[applied.length - 1];
  const answered = record.events.some(
    (e) =>
      (e.event === "reply" || e.event === "rejection" || e.event === "interview") &&
      e.on >= lastOutbound.on,
  );
  if (answered) return null;

  const gapDays = followUps.length === 0 ? 4 : 7;
  return formatDate(nextWeekday(addDays(parseDate(lastOutbound.on), gapDays)));
}

export type ApplicationStatus =
  | "awaiting-reply"
  | "follow-up-due"
  | "replied"
  | "interview"
  | "rejected"
  | "follow-ups-exhausted";

export interface TrackerRow {
  leadId: string;
  title: string;
  company: string;
  status: ApplicationStatus;
  appliedOn: string | null;
  followUpsSent: number;
  nextFollowUpOn: string | null;
  /** True when the next follow-up date is today or past. */
  due: boolean;
}

export function summarizeTracker(tracker: Tracker, today: string): TrackerRow[] {
  parseDate(today);
  const rows = tracker.applications.map((record) => {
    const applied = record.events.filter((e) => e.event === "applied");
    const followUpsSent = record.events.filter(
      (e) => e.event === "follow-up",
    ).length;
    const next = nextFollowUp(record);
    const has = (event: TrackEvent) =>
      record.events.some((e) => e.event === event);

    let status: ApplicationStatus;
    if (has("rejection")) status = "rejected";
    else if (has("interview")) status = "interview";
    else if (has("reply")) status = "replied";
    else if (next !== null && next <= today) status = "follow-up-due";
    else if (next === null && applied.length > 0)
      status = "follow-ups-exhausted";
    else status = "awaiting-reply";

    return {
      leadId: record.leadId,
      title: record.title,
      company: record.company,
      status,
      appliedOn: applied.length > 0 ? applied[0].on : null,
      followUpsSent,
      nextFollowUpOn: next,
      due: next !== null && next <= today,
    };
  });
  // Due first (earliest first), then upcoming, then the rest.
  return rows.sort((a, b) => {
    const key = (r: TrackerRow) =>
      r.nextFollowUpOn === null ? "9999" : r.nextFollowUpOn;
    return key(a).localeCompare(key(b)) || a.company.localeCompare(b.company);
  });
}

export function printTracker(rows: TrackerRow[], today: string): void {
  console.log(`Applications tracker — ${rows.length} tracked, as of ${today}`);
  if (rows.length === 0) {
    console.log("  (none yet — log one with: track add <lead-id> --event applied)");
    return;
  }
  for (const r of rows) {
    const next =
      r.nextFollowUpOn === null
        ? ""
        : ` · next follow-up ${r.nextFollowUpOn}${r.due ? " (DUE)" : ""}`;
    console.log(
      `  ${r.company} — ${r.title} · ${r.status}` +
        ` · applied ${r.appliedOn ?? "?"} · follow-ups ${r.followUpsSent}/2${next}`,
    );
  }
  const due = rows.filter((r) => r.due).length;
  console.log("");
  console.log(
    due > 0
      ? `${due} follow-up(s) due. Draft one with: draft <lead-id> --kind follow-up --applied-on "<date>"`
      : "No follow-ups due today.",
  );
}
