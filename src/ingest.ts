/**
 * Ingest job leads from exported alert emails (.eml / .mbox, offline).
 *
 * Parsers model the common structure of LinkedIn job-alert emails and
 * Hirist job-alert emails: each job is a card with a title link, a
 * company name, a location, and — for Hirist — an experience band,
 * a salary band and a skills list. Anything that lacks a title or a
 * company is skipped rather than guessed.
 *
 * Nothing here touches the network or credentials: the user exports the
 * emails himself (Gmail Takeout / "save as .eml") and hands over files.
 */
import * as fs from "fs";
import * as path from "path";
import { decodeHtmlEntities, htmlToText, parseEml, splitMbox, ParsedEmail } from "./email";
import { Lead, SalaryRange } from "./types";

/** One job as found in an alert email, before conversion to a Lead. */
export interface RawJob {
  title: string;
  company: string;
  location: string;
  url?: string;
  /** LinkedIn numeric job id, or the Hirist slug. */
  jobId?: string;
  experienceMinYears?: number;
  experienceMaxYears?: number;
  salary?: SalaryRange;
  stack?: string[];
  source: string;
  /** Raw text around the card, for work-mode / employment-type hints. */
  context?: string;
}

export interface IngestStats {
  files: number;
  messages: number;
  extracted: number;
  duplicates: number;
  skipped: number;
}

export interface IngestResult {
  leads: Lead[];
  stats: IngestStats;
}

const LINKEDIN_JOB_URL =
  /https?:\/\/(?:www\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/i;
const HIRIST_JOB_URL =
  /https?:\/\/(?:www\.)?hirist\.(?:com|tech)\/j\/([\w-]+)/i;

function clean(s: string): string {
  return decodeHtmlEntities(s).replace(/\s+/g, " ").trim();
}

/** Lines that describe the engagement, not the company — never a company line. */
function isMetaLine(line: string): boolean {
  return /^(contract|full[\s-]?time|part[\s-]?time|freelance|internship|temporary)\b/i.test(
    line,
  );
}

/** Card metadata lines (experience, salary, skills, timestamps) — never
 *  a company or title line in the plain-text backwards walk. */
function isCardMetaLine(line: string): boolean {
  return (
    isMetaLine(line) ||
    /^skills?\s*:/i.test(line) ||
    /\d+\s*(?:-|–|to)\s*\d+\s*(?:yrs?|years?)/i.test(line) ||
    /\d+\s*\+\s*(?:yrs?|years?)/i.test(line) ||
    /₹/.test(line) ||
    /\bLPA\b/i.test(line) ||
    /\bago$/i.test(line)
  );
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** "2 - 4 yrs" / "2-4 years" / "3+ yrs" → [min, max?] */
export function parseExperience(text: string): {
  min?: number;
  max?: number;
} {
  const range = text.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*(?:yrs?|years?)/i);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = text.match(/(\d+)\s*\+\s*(?:yrs?|years?)/i);
  if (plus) return { min: Number(plus[1]) };
  const single = text.match(/(\d+)\s*(?:yrs?|years?)/i);
  if (single) return { min: Number(single[1]) };
  return {};
}

/** "₹6 - ₹8 LPA" / "₹6.5 LPA" → INR per year. */
export function parseSalary(text: string): SalaryRange | undefined {
  const range = text.match(
    /₹\s*([\d.]+)\s*(?:-|–|to)\s*₹?\s*([\d.]+)\s*LPA/i,
  );
  if (range) {
    return {
      min: Number(range[1]),
      max: Number(range[2]),
      currency: "INR",
      period: "year",
    };
  }
  const single = text.match(/₹\s*([\d.]+)\s*LPA/i);
  if (single) {
    return {
      min: Number(single[1]),
      max: Number(single[1]),
      currency: "INR",
      period: "year",
    };
  }
  return undefined;
}

function parseWorkMode(text: string): { mode: Lead["workMode"]; verified: boolean } {
  if (/remote/i.test(text)) return { mode: "remote", verified: true };
  if (/hybrid/i.test(text)) return { mode: "hybrid", verified: true };
  if (/on[\s-]?site/i.test(text)) return { mode: "onsite", verified: true };
  return { mode: "remote", verified: false };
}

function parseEmploymentType(text: string): Lead["employmentType"] {
  if (/freelance|freelancing/i.test(text)) return "freelance";
  if (/contract/i.test(text)) return "contract";
  return "full-time";
}

/**
 * Parse the HTML of a LinkedIn job alert.
 *
 * Each job card has a title link to /jobs/view/<id>/, followed by the
 * company name and the location as nearby text. "View job" / "Apply"
 * action links point at the same URL and are ignored as titles.
 */
export function parseLinkedInHtml(html: string): RawJob[] {
  const jobs: RawJob[] = [];
  const anchorRe =
    /<a\b[^>]*href="([^"]*linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/gi;
  const anchors: { url: string; id: string; title: string; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const title = clean(m[3].replace(/<[^>]+>/g, " "));
    if (!title) continue;
    if (/^(view job|apply|save|see more)$/i.test(title)) continue;
    anchors.push({ url: m[1], id: m[2], title, start: m.index, end: m.index + m[0].length });
  }

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const nextStart = i + 1 < anchors.length ? anchors[i + 1].start : html.length;
    const segment = html.slice(a.end, Math.min(a.end + 1200, nextStart));
    const lines = htmlToText(segment)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      // Drop timestamps / action noise that sometimes follows a card.
      .filter((l) => !/^\d+\s*(d|day|days|h|hr|hrs|w|week|weeks?)\s+ago$/i.test(l))
      .filter((l) => !/^(view job|apply|save)$/i.test(l));
    const company = lines[0] ?? "";
    const location = lines[1] ?? "";
    jobs.push({
      title: a.title,
      company,
      location,
      url: a.url.split("?")[0],
      jobId: a.id,
      source: `LinkedIn job ${a.id}`,
      context: lines.join(" "),
    });
  }
  return jobs;
}

