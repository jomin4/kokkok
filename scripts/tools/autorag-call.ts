// AutoRAG 검색 서버(MCP)의 원래 응답을 그대로 봅니다. 색인이 만들어져 있어야 합니다.
// 실행:
//   bun scripts/tools/autorag-call.ts tools
//   bun scripts/tools/autorag-call.ts call autorag.search '{"query":"곱의 미분법","topK":3}'
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join } from "node:path";
import { loadConfig } from "../../src/shared/config";
import { autoragEnv, MCP_ENTRY } from "../../src/shared/search-autorag";

const [command, name, rawArgs] = process.argv.slice(2);
if (command !== "tools" && command !== "call") {
  console.error("사용법: autorag-call.ts tools | call <도구 이름> '<JSON 인자>'");
  process.exit(1);
}

const config = loadConfig();
const libraryDir = join(config.workspaceDir, "library");
const transport = new StdioClientTransport({
  command: "node",
  args: [MCP_ENTRY],
  env: { ...(process.env as Record<string, string>), ...autoragEnv(libraryDir) },
  stderr: "inherit",
});
const client = new Client({ name: "kokkok-autorag-call", version: "0.1.0" });

const started = performance.now();
await client.connect(transport);
console.error(`연결: ${Math.round(performance.now() - started)}ms`);
try {
  if (command === "tools") {
    const { tools } = await client.listTools();
    for (const tool of tools) console.log(`${tool.name}\t${(tool.description ?? "").split("\n")[0]}`);
  } else {
    if (!name) throw new Error("도구 이름을 적어 주세요.");
    const callStarted = performance.now();
    const result = await client.callTool({ name, arguments: rawArgs ? JSON.parse(rawArgs) : {} }, undefined, { timeout: 180_000 });
    console.error(`호출: ${Math.round(performance.now() - callStarted)}ms`);
    console.log(JSON.stringify(result.structuredContent ?? result, null, 2));
  }
} finally {
  await client.close();
}
