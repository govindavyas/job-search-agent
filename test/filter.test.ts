import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLead, salaryDisplay } from "../src/filter";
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

test("accepts a 2–4 yrs Vue/Node/TypeScript full-stack role", () => {
  const ev = evaluateLead(makeLead({}));
  assert.equal(ev.category, "fit");
  assert.deepEqual(ev.reasons, []);
});

test("accepts a 1–3 yrs React role (transferable frontend)", () => {
  const ev = evaluateLead(
    makeLead({
      experienceMinYears: 1,
      experienceMaxYears: 3,
      stack: ["React", "TypeScript"],
    }),
  );
  assert.equal(ev.category, "fit");
});

test("accepts a 0–2 yrs band as borderline, with a note", () => {
  const ev = evaluateLead(
    makeLead({ experienceMinYears: 0, experienceMaxYears: 2 }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(
    ev.notes.some((n) => n.includes("borderline")),
    `expected borderline note, got: ${ev.notes.join("; ")}`,
  );
});

test("accepts a 3–5 yrs band as a stretch, with a note", () => {
  const ev = evaluateLead(
    makeLead({ experienceMinYears: 3, experienceMaxYears: 5 }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(ev.notes.some((n) => n.includes("stretch")));
});

test("rejects a 5+ yrs band", () => {
  const ev = evaluateLead(
    makeLead({
      title: "Backend Engineer",
      experienceMinYears: 5,
      experienceMaxYears: 8,
    }),
  );
  assert.equal(ev.category, "reject");
  assert.ok(ev.reasons[0].includes("5+"));
});

test("rejects a 4 yrs minimum as a senior bar only at 5+, so 4 is a stretch", () => {
  const ev = evaluateLead(
    makeLead({ experienceMinYears: 4, experienceMaxYears: 6 }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(ev.notes.some((n) => n.includes("stretch")));
});

test("rejects a Founding title", () => {
  const ev = evaluateLead(
    makeLead({ title: "Founding Software Engineer", stack: [] }),
  );
  assert.equal(ev.category, "reject");
  assert.ok(ev.reasons[0].includes("Founding"));
});

test("rejects Senior / Lead titles", () => {
  for (const title of [
    "Senior Full Stack Engineer",
    "Lead Frontend Developer",
    "Principal Software Engineer",
  ]) {
    const ev = evaluateLead(makeLead({ title }));
    assert.equal(ev.category, "reject", title);
  }
});

test("a database-only stack is not a fit on its own — verify, don't reject", () => {
  const ev = evaluateLead(
    makeLead({
      title: "Backend Engineer",
      stack: ["PostgreSQL", "Redis"],
    }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(ev.notes.some((n) => n.includes("verify fit")));
});

test("rejects a Python-heavy backend with no core stack", () => {
  const ev = evaluateLead(
    makeLead({
      title: "Backend Engineer",
      experienceMinYears: 2,
      experienceMaxYears: 4,
      stack: ["Python", "Django", "PostgreSQL"],
    }),
  );
  assert.equal(ev.category, "reject");
  assert.ok(ev.reasons[0].includes("python"));
});

test("rejects a .NET-heavy role with no core stack", () => {
  const ev = evaluateLead(
    makeLead({
      title: "Software Engineer",
      stack: [".NET", "C#", "SQL Server"],
    }),
  );
  assert.equal(ev.category, "reject");
});

test("accepts a React/TS frontend with a Java backend, with a pitch note", () => {
  const ev = evaluateLead(
    makeLead({
      stack: ["React", "TypeScript", "Java", "Spring Boot", "PostgreSQL"],
    }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(
    ev.notes.some((n) => n.includes("pitch frontend depth")),
    `expected Java pitch note, got: ${ev.notes.join("; ")}`,
  );
});

test("accepts AI-adjacent full-stack work (agents, LLM APIs)", () => {
  const ev = evaluateLead(
    makeLead({
      title: "Software Engineer – AI & Automation",
      stack: ["Python", "JavaScript", "TypeScript", "LLM APIs", "n8n"],
    }),
  );
  assert.equal(ev.category, "fit");
});

test("rejects ML/LLM engineer titles", () => {
  for (const title of [
    "ML Engineer",
    "LLM Engineer",
    "Machine Learning Engineer",
    "Data Scientist",
  ]) {
    const ev = evaluateLead(makeLead({ title }));
    assert.equal(ev.category, "reject", title);
  }
});

test("rejects an on-site role outside Dubai", () => {
  const ev = evaluateLead(
    makeLead({ location: "Mumbai (On-site)", workMode: "onsite" }),
  );
  assert.equal(ev.category, "reject");
  assert.ok(ev.reasons[0].includes("On-site"));
});

test("flags a Dubai on-site role as a separate category, not a fit", () => {
  const ev = evaluateLead(
    makeLead({ location: "Dubai, UAE (On-site)", workMode: "onsite" }),
  );
  assert.equal(ev.category, "dubai-onsite");
});

test("flags a contract role separately, not as a fit or a reject", () => {
  const ev = evaluateLead(makeLead({ employmentType: "contract" }));
  assert.equal(ev.category, "contract");
});

test("flags a freelance project separately", () => {
  const ev = evaluateLead(makeLead({ employmentType: "freelance" }));
  assert.equal(ev.category, "freelance");
});

test("unknown experience and stack is a fit with verify notes, not a reject", () => {
  const ev = evaluateLead(
    makeLead({
      experienceMinYears: undefined,
      experienceMaxYears: undefined,
      stack: [],
    }),
  );
  assert.equal(ev.category, "fit");
  assert.ok(ev.notes.some((n) => n.includes("unknown")));
  assert.ok(ev.notes.some((n) => n.includes("unverified")));
});

test("hybrid is a fit with an on-site-days note", () => {
  const ev = evaluateLead(makeLead({ workMode: "hybrid" }));
  assert.equal(ev.category, "fit");
  assert.ok(ev.notes.some((n) => n.includes("Hybrid")));
});

test("salary: unstated renders as Negotiable, stated range is recorded", () => {
  assert.equal(salaryDisplay(makeLead({})), "Negotiable");
  assert.equal(
    salaryDisplay(
      makeLead({
        salary: { min: 6, max: 8, currency: "INR", period: "year" },
      }),
    ),
    "₹6–8 LPA",
  );
  assert.equal(
    salaryDisplay(
      makeLead({
        salary: { min: 12000, max: 12000, currency: "AED", period: "month" },
      }),
    ),
    "AED 12,000/month",
  );
});
