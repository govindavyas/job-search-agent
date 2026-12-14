# job-search-agent

A small TypeScript + Node CLI that filters and ranks job leads against
Govind Vyas's real criteria — full-time, Vue.js / Node.js / TypeScript
full-stack, remote-first. v0.1 ingests leads from a JSON file and prints a
ranked shortlist plus the rejects with reasons. v0.2 adds `ingest`:
parse exported LinkedIn and Hirist job-alert emails (.eml / .mbox)
into leads and rank them the same way. v0.3 adds `tailor`: the tailored
resume pieces for one shortlisted lead — summary, matching bullets
from his verified resume, the salary to state, and what not to claim.

No frameworks, no network calls, no credentials. The only dependency is
TypeScript itself (dev); tests use Node's built-in `node:test`.

## Setup

Requires Node 18+.

```bash
npm install
npm run build
```

## Usage

```bash
# Rank the bundled sample leads
node dist/src/cli.js
# or: npm run dev

# Rank your own leads file (JSON array, or {"leads": [...]})
node dist/src/cli.js leads.json

# Machine-readable JSON instead of the table
node dist/src/cli.js leads.json --json

# Also write the JSON report to a file
node dist/src/cli.js leads.json --out report.json
```

## Ingesting alert emails (v0.2)

`ingest` reads job-alert emails you export yourself — nothing is fetched
from the network and no login is needed.

### Exporting the emails

