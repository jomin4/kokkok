import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_TOP_K, toHit, type AutoRagResult, type Search } from "./search";
import { traced, type Trace } from "./trace";
import type { SearchHit } from "./types";

// AutoRAG Lite 검색(spec 3.2, docs/autorag.md). 색인은 명령줄(autorag lite …), 검색은 MCP 서버(autorag-mcp)로 합니다.
// 색인 대상은 workspace/library/뿐이고 학생 폴더는 건드리지 않습니다.

export interface McpConnection {
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

// tool은 논리 이름입니다. "autorag"는 설치된 패키지의 CLI, "minsync"는 .autorag/bin의 검색 엔진입니다.
export type RunCommand = (
  tool: "autorag" | "minsync",
  args: string[],
  options: { cwd: string; env: Record<string, string> },
) => Promise<RunResult>;

export interface AutoRagSearchOptions {
  libraryDir: string;
  trace?: Trace;
  // 테스트에서 MCP 연결, 명령줄 실행, 지우기를 바꿔 끼웁니다.
  connect?: (env: Record<string, string>) => Promise<McpConnection>;
  run?: RunCommand;
  remove?: (path: string) => void;
}

const PACKAGE_DIR = join(import.meta.dir, "..", "..", "node_modules", "@autorag", "librarian");
const AUTORAG_CLI = join(PACKAGE_DIR, "dist", "cli", "index.js");
export const MCP_ENTRY = join(PACKAGE_DIR, "dist", "mcp", "index.js");

// 모든 AutoRAG 명령과 검색 서버에 주는 환경 변수.
// AUTORAG_HOME이 없으면 집 폴더의 ~/.autorag를 써서 작업 폴더 밖에 색인이 생깁니다.
export function autoragEnv(libraryDir: string): Record<string, string> {
  const autoragHome = join(libraryDir, ".autorag");
  return { AUTORAG_HOME: autoragHome, AUTORAG_CONFIG: join(autoragHome, "config.json") };
}

// minsync init이 RAM을 보고 SPLADE를 끄면 hybrid 검색이 오류 없이 0건이 됩니다(pitfalls 1장, #97).
export const SPARSE_MODEL = "native:nlpai-lab/KURE-Sparse-nano";

// 옛 색인을 지울 때 남기는 것. 검색 엔진을 다시 빌드(10분)하지 않으려고 둡니다. config.json은 맨 마지막에 지웁니다.
const KEEP = new Set(["bin", "minsync-cargo", ".crates.toml", ".crates2.json", "config.json"]);

const noTrace: Trace = () => {};

// AutoRAG는 MinSync 릴리스를 PATH의 tar로 풉니다. Git Bash에서 앱을 켜면 Git의 GNU tar가 먼저 잡혀
// "C:" 경로를 원격 주소로 읽고 실패했습니다(2026-12-10). Windows에서는 System32의 tar가 먼저 잡히게 합니다.
function childEnv(extra: Record<string, string>): Record<string, string> {
  const base = { ...(process.env as Record<string, string>) };
  if (process.platform === "win32") {
    const key = Object.keys(base).find((k) => k.toUpperCase() === "PATH") ?? "Path";
    const system32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
    base[key] = `${system32};${base[key] ?? ""}`;
  }
  return { ...base, ...extra };
}

async function connectMcp(env: Record<string, string>): Promise<McpConnection> {
  const transport = new StdioClientTransport({
    command: "node",
    args: [MCP_ENTRY],
    env: childEnv(env),
    stderr: "inherit",
  });
  const client = new Client({ name: "kokkok", version: "0.1.0" });
  await client.connect(transport);
  return {
    // 검색 한 번에 15~21초가 걸려 기본 대기 시간(60초)보다 넉넉히 둡니다.
    callTool: (name, args) => client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 }),
    close: () => client.close(),
  };
}

function minsyncExecutable(autoragHome: string): string {
  for (const name of ["minsync.exe", "minsync"]) {
    const candidate = join(autoragHome, "bin", name);
    if (existsSync(candidate)) return candidate;
  }
  return "minsync";
}

const runCommand: RunCommand = async (tool, args, { cwd, env }) => {
  const command = tool === "autorag" ? ["node", AUTORAG_CLI, ...args] : [minsyncExecutable(env.AUTORAG_HOME ?? ""), ...args];
  const proc = Bun.spawn(command, {
    cwd,
    env: childEnv(env),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
};

// Windows에서는 대소문자와 구분자가 달라도 같은 폴더입니다.
function samePath(a: string, b: string): boolean {
  const norm = (p: string) => {
    const s = p.replace(/\\/g, "/").replace(/\/+$/, "");
    return process.platform === "win32" ? s.toLowerCase() : s;
  };
  return norm(a) === norm(b);
}

// 명령줄 JSON 출력에서 처리 기록에 남길 칸만 고릅니다. 앞에 로그 줄이 섞여 있어도 마지막 JSON을 읽습니다.
function summarizeRefresh(stdout: string): Record<string, unknown> {
  const text = stdout.trim();
  const candidates = [text, ...text.split(/\r?\n/).reverse()];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const summary: Record<string, unknown> = {};
      if (parsed.counts !== undefined) summary.counts = parsed.counts;
      if (parsed.diagnostics !== undefined) summary.diagnostics = parsed.diagnostics;
      return summary;
    } catch {
      // 다음 줄을 봅니다.
    }
  }
  return {};
}

