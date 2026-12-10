import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAutoRagSearch, type McpConnection, type RunCommand } from "./search-autorag";
import { createTrace, readTrace } from "./trace";

let root: string;
let lib: string;
let ar: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "kokkok-autorag-"));
  lib = join(root, "library");
  ar = join(lib, ".autorag");
  mkdirSync(lib, { recursive: true });
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const SPARSE = "native:nlpai-lab/KURE-Sparse-nano";
const EMBEDDER = "native:Qwen/Qwen3-Embedding-0.6B";

function writeConfig(searchPath: string) {
  mkdirSync(ar, { recursive: true });
  writeFileSync(join(ar, "config.json"), JSON.stringify({ searchPaths: [searchPath], workspacePath: searchPath }));
}

function writeMinsyncConfig(sparseId: string) {
  mkdirSync(join(ar, "minsync", ".minsync"), { recursive: true });
  writeFileSync(
    join(ar, "minsync", ".minsync", "config.toml"),
    `[embedder]\nid = "${EMBEDDER}"\n\n[sparse]\nid = "${sparseId}"\n\n[bm25]\nenabled = true\n`,
  );
}

function markIndexed() {
  writeConfig(lib);
  writeFileSync(join(ar, "refresh-complete.json"), "{}");
}

// 가짜 명령줄: 부른 것을 적어 두고, init은 config.json을, refresh는 완료 표시와 minsync 설정을 씁니다.
function fakeRun(options: { sparseAfterRefresh?: string; minsyncFails?: boolean; events?: string[] } = {}) {
  const calls: { tool: string; args: string[]; cwd: string; env: Record<string, string> }[] = [];
  const run: RunCommand = async (tool, args, opts) => {
    calls.push({ tool, args, cwd: opts.cwd, env: opts.env });
    options.events?.push(`${tool} ${args.slice(0, 2).join(" ")}`);
    if (tool === "autorag" && args[1] === "init") writeConfig(args[args.indexOf("--search-paths") + 1]!);
    if (tool === "autorag" && args[1] === "refresh") {
      writeFileSync(join(ar, "refresh-complete.json"), "{}");
      if (!existsSync(join(ar, "minsync", ".minsync", "config.toml"))) writeMinsyncConfig(options.sparseAfterRefresh ?? SPARSE);
      return { code: 0, stdout: JSON.stringify({ counts: { scanned: 3, written: 3, deleted: 0, skipped: 0 }, diagnostics: [] }), stderr: "" };
    }
    if (tool === "minsync") {
      if (options.minsyncFails) return { code: 1, stdout: "", stderr: "boom" };
      writeMinsyncConfig(SPARSE);
    }
    return { code: 0, stdout: "{}", stderr: "" };
  };
  return { run, calls };
}

function searchResponse(results: unknown[], extra: Record<string, unknown> = {}) {
  return { structuredContent: { ok: true, results, unsearched: [], diagnostics: [], ...extra } };
}

const RESULT = {
  number: 1,
  source: "C:\\x\\library\\수학\\교과서.pdf",
  metadata: { virtualPath: "/library/수학/교과서.pdf", pageStart: 7, pageEnd: 7 },
  content: "files/library/수학/교과서.pdf.md > 제목\n5. 곱의 미분법",
};

function fakeMcp(options: { response?: unknown; events?: string[] } = {}) {
  const state = { connects: 0, closes: 0, calls: [] as { name: string; args: Record<string, unknown> }[] };
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const connect = async (): Promise<McpConnection> => {
    state.connects += 1;
    await gate;
    return {
      async callTool(name, args) {
        state.calls.push({ name, args });
        return options.response ?? searchResponse([RESULT]);
      },
      async close() {
        state.closes += 1;
        options.events?.push("close");
      },
    };
  };
  return { connect, state, release };
}

