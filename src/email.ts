/**
 * Minimal offline .eml / .mbox parsing — no dependencies, no network.
 *
 * Only what the ingest step needs: headers, the text/plain and text/html
 * bodies (multipart, quoted-printable, base64), and splitting an mbox
 * file into its messages. Charsets other than UTF-8 are decoded
 * lossily via latin-1 fallback — alert emails are UTF-8 in practice.
 */

export interface ParsedEmail {
  /** Header names lower-cased; folded lines unfolded. */
  headers: Map<string, string>;
  /** First text/plain body found, if any. */
  text?: string;
  /** First text/html body found, if any. */
  html?: string;
  raw: string;
}

function decodeQuotedPrintable(input: string): string {
  // Soft line breaks: "=" at end of line.
  let s = input.replace(/=\r?\n/g, "");
  const buf: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      buf.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      buf.push(ch.charCodeAt(0) & 0xff);
    }
  }
  return Buffer.from(buf).toString("utf-8");
}

function decodeBody(
  body: string,
  encoding: string,
  charset: string,
): string {
  const enc = encoding.trim().toLowerCase();
  if (enc === "base64") {
    return Buffer.from(body.replace(/\s/g, ""), "base64").toString(
      charset === "utf-8" || charset === "utf8" ? "utf-8" : "latin1",
    );
  }
  if (enc === "quoted-printable") {
    return decodeQuotedPrintable(body);
  }
  return body;
}

export interface ContentType {
  type: string;
  charset: string;
  boundary: string | null;
}

export function parseContentType(header: string | undefined): ContentType {
  const out: ContentType = { type: "text/plain", charset: "utf-8", boundary: null };
  if (!header) return out;
  const parts = header.split(";");
  out.type = (parts[0] || "text/plain").trim().toLowerCase();
  for (const p of parts.slice(1)) {
    const m = p.trim().match(/^([a-z-]+)\s*=\s*"?([^";]+)"?$/i);
    if (!m) continue;
    if (m[1].toLowerCase() === "charset") out.charset = m[2].toLowerCase();
    if (m[1].toLowerCase() === "boundary") out.boundary = m[2];
  }
  return out;
}

function splitHeaders(raw: string): {
  headers: Map<string, string>;
  body: string;
} {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const headers = new Map<string, string>();
  let i = 0;
  let current: string | null = null;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") {
      i++;
      break;
    }
    if (/^[ \t]/.test(line) && current) {
      headers.set(current, (headers.get(current) || "") + " " + line.trim());
      continue;
    }
    const m = line.match(/^([^:]+):\s*(.*)$/);
    if (m) {
      current = m[1].toLowerCase();
      headers.set(current, m[2].trim());
    } else {
      current = null;
    }
  }
  return { headers, body: lines.slice(i).join("\n") };
}

function collectParts(
  headers: Map<string, string>,
  body: string,
  out: { text?: string; html?: string },
): void {
  const ct = parseContentType(headers.get("content-type"));
  if (ct.type.startsWith("multipart/") && ct.boundary) {
    const delim = "--" + ct.boundary;
    const chunks = body.split(delim).slice(1);
    for (const chunk of chunks) {
      const trimmed = chunk.replace(/^\r?\n/, "");
      if (trimmed.startsWith("--")) break; // closing delimiter
      const { headers: ph, body: pb } = splitHeaders(trimmed);
      collectParts(ph, pb, out);
      if (out.text && out.html) return;
    }
    return;
  }
  const encoding = headers.get("content-transfer-encoding") || "7bit";
  const decoded = decodeBody(body, encoding, ct.charset).trim();
  if (ct.type === "text/plain" && out.text === undefined) out.text = decoded;
  else if (ct.type === "text/html" && out.html === undefined) out.html = decoded;
}

/** Parse one .eml message (raw RFC 822 text) into headers + bodies. */
export function parseEml(raw: string): ParsedEmail {
  const { headers, body } = splitHeaders(raw);
  const out: { text?: string; html?: string } = {};
  collectParts(headers, body, out);
  return { headers, text: out.text, html: out.html, raw };
}

/**
 * Split an mbox file into raw messages. Messages are delimited by a
 * "From " line at the start of a line; body lines starting with "From "
 * are escaped as ">From " in mbox files, so this is safe.
 */
export function splitMbox(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n");
  const messages: string[] = [];
  let current: string[] = [];
  let started = false;
  for (const line of normalized.split("\n")) {
    if (line.startsWith("From ")) {
      if (started) messages.push(current.join("\n"));
      current = [];
      started = true;
      continue;
    }
    if (started) current.push(line);
  }
  if (started && current.length > 0) messages.push(current.join("\n"));
  return messages;
}

/** Decode HTML entities: named (&amp; &lt; &gt; &quot; &nbsp; …), decimal and hex. */
export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    copy: "©",
    reg: "®",
    trade: "™",
    hellip: "…",
    mdash: "—",
    ndash: "–",
    lsquo: "‘",
    rsquo: "’",
    ldquo: "“",
    rdquo: "”",
  };
  return input.replace(/&(#x[0-9A-Fa-f]+|#\d+|[A-Za-z]+);/g, (_m, ent: string) => {
    if (ent.startsWith("#x") || ent.startsWith("#X")) {
      const code = parseInt(ent.slice(2), 16);
      return Number.isNaN(code) ? _m : String.fromCodePoint(code);
    }
    if (ent.startsWith("#")) {
      const code = parseInt(ent.slice(1), 10);
      return Number.isNaN(code) ? _m : String.fromCodePoint(code);
    }
    return named[ent] ?? _m;
  });
}

/**
 * Rough HTML → plain text: block elements become line breaks, tags are
 * stripped, entities decoded, blank lines collapsed. Good enough for
 * the structured job-card text in alert emails.
 */
export function htmlToText(html: string): string {
  let s = html;
  s = s.replace(/<(br|hr)[^>]*>/gi, "\n");
  s = s.replace(/<\/(p|div|tr|li|h[1-6]|table|section|article)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeHtmlEntities(s);
  s = s
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, i, arr) => line !== "" || (i > 0 && arr[i - 1] !== ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}
