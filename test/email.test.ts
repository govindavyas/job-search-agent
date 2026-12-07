import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import {
  decodeHtmlEntities,
  htmlToText,
  parseEml,
  splitMbox,
} from "../src/email";

const FIXTURES = path.join(__dirname, "..", "..", "test", "fixtures");

test("parseEml reads a simple single-part message", () => {
  const raw = [
    "From: LinkedIn <jobs-noreply@linkedin.com>",
    "To: test@example.com",
    "Subject: New jobs",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "Full Stack Developer",
    "Acme Labs · India (Remote)",
  ].join("\n");
  const email = parseEml(raw);
  assert.equal(email.headers.get("from"), "LinkedIn <jobs-noreply@linkedin.com>");
  assert.equal(email.headers.get("subject"), "New jobs");
  assert.match(email.text ?? "", /Full Stack Developer/);
  assert.equal(email.html, undefined);
});

test("parseEml unfolds folded headers", () => {
  const raw = [
    "Subject: a very long",
    "  folded subject line",
    "Content-Type: text/plain",
    "",
    "body",
  ].join("\n");
  const email = parseEml(raw);
  assert.equal(email.headers.get("subject"), "a very long folded subject line");
});

test("parseEml decodes multipart/alternative with quoted-printable and base64", () => {
  const html = "<p>Hello &amp; welcome</p>";
  const raw = [
    'Content-Type: multipart/alternative; boundary="B"',
    "",
    "--B",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Hello =E2=80=93 world",
    "--B",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html).toString("base64"),
    "--B--",
    "",
  ].join("\n");
  const email = parseEml(raw);
  assert.equal(email.text, "Hello \u2013 world");
  assert.equal(email.html, html);
});

test("parseEml prefers the first text/plain and text/html parts", () => {
  const raw = fs.readFileSync(
    path.join(FIXTURES, "linkedin-alert-1.eml"),
    "utf-8",
  );
  const email = parseEml(raw);
  assert.match(email.text ?? "", /Full Stack Engineer/);
  assert.match(email.html ?? "", /linkedin\.com\/comm\/jobs\/view\/4497600001/);
  // Quoted-printable decoded: =E2=80=94 is U+2014 (em dash) as a real character now.
  // (The HTML field is raw HTML, so &amp; is still encoded there.)
  assert.match(email.html ?? "", /Full Stack Engineer \u2014 AI &amp; Automation/);
});

test("splitMbox splits on From lines and keeps message bodies", () => {
  const raw = fs.readFileSync(path.join(FIXTURES, "mixed.mbox"), "utf-8");
  const messages = splitMbox(raw);
  assert.equal(messages.length, 2);
  assert.match(messages[0], /Node\.js Developer/);
  assert.match(messages[1], /FalconWorks/);
  assert.ok(!messages[0].startsWith("From "));
});

test("decodeHtmlEntities handles named, decimal and hex entities", () => {
  assert.equal(
    decodeHtmlEntities("a &amp; b &lt;c&gt; &quot;q&quot; &#39;s&#39; &#x2014; &nbsp;x"),
    'a & b <c> "q" \'s\' —  x',
  );
  assert.equal(decodeHtmlEntities("&unknown; stays"), "&unknown; stays");
});

test("htmlToText turns block elements into lines and strips tags", () => {
  const out = htmlToText(
    "<p>First line</p><div>Second<br>line</div><table><tr><td>Cell</td></tr></table>",
  );
  assert.deepEqual(out.split("\n"), ["First line", "Second", "line", "Cell"]);
});