describe("AutoRAG 검색: 연결", () => {
  test("색인이 있어 보이면 만들 때 미리 연결하고 search-connect를 남김", async () => {
    markIndexed();
    const mcp = fakeMcp();
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), connect: mcp.connect, run: fakeRun().run });
    await search.search("곱의 미분법");
    expect(mcp.state.connects).toBe(1);
    expect(readTrace(root).map((e) => e.action).reverse()).toEqual(["search-connect", "search"]);
    await search.close();
  });

  test("색인이 없으면 만들 때는 연결하지 않고 첫 검색 때 연결", async () => {
    const mcp = fakeMcp();
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, connect: mcp.connect, run: fakeRun().run });
    await Promise.resolve();
    expect(mcp.state.connects).toBe(0);
    await search.search("곱의 미분법");
    expect(mcp.state.connects).toBe(1);
  });

  test("동시에 들어온 첫 검색 두 건은 연결 하나를 함께 쓰고 도구는 연결 뒤 두 번", async () => {
    const mcp = fakeMcp();
    const search = createAutoRagSearch({ libraryDir: lib, connect: mcp.connect, run: fakeRun().run });
    const a = search.search("곱의 미분법");
    const b = search.search("미분계수");
    await Promise.resolve();
    expect(mcp.state.calls).toHaveLength(0);
    mcp.release();
    await Promise.all([a, b]);
    expect(mcp.state.connects).toBe(1);
    expect(mcp.state.calls.map((c) => c.name)).toEqual(["autorag.search", "autorag.search"]);
  });

  test("연결이 실패하면 다음 검색에서 다시 연결", async () => {
    let attempts = 0;
    const connect = async (): Promise<McpConnection> => {
      attempts += 1;
      if (attempts === 1) throw new Error("연결 실패");
      return { callTool: async () => searchResponse([RESULT]), close: async () => {} };
    };
    const search = createAutoRagSearch({ libraryDir: lib, connect, run: fakeRun().run });
    await expect(search.search("q")).rejects.toThrow("연결 실패");
    expect(await search.search("q")).toHaveLength(1);
    expect(attempts).toBe(2);
  });

  test("모든 명령과 검색 서버에 AUTORAG_CONFIG와 AUTORAG_HOME을 줌", async () => {
    let connectEnv: Record<string, string> = {};
    const { run, calls } = fakeRun();
    const search = createAutoRagSearch({
      libraryDir: lib,
      run,
      connect: async (env) => {
        connectEnv = env;
        return { callTool: async () => searchResponse([]), close: async () => {} };
      },
    });
    await search.refresh();
    await search.search("q");
    for (const env of [connectEnv, ...calls.map((c) => c.env)]) {
      expect(env.AUTORAG_HOME).toBe(ar);
      expect(env.AUTORAG_CONFIG).toBe(join(ar, "config.json"));
    }
  });
});

describe("AutoRAG 검색: 검색과 기억", () => {
  test("결과를 SearchHit로 바꾸고, 같은 검색어와 개수는 기억해 다시 부르지 않음", async () => {
    const mcp = fakeMcp();
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), connect: mcp.connect, run: fakeRun().run });
    const hits = await search.search("곱의 미분법", 3);
    expect(hits).toEqual([{ number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법" }]);
    expect(mcp.state.calls[0]?.args).toEqual({ query: "곱의 미분법", topK: 3 });
    await search.search("곱의 미분법", 3);
    expect(mcp.state.calls).toHaveLength(1);
    const entry = readTrace(root, "tutor").find((e) => e.action === "search");
    expect(entry?.output).toEqual({ count: 1, hits: ["수학/교과서.pdf · 7쪽"] });
  });

  test("unsearched나 retrieval-method-failed가 오면 빈 결과를 기억하지 않고 failed를 남김", async () => {
    const mcp = fakeMcp({
      response: searchResponse([], {
        unsearched: [{ surface: "minsync", methods: ["hybrid"], reason: "sparse search needs a sparse encoder" }],
        diagnostics: [{ code: "retrieval-method-failed", severity: "warning", message: "…" }],
      }),
    });
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), connect: mcp.connect, run: fakeRun().run });
    expect(await search.search("등차수열")).toEqual([]);
    await search.search("등차수열");
    expect(mcp.state.calls).toHaveLength(2);
    const entry = readTrace(root).find((e) => e.action === "search");
    expect(entry?.output).toEqual({ count: 0, hits: [], failed: ["minsync:hybrid"] });
  });

  test("새로 고침하면 기억한 결과를 비움", async () => {
    const mcp = fakeMcp();
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, connect: mcp.connect, run: fakeRun().run });
    await search.search("q");
    await search.refresh();
    await search.search("q");
    expect(mcp.state.calls).toHaveLength(2);
  });

  test("readText는 색인이 뽑아 둔 글자, 없으면 null", async () => {
    const digest = createHash("sha256").update("/library/수학/교과서.pdf").digest("hex");
    mkdirSync(join(ar, "parsed", "files"), { recursive: true });
    writeFileSync(join(ar, "parsed", "files", `${digest}.md`), "5. 곱의 미분법");
    const search = createAutoRagSearch({ libraryDir: lib, connect: fakeMcp().connect, run: fakeRun().run });
    expect(await search.readText("수학/교과서.pdf")).toBe("5. 곱의 미분법");
    expect(await search.readText("수학/없음.pdf")).toBeNull();
  });
});

