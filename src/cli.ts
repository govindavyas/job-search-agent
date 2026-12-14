#!/usr/bin/env node
/**
 * job-search-agent v0.4 — filter and rank job leads against Govind's rules.
 *
 * Usage:
 *   node dist/src/cli.js [leads.json] [--json] [--out <file>]
 *   node dist/src/cli.js ingest <file-or-dir> [...] [--out leads.json] [--json]
 *   node dist/src/cli.js tailor <lead-id> [leads.json] [--json] [--out <file>]
 *   node dist/src/cli.js draft <lead-id> [leads.json] [--kind follow-up
 *                        --applied-on "7 December"] [--json] [--out <file>]
 *
 * The leads file is a JSON array of leads, or an object with a "leads"
 * array. Defaults to data/sample-leads.json next to the project root.
 *
 * `ingest` reads exported job-alert emails (.eml / .mbox) — LinkedIn and
 * Hirist — turns them into leads, writes them to data/leads.json by
 * default, and prints the same ranked shortlist as the leads-file run.
 *
 * `tailor` prints the tailored resume pieces for one lead that already
 * passed the filter — summary, matching bullets from his verified
 * profile, the salary to state, and what not to claim. It refuses
 * leads that are not fits.
 *
 * `draft` writes the outreach email for one fit lead in Govind's voice
 * and holds it for approval — it never sends. Follow-ups need
 * --applied-on so the draft can reference the application accurately.
 */
import * as fs from "fs";
import * as path from "path";
import { ingestPaths } from "./ingest";
import { buildReport, printSummary, printTable } from "./report";
import { printTailored, tailorLead } from "./tailor";
import { DraftKind, draftLead, printDraft } from "./draft";
import { Lead } from "./types";

const PROJECT_ROOT = path.join(__dirname, "..", "..");
const DEFAULT_LEADS = path.join(PROJECT_ROOT, "data", "sample-leads.json");
const DEFAULT_INGEST_OUT = path.join(PROJECT_ROOT, "data", "leads.json");

interface Args {
  command: "rank" | "ingest" | "tailor" | "draft";
  inputs: string[];
  json: boolean;
  out: string | null;
  kind: DraftKind;
  appliedOn: string | null;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    command: "rank",
    inputs: [],
    json: false,
    out: null,
    kind: "application",
    appliedOn: null,
  };
  const rest = argv.slice(2);
  let i = 0;
  if (rest[0] === "ingest") {
    args.command = "ingest";
    i = 1;
  } else if (rest[0] === "tailor") {
    args.command = "tailor";
    i = 1;
  } else if (rest[0] === "draft") {
    args.command = "draft";
    i = 1;
  }
  for (; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--json") args.json = true;
    else if (a === "--out") {
      const next = rest[++i];
      if (!next) throw new Error("--out needs a file path");
      args.out = next;
    } else if (a === "--kind") {
      const next = rest[++i];
      if (next !== "application" && next !== "follow-up") {
        throw new Error("--kind must be application or follow-up");
      }
      args.kind = next;
    } else if (a === "--applied-on") {
      const next = rest[++i];
      if (!next) throw new Error('--applied-on needs a date, e.g. "7 December"');
      args.appliedOn = next;
    } else if (a === "--help" || a === "-h") {
      printUsage();
      process.exit(0);
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      args.inputs.push(a);
    }
  }
  return args;
}

function printUsage(): void {
  console.log("Usage: jobsearch [leads.json] [--json] [--out <file>]");
  console.log("       jobsearch ingest <file-or-dir> [...] [--out leads.json] [--json]");
  console.log("       jobsearch tailor <lead-id> [leads.json] [--json] [--out <file>]");
  console.log('       jobsearch draft <lead-id> [leads.json] [--kind follow-up --applied-on "7 December"] [--json] [--out <file>]');
  console.log("");
  console.log("  leads.json  JSON array of leads (or {\"leads\": [...]})");
  console.log("              Defaults to data/sample-leads.json");
  console.log("  ingest      Parse LinkedIn / Hirist job-alert emails (.eml / .mbox)");
  console.log("              and rank the leads found in them. Writes the leads to");
  console.log("              data/leads.json unless --out is given.");
  console.log("  tailor      Tailored resume pieces for one lead that passed the filter:");
  console.log("              summary, matching bullets, salary to state, cautions.");
  console.log("              Refuses leads that are not fits.");
  console.log("  draft       Outreach email for one fit lead, held for approval —");
  console.log("              never sends. Follow-ups need --applied-on.");
  console.log("  --json      Print machine-readable JSON instead of the table");
  console.log("  --out FILE  Write the JSON report / leads to FILE");
}

