import path from "node:path";
import { searchTextbooksFts } from "../textbook-search.ts";

const repoRoot = process.cwd();
const dbPath = path.join(repoRoot, "storage", "fts", "kpsc_library.sqlite");

const args = process.argv.slice(2);
let medium: "ml" | "en" | undefined;
let classLevel: number | undefined;
const queryParts: string[] = [];

for (let i = 0; i < args.length; i++) {
  const cur = args[i];
  const next = args[i + 1];
  if (cur === "--medium" && next) {
    medium = next as "ml" | "en";
    i++;
  } else if (cur === "--class" && next) {
    classLevel = Number(next);
    i++;
  } else if (cur) {
    queryParts.push(cur);
  }
}

const query = queryParts.join(" ").trim();
if (!query) {
  console.error("Usage: npm run search:textbooks -- [--medium ml|en] [--class 8|9|10] <query>");
  process.exit(1);
}

const hits = searchTextbooksFts(dbPath, query, { medium, classLevel, limit: 20 });
console.log(JSON.stringify({ query, total_hits: hits.length, hits }, null, 2));