describe("AutoRAG 검색: 새로 고침", () => {
  test("설정이 없으면 init(지금 library 경로) 뒤 refresh", async () => {
    const { run, calls } = fakeRun();
    const search = createAutoRagSearch({ libraryDir: lib, run, connect: fakeMcp().connect });
    await search.refresh();
    expect(calls.map((c) => c.args.slice(0, 2).join(" "))).toEqual(["lite init", "lite refresh"]);
    const init = calls[0]!.args;
    expect(init[init.indexOf("--search-paths") + 1]).toBe(lib);
    expect(init[init.indexOf("--workspace") + 1]).toBe(lib);
    expect(init[init.indexOf("--memory-path") + 1]).toBe(join(ar, "memory.json"));
    expect(calls[1]!.args).toEqual(["lite", "refresh", "--method", "parsed,minsync", "--json"]);
  });

  test("config.json의 경로가 지금 library와 같으면 init 없이 refresh만 하고 색인을 둠", async () => {
    markIndexed();
    mkdirSync(join(ar, "parsed"), { recursive: true });
    const { run, calls } = fakeRun();
    const search = createAutoRagSearch({ libraryDir: lib, run, connect: fakeMcp().connect });
    await search.refresh();
    expect(calls.map((c) => c.args[1])).toEqual(["refresh"]);
    expect(existsSync(join(ar, "parsed"))).toBe(true);
  });

  test("경로가 다르면 옛 색인을 지우고(엔진은 남김) init부터 다시, 열린 연결은 닫음", async () => {
    writeConfig(join(root, "옛 위치", "library"));
    for (const dir of ["parsed", "minsync", "bin", "minsync-cargo"]) mkdirSync(join(ar, dir), { recursive: true });
    writeFileSync(join(ar, ".minsync-autorag-staging.json"), "{}");
    writeFileSync(join(ar, ".crates.toml"), "");
    const mcp = fakeMcp();
    mcp.release();
    const { run, calls } = fakeRun();
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), run, connect: mcp.connect });
    await search.search("q");
    await search.refresh();
    expect(mcp.state.closes).toBe(1);
    expect(existsSync(join(ar, "parsed"))).toBe(false);
    expect(existsSync(join(ar, ".minsync-autorag-staging.json"))).toBe(false);
    expect(existsSync(join(ar, "bin"))).toBe(true);
    expect(existsSync(join(ar, "minsync-cargo"))).toBe(true);
    expect(existsSync(join(ar, ".crates.toml"))).toBe(true);
    expect(calls.map((c) => c.args[1])).toEqual(["init", "refresh"]);
    expect(calls[0]!.args).toContain(lib);
    const index = readTrace(root, "collect").find((e) => e.action === "index");
    expect((index?.output as Record<string, unknown>).reinit).toBe(true);
    // 다음 검색 때 새로 연결합니다.
    await search.search("q2");
    expect(mcp.state.connects).toBe(2);
  });

  test("config.json이 깨져 있으면 init부터 다시", async () => {
    mkdirSync(ar, { recursive: true });
    writeFileSync(join(ar, "config.json"), "{깨짐");
    const { run, calls } = fakeRun();
    await createAutoRagSearch({ libraryDir: lib, run, connect: fakeMcp().connect }).refresh();
    expect(calls.map((c) => c.args[1])).toEqual(["init", "refresh"]);
  });

  test("everything 폴더를 지우지 못해도(EPERM) 다시 색인하고 notRemoved에 남김", async () => {
    writeConfig(join(root, "옛 위치"));
    mkdirSync(join(ar, "everything"), { recursive: true });
    mkdirSync(join(ar, "parsed"), { recursive: true });
    const { run, calls } = fakeRun();
    const remove = (path: string) => {
      if (path.endsWith("everything")) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
      rmSync(path, { recursive: true, force: true });
    };
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), run, remove, connect: fakeMcp().connect });
    await search.refresh();
    expect(calls.map((c) => c.args[1])).toEqual(["init", "refresh"]);
    const index = readTrace(root, "collect").find((e) => e.action === "index");
    expect(index?.ok).toBe(true);
    expect(index?.output).toMatchObject({ reinit: true, notRemoved: ["everything"] });
  });

  test("그 밖의 옛 색인을 지우지 못하면 이름이 든 오류로 멈추고 config.json을 남김", async () => {
    writeConfig(join(root, "옛 위치"));
    mkdirSync(join(ar, "parsed"), { recursive: true });
    const { run, calls } = fakeRun();
    const remove = (path: string) => {
      if (path.endsWith("parsed")) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
      rmSync(path, { recursive: true, force: true });
    };
    const search = createAutoRagSearch({ libraryDir: lib, run, remove, connect: fakeMcp().connect });
    let message = "";
    try {
      await search.refresh();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("parsed");
    expect(message).not.toContain(root);
    expect(calls).toHaveLength(0);
    expect(existsSync(join(ar, "config.json"))).toBe(true);

    // 잠금이 풀리면 다음 새로 고침이 다시 정리하고 만듭니다.
    const again = createAutoRagSearch({ libraryDir: lib, run, connect: fakeMcp().connect });
    await again.refresh();
    expect(calls.map((c) => c.args[1])).toEqual(["init", "refresh"]);
  });
});

