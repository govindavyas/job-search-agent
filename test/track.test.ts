import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyTracker,
  logEvent,
  nextFollowUp,
  summarizeTracker,
} from "../src/track";
import { Lead } from "../src/types";

function makeLead(overrides: Partial<Lead>): Lead {
  return {
    id: "test-1",
    title: "Full Stack Developer",
    company: "Test Co",
    location: "India (Remote)",
    workMode: "remote",
    employmentType: "full-time",
    stack: ["Vue.js", "Node.js", "TypeScript"],
    ...overrides,
  };
}

test("first follow-up is due 4 days after applying", () => {
  const tracker = emptyTracker();
  const record = logEvent(tracker, makeLead({}), "applied", "2026-12-07");
  assert.equal(nextFollowUp(record), "2026-12-11");
});

test("a due date landing on a weekend rolls to Monday", () => {
  const tracker = emptyTracker();
  // Applied Tue 8 Dec → +4 = Sat 12 Dec → Mon 14 Dec.
  const record = logEvent(tracker, makeLead({}), "applied", "2026-12-08");
  assert.equal(nextFollowUp(record), "2026-12-14");
});

test("second follow-up is due 7 days after the first", () => {
  const tracker = emptyTracker();
  const lead = makeLead({});
  logEvent(tracker, lead, "applied", "2026-12-07");
  const record = logEvent(tracker, lead, "follow-up", "2026-12-11");
  assert.equal(nextFollowUp(record), "2026-12-18");
});

test("two follow-ups is the maximum — a third is refused", () => {
  const tracker = emptyTracker();
  const lead = makeLead({});
  logEvent(tracker, lead, "applied", "2026-12-01");
  logEvent(tracker, lead, "follow-up", "2026-12-05");
  const record = logEvent(tracker, lead, "follow-up", "2026-12-12");
  assert.equal(nextFollowUp(record), null);
  assert.throws(
    () => logEvent(tracker, lead, "follow-up", "2026-12-19"),
    /maximum/,
  );
});

test("a reply, rejection or interview stops the follow-up clock", () => {
  for (const event of ["reply", "rejection", "interview"] as const) {
    const tracker = emptyTracker();
    const lead = makeLead({});
    logEvent(tracker, lead, "applied", "2026-12-07");
    const record = logEvent(tracker, lead, event, "2026-12-09");
    assert.equal(nextFollowUp(record), null, event);
  }
});

test("the same event on the same date is a refused duplicate", () => {
  const tracker = emptyTracker();
  const lead = makeLead({});
  logEvent(tracker, lead, "applied", "2026-12-07");
  assert.throws(
    () => logEvent(tracker, lead, "applied", "2026-12-07"),
    /Duplicate/,
  );
});

test("a follow-up before any application is refused", () => {
  const tracker = emptyTracker();
  assert.throws(
    () => logEvent(tracker, makeLead({}), "follow-up", "2026-12-07"),
    /before an application/,
  );
});

test("bad dates are refused, including impossible ones", () => {
  const tracker = emptyTracker();
  assert.throws(
    () => logEvent(tracker, makeLead({}), "applied", "7 December"),
    /YYYY-MM-DD/,
  );
  assert.throws(
    () => logEvent(tracker, makeLead({}), "applied", "2026-02-30"),
    /real calendar date/,
  );
});

test("summary flags due follow-ups and sorts them first", () => {
  const tracker = emptyTracker();
  logEvent(tracker, makeLead({ id: "a", company: "Later Co" }), "applied", "2026-12-11");
  logEvent(tracker, makeLead({ id: "b", company: "Due Co" }), "applied", "2026-12-08");
  const rows = summarizeTracker(tracker, "2026-12-14");
  assert.equal(rows[0].company, "Due Co");
  assert.equal(rows[0].status, "follow-up-due");
  assert.equal(rows[0].due, true);
  assert.equal(rows[1].status, "awaiting-reply");
  assert.equal(rows[1].nextFollowUpOn, "2026-12-15");
});
