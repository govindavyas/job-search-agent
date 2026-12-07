import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLead } from "../src/filter";
import { scoreLead } from "../src/scorer";
import { Lead } from "../src/types";

function score(overrides: Partial<Lead>): number {
  const lead: Lead = {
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
  return scoreLead(evaluateLead(lead));
}

test("Dubai remote scores above India remote, which scores above unspecified remote", () => {
  const dubai = score({ location: "Dubai, UAE (Remote)" });
  const india = score({ location: "India (Remote)" });
  const anywhere = score({ location: "Remote" });
  assert.ok(dubai > india, `Dubai ${dubai} should beat India ${india}`);
  assert.ok(india > anywhere, `India ${india} should beat anywhere ${anywhere}`);
});

test("a full-stack Vue + Node lead scores higher than an unverified lead", () => {
  const known = score({});
  const unknown = score({
    experienceMinYears: undefined,
    experienceMaxYears: undefined,
    stack: [],
  });
  assert.ok(known > unknown, `known ${known} should beat unknown ${unknown}`);
});

test("experience band covering ~2.3 yrs scores higher than a borderline 0–2 band", () => {
  const covering = score({ experienceMinYears: 2, experienceMaxYears: 4 });
  const borderline = score({ experienceMinYears: 0, experienceMaxYears: 2 });
  assert.ok(covering > borderline);
});

test("score is capped at 100", () => {
  const s = score({
    location: "Dubai, UAE (Remote)",
    stack: ["Vue.js", "Node.js", "TypeScript", "React", "PostgreSQL", "MongoDB"],
  });
  assert.ok(s <= 100);
  assert.equal(s, 100);
});

test("rejected leads score 0", () => {
  const lead: Lead = {
    id: "test-9",
    title: "Founding Software Engineer",
    company: "Test Co",
    location: "India (Remote)",
    workMode: "remote",
    employmentType: "full-time",
    stack: [],
  };
  assert.equal(scoreLead(evaluateLead(lead)), 0);
});

test("contract and freelance leads score 0", () => {
  const lead: Lead = {
    id: "test-10",
    title: "Full Stack Developer",
    company: "Test Co",
    location: "India (Remote)",
    workMode: "remote",
    employmentType: "contract",
    stack: ["Vue.js", "Node.js"],
  };
  assert.equal(scoreLead(evaluateLead(lead)), 0);
});
