/**
 * Govind's verified profile, taken only from his resume
 * (~/workspace/user/files/Govind_Vyas_Full_Stack_Product_Engineer.pdf).
 *
 * Tailoring must never invent experience. Every bullet below is a fact
 * from that resume; the tailor only *selects* the bullets that match a
 * lead's stack, it never writes new claims. Anything the resume does not
 * support goes in the "do not claim" list instead.
 */
export const PROFILE = {
  name: "Govind Vyas",
  headline: "Full-Stack Product Engineer",
  location: "Pune, Maharashtra, India",
  portfolio: "govindvyas.com",
  github: "github.com/govindavyas",
  linkedin: "linkedin.com/in/govindavyas",
  roles: [
    "Software Developer I, FirstCry — Apr 2024–Aug 2025",
    "Software Developer I, Nebula Films LLP — Sep 2025–Jul 2026 (contract)",
  ],
  education: "B.Tech, Computer Science — 2018–2022",
  /** Joining wording per his 4 Dec correction: discuss the timeline,
   *  never commit to a specific start date in a message. */
  availability:
    "Glad to discuss the expected joining timeline and working arrangements",
} as const;

/**
 * Resume bullets, keyed by normalised stack token (see normalizeToken).
 * A bullet is used only when the lead actually names that stack item.
 * "React" is familiarity only — the bullet says so, and the tailor adds
 * a matching caution.
 */
export const STACK_BULLETS: Record<string, string> = {
  vue: "Migrated KSA-POS frontend modules from Vue 2 to Vue 3 at FirstCry, improving maintainability and supporting ongoing product development.",
  vuejs:
    "Migrated KSA-POS frontend modules from Vue 2 to Vue 3 at FirstCry, improving maintainability and supporting ongoing product development.",
  node: "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  nodejs:
    "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  express:
    "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  expressjs:
    "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  typescript:
    "Full-stack delivery in JavaScript/TypeScript across production web applications, internal business tools and data-driven workflows.",
  ts: "Full-stack delivery in JavaScript/TypeScript across production web applications, internal business tools and data-driven workflows.",
  javascript:
    "Full-stack delivery in JavaScript/TypeScript across production web applications, internal business tools and data-driven workflows.",
  js: "Full-stack delivery in JavaScript/TypeScript across production web applications, internal business tools and data-driven workflows.",
  react:
    "React familiarity (listed in technical skills) — transferable frontend depth alongside Vue.js, not production React depth.",
  reactjs:
    "React familiarity (listed in technical skills) — transferable frontend depth alongside Vue.js, not production React depth.",
  postgresql:
    "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  postgres:
    "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  mysql:
    "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  mongodb:
    "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  mongo:
    "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  sql: "REST APIs, database logic and dashboards with PostgreSQL, MySQL and MongoDB; transaction reporting and vendor payables at Nebula Films.",
  rest: "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  restapi:
    "Built REST APIs and backend services with Node.js, Express.js, MySQL and PostgreSQL at FirstCry.",
  angular: "Angular listed in technical skills (frontend, alongside Vue.js).",
};

/** Side project — real, on his GitHub since 7 Dec 2026. Relevant to
 *  AI/automation-adjacent roles; it is a CLI, not production ML work. */
export const AGENT_PROJECT_BULLET =
  "Side project: job-search-agent, a TypeScript CLI that filters and ranks job leads and ingests LinkedIn/Hirist alert emails (github.com/govindavyas/job-search-agent).";
