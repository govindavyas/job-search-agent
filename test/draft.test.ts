import test from "node:test";
import assert from "node:assert/strict";
import { draftLead } from "../src/draft";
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

test("drafts an application in his voice, held for approval", () => {
  const d = draftLead([makeLead({})], "test-1");
  assert.equal(d.status, "held-for-approval");
  assert.equal(d.kind, "application");
  assert.ok(d.subject.includes("Full Stack Developer"));
  assert.ok(d.body.includes("I'm applying for the Full Stack Developer role"));
  assert.ok(d.body.includes("Vue.js"));
  assert.ok(d.body.includes("govindvyas.com"));
  assert.ok(d.body.endsWith("Govind Vyas"));
  assert.ok(d.checklist.some((c) => c.includes("Attach the tailored resume")));
});

test("draft never mentions company, founder status or automation", () => {
  const d = draftLead([makeLead({})], "test-1");
  for (const banned of ["ChronoIT", "founder", "agency", "AI agent", "automation"]) {
    assert.ok(!d.body.includes(banned), `body must not mention ${banned}`);
  }
});

test("draft never commits to a start date or states a salary", () => {
  const d = draftLead(
    [makeLead({ salary: { min: 10, max: 15, currency: "INR", period: "year" } })],
    "test-1",
  );
  assert.ok(d.body.includes("discuss the expected joining timeline"));
  assert.ok(!/immediately|start (on|from)/i.test(d.body));
  assert.ok(!d.body.includes("LPA"));
  // The midpoint figure is reported separately, for if he is asked.
  assert.equal(d.salary.display, "₹12.5 LPA");
});

test("USD salary is flagged for his decision in the checklist", () => {
  const d = draftLead(
    [makeLead({ salary: { min: 2000, max: 3000, currency: "USD", period: "month" } })],
    "test-1",
  );
  assert.equal(d.salary.needsDecision, true);
  assert.ok(d.checklist.some((c) => c.includes("do not convert")));
  assert.ok(!d.body.includes("$"));
});

test("follow-up draft references the application date and thread", () => {
  const d = draftLead([makeLead({})], "test-1", {
    kind: "follow-up",
    appliedOn: "7 December",
  });
  assert.ok(d.body.includes("I applied on 7 December"));
  assert.ok(d.body.includes("follow up on my application"));
  assert.ok(d.checklist.some((c) => c.includes("original application thread")));
});

test("follow-up without an application date is refused", () => {
  assert.throws(
    () => draftLead([makeLead({})], "test-1", { kind: "follow-up" }),
    /needs the date he applied/,
  );
});

test("drafting a non-fit is refused, same gate as tailor", () => {
  const contract = makeLead({ employmentType: "contract" });
  assert.throws(() => draftLead([contract], "test-1"), /Cannot tailor/);
  const senior = makeLead({
    title: "Senior Python Backend Engineer",
    experienceMinYears: 5,
    experienceMaxYears: 8,
    stack: ["Python", "Django"],
  });
  assert.throws(() => draftLead([senior], "test-1"), /Cannot tailor/);
});

test("cautions ride along for the approver, not in the body", () => {
  const d = draftLead(
    [makeLead({ stack: ["React", "TypeScript", "Java", "Spring Boot"] })],
    "test-1",
  );
  assert.ok(d.cautions.some((c) => c.includes("Java")));
  assert.ok(!d.body.includes("do not claim"));
});
