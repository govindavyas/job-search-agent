import test from "node:test";
import assert from "node:assert/strict";
import { salaryAdvice, tailorLead } from "../src/tailor";
import { Lead } from "../src/types";

function makeLead(overrides: Partial<Lead>): Lead {
  return {
    id: "test-1",
    title: "Full Stack Developer",
    company: "Test Co",
    location: "India (Remote)",
    workMode: "remote",
    employmentType: "full-time",
    experienceMinYears: 2,
    experienceMaxYears: 4,
    stack: ["Vue.js", "Node.js", "TypeScript", "PostgreSQL"],
    ...overrides,
  };
}

test("tailors a Vue/Node fit with matching resume bullets", () => {
  const t = tailorLead([makeLead({})], "test-1");
  assert.equal(t.lead.id, "test-1");
  assert.ok(t.score > 0);
  assert.ok(t.matchedStack.includes("Vue.js"));
  assert.ok(t.matchedStack.includes("Node.js"));
  // Bullets come from the verified resume — Vue 2→3 migration, FirstCry APIs.
  assert.ok(t.bullets.some((b) => b.includes("Vue 2 to Vue 3")));
  assert.ok(t.bullets.some((b) => b.includes("FirstCry")));
  assert.ok(t.summary.includes("FirstCry"));
  assert.ok(t.summary.includes("Nebula Films"));
  assert.equal(t.salary.display, "Negotiable");
});

test("salary advice is the midpoint of a stated INR range", () => {
  const t = tailorLead(
    [
      makeLead({
        salary: { min: 6, max: 8, currency: "INR", period: "year" },
      }),
    ],
    "test-1",
  );
  assert.equal(t.salary.display, "₹7 LPA");
  assert.equal(t.salary.needsDecision, false);
});

test("salary advice is the midpoint of a stated AED range", () => {
  const advice = salaryAdvice({
    min: 10000,
    max: 14000,
    currency: "AED",
    period: "month",
  });
  assert.equal(advice.display, "AED 12000/month");
  assert.equal(advice.needsDecision, false);
});

test("USD salary is flagged for his decision, never converted", () => {
  const advice = salaryAdvice({
    min: 40,
    max: 100,
    currency: "USD",
    period: "year",
  });
  assert.equal(advice.needsDecision, true);
  assert.ok(advice.display.includes("decision"));
  assert.ok(!advice.note.includes("₹"));
});

test("a Java/Spring backend in the posting becomes a do-not-claim caution", () => {
  const t = tailorLead(
    [
      makeLead({
        stack: ["React", "TypeScript", "Java", "Spring Boot", "PostgreSQL"],
      }),
    ],
    "test-1",
  );
  assert.ok(t.cautions.some((c) => c.includes("Java")));
  assert.ok(t.cautions.some((c) => c.includes("React")));
  // No bullet claims Java production depth (JavaScript is not Java).
  assert.ok(
    !t.bullets.some((b) => /\bJava\b.*production|production.*\bJava\b/i.test(b)),
  );
});

test("an AI-adjacent posting adds the agent project, never an ML claim", () => {
  const t = tailorLead(
    [
      makeLead({
        title: "Software Engineer – AI & Automation",
        stack: ["Python", "JavaScript", "TypeScript", "LangChain", "n8n"],
      }),
    ],
    "test-1",
  );
  assert.ok(t.bullets.some((b) => b.includes("job-search-agent")));
  assert.ok(
    t.cautions.some((c) => c.includes("never claim ML/LLM")),
    `expected ML caution, got: ${t.cautions.join("; ")}`,
  );
  assert.ok(!t.bullets.some((b) => /LangChain/i.test(b) && /experience/i.test(b)));
});

test("refuses to tailor a rejected lead", () => {
  assert.throws(
    () =>
      tailorLead(
        [makeLead({ title: "Founding Software Engineer", stack: [] })],
        "test-1",
      ),
    /Cannot tailor/,
  );
});

test("refuses to tailor a contract lead", () => {
  assert.throws(
    () => tailorLead([makeLead({ employmentType: "contract" })], "test-1"),
    /Cannot tailor/,
  );
});

test("unknown lead id is an error, not a guess", () => {
  assert.throws(() => tailorLead([makeLead({})], "no-such-id"), /No lead with id/);
});

test("availability wording never commits to a start date", () => {
  const t = tailorLead([makeLead({})], "test-1");
  assert.ok(t.availability.includes("discuss the expected joining timeline"));
  assert.ok(!/available immediately/i.test(t.availability));
});
