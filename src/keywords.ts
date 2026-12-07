/** Shared keyword lists and normalisation for the filter and the scorer. */

/** Govind's experience, in years. Bands are judged against this. */
export const HIS_EXPERIENCE_YEARS = 2.3;

/** Normalise a stack token for matching: "Node.js" -> "nodejs", ".NET" -> "net". */
export function normalizeToken(token: string): string {
  return token.toLowerCase().replace(/[\s.]/g, "").replace(/\+/g, "plus");
}

/** His core stack — a posting needs at least one of these to be a fit.
 *  Databases alone do not count: a Python/Django role that happens to
 *  use PostgreSQL is still a Python role. */
export const CORE_STACK = new Set([
  "vue",
  "vuejs",
  "node",
  "nodejs",
  "typescript",
  "ts",
  "javascript",
  "js",
  "react",
  "reactjs",
  "express",
  "expressjs",
  "next",
  "nextjs",
  "nuxt",
  "sql",
  "postgresql",
  "postgres",
  "mysql",
  "mongodb",
  "mongo",
  "sqlite",
  "graphql",
  "rest",
  "restapi",
]);

/** Core languages/frameworks only — the set the hard stack rule uses.
 *  A lead with none of these and a heavy backend is rejected, even if
 *  it names a database he knows (e.g. PostgreSQL under Django). */
export const CORE_LANG = new Set([
  "vue",
  "vuejs",
  "node",
  "nodejs",
  "typescript",
  "ts",
  "javascript",
  "js",
  "react",
  "reactjs",
  "express",
  "expressjs",
  "next",
  "nextjs",
  "nuxt",
]);

/** Backend stacks that count as "heavy" when they are the whole stack. */
export const HEAVY_BACKEND = new Set([
  "python",
  "django",
  "flask",
  "fastapi",
  "net",
  "csharp",
  "c#",
  "java",
  "spring",
  "springboot",
  "go",
  "golang",
  "rust",
  "php",
  "laravel",
  "ruby",
  "rails",
]);

export function isDubaiLocation(location: string): boolean {
  return /dubai|uae|united arab emirates|abu dhabi|sharjah|ajman/.test(
    location.toLowerCase(),
  );
}

export function isIndiaLocation(location: string): boolean {
  return /india|pune|mumbai|bengaluru|bangalore|hyderabad|delhi|noida|gurugram|chennai|kolkata|ahmedabad/.test(
    location.toLowerCase(),
  );
}