/**
 * Parse the plain-text body of a LinkedIn job alert.
 *
 * Cards look like:
 *   Full Stack Engineer
 *   Dhyati · India (Remote)
 *   https://www.linkedin.com/jobs/view/4497596829/
 */
export function parseLinkedInText(text: string): RawJob[] {
  const jobs: RawJob[] = [];
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const urlMatch = lines[i].match(LINKEDIN_JOB_URL);
    if (!urlMatch) continue;
    // Walk backwards: "Company · Location" line, then the title line.
    let company = "";
    let location = "";
    let title = "";
    for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
      if (isCardMetaLine(lines[j])) continue;
      const dot = lines[j].split("·").map((s) => s.trim());
      if (dot.length >= 2 && !company) {
        company = dot[0];
        location = dot.slice(1).join(" · ");
        continue;
      }
      if (!title && !/^(view job|apply|save)$/i.test(lines[j])) {
        title = lines[j];
      }
    }
    jobs.push({
      title,
      company,
      location,
      url: urlMatch[0].split("?")[0],
      jobId: urlMatch[1],
      source: `LinkedIn job ${urlMatch[1]}`,
      context: lines.slice(Math.max(0, i - 4), i + 1).join(" "),
    });
  }
  return jobs;
}

/**
 * Parse the HTML of a Hirist job alert.
 *
 * Each job card links to hirist.com/j/<slug> with the title as the
 * link text, followed by company, location, an experience band
 * ("2 - 4 yrs"), a salary band ("₹6 - ₹8 LPA") and a skills list.
 */
export function parseHiristHtml(html: string): RawJob[] {
  const jobs: RawJob[] = [];
  const anchorRe =
    /<a\b[^>]*href="([^"]*hirist\.(?:com|tech)\/j\/([\w-]+)[^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/gi;
  const anchors: { url: string; slug: string; title: string; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const title = clean(m[3].replace(/<[^>]+>/g, " "));
    if (!title) continue;
    if (/^(view job|apply|apply now)$/i.test(title)) continue;
    anchors.push({ url: m[1], slug: m[2], title, start: m.index, end: m.index + m[0].length });
  }

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const nextStart = i + 1 < anchors.length ? anchors[i + 1].start : html.length;
    const segment = html.slice(a.end, Math.min(a.end + 1500, nextStart));
    const text = htmlToText(segment);
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const company = lines[0] ?? "";
    const location = lines[1] ?? "";
    const exp = parseExperience(text);
    const salary = parseSalary(text);
    const skillsLine = lines.find((l) => /^skills?\s*:/i.test(l));
    const stack = skillsLine
      ? skillsLine
          .replace(/^skills?\s*:/i, "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    jobs.push({
      title: a.title,
      company,
      location,
      url: a.url.split("?")[0],
      jobId: a.slug,
      experienceMinYears: exp.min,
      experienceMaxYears: exp.max,
      salary,
      stack,
      source: `Hirist job ${a.slug}`,
      context: text,
    });
  }
  return jobs;
}

