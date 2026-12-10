import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeQwen } from "../shared/qwen-fake";
import type { TraceInput } from "../shared/trace";
import { emptyRecord, type Session, type SessionRecord } from "../shared/types";
import { parseFrontMatter } from "./node";
import { recordSession } from "./record";
import { isSessionRecorded, readGraph, readNode, syncMaterialNodes } from "./vault";

let ws: string;
let traces: TraceInput[];
beforeEach(() => {
  ws = mkdtempSync(join(tmpdir(), "kokkok-vault-"));
  traces = [];
});
afterEach(() => {
  rmSync(ws, { recursive: true, force: true });
});

function deps() {
  return {
    workspaceDir: ws,
    qwen: createFakeQwen(),
    trace: (entry: TraceInput) => traces.push(entry),
    now: () => new Date("2026-11-25T03:00:00Z"),
  };
}

function writeManifest(files: { id: string; path: string; concepts: unknown }[]): void {
  const manifest = {
    folder: "C:/학생",
    updatedAt: "2026-11-25T10:00:00+09:00",
    files: files.map((f) => ({
      kind: "document",
      status: "ready",
      reason: null,
      hash: "sha256:0",
      libraryPath: `library/${f.path}`,
      tool: "copy",
      processedAt: "2026-11-25T10:00:00+09:00",
      ...f,
    })),
  };
  writeFileSync(join(ws, "manifest.json"), JSON.stringify(manifest), "utf8");
}

function writeSession(id: string, finishedAt: string, over: Partial<SessionRecord> = {}): void {
  const session: Session = {
    id,
    topic: "주제",
    startedAt: finishedAt,
    finishedAt,
    step: 6,
    record: {
      ...emptyRecord(),
      concept: "곱의 미분법",
      firstThought: "처음 생각",
      evidence: [{ fileId: "f_1", path: "수학/a.pdf", where: "7쪽" }],
      explanation: "내가 쓴 설명",
      explainedAlone: true,
      summary: "한 줄 정리",
      openQuestion: "남은 의문",
      ...over,
    },
    board: [],
    turns: [],
  };
  mkdirSync(join(ws, "sessions"), { recursive: true });
  writeFileSync(join(ws, "sessions", `${id}.json`), JSON.stringify(session), "utf8");
}

function read(rel: string): string {
  return readFileSync(join(ws, rel), "utf8");
}

describe("자료만 있음 노드", () => {
  test("자료 목록의 concepts에만 있는 개념이 자료만 있음 노드가 되고, 만든 이름을 자료 순서대로 돌려준다", () => {
    writeManifest([
      { id: "f_1", path: "수학/a.pdf", concepts: ["함수의 극한", "미분계수"] },
      { id: "f_2", path: "수학/b.png", concepts: ["미분계수", "도함수"] },
    ]);
    expect(syncMaterialNodes(deps())).toEqual(["함수의 극한", "미분계수", "도함수"]);
    const node = read("vault/개념/미분계수.md");
    expect(parseFrontMatter(node)).toEqual({
      concept: "미분계수",
      level: "자료만 있음",
      updated: null,
      sessions: [],
      related: [],
    });
    expect(node).toContain("## 근거 자료\n- 수학/a.pdf\n- 수학/b.png\n");
    expect(read("vault/index.md")).toBe(
      "# 목차\n\n- [[함수의 극한]] · 자료만 있음\n- [[미분계수]] · 자료만 있음\n- [[도함수]] · 자료만 있음\n",
    );
    expect(read("vault/log.md").trim().split("\n")).toHaveLength(3);
    expect(traces.filter((t) => t.action === "write-node")).toHaveLength(3);
  });

  test("다시 불러도 새로 만들지 않는다(빈 목록, 목차도 한 줄)", () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["함수의 극한"] }]);
    syncMaterialNodes(deps());
    expect(syncMaterialNodes(deps())).toEqual([]);
    expect(read("vault/index.md")).toBe("# 목차\n\n- [[함수의 극한]] · 자료만 있음\n");
  });

  test("이미 공부한 노드는 건드리지 않는다", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    const before = read("vault/개념/곱의 미분법.md");
    const index = read("vault/index.md");
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["곱의 미분법"] }]);
    expect(syncMaterialNodes(deps())).toEqual([]);
    expect(read("vault/개념/곱의 미분법.md")).toBe(before);
    expect(read("vault/index.md")).toBe(index);
  });

  test("manifest.json이 없거나 깨졌으면 아무것도 만들지 않는다", () => {
    expect(syncMaterialNodes(deps())).toEqual([]);
    writeFileSync(join(ws, "manifest.json"), "{ 깨진", "utf8");
    expect(syncMaterialNodes(deps())).toEqual([]);
  });
});

