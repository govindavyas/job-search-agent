import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import { parseEml } from "../src/email";
import {
  dedupeKey,
  ingestMessages,
  ingestPaths,
  parseAlertEmail,
  parseExperience,
  parseHiristHtml,
  parseHiristText,
  parseLinkedInHtml,
  parseLinkedInText,
  parseSalary,
  rawJobToLead,
} from "../src/ingest";

const FIXTURES = path.join(__dirname, "..", "..", "test", "fixtures");

function readFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURES, name), "utf-8");
}

test("parseLinkedInHtml extracts cards, dedupes by job id via ingest, skips the no-company card", () => {
  const email = parseEml(readFixture("linkedin-alert-1.eml"));
  const jobs = parseLinkedInHtml(email.html ?? "");
  // 4 title anchors: Acme twice, Northwind once, DevOps once (no company).
  assert.equal(jobs.length, 4);

  const acme = jobs.find((j) => j.jobId === "4497600001");
  assert.equal(acme?.title, "Full Stack Engineer — AI & Automation");
  assert.equal(acme?.company, "Acme Labs");
  assert.equal(acme?.location, "India (Remote)");
  assert.equal(acme?.url, "https://www.linkedin.com/comm/jobs/view/4497600001/");

  const northwind = jobs.find((j) => j.jobId === "4497600002");
  assert.equal(northwind?.title, "Frontend Developer");
  assert.equal(northwind?.company, "Northwind Tech");
  assert.equal(northwind?.location, "Pune (Remote)");

  const devops = jobs.find((j) => j.jobId === "4497600003");
  assert.equal(devops?.title, "DevOps Engineer");
  assert.equal(devops?.company, "");
  assert.equal(rawJobToLead(devops!), null);

  // End-to-end on this one message: duplicate Acme removed, DevOps skipped.
  const { leads, stats } = ingestMessages([readFixture("linkedin-alert-1.eml")]);
  assert.equal(stats.messages, 1);
  assert.equal(stats.extracted, 3);
  assert.equal(stats.duplicates, 1);
  assert.equal(stats.skipped, 1);
  assert.equal(leads.length, 2);
});

test("parseLinkedInText handles a plain-text alert", () => {
  const email = parseEml(readFixture("linkedin-alert-2.eml"));
  const jobs = parseLinkedInText(email.text ?? "");
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, "Full Stack Developer");
  assert.equal(jobs[0].company, "Lumen Labs");
  assert.equal(jobs[0].location, "Dubai (Remote)");
  assert.equal(jobs[0].jobId, "4497600010");
});

test("parseHiristHtml extracts experience, salary and skills", () => {
  const email = parseEml(readFixture("hirist-alert-1.eml"));
  const jobs = parseHiristHtml(email.html ?? "");
  assert.equal(jobs.length, 2);

  const vue = jobs[0];
  assert.equal(vue.title, "Vue.js Developer");
  assert.equal(vue.company, "FalconWorks");
  assert.equal(vue.location, "India (Remote)");
  assert.equal(vue.experienceMinYears, 2);
  assert.equal(vue.experienceMaxYears, 4);
  assert.deepEqual(vue.salary, { min: 6, max: 8, currency: "INR", period: "year" });
  assert.deepEqual(vue.stack, ["Vue.js", "Node.js", "TypeScript", "PostgreSQL"]);
  assert.equal(vue.jobId, "vuejs-developer-falconworks-2-4-yrs");

  const python = jobs[1];
  assert.equal(python.title, "Senior Python Engineer");
  assert.equal(python.experienceMinYears, 5);
  assert.equal(python.experienceMaxYears, 8);
  assert.deepEqual(python.salary, { min: 18, max: 25, currency: "INR", period: "year" });
});

test("parseHiristText handles a plain-text Hirist alert", () => {
  const email = parseEml(readFixture("hirist-alert-1.eml"));
  const jobs = parseHiristText(email.text ?? "");
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].company, "FalconWorks");
  assert.equal(jobs[0].experienceMinYears, 2);
  assert.equal(jobs[0].experienceMaxYears, 4);
  assert.deepEqual(jobs[0].salary, { min: 6, max: 8, currency: "INR", period: "year" });
});

