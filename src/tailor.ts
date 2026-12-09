/**
 * v0.3 — resume tailoring.
 *
 * `tailor <lead-id>` takes a lead that already passed the filter and
 * returns the pieces for a tailored application, drawn only from
 * Govind's verified profile (src/profile.ts):
 *   - a tailored summary line
 *   - the resume bullets that match the lead's stack
 *   - the salary to state, under his rule (midpoint of a stated range,
 *     "Negotiable" when none is stated, USD flagged for his decision)
 *   - what NOT to claim (heavy-backend stack in the posting, React
 *     production depth, ML/LLM engineering)
 *
 * A lead that is not a fit cannot be tailored: tailoring a rejected,
 * contract, freelance or Dubai-on-site lead would be dressing up a
 * role he should not apply to. tailorLead throws in that case, with
 * the filter's reason.
 */
import { evaluateLead } from "./filter";
import {
  CORE_LANG,
  HEAVY_BACKEND,
  normalizeToken,
} from "./keywords";
import {
  AGENT_PROJECT_BULLET,
  PROFILE,
  STACK_BULLETS,
} from "./profile";
import { scoreLead } from "./scorer";
import { Lead, SalaryRange } from "./types";

export interface SalaryAdvice {
  /** What to put on the form / in the message. */
  display: string;
  /** Why — the stated range, or that none was stated. */
  note: string;
  /** True when a human decision is still needed (USD figures). */
  needsDecision: boolean;
}

export interface TailoredResume {
  lead: Lead;
  score: number;
  summary: string;
  matchedStack: string[];
  bullets: string[];
  salary: SalaryAdvice;
  /** Things to say carefully, or not at all. */
  cautions: string[];
  availability: string;
}

/** His salary rule, revised 1 Dec 2026: where a form forces a number,
 *  enter the midpoint of the role's stated range (never below its
 *  minimum); where no range is stated, present "Negotiable". For
 *  USD figures, do not guess a conversion — flag it for his decision. */
export function salaryAdvice(salary: SalaryRange | undefined): SalaryAdvice {
  if (!salary) {
    return {
      display: "Negotiable",
      note: "No salary range stated — present as Negotiable.",
      needsDecision: false,
    };
  }
  const mid = (salary.min + salary.max) / 2;
  const fmt = (n: number): string =>
    Number.isInteger(n) ? String(n) : n.toFixed(1);
  const range = `${fmt(salary.min)}–${fmt(salary.max)}`;
  if (salary.currency === "INR" && salary.period === "year") {
    return {
      display: `₹${fmt(mid)} LPA`,
      note: `Midpoint of stated ₹${range} LPA.`,
      needsDecision: false,
    };
  }
  if (salary.currency === "AED" && salary.period === "month") {
    return {
      display: `AED ${fmt(mid)}/month`,
      note: `Midpoint of stated AED ${range}/month.`,
      needsDecision: false,
    };
  }
  if (salary.currency === "USD") {
    return {
      display: "Flag for Govind's decision",
      note:
        `Stated ${salary.currency} ${range}/${salary.period}; ` +
        `midpoint would be $${fmt(mid)} — do not convert or enter a ` +
        `figure without his decision.`,
      needsDecision: true,
    };
  }
  return {
    display: `${fmt(mid)} ${salary.currency}/${salary.period}`,
    note: `Midpoint of stated ${salary.currency} ${range}/${salary.period}.`,
    needsDecision: false,
  };
}

const AI_ADJACENT = new Set([
  "langchain",
  "langgraph",
  "llm",
  "llmapi",
  "llmapis",
  "claude",
  "claudecode",
  "n8n",
  "openai",
  "anthropic",
  "aiagent",
  "aiagents",
  "automation",
]);

function displayToken(token: string): string {
  const map: Record<string, string> = {
    node: "Node.js",
    nodejs: "Node.js",
    vue: "Vue.js",
    vuejs: "Vue.js",
    typescript: "TypeScript",
    ts: "TypeScript",
    javascript: "JavaScript",
    js: "JavaScript",
    express: "Express.js",
    expressjs: "Express.js",
    react: "React",
    reactjs: "React",
    next: "Next.js",
    nextjs: "Next.js",
    nuxt: "Nuxt",
    postgresql: "PostgreSQL",
    postgres: "PostgreSQL",
    mysql: "MySQL",
    mongodb: "MongoDB",
    mongo: "MongoDB",
    sql: "SQL",
    graphql: "GraphQL",
    springboot: "Spring Boot",
    java: "Java",
    spring: "Spring",
    python: "Python",
    django: "Django",
    fastapi: "FastAPI",
    flask: "Flask",
    go: "Go",
    golang: "Go",
    rust: "Rust",
    php: "PHP",
    laravel: "Laravel",
    ruby: "Ruby",
    rails: "Rails",
    csharp: "C#",
    net: ".NET",
  };
  return map[token] ?? token;
}