describe("그래프 읽기", () => {
  test("vault/가 없으면 노드 없음과 0 세 개", () => {
    expect(readGraph(ws)).toEqual({
      nodes: [],
      counts: { "자료만 있음": 0, "도움받아 이해함": 0, "스스로 설명함": 0 },
    });
  });

  test("노드 목록과 수준별 개수를 돌려준다", async () => {
    writeManifest([
      { id: "f_1", path: "수학/a.pdf", concepts: ["합과 차의 미분", "곱의 미분법", "도함수"] },
      { id: "f_2", path: "수학/b.pdf", concepts: ["함수의 극한"] },
    ]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    const graph = readGraph(ws);
    expect(graph.counts).toEqual({ "자료만 있음": 3, "도움받아 이해함": 0, "스스로 설명함": 1 });
    expect(graph.nodes.map((n) => n.name)).toEqual(["합과 차의 미분", "곱의 미분법", "도함수", "함수의 극한"]);
    expect(graph.nodes[1]).toEqual({
      name: "곱의 미분법",
      level: "스스로 설명함",
      updated: "2026-11-25",
      summary: "한 줄 정리",
      related: ["합과 차의 미분"],
      sameMaterial: ["도함수", "합과 차의 미분"],
    });
    expect(graph.nodes[3]).toEqual({
      name: "함수의 극한",
      level: "자료만 있음",
      updated: null,
      summary: null,
      related: [],
      sameMaterial: [],
    });
  });

  test("sameMaterial에는 자기 자신, 한 자료 안에서 겹친 이름, 노드 파일이 없는 개념이 들어가지 않는다", () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["나", "가"] }]);
    syncMaterialNodes(deps());
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["나", "가", "가", "다", "나 "] }]);
    const graph = readGraph(ws);
    expect(graph.nodes.find((n) => n.name === "나")!.sameMaterial).toEqual(["가"]);
    expect(graph.nodes.find((n) => n.name === "가")!.sameMaterial).toEqual(["나"]);
  });

  test("manifest.json이 없으면 sameMaterial은 빈 배열", () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["가", "나"] }]);
    syncMaterialNodes(deps());
    rmSync(join(ws, "manifest.json"));
    const graph = readGraph(ws);
    expect(graph.nodes).toHaveLength(2);
    expect(graph.nodes.every((n) => n.sameMaterial.length === 0)).toBe(true);
  });

  test("manifest.json이 깨졌거나 모양이 달라도 노드와 실선은 그대로, sameMaterial만 비운다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["합과 차의 미분", "곱의 미분법"] }]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    for (const broken of ["{ 깨진", JSON.stringify({ files: [{ path: "수학/a.pdf", concepts: "곱의 미분법" }] }), "[]"]) {
      writeFileSync(join(ws, "manifest.json"), broken, "utf8");
      const graph = readGraph(ws);
      expect(graph.nodes).toHaveLength(2);
      expect(graph.nodes.find((n) => n.name === "곱의 미분법")!.related).toEqual(["합과 차의 미분"]);
      expect(graph.nodes.every((n) => n.sameMaterial.length === 0)).toBe(true);
    }
  });

  test("세션 파일 하나가 깨져 있어도 나머지 노드를 돌려준다", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱의 미분법" });
    writeSession("s_20261125_002", "2026-11-25T11:15:00+09:00", { concept: "도함수" });
    await recordSession(deps(), "s_20261125_001");
    await recordSession(deps(), "s_20261125_002");
    writeFileSync(join(ws, "sessions", "s_20261125_001.json"), "{ 깨진", "utf8");
    const graph = readGraph(ws);
    expect(graph.nodes.map((n) => n.name).sort()).toEqual(["곱의 미분법", "도함수"]);
    expect(graph.nodes.find((n) => n.name === "곱의 미분법")!.summary).toBeNull();
    expect(readNode(ws, "곱의 미분법")!.level).toBe("스스로 설명함");
  });

  test("깨진 노드 파일은 건너뛴다", () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["가"] }]);
    syncMaterialNodes(deps());
    writeFileSync(join(ws, "vault", "개념", "망가짐.md"), "머리말 없음", "utf8");
    expect(readGraph(ws).nodes.map((n) => n.name)).toEqual(["가"]);
  });
});

describe("노드 읽기", () => {
  test("수준, 학생이 쓴 그대로의 설명, 근거, 이어진 개념, 세션, 이전 기록을 돌려준다", async () => {
    writeManifest([{ id: "f_2", path: "수학/b.pdf", concepts: ["곱의 미분법", "합과 차의 미분"] }]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { explanation: "  그대로\n\n두 줄  " });
    await recordSession(deps(), "s_20261125_001");
    expect(readNode(ws, "곱의 미분법")).toEqual({
      name: "곱의 미분법",
      level: "스스로 설명함",
      updated: "2026-11-25",
      summary: "한 줄 정리",
      sessions: ["s_20261125_001"],
      firstThought: "처음 생각",
      explanation: "  그대로\n\n두 줄  ",
      openQuestion: "남은 의문",
      sources: ["수학/a.pdf · 7쪽", "수학/b.pdf"],
      related: ["합과 차의 미분"],
      history: [],
    });
  });

  test("자료만 있음 노드는 자료 경로만 근거로 돌려준다", () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["함수의 극한"] }]);
    syncMaterialNodes(deps());
    const node = readNode(ws, "함수의 극한")!;
    expect(node.level).toBe("자료만 있음");
    expect(node.explanation).toBeNull();
    expect(node.sources).toEqual(["수학/a.pdf"]);
  });

  test("없는 개념이면 null", () => {
    expect(readNode(ws, "없는 개념")).toBeNull();
  });

  test("세션이 기록됐는지 알 수 있다", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    expect(isSessionRecorded(ws, "s_20261125_001")).toBe(false);
    await recordSession(deps(), "s_20261125_001");
    expect(isSessionRecorded(ws, "s_20261125_001")).toBe(true);
  });
});

describe("모듈 경계", () => {
  test("src/graph/의 소스는 tutor와 collect를 import하지 않는다", () => {
    const dir = import.meta.dir;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.sort()).toEqual(["node.ts", "record.ts", "vault.ts"]);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source).not.toMatch(/from\s+["'][^"']*(tutor|collect)[^"']*["']/);
      expect(source).not.toMatch(/import\(\s*["'][^"']*(tutor|collect)/);
    }
  });
});
