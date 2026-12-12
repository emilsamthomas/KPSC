import http from "node:http";
import path from "node:path";
import type { RoleName } from "@kpsc/core";
import { handleApiRequest } from "./app.ts";

const repoRoot = path.resolve(process.cwd(), "../..");
const port = Number(process.env.PORT ?? 8787);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  const roleHeader = (req.headers["x-kpsc-role"] ?? "public") as RoleName;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  let body: unknown;
  if (chunks.length > 0) {
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      body = undefined;
    }
  }

  const out = await handleApiRequest(
    {
      method: req.method ?? "GET",
      pathname: url.pathname,
      searchParams: url.searchParams,
      role: roleHeader,
      body,
    },
    repoRoot,
  );
  res.writeHead(out.status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(out.body));
});

server.listen(port, () => {
  console.log(`KPSC Self-Study API listening on http://127.0.0.1:${port}`);
});
