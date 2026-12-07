import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as path from "path";

/** End-to-end: the compiled CLI against the sample leads file. */
test("CLI splits the 8 sample leads into 6 fits and 2 rejects", () => {
  const root = path.join(__dirname, "..", "..");
  const out = execFileSync(
    "node",
    ["dist/src/cli.js", "data/sample-leads.json", "--json"],
    { cwd: root, encoding: "utf-8" },
  );
  const report = JSON.parse(out) as {
    totals: { input: number; fits: number; other: number; rejected: number };
    shortlist: { lead: { id: string }; score: number }[];
    rejected: { lead: { id: string }; reasons: string[] }[];
  };

  assert.equal(report.totals.input, 8);
  assert.equal(report.totals.fits, 6);
  assert.equal(report.totals.other, 0);
  assert.equal(report.totals.rejected, 2);

  const shortlistIds = report.shortlist.map((s) => s.lead.id);
  for (const id of [
    "puma-swe1-fullstack",
    "data-eminence-fullstack",
    "drivetrain-frontend",
    "dhyati-fullstack",
    "tensorscore-fullstack",
    "opvia-ai-automation",
  ]) {
    assert.ok(shortlistIds.includes(id), `${id} should be shortlisted`);
  }

  const rejectedIds = report.rejected.map((r) => r.lead.id);
  assert.ok(rejectedIds.includes("spendline-founding"));
  assert.ok(rejectedIds.includes("sample-senior-python"));

  const spendline = report.rejected.find(
    (r) => r.lead.id === "spendline-founding",
  );
  assert.ok(spendline?.reasons[0].includes("Founding"));

  const python = report.rejected.find(
    (r) => r.lead.id === "sample-senior-python",
  );
  assert.ok(
    python?.reasons[0].match(/senior|5\+/i),
    `expected seniority reason, got: ${python?.reasons[0]}`,
  );

  // Shortlist is ranked: PUMA (strongest stack + band) comes first.
  assert.equal(report.shortlist[0].lead.id, "puma-swe1-fullstack");
  // Scores descend.
  const scores = report.shortlist.map((s) => s.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
});