- **Gmail Takeout (bulk):** [takeout.google.com](https://takeout.google.com)
  → deselect all → tick **Mail** → "All Mail data included" → filter by
  label (e.g. your LinkedIn/Hirist alerts label) → export. You get a
  `.mbox` file.
- **One email at a time:** open it in Gmail → ⋮ → **Show original** →
  **Download original** (saves a `.eml` file). In Thunderbird: right-click
  the message → **Save As**.

### Usage

```bash
# Ingest a folder of exported emails, rank what it finds
node dist/src/cli.js ingest ~/Downloads/alerts/

# A single .eml or .mbox file
node dist/src/cli.js ingest linkedin-alerts.mbox

# Machine-readable JSON, and write the leads somewhere specific
node dist/src/cli.js ingest alerts/ --json --out my-leads.json
```

What it does:

- Parses **LinkedIn** job alerts (title, company, location, job URL/id)
  and **Hirist** job alerts (same, plus experience band, salary band and
  skills when the alert states them), from HTML or plain-text bodies.
- **Dedupes** by company + title + job id/URL — the same job appearing
  in two digests, or twice in one digest, counts once.
- Skips entries that lack a title or a company instead of guessing.
- Writes the leads to `data/leads.json` by default (override with
  `--out`), then prints the same ranked shortlist / other / rejected
  table as the leads-file run. Fields the alert did not state
  (stack, experience, work mode) are left out and flagged "verify"
  rather than invented.

Ingested leads are exactly the `Lead` JSON shape from the Input format
section, so you can also rank them later with `node dist/src/cli.js
data/leads.json`. `data/leads.json` is git-ignored — it holds your
exported mail, not project data.

## Tailoring a resume (v0.3)

```bash
# Tailored resume pieces for one shortlisted lead
node dist/src/cli.js tailor puma-swe1-fullstack

# From your own leads file, machine-readable, written to a file
node dist/src/cli.js tailor drivetrain-frontend data/leads.json --json --out tailored-drivetrain.json
```

What it returns:

- **Summary** — one tailored line (role, company, matched stack, his two
  employers, portfolio).
- **Matched stack** — the lead's stack items that are in his core set.
- **Resume bullets** — selected, never invented, from his verified resume
  (`src/profile.ts`): the Vue 2→3 migration at FirstCry, the Node/Express
  APIs, the PostgreSQL/MySQL/MongoDB work at Nebula Films, and — for
  AI-adjacent roles — his job-search-agent side project. Nothing is
  written that the resume does not support.
- **Salary to state** — his rule: the midpoint of a stated range
  (₹6–8 LPA → ₹7 LPA; AED 10,000–14,000/month → AED 12,000/month),
  "Negotiable" when no range is stated, and USD figures flagged for his
  decision instead of converted.
- **Cautions** — what not to claim: production depth in a heavy backend
  the posting names (Java, Spring, Python…), production React depth
  (familiarity only), ML/LLM engineering experience. Availability wording
  is "glad to discuss the expected joining timeline", never a committed
  start date.

`tailor` refuses leads that are not fits — a rejected, contract,
freelance or Dubai-on-site lead cannot be tailored. Run the rank
command first to see the available lead ids.

## Tracking outcomes (v0.5)

```bash
# Log what happened (dates default to today)
node dist/src/cli.js track add puma-swe1-fullstack --event applied --on 2026-12-07
node dist/src/cli.js track add puma-swe1-fullstack --event follow-up --on 2026-12-11

# What is due next?
node dist/src/cli.js track list
```

Events: `applied`, `follow-up`, `reply`, `rejection`, `interview`, each
with an optional `--note`. Records live in `data/applications.json`
(git-ignored — real applications, not project data; override with
`--file`). Follow-up cadence: first 4 calendar days after applying,
second 7 days after the first, rolled forward to Monday off a weekend.
Two follow-ups is the maximum and a third is refused; a reply, rejection
or interview stops the clock. Logging the same event twice on one date
is refused as a duplicate. The tracker records — it never sends.

## Input format

```json
{
  "id": "puma-swe1-fullstack",
  "title": "Software Engineer I (Full Stack)",
  "company": "PUMA",
  "location": "Pune (Remote)",
  "workMode": "remote",
  "employmentType": "full-time",
  "experienceMinYears": 2,
  "experienceMaxYears": 4,
  "stack": ["React", "TypeScript", "Java", "Spring Boot", "PostgreSQL"],
  "source": "LinkedIn job 4489968401",
  "url": "https://www.linkedin.com/jobs/view/4489968401/"
}
```

`experienceMinYears` / `experienceMaxYears` / `salary` / `stack` may be
omitted when unknown — the filter flags them as "verify" instead of
guessing. Salary is only ever recorded as stated; unstated renders as
"Negotiable".

## Filtering rules

| Rule | Outcome |
|---|---|
| Contract or freelance | Separate track — flagged, never counted as a full-time fit |
| On-site outside Dubai/UAE | Rejected — remote-first |
| On-site in Dubai/UAE | Separate category (`dubai-onsite`) — needs his relocation call |
| Senior / Lead / Principal / Staff / Architect / Founding in title | Rejected — bar beyond ~2.3 yrs experience |
| ML Engineer / LLM Engineer / Data Scientist title | Rejected — not his profile (AI-adjacent full-stack is fine) |
| Experience minimum 5+ yrs | Rejected — senior bar |
| Experience band 0–2 yrs | Fit, borderline note (tops out just below ~2.3 yrs) |
| Experience minimum 3–4 yrs | Fit, "stretch" note |
| Stack is Python / .NET / Java-heavy with no Vue/Node/TS | Rejected |
| Stack has Vue/Node/TS *plus* a heavy backend (e.g. Java) | Fit, with a note to pitch frontend depth |
| Stack / experience unknown | Fit, with "verify before applying" notes |

## Scoring (fits only, 0–100)

- Base 50
- Location: Dubai remote +25 · international remote +20 · India remote +15 · remote, region unstated +10 · hybrid +5
- Stack: +3 per distinct core-stack match, capped at +15
- Experience: +10 if the band covers ~2.3 yrs · +5 if borderline (0–2)
- Title: +5 for "full stack" or "frontend"

Rejected / other-track leads always score 0.

## Sample output

```
Job-search agent v0.1 — 8 leads checked

Shortlist (6 fits)
  #  Score  Role                                    Location        Salary      Why
  1  95     Software Engineer I (Full Stack) — PUMA  Pune (Remote)   Negotiable  Includes java, spring backend — pitch frontend depth...
  2  90     Full Stack Developer — Data Eminence     India (Remote)  Negotiable  Experience band tops out at 2 yrs... — borderline
  ...

Other — separate tracks, not full-time fits (0)
  (none)

Rejected (2)
  - Founding Software Engineer — Spendline: Founding role — broad ownership / senior bar beyond ~2.3 yrs experience
  - Senior Python Backend Engineer — Sample Analytics Co: Title signals a senior bar beyond ~2.3 yrs experience

Summary: 6 fit(s), 0 other, 2 rejected out of 8.
```

The bundled `data/sample-leads.json` holds 8 leads: seven are real leads
Govind was working in Dec 2026 (PUMA, Data Eminence, Drivetrain, Dhyati,
Spendline, Tensorscore, Opvia) and one is an invented clear reject
(5+ yrs senior Python role). Nothing in it is presented as a live posting
— verify on the source before applying.

## Tests

```bash
npm test
```

Covers the accept/reject boundaries (experience bands, senior/founding
titles, Python/.NET-heavy stacks, ML titles, on-site vs Dubai on-site,
contract/freelance routing, unknown fields) plus scoring, a CLI
end-to-end run over the sample leads, and v0.2: .eml/.mbox parsing
(multipart, quoted-printable, base64), LinkedIn/Hirist alert parsing,
dedupe, and an end-to-end `ingest` → ranked shortlist run over the
fixtures in `test/fixtures/`, and v0.3: tailoring (matched bullets,
salary midpoint rule, USD flagging, do-not-claim cautions, refusal of
non-fits), and v0.4: drafting (voice rules — no company/founder/
automation mention, no start-date commitment, no salary in the body —
follow-up dating, USD flagging, refusal of non-fits), and v0.5:
tracking (follow-up due dates with weekend roll-forward, the
two-follow-up maximum, reply/rejection stopping the clock, duplicate
refusal).

## Layout

```
src/
  types.ts      Lead / Evaluation types
  keywords.ts   shared stack lists, normalisation, location helpers
  filter.ts     the rule engine (evaluateLead)
  scorer.ts     ranking (scoreLead)
  report.ts     shared shortlist / other / rejected report + table
  email.ts      offline .eml / .mbox parsing (headers, MIME, quoted-printable, base64)
  ingest.ts     LinkedIn / Hirist alert parsers, dedupe, lead conversion
  profile.ts    Govind's verified profile + resume bullets (v0.3 source of truth)
  tailor.ts     resume tailoring: summary, bullets, salary, cautions
  draft.ts      outreach drafting: application / follow-up, held for approval
  track.ts      applications tracker: outcome log + follow-up due dates
  cli.ts        CLI entry: rank, `ingest`, `tailor`, `draft`, or `track`
  index.ts      public exports
test/
  filter.test.ts  accept/reject boundaries
  scorer.test.ts  ranking rules
  cli.test.ts     end-to-end run over the sample leads
  email.test.ts   .eml / .mbox parsing, encodings, HTML → text
  ingest.test.ts  alert parsing, dedupe, lead conversion
  ingest-cli.test.ts  end-to-end `ingest` → ranked shortlist
  tailor.test.ts  tailoring: bullets, salary rule, cautions, refusal of non-fits
  draft.test.ts   drafting: voice rules, held-for-approval, refusal of non-fits
  track.test.ts   tracker: due dates, weekend roll, two-follow-up cap, duplicates
  fixtures/     anonymised .eml / .mbox fixtures modelling LinkedIn/Hirist
                alert structure (invented companies — for tests only)
data/
  sample-leads.json
  leads.json    (generated by `ingest`, git-ignored)
```

## Roadmap

- v0.2 — ✅ ingest leads from exported LinkedIn/Hirist alert emails
  (.eml / .mbox) instead of a hand-written JSON file.
- v0.3 — ✅ tailor the resume per shortlisted role (`tailor <lead-id>`):
  summary, matching resume bullets, salary midpoint, do-not-claim cautions.
- v0.4 — ✅ draft the outreach email in his voice and hold it for approval
  before sending (`draft <lead-id>`, `--kind follow-up --applied-on
  "7 December"`): subject, body, salary-if-asked under the midpoint rule,
  do-not-claim cautions for the approver, and a before-sending checklist.
  It never sends.
- v0.5 — ✅ log outcomes back to the applications tracker (`track add` /
  `track list`): applied / follow-up / reply / rejection / interview,
  next follow-up computed (+4 days, then +7, weekends to Monday, two
  maximum), duplicates refused.