interface MinsyncConfig {
  embedderId: string | null;
  sparseId: string | null;
}

// .autorag/minsync/.minsync/config.toml에서 [embedder] id와 [sparse] id만 읽습니다.
function readMinsyncConfig(autoragHome: string): MinsyncConfig | null {
  const file = join(autoragHome, "minsync", ".minsync", "config.toml");
  if (!existsSync(file)) return null;
  const result: MinsyncConfig = { embedderId: null, sparseId: null };
  let section = "";
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const header = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (header) {
      section = header[1]!.trim();
      continue;
    }
    const id = line.match(/^\s*id\s*=\s*"([^"]*)"/);
    if (!id) continue;
    if (section === "embedder") result.embedderId = id[1]!;
    if (section === "sparse") result.sparseId = id[1]!;
  }
  return result;
}

interface SearchBody {
  results?: AutoRagResult[];
  unsearched?: { surface?: string; methods?: string[] }[];
  diagnostics?: { code?: string }[];
}

function parseToolResult(raw: unknown): SearchBody {
  const result = raw as { structuredContent?: SearchBody; content?: { type: string; text?: string }[]; isError?: boolean };
  const text = result.content?.find((c) => c.type === "text")?.text ?? "";
  if (result.isError) throw new Error(`AutoRAG 검색 실패: ${text.slice(0, 200)}`);
  if (result.structuredContent) return result.structuredContent;
  try {
    return JSON.parse(text) as SearchBody;
  } catch {
    throw new Error("AutoRAG 검색 응답을 읽지 못했습니다");
  }
}

// 검색 방식이 실패해 돌아온 빈 결과를 기억하면 그 세션은 끝까지 다시 검색하지 않았습니다(pitfalls 1장, #97).
function failedMethods(body: SearchBody): string[] {
  const failed = (body.unsearched ?? []).map((u) => `${u.surface ?? "?"}:${(u.methods ?? []).join(",")}`);
  if (failed.length === 0 && (body.diagnostics ?? []).some((d) => d.code === "retrieval-method-failed")) {
    failed.push("retrieval-method-failed");
  }
  return failed;
}

