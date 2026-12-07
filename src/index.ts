export { evaluateLead, salaryDisplay } from "./filter";
export { scoreLead } from "./scorer";
export { buildReport, evaluateAll, printSummary, printTable } from "./report";
export {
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
} from "./ingest";
export type { IngestResult, IngestStats, RawJob } from "./ingest";
export {
  decodeHtmlEntities,
  htmlToText,
  parseContentType,
  parseEml,
  splitMbox,
} from "./email";
export type { ContentType, ParsedEmail } from "./email";
export * from "./types";
