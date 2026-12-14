import path from "node:path";
import { fileURLToPath } from "node:url";
import { issueInviteCode, listUsers } from "../auth.ts";
import type { RoleName } from "../types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const args = process.argv.slice(2);
const command = args[0] ?? "help";

function getFlag(name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

if (command === "issue-invite") {
  const role = (getFlag("--role") ?? "member") as RoleName;
  const maxUsesRaw = getFlag("--max-uses");
  const daysRaw = getFlag("--days");
  const note = getFlag("--note");
  const maxUses = maxUsesRaw ? Number(maxUsesRaw) : undefined;
  const expiresInDays = daysRaw ? Number(daysRaw) : undefined;
  if (maxUses !== undefined && !Number.isFinite(maxUses)) {
    throw new Error(`Invalid --max-uses value "${maxUsesRaw}".`);
  }
  if (expiresInDays !== undefined && !Number.isFinite(expiresInDays)) {
    throw new Error(`Invalid --days value "${daysRaw}".`);
  }
  const invite = issueInviteCode(repoRoot, {
    issuedBy: getFlag("--issued-by") ?? "cli-admin",
    targetRole: role,
    ...(maxUses !== undefined ? { maxUses } : {}),
    ...(expiresInDays !== undefined ? { expiresInDays } : {}),
    ...(note ? { note } : {}),
  });
  console.log(JSON.stringify(invite, null, 2));
} else if (command === "list-users") {
  console.log(JSON.stringify(listUsers(repoRoot), null, 2));
} else {
  console.log(
    "Usage:\n" +
      "  npm run auth:admin -- issue-invite --role <admin|reviewer|contributor|member> [--max-uses 1] [--days 30] [--note \"...\"]\n" +
      "  npm run auth:admin -- list-users",
  );
}
