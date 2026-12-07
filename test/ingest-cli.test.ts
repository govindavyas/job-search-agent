import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/**
 * End-to-end: `ingest` over the fixture emails, straight into the same
 * ranked shortlist / rejected output as the v0.1 leads-file run.
 */
test("ingest over the fixtures produces 4 fits, 1 other, 1 rejected", () => {
  const root = path.join(__dirname, "..", "..");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jobsearch-ingest-"));
  const leadsOut = path.join(tmp, "leads.json");
  try {
    const out = execFileSync(
      "node",
      [
        "dist/src/cli.js",
        "ingest",
        "test/fixtures",
        "--json",
        "--out",
        leadsOut,
      ],
      { cwd: root, encoding: "utf-8" },
    );
    const report = JSON.parse(out) as {
      ingest: {
        files: number;
        messages: number;
        extracted: number;
        duplicates: number;
        skipped: number;
      };
      totals: { input: number; fits: number; other: number; rejected: number };
      shortlist: { lead: { id: string; company: string }; score: number }[];
      other: { lead: { id: string }; category: string }[];
      rejected: { lead: { id: string }; reasons: string[] }[];
    };

    assert.deepEqual(report.ingest, {
      files: 4,
      messages: 5,
      extracted: 8,
      duplicates: 2,
      skipped: 1,
    });
    assert.deepEqual(report.totals, { input: 6, fits: 4, other: 1, rejected: 1 });

    const shortlistIds = report.shortlist.map((s) => s.lead.id);
    for (const id of [
      "linkedin-4497600001", // Acme Labs
      "linkedin-4497600002", // Northwind Tech
      "linkedin-4497600010", // Lumen Labs, Dubai remote
      "hirist-vuejs-developer-falconworks-2-4-yrs",
    ]) {
      assert.ok(shortlistIds.includes(id), `${id} should be shortlisted`);
    }

    // Shortlist is ranked by score, descending. (FalconWorks tops it:
    // full Vue/Node/TS stack plus a band covering ~2.3 yrs outscores
    // the Dubai location bonus on the unverified Lumen Labs lead.)
    const scores = report.shortlist.map((s) => s.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));

    assert.equal(report.other.length, 1);
    assert.equal(report.other[0].lead.id, "linkedin-4497600020"); // Beacon, contract
    assert.equal(report.other[0].category, "contract");

    assert.equal(report.rejected.length, 1);
    assert.equal(
      report.rejected[0].lead.id,
      "hirist-senior-python-engineer-dataforge-5-8-yrs",
    );
    assert.match(report.rejected[0].reasons[0], /senior/i);

    // The leads file the filter consumes was written too.
    const leadsFile = JSON.parse(fs.readFileSync(leadsOut, "utf-8")) as {
      leads: { id: string }[];
    };
    assert.equal(leadsFile.leads.length, 6);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("ingest prints the table (not JSON) by default", () => {
  const root = path.join(__dirname, "..", "..");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jobsearch-ingest-"));
  const leadsOut = path.join(tmp, "leads.json");
  try {
    const out = execFileSync(
      "node",
      ["dist/src/cli.js", "ingest", "test/fixtures/linkedin-alert-2.eml", "--out", leadsOut],
      { cwd: root, encoding: "utf-8" },
    );
    assert.match(out, /Ingested 1 file\(s\), 1 message\(s\): 1 job\(s\) extracted/);
    assert.match(out, /Shortlist \(1 fits\)/);
    assert.match(out, /Lumen Labs/);
    assert.match(out, /Summary: 1 fit\(s\), 0 other, 0 rejected out of 1\./);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("ingest rejects a path that does not exist", () => {
  const root = path.join(__dirname, "..", "..");
  try {
    execFileSync("node", ["dist/src/cli.js", "ingest", "test/fixtures/nope.eml"], {
      cwd: root,
      encoding: "utf-8",
    });
    assert.fail("expected ingest to fail");
  } catch (err) {
    const e = err as { stdout: string; stderr: string; status: number };
    assert.notEqual(e.status, 0);
    assert.match(e.stderr, /not found/);
  }
});