/** Parse the plain-text body of a Hirist job alert (same card shape). */
export function parseHiristText(text: string): RawJob[] {
  const jobs: RawJob[] = [];
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const urlMatch = lines[i].match(HIRIST_JOB_URL);
    if (!urlMatch) continue;
    const window = lines.slice(Math.max(0, i - 6), i + 1);
    const block = window.join("\n");
    let title = "";
    let company = "";
    let location = "";
    for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
      if (isCardMetaLine(lines[j])) continue;
      const dot = lines[j].split("·").map((s) => s.trim());
      if (dot.length >= 2 && !company) {
        company = dot[0];
        location = dot.slice(1).join(" · ");
        continue;
      }
      if (!title && !/^(view job|apply|apply now)$/i.test(lines[j])) {
        title = lines[j];
      }
    }
    const exp = parseExperience(block);
    const salary = parseSalary(block);
    const skillsLine = window.find((l) => /^skills?\s*:/i.test(l));
    const stack = skillsLine
      ? skillsLine
          .replace(/^skills?\s*:/i, "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    jobs.push({
      title,
      company,
      location,
      url: urlMatch[0].split("?")[0],
      jobId: urlMatch[1],
      experienceMinYears: exp.min,
      experienceMaxYears: exp.max,
      salary,
      stack,
      source: `Hirist job ${urlMatch[1]}`,
      context: block,
    });
  }
  return jobs;
}

/** Detect the alert source from headers or body, then parse it. */
export function parseAlertEmail(email: ParsedEmail): RawJob[] {
  const from = (email.headers.get("from") || "").toLowerCase();
  const body = `${email.html ?? ""}\n${email.text ?? ""}`;
  const isLinkedIn =
    /linkedin\.com/.test(from) || LINKEDIN_JOB_URL.test(body);
  const isHirist = /hirist/.test(from) || HIRIST_JOB_URL.test(body);

  if (isLinkedIn) {
    const jobs = email.html
      ? parseLinkedInHtml(email.html)
      : email.text
        ? parseLinkedInText(email.text)
        : [];
    if (jobs.length > 0 || !isHirist) return jobs;
  }
  if (isHirist) {
    return email.html
      ? parseHiristHtml(email.html)
      : email.text
        ? parseHiristText(email.text)
        : [];
  }
  return [];
}

/** Dedupe key: normalised company + title + job id / URL. */
export function dedupeKey(job: RawJob): string {
  const norm = (s: string) =>
    s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return [norm(job.company), norm(job.title), job.jobId ?? norm(job.url ?? "")].join("|");
}

/**
 * Convert a parsed job into a Lead. Returns null when the title or
 * company is missing — never guess those.
 */
export function rawJobToLead(job: RawJob): Lead | null {
  if (!job.title || !job.company) return null;
  const context = `${job.title} ${job.company} ${job.location} ${job.context ?? ""}`;
  const { mode, verified } = parseWorkMode(context);
  const notes: string[] = [];
  if (!verified) {
    notes.push("Work mode not stated in the alert — verify on the posting");
  }
  const id = job.jobId
    ? `${job.source.startsWith("Hirist") ? "hirist" : "linkedin"}-${slug(job.jobId)}`
    : slug(`${job.company}-${job.title}`);
  return {
    id,
    title: job.title,
    company: job.company,
    location: job.location || "Not stated",
    workMode: mode,
    employmentType: parseEmploymentType(context),
    experienceMinYears: job.experienceMinYears,
    experienceMaxYears: job.experienceMaxYears,
    stack: job.stack ?? [],
    salary: job.salary,
    source: job.source,
    url: job.url,
    notes: notes.length > 0 ? notes.join("; ") : undefined,
  };
}

/** Parse raw .eml message texts into deduped leads. */
export function ingestMessages(rawMessages: string[]): IngestResult {
  const seen = new Set<string>();
  const leads: Lead[] = [];
  const stats: IngestStats = {
    files: 0,
    messages: 0,
    extracted: 0,
    duplicates: 0,
    skipped: 0,
  };
  for (const raw of rawMessages) {
    const email = parseEml(raw);
    stats.messages++;
    const jobs = parseAlertEmail(email);
    for (const job of jobs) {
      const lead = rawJobToLead(job);
      if (!lead) {
        stats.skipped++;
        continue;
      }
      stats.extracted++;
      const key = dedupeKey(job);
      if (seen.has(key)) {
        stats.duplicates++;
        continue;
      }
      seen.add(key);
      leads.push(lead);
    }
  }
  return { leads, stats };
}

function collectMailFiles(input: string, out: string[]): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(input);
  } catch {
    throw new Error(`Ingest path not found: ${input}`);
  }
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(input).sort()) {
      collectMailFiles(path.join(input, entry), out);
    }
    return;
  }
  if (/\.(eml|mbox)$/i.test(input)) out.push(input);
}

/** Read .eml / .mbox files (or directories of them) and ingest them. */
export function ingestPaths(inputs: string[]): IngestResult {
  const files: string[] = [];
  for (const input of inputs) collectMailFiles(input, files);
  const rawMessages: string[] = [];
  for (const file of files) {
    const raw = fs.readFileSync(file, "utf-8");
    if (/\.mbox$/i.test(file)) rawMessages.push(...splitMbox(raw));
    else rawMessages.push(raw);
  }
  const result = ingestMessages(rawMessages);
  result.stats.files = files.length;
  return result;
}