export function createAutoRagSearch(options: AutoRagSearchOptions): Search {
  const libraryDir = options.libraryDir;
  const autoragHome = join(libraryDir, ".autorag");
  const configFile = join(autoragHome, "config.json");
  const trace = options.trace ?? noTrace;
  const connect = options.connect ?? connectMcp;
  const run = options.run ?? runCommand;
  const remove = options.remove ?? ((path: string) => rmSync(path, { recursive: true, force: true }));
  const env = autoragEnv(libraryDir);
  const cache = new Map<string, SearchHit[]>();
  let connection: Promise<McpConnection> | null = null;

  // 연결 중에 들어온 검색은 같은 약속을 함께 기다립니다. 둘이 따로 연결하면 검색 서버가 둘 떴습니다(#7, #10).
  function ensureConnected(): Promise<McpConnection> {
    if (!connection) {
      const attempt = traced(
        trace,
        { scope: "tutor", action: "search-connect", target: "autorag-mcp", model: "autorag-lite" },
        () => connect(env),
      );
      connection = attempt;
      // 실패하면 비워 두어 다음 검색에서 다시 연결합니다.
      attempt.catch(() => {
        if (connection === attempt) connection = null;
      });
    }
    return connection;
  }

  async function closeConnection(): Promise<void> {
    const current = connection;
    connection = null;
    if (!current) return;
    try {
      await (await current).close();
    } catch {
      // 이미 끊긴 연결은 그대로 둡니다.
    }
  }

  async function cli(args: string[]): Promise<RunResult> {
    const result = await run("autorag", args, { cwd: libraryDir, env });
    if (result.code !== 0) {
      const last = result.stderr.trim().split(/\r?\n/).pop() ?? "";
      throw new Error(`AutoRAG ${args.slice(0, 2).join(" ")} 실패 (exit ${result.code}) ${last.slice(0, 200)}`.trim());
    }
    return result;
  }

  // "missing": 설정 없음, "same": 지금 library를 가리킴, "different"/"broken": 처음부터 다시 만들어야 함
  function configState(): "missing" | "same" | "different" | "broken" {
    if (!existsSync(configFile)) return "missing";
    try {
      const config = JSON.parse(readFileSync(configFile, "utf8")) as { searchPaths?: string[]; workspacePath?: string };
      const paths = config.searchPaths ?? [];
      const ok =
        typeof config.workspacePath === "string" &&
        samePath(config.workspacePath, libraryDir) &&
        paths.length > 0 &&
        paths.every((p) => samePath(p, libraryDir));
      return ok ? "same" : "different";
    } catch {
      return "broken";
    }
  }

  // 저장소 폴더를 옮기면 config.json 등에 남은 옛 절대 경로 때문에 검색 서버가 끝났습니다(#45, #77).
  function removeOldIndex(): string[] {
    const notRemoved: string[] = [];
    const failed: string[] = [];
    for (const name of readdirSync(autoragHome)) {
      if (KEEP.has(name)) continue;
      try {
        remove(join(autoragHome, name));
      } catch {
        // 앱을 꺼도 everything.exe가 남아 지우지 못합니다. 우리 검색은 parsed와 minsync만 쓰므로 넘어갑니다.
        if (name === "everything") notRemoved.push(name);
        else failed.push(name);
      }
    }
    if (failed.length > 0) {
      // config.json을 남겨 다음 새로 고침이 정리를 다시 하게 합니다. 오류에는 이름만 적고 경로는 적지 않습니다.
      throw new Error(`옛 색인을 지우지 못했어요: ${failed.join(", ")}. 잠시 뒤 다시 확인해 주세요.`);
    }
    remove(configFile);
    return notRemoved;
  }

  async function refreshIndex(): Promise<Record<string, unknown>> {
    const output: Record<string, unknown> = {};
    const state = configState();
    if (state === "different" || state === "broken") {
      await closeConnection();
      const notRemoved = removeOldIndex();
      output.reinit = true;
      if (notRemoved.length > 0) output.notRemoved = notRemoved;
    }
    if (state !== "same") {
      await cli([
        "lite",
        "init",
        "--search-paths",
        libraryDir,
        "--workspace",
        libraryDir,
        "--memory-path",
        join(autoragHome, "memory.json"),
      ]);
    }
    Object.assign(output, summarizeRefresh((await cli(["lite", "refresh", "--method", "parsed,minsync", "--json"])).stdout));

    const minsync = readMinsyncConfig(autoragHome);
    if (minsync?.sparseId === "none") {
      try {
        // 옛 색인 파일을 쥐고 있으면 Windows에서 지우지 못해 검색 서버를 먼저 닫습니다.
        await closeConnection();
        const args = ["init", "--force", "--format", "json"];
        if (minsync.embedderId) args.push("--embedder", minsync.embedderId);
        args.push("--sparse", SPARSE_MODEL);
        const init = await run("minsync", args, { cwd: join(autoragHome, "minsync"), env });
        if (init.code !== 0) throw new Error(`minsync init 실패 (exit ${init.code})`);
        output.sparseReindex = summarizeRefresh((await cli(["lite", "refresh", "--method", "minsync", "--json"])).stdout);
        output.sparseEnabled = SPARSE_MODEL;
      } catch (error) {
        // SPLADE를 켜지 못해도 자료 확인은 멈추지 않습니다. 이때 검색은 0건일 수 있어 이유를 남깁니다.
        output.sparseError = error instanceof Error ? error.message : String(error);
      }
    }
    cache.clear();
    return output;
  }

  // 색인이 있어 보이면 앱이 켜질 때 연결을 미리 시작합니다. 첫 검색이 33초에서 20초로 줄었습니다.
  if (existsSync(configFile) && existsSync(join(autoragHome, "refresh-complete.json"))) {
    ensureConnected().catch(() => {});
  }

  return {
    async refresh() {
      await traced(
        trace,
        { scope: "collect", action: "index", target: "library", model: "autorag-lite" },
        refreshIndex,
        (output) => output,
      );
    },

    async search(query: string, topK = DEFAULT_TOP_K): Promise<SearchHit[]> {
      const key = `${topK}\n${query}`;
      const cached = cache.get(key);
      if (cached) return cached;
      let failed: string[] = [];
      const hits = await traced(
        trace,
        { scope: "tutor", action: "search", target: query, model: "autorag-lite", input: { query, topK } },
        async () => {
          const conn = await ensureConnected();
          let raw: unknown;
          try {
            raw = await conn.callTool("autorag.search", { query, topK });
          } catch (error) {
            // 끊긴 연결은 버리고 다음 검색에서 다시 연결합니다.
            await closeConnection();
            throw error;
          }
          const body = parseToolResult(raw);
          failed = failedMethods(body);
          return (body.results ?? []).map((result, i) => toHit(result, i + 1));
        },
        (result) => ({
          count: result.length,
          hits: result.map((hit) => `${hit.path} · ${hit.where}`),
          ...(failed.length > 0 ? { failed } : {}),
        }),
      );
      if (failed.length === 0) cache.set(key, hits);
      return hits;
    },

    // 색인이 뽑아 둔 글자: .autorag/parsed/files/<sha256(virtualPath)>.md (AutoRAG의 parsedOutputPath와 같은 규칙)
    async readText(path: string) {
      const digest = createHash("sha256").update(`/library/${path}`).digest("hex");
      const file = join(autoragHome, "parsed", "files", `${digest}.md`);
      return existsSync(file) ? readFileSync(file, "utf8") : null;
    },

    close: closeConnection,
  };
}