test("parseAlertEmail detects the source from headers and body", () => {
  const linkedIn = parseAlertEmail(parseEml(readFixture("linkedin-alert-2.eml")));
  assert.equal(linkedIn.length, 1);
  assert.match(linkedIn[0].source, /LinkedIn/);

  const hirist = parseAlertEmail(parseEml(readFixture("hirist-alert-1.eml")));
  assert.equal(hirist.length, 2);
  assert.match(hirist[0].source, /Hirist/);

  const unknown = parseAlertEmail(
    parseEml("From: someone@example.com\nSubject: hi\n\nHello there"),
  );
  assert.deepEqual(unknown, []);
});

test("parseExperience and parseSalary handle the common shapes", () => {
  assert.deepEqual(parseExperience("2 - 4 yrs"), { min: 2, max: 4 });
  assert.deepEqual(parseExperience("3+ yrs"), { min: 3 });
  assert.deepEqual(parseExperience("5–8 years"), { min: 5, max: 8 });
  assert.deepEqual(parseExperience("no experience here"), {});
  assert.deepEqual(parseSalary("₹6 - ₹8 LPA"), {
    min: 6,
    max: 8,
    currency: "INR",
    period: "year",
  });
  assert.deepEqual(parseSalary("₹6.5 LPA"), {
    min: 6.5,
    max: 6.5,
    currency: "INR",
    period: "year",
  });
  assert.equal(parseSalary("Competitive salary"), undefined);
});

test("rawJobToLead infers work mode and employment type, never guesses title/company", () => {
  const lead = rawJobToLead({
    title: "Node.js Developer",
    company: "Beacon Systems",
    location: "India (Remote)",
    url: "https://www.linkedin.com/jobs/view/4497600020/",
    jobId: "4497600020",
    source: "LinkedIn job 4497600020",
    context: "Contract · 6 months",
  });
  assert.equal(lead?.id, "linkedin-4497600020");
  assert.equal(lead?.workMode, "remote");
  assert.equal(lead?.employmentType, "contract");

  const unstated = rawJobToLead({
    title: "Full Stack Developer",
    company: "Lumen Labs",
    location: "Dubai",
    source: "LinkedIn job 4497600010",
  });
  assert.equal(unstated?.workMode, "remote");
  assert.match(unstated?.notes ?? "", /Work mode not stated/);

  assert.equal(
    rawJobToLead({ title: "", company: "X", location: "", source: "test" }),
    null,
  );
  assert.equal(
    rawJobToLead({ title: "X", company: "", location: "", source: "test" }),
    null,
  );
});

test("dedupeKey treats same company+title+job id as one lead", () => {
  const a = {
    title: "Vue.js Developer",
    company: "FalconWorks",
    location: "India (Remote)",
    jobId: "vuejs-developer-falconworks-2-4-yrs",
    source: "Hirist",
  };
  const b = { ...a, location: "Remote, India" };
  assert.equal(dedupeKey(a), dedupeKey(b));
  assert.notEqual(
    dedupeKey(a),
    dedupeKey({ ...a, jobId: "vuejs-developer-falconworks-1-3-yrs" }),
  );
});

test("ingestPaths over all fixtures: 6 unique leads, 2 duplicates, 1 skipped", () => {
  const { leads, stats } = ingestPaths([FIXTURES]);
  assert.equal(stats.files, 4);
  assert.equal(stats.messages, 5);
  assert.equal(stats.extracted, 8);
  assert.equal(stats.duplicates, 2);
  assert.equal(stats.skipped, 1);
  assert.equal(leads.length, 6);

  const ids = leads.map((l) => l.id).sort();
  assert.deepEqual(ids, [
    "hirist-senior-python-engineer-dataforge-5-8-yrs",
    "hirist-vuejs-developer-falconworks-2-4-yrs",
    "linkedin-4497600001",
    "linkedin-4497600002",
    "linkedin-4497600010",
    "linkedin-4497600020",
  ]);
});