export function tailorLead(leads: Lead[], leadId: string): TailoredResume {
  const lead = leads.find((l) => l.id === leadId);
  if (!lead) {
    throw new Error(
      `No lead with id "${leadId}" in this leads file — ` +
        `run the rank command first to see the available ids.`,
    );
  }
  const ev = evaluateLead(lead);
  ev.score = scoreLead(ev);
  if (ev.category !== "fit") {
    throw new Error(
      `Cannot tailor "${lead.title} — ${lead.company}": ` +
        `${ev.reasons.join("; ")} (category: ${ev.category}). ` +
        `Tailoring is only for fits — check the rank output first.`,
    );
  }

  const tokens = lead.stack.map(normalizeToken);
  const uniqueTokens = [...new Set(tokens)];
  const matched = uniqueTokens.filter((t) => CORE_LANG.has(t));
  const heavy = uniqueTokens.filter((t) => HEAVY_BACKEND.has(t));

  // Bullets: one per matched stack item, deduped by text, in the
  // order the posting lists the stack.
  const bullets: string[] = [];
  for (const token of uniqueTokens) {
    const bullet = STACK_BULLETS[token];
    if (bullet && !bullets.includes(bullet)) bullets.push(bullet);
  }

  // The filter already adds one combined "Includes java, spring …"
  // note; replace it with per-token, properly cased cautions below
  // so the same warning is not printed twice.
  const cautions: string[] = ev.notes.filter(
    (n) => !n.startsWith("Includes "),
  );
  for (const token of heavy) {
    cautions.push(
      `Includes ${displayToken(token)} backend — pitch frontend depth, ` +
        `do not claim production depth there.`,
    );
  }
  if (matched.includes("react") || matched.includes("reactjs")) {
    cautions.push(
      "React: familiarity only — do not claim production React depth.",
    );
  }
  if (uniqueTokens.some((t) => AI_ADJACENT.has(t))) {
    bullets.push(AGENT_PROJECT_BULLET);
    cautions.push(
      "AI-adjacent role — pitch full-stack and automation work, never " +
        "claim ML/LLM engineering experience.",
    );
  }

  const matchedDisplay =
    matched.length > 0
      ? matched.map(displayToken).join(", ")
      : "full-stack development";
  const summary =
    `${PROFILE.headline} with 2+ years' experience — ${matchedDisplay} — ` +
    `for ${lead.title} at ${lead.company}. ` +
    `${PROFILE.roles.join("; ")}. Portfolio: ${PROFILE.portfolio}.`;

  return {
    lead,
    score: ev.score,
    summary,
    matchedStack: matched.map(displayToken),
    bullets,
    salary: salaryAdvice(lead.salary),
    cautions,
    availability: PROFILE.availability,
  };
}

export function printTailored(t: TailoredResume): void {
  console.log(`Tailored resume — ${t.lead.title} — ${t.lead.company}`);
  console.log(`Score ${t.score} · ${t.lead.location} · ${t.lead.url ?? "no URL"}`);
  console.log("");
  console.log("Summary");
  console.log(`  ${t.summary}`);
  console.log("");
  console.log("Matched stack");
  console.log(
    t.matchedStack.length > 0
      ? `  ${t.matchedStack.join(", ")}`
      : "  (none listed — verify the posting's stack before applying)",
  );
  console.log("");
  console.log("Resume bullets to use");
  if (t.bullets.length === 0) {
    console.log("  (none — the posting lists no stack this profile covers)");
  } else {
    for (const b of t.bullets) console.log(`  - ${b}`);
  }
  console.log("");
  console.log("Salary to state");
  console.log(`  ${t.salary.display} — ${t.salary.note}`);
  console.log("");
  console.log("Cautions — say carefully, or not at all");
  if (t.cautions.length === 0) {
    console.log("  (none)");
  } else {
    for (const c of t.cautions) console.log(`  - ${c}`);
  }
  console.log("");
  console.log(`Availability: ${t.availability}.`);
}