describe("AutoRAG 검색: SPLADE", () => {
  test("sparse id가 none이면 검색 서버를 먼저 닫고 minsync를 다시 init한 뒤 minsync만 다시 색인", async () => {
    markIndexed();
    writeMinsyncConfig("none");
    const events: string[] = [];
    const mcp = fakeMcp({ events });
    mcp.release();
    const { run, calls } = fakeRun({ events });
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), run, connect: mcp.connect });
    await search.search("q");
    await search.refresh();
    expect(events).toEqual(["autorag lite refresh", "close", "minsync init --force"]
      .concat(["autorag lite refresh"]));
    const minsync = calls.find((c) => c.tool === "minsync")!;
    expect(minsync.args).toEqual(["init", "--force", "--format", "json", "--embedder", EMBEDDER, "--sparse", SPARSE]);
    expect(minsync.cwd).toBe(join(ar, "minsync"));
    expect(calls.filter((c) => c.tool === "autorag").map((c) => c.args)).toEqual([
      ["lite", "refresh", "--method", "parsed,minsync", "--json"],
      ["lite", "refresh", "--method", "minsync", "--json"],
    ]);
    const index = readTrace(root, "collect").find((e) => e.action === "index");
    expect(index?.output).toMatchObject({ sparseEnabled: SPARSE });
    expect((index?.output as Record<string, unknown>).sparseReindex).toBeDefined();
  });

  test("SPLADE를 켜다 실패해도 멈추지 않고 sparseError를 남김", async () => {
    markIndexed();
    writeMinsyncConfig("none");
    const { run } = fakeRun({ minsyncFails: true });
    const mcp = fakeMcp();
    mcp.release();
    const search = createAutoRagSearch({ libraryDir: lib, trace: createTrace(root), run, connect: mcp.connect });
    await search.refresh();
    const index = readTrace(root, "collect").find((e) => e.action === "index");
    expect(index?.ok).toBe(true);
    expect(typeof (index?.output as Record<string, unknown>).sparseError).toBe("string");
  });

  test("SPLADE가 이미 켜져 있으면 minsync를 다시 init하지 않음", async () => {
    markIndexed();
    writeMinsyncConfig(SPARSE);
    const { run, calls } = fakeRun();
    await createAutoRagSearch({ libraryDir: lib, run, connect: fakeMcp().connect }).refresh();
    expect(calls.map((c) => c.tool)).toEqual(["autorag"]);
  });
});