function loadLeads(file: string): Lead[] {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch (err) {
    throw new Error(
      `Could not read leads file ${file}: ${(err as Error).message}`,
    );
  }
  const arr = Array.isArray(raw)
    ? raw
    : (raw as { leads?: unknown }).leads;
  if (!Array.isArray(arr)) {
    throw new Error(
      `Leads file ${file} must be a JSON array or an object with a "leads" array`,
    );
  }
  return arr as Lead[];
}

function emitReport(report: ReturnType<typeof buildReport>, args: Args): void {
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printTable(report);
    console.log("");
    printSummary(report);
  }
  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + "\n");
    if (!args.json) console.log(`JSON report written to ${args.out}`);
  }
}

function runRank(args: Args): void {
  const input = args.inputs[0] ?? DEFAULT_LEADS;
  if (args.inputs.length > 1) {
    throw new Error("Rank takes a single leads file");
  }
  const leads = loadLeads(input);
  emitReport(buildReport(leads), args);
}

function runIngest(args: Args): void {
  if (args.inputs.length === 0) {
    throw new Error("ingest needs at least one .eml / .mbox file or directory");
  }
  const { leads, stats } = ingestPaths(args.inputs);

  // Write the leads file the filter consumes (default: data/leads.json).
  const leadsOut = args.out ?? DEFAULT_INGEST_OUT;
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: "ingest: LinkedIn / Hirist alert emails",
    note: "Leads parsed from exported alert emails. Fields left out were not stated in the alert — verify on the posting before applying.",
    leads,
  };
  fs.mkdirSync(path.dirname(leadsOut), { recursive: true });
  fs.writeFileSync(leadsOut, JSON.stringify(payload, null, 2) + "\n");

  const report = buildReport(leads);
  // Attach the ingest counts to the JSON report.
  const fullReport = { ...report, ingest: stats };

  if (args.json) {
    console.log(JSON.stringify(fullReport, null, 2));
  } else {
    console.log(
      `Ingested ${stats.files} file(s), ${stats.messages} message(s): ` +
        `${stats.extracted} job(s) extracted, ${stats.duplicates} duplicate(s), ` +
        `${stats.skipped} skipped (no title or company).`,
    );
    console.log(`Leads written to ${leadsOut}`);
    console.log("");
    printTable(report);
    console.log("");
    printSummary(report);
  }
}

function runTailor(args: Args): void {
  const leadId = args.inputs[0];
  if (!leadId) {
    throw new Error("tailor needs a lead id — e.g. tailor puma-swe1-fullstack");
  }
  if (args.inputs.length > 2) {
    throw new Error("tailor takes a lead id and at most one leads file");
  }
  const leads = loadLeads(args.inputs[1] ?? DEFAULT_LEADS);
  const tailored = tailorLead(leads, leadId);
  if (args.json) {
    console.log(JSON.stringify(tailored, null, 2));
  } else {
    printTailored(tailored);
  }
  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify(tailored, null, 2) + "\n");
    if (!args.json) console.log(`Tailored resume written to ${args.out}`);
  }
}

function runDraft(args: Args): void {
  const leadId = args.inputs[0];
  if (!leadId) {
    throw new Error("draft needs a lead id — e.g. draft puma-swe1-fullstack");
  }
  if (args.inputs.length > 2) {
    throw new Error("draft takes a lead id and at most one leads file");
  }
  const leads = loadLeads(args.inputs[1] ?? DEFAULT_LEADS);
  const draft = draftLead(leads, leadId, {
    kind: args.kind,
    appliedOn: args.appliedOn ?? undefined,
  });
  if (args.json) {
    console.log(JSON.stringify(draft, null, 2));
  } else {
    printDraft(draft);
  }
  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify(draft, null, 2) + "\n");
    if (!args.json) console.log(`Draft written to ${args.out} (held for approval)`);
  }
}

function main(): void {
  let args: Args;
  try {
    args = parseArgs(process.argv);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    printUsage();
    process.exitCode = 2;
    return;
  }

  try {
    if (args.command === "ingest") runIngest(args);
    else if (args.command === "tailor") runTailor(args);
    else if (args.command === "draft") runDraft(args);
    else runRank(args);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exitCode = 2;
    return;
  }
}

if (require.main === module) {
  main();
}
