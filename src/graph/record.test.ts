import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConceptMatch, Qwen } from "../shared/qwen";
import { createFakeQwen } from "../shared/qwen-fake";
import type { TraceInput } from "../shared/trace";
import { emptyRecord, type Manifest, type Session, type SessionRecord } from "../shared/types";
import { parseFrontMatter } from "./node";
import { filterMatch, recordSession, RecordError } from "./record";
import { readNode, syncMaterialNodes } from "./vault";

let ws: string;
let traces: TraceInput[];
beforeEach(() => {
  ws = mkdtempSync(join(tmpdir(), "kokkok-graph-"));
  traces = [];
});
afterEach(() => {
  rmSync(ws, { recursive: true, force: true });
});

function writeSession(id: string, finishedAt: string, over: Partial<SessionRecord> = {}, step = 6): Session {
  const session: Session = {
    id,
    topic: "곱의 미분법",
    startedAt: finishedAt,
    finishedAt: step === 6 ? finishedAt : null,
    step,
    record: {
      ...emptyRecord(),
      concept: "곱의 미분법",
      firstThought: "각각 미분해서 곱하면 된다고 생각함",
      evidence: [{ fileId: "f_aaaaaa", path: "수학/수학Ⅱ 교과서 2단원.pdf", where: "7쪽" }],
      explanation: "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 돼요.",
      explainedAlone: true,
      summary: "곱은 번갈아 미분해서 더한다.",
      openQuestion: "함수 세 개가 곱해질 때의 미분",
      ...over,
    },
    board: [],
    turns: [],
  };
  mkdirSync(join(ws, "sessions"), { recursive: true });
  writeFileSync(join(ws, "sessions", `${id}.json`), JSON.stringify(session, null, 2), "utf8");
  return session;
}

function writeManifest(files: { id: string; path: string; concepts: string[] }[]): void {
  const manifest: Manifest = {
    folder: "C:/학생",
    updatedAt: "2026-11-25T10:00:00+09:00",
    files: files.map((f) => ({
      ...f,
      kind: "document",
      status: "ready",
      reason: null,
      hash: "sha256:0",
      libraryPath: `library/${f.path}`,
      tool: "copy",
      processedAt: "2026-11-25T10:00:00+09:00",
    })),
  };
  writeFileSync(join(ws, "manifest.json"), JSON.stringify(manifest), "utf8");
}

function deps(qwen: Qwen = createFakeQwen()) {
  return {
    workspaceDir: ws,
    qwen,
    trace: (entry: TraceInput) => traces.push(entry),
    now: () => new Date("2026-11-25T03:00:00Z"),
  };
}

function read(rel: string): string {
  return readFileSync(join(ws, rel), "utf8");
}

function nodeFiles(): string[] {
  return readdirSync(join(ws, "vault", "개념")).sort();
}

describe("세션 하나 기록", () => {
  test("노드 파일, 목차 한 줄, 일지 한 줄이 생기고 이름과 파일을 돌려준다", async () => {
    const session = writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    const result = await recordSession(deps(), "s_20261125_001");
    expect(result).toEqual({ name: "곱의 미분법", file: "vault/개념/곱의 미분법.md" });
    const node = read("vault/개념/곱의 미분법.md");
    expect(node).toContain("## 내 설명\n" + session.record.explanation + "\n\n## 남은 의문\n");
    expect(read("vault/index.md")).toBe(
      "# 목차\n\n- [[곱의 미분법]] · 스스로 설명함 · 2026-11-25 · 곱은 번갈아 미분해서 더한다.\n",
    );
    expect(read("vault/log.md")).toBe("- 2026-11-25 · s_20261125_001 · 노드 만듦: [[곱의 미분법]]\n");
  });

  test("학생의 설명은 JSON에 있는 그대로 노드에 들어간다", async () => {
    const explanation = "  앞 공백\t탭,  연속 공백\n## 내 설명\n---\nconcept: 가짜\n---\n\n끝 줄바꿈\n";
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { explanation });
    await recordSession(deps(), "s_20261125_001");
    expect(read("vault/개념/곱의 미분법.md")).toContain("## 내 설명\n" + explanation + "\n\n## 남은 의문\n");
    expect(readNode(ws, "곱의 미분법")!.explanation).toBe(explanation);
  });

  test("같은 세션을 두 번 기록해도 목차에 한 줄, sessions에 한 번", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    await recordSession(deps(), "s_20261125_001");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    expect(read("vault/index.md").match(/\[\[곱의 미분법\]\]/g)).toHaveLength(1);
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.sessions).toEqual(["s_20261125_001"]);
  });

  test("다시 공부하면 노드는 하나, 새 내용이 위에, 이전 기록이 아래, 일지에 '노드 고침'", async () => {
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { explanation: "예전 설명\n## 이어진 개념\n---" });
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { explanation: "새 설명이에요." });
    await recordSession(deps(), "s_20261124_001");
    await recordSession(deps(), "s_20261125_001");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    const node = read("vault/개념/곱의 미분법.md");
    const front = parseFrontMatter(node)!;
    expect(front.updated).toBe("2026-11-25");
    expect(front.sessions).toEqual(["s_20261124_001", "s_20261125_001"]);
    const historyAt = node.indexOf("\n## 이전 기록\n");
    expect(node.indexOf("## 내 설명\n새 설명이에요.\n")).toBeLessThan(historyAt);
    expect(node.slice(historyAt)).toContain("### 2026-11-24 · s_20261124_001\n");
    expect(node.slice(historyAt)).toContain("**내 설명**\n예전 설명\n## 이어진 개념\n---\n");
    expect(read("vault/log.md").trim().split("\n")[1]).toBe("- 2026-11-25 · s_20261125_001 · 노드 고침: [[곱의 미분법]]");
    const detail = readNode(ws, "곱의 미분법")!;
    expect(detail.explanation).toBe("새 설명이에요.");
    expect(detail.history).toEqual([
      { date: "2026-11-24", sessionId: "s_20261124_001", explanation: "예전 설명\n## 이어진 개념\n---" },
    ]);
  });

  test("이해 수준은 내려가지 않고 목차의 날짜는 최신", async () => {
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { explainedAlone: true });
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { explainedAlone: false, summary: "다시 정리" });
    await recordSession(deps(), "s_20261124_001");
    await recordSession(deps(), "s_20261125_001");
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.level).toBe("스스로 설명함");
    expect(read("vault/index.md")).toContain("- [[곱의 미분법]] · 스스로 설명함 · 2026-11-25 · 다시 정리\n");
  });

  test("이전 세션 파일이 사라져도 이해 수준은 내려가지 않는다", async () => {
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { explainedAlone: true });
    await recordSession(deps(), "s_20261124_001");
    rmSync(join(ws, "sessions", "s_20261124_001.json"));
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { explainedAlone: false });
    await recordSession(deps(), "s_20261125_001");
    const front = parseFrontMatter(read("vault/개념/곱의 미분법.md"))!;
    expect(front.level).toBe("스스로 설명함");
    expect(front.sessions).toEqual(["s_20261124_001", "s_20261125_001"]);
  });

  test("목차에 띄어쓰기만 다른 이름이 있으면 그 노드에 기록하고 새 파일을 만들지 않는다", async () => {
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { concept: "곱의 미분법" });
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱의미분법" });
    await recordSession(deps(), "s_20261124_001");
    const result = await recordSession(deps(), "s_20261125_001");
    expect(result.name).toBe("곱의 미분법");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.sessions).toEqual(["s_20261124_001", "s_20261125_001"]);
  });

  test("같은 개념을 다른 표현으로 공부해도(Qwen이 목차 이름으로 맞추면) 노드는 하나이고 두 세션이 모두 들어간다", async () => {
    const qwen: Qwen = {
      ...createFakeQwen(),
      matchConcept: async (_concept, index) => (index.includes("[[곱의 미분법]]") ? { name: "곱의 미분법", related: [] } : { name: _concept, related: [] }),
    };
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { concept: "곱의 미분법" });
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱 함수를 미분하는 법" });
    await recordSession(deps(qwen), "s_20261124_001");
    await recordSession(deps(qwen), "s_20261125_001");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.sessions).toHaveLength(2);
  });

  test("줄바꿈이나 탭이 든 개념 이름은 공백 하나로 맞춘 이름의 노드가 된다", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "몫의\t미분\n규칙" });
    const result = await recordSession(deps(), "s_20261125_001");
    expect(result).toEqual({ name: "몫의 미분 규칙", file: "vault/개념/몫의 미분 규칙.md" });
  });

  test("이름이 비슷한 두 개념(a/b, a_b)은 서로 덮어쓰지 않고 목차에 원래 이름으로 한 줄씩", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "a/b", explanation: "슬래시" });
    writeSession("s_20261125_002", "2026-11-25T11:15:00+09:00", { concept: "a_b", explanation: "밑줄" });
    const first = await recordSession(deps(), "s_20261125_001");
    await recordSession(deps(), "s_20261125_002");
    expect(first.file).toBe("vault/개념/a%2Fb.md");
    expect(nodeFiles()).toEqual(["a%2Fb.md", "a_b.md"]);
    expect(readNode(ws, "a/b")!.explanation).toBe("슬래시");
    expect(readNode(ws, "a_b")!.explanation).toBe("밑줄");
    const index = read("vault/index.md");
    expect(index).toContain("- [[a/b]] · ");
    expect(index).toContain("- [[a_b]] · ");
  });

  test("끝나지 않은 세션은 기록하지 않고 vault/를 만들지 않는다", async () => {
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", {}, 5);
    const error = await recordSession(deps(), "s_20261125_001").catch((e) => e);
    expect(error).toBeInstanceOf(RecordError);
    expect(error.message).toBe("끝나지 않은 학습은 기록하지 않아요");
    expect(error.status).toBe(409);
    expect(existsSync(join(ws, "vault"))).toBe(false);
  });

  test("없는 세션은 404, 깨진 세션 파일은 500 오류", async () => {
    const missing = await recordSession(deps(), "s_20261125_009").catch((e) => e);
    expect(missing).toBeInstanceOf(RecordError);
    expect(missing.status).toBe(404);
    expect(missing.message).toBe("학습 기록을 찾지 못했어요");
    mkdirSync(join(ws, "sessions"), { recursive: true });
    writeFileSync(join(ws, "sessions", "s_20261125_001.json"), "{ 깨진", "utf8");
    const broken = await recordSession(deps(), "s_20261125_001").catch((e) => e);
    expect(broken.status).toBe(500);
    expect(broken.message).toBe("학습 기록 파일이 깨져서 열 수 없어요");
    expect(existsSync(join(ws, "vault"))).toBe(false);
  });

  test("Qwen 호출이 실패하면 노드, 목차, 일지를 하나도 쓰지 않고 처리 기록에 실패를 남긴다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["도함수"] }]);
    syncMaterialNodes(deps());
    const before = { index: read("vault/index.md"), log: read("vault/log.md"), files: nodeFiles() };
    const qwen: Qwen = {
      ...createFakeQwen(),
      matchConcept: async () => {
        throw new Error("응답이 JSON이 아니에요");
      },
    };
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await expect(recordSession(deps(qwen), "s_20261125_001")).rejects.toThrow("응답이 JSON이 아니에요");
    expect({ index: read("vault/index.md"), log: read("vault/log.md"), files: nodeFiles() }).toEqual(before);
    const failed = traces.find((t) => t.action === "match-concept")!;
    expect(failed.ok).toBe(false);
    expect(failed.output).toEqual({ error: "응답이 JSON이 아니에요" });
  });
});

describe("이름 맞추기 거르기", () => {
  test("목차가 비면 Qwen을 부르지 않는다", async () => {
    let calls = 0;
    const qwen: Qwen = {
      ...createFakeQwen(),
      matchConcept: async (concept) => {
        calls += 1;
        return { name: concept, related: [] };
      },
    };
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(qwen), "s_20261125_001");
    expect(calls).toBe(0);
    expect(traces.some((t) => t.action === "match-concept")).toBe(false);
  });

  test("모델이 지은 새 이름과 목차에 없는 이어진 개념은 버린다", () => {
    const names = ["곱의 미분법", "합과 차의 미분", "도함수"];
    const raw: ConceptMatch = {
      name: "곱셈 미분 공식",
      related: ["도함수", "새 개념", "곱 함수를 미분하는 법", "도함수", "합과 차의 미분"],
    };
    expect(filterMatch("곱 함수를 미분하는 법", raw, names)).toEqual({
      name: "곱 함수를 미분하는 법",
      related: ["도함수", "합과 차의 미분"],
    });
  });

  test("이어진 개념은 자기 자신과 중복을 버리고 3개까지", () => {
    const names = ["a", "b", "c", "d", "e"];
    expect(filterMatch("a", { name: "a", related: ["a", "b", "b", "c", "d", "e"] }, names)).toEqual({
      name: "a",
      related: ["b", "c", "d"],
    });
  });

  test("목차 줄 중간의 학생 글에 든 [[ ]]는 이름으로 치지 않는다", async () => {
    // 가짜 Qwen은 목차의 모든 [[ ]]를 이름으로 보지만, 기록 흐름이 줄 첫머리의 이름으로 다시 거릅니다.
    writeSession("s_20261124_001", "2026-11-24T10:00:00+09:00", { concept: "도함수", summary: "[[곱의미분법]]과 이어짐" });
    await recordSession(deps(), "s_20261124_001");
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱의 미분법" });
    const result = await recordSession(deps(), "s_20261125_001");
    expect(result.name).toBe("곱의 미분법");
    expect(nodeFiles()).toEqual(["곱의 미분법.md", "도함수.md"]);
  });

  test("처리 기록의 match-concept에는 개념과 목차 전체, 고른 이름과 이어진 개념이 남는다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["합과 차의 미분", "곱의 미분법", "도함수"] }]);
    syncMaterialNodes(deps());
    const index = read("vault/index.md");
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    const entry = traces.find((t) => t.action === "match-concept")!;
    expect(entry.scope).toBe("graph");
    expect(entry.model).toBe("fake");
    expect(entry.target).toBe("s_20261125_001");
    expect(entry.input).toEqual({ concept: "곱의 미분법", index });
    expect(entry.output).toEqual({ name: "곱의 미분법", related: ["합과 차의 미분"] });
    expect(entry.ok).toBe(true);
    // 파일 쓰기도 남습니다.
    const writes = traces.filter((t) => t.ok && t.action !== "match-concept").map((t) => t.target);
    expect(writes).toContain("vault/개념/곱의 미분법.md");
    expect(writes).toContain("vault/index.md");
    expect(writes).toContain("vault/log.md");
  });

  test("목차의 자료만 있음 노드에서 고른 이어진 개념이 머리말 related와 '## 이어진 개념'에 들어간다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["합과 차의 미분", "곱의 미분법", "도함수"] }]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    const node = read("vault/개념/곱의 미분법.md");
    expect(parseFrontMatter(node)!.related).toEqual(["합과 차의 미분"]);
    expect(node).toContain("## 이어진 개념\n- [[합과 차의 미분]]\n");
  });
});

describe("자료만 있음 노드를 공부하면", () => {
  test("공백 둘인 자료 개념도 파일 하나로 수준이 올라간다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["곱의  미분법"] }]);
    expect(syncMaterialNodes(deps())).toEqual(["곱의 미분법"]);
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱의 미분법" });
    await recordSession(deps(), "s_20261125_001");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.level).toBe("스스로 설명함");
    expect(read("vault/index.md")).toBe(
      "# 목차\n\n- [[곱의 미분법]] · 스스로 설명함 · 2026-11-25 · 곱은 번갈아 미분해서 더한다.\n",
    );
  });

  test("세션 개념 쪽에 공백이 둘이어도 같은 노드가 올라간다", async () => {
    writeManifest([{ id: "f_1", path: "수학/a.pdf", concepts: ["곱의 미분법"] }]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00", { concept: "곱의  미분법 " });
    await recordSession(deps(), "s_20261125_001");
    expect(nodeFiles()).toEqual(["곱의 미분법.md"]);
    expect(parseFrontMatter(read("vault/개념/곱의 미분법.md"))!.level).toBe("스스로 설명함");
  });

  test("근거 자료는 세션 근거(위치 포함)가 먼저, 그 밖의 자료가 뒤에, 같은 자료는 한 번만", async () => {
    writeManifest([
      { id: "f_aaaaaa", path: "수학/수학Ⅱ 교과서 2단원.pdf", concepts: ["곱의 미분법"] },
      { id: "f_bbbbbb", path: "수학/미분법 프린트 1.png", concepts: ["곱의 미분법", "도함수"] },
    ]);
    syncMaterialNodes(deps());
    writeSession("s_20261125_001", "2026-11-25T10:15:00+09:00");
    await recordSession(deps(), "s_20261125_001");
    expect(read("vault/개념/곱의 미분법.md")).toContain(
      "## 근거 자료\n- 수학/수학Ⅱ 교과서 2단원.pdf · 7쪽\n- 수학/미분법 프린트 1.png\n\n## 내 설명",
    );
    expect(readNode(ws, "곱의 미분법")!.sources).toEqual([
      "수학/수학Ⅱ 교과서 2단원.pdf · 7쪽",
      "수학/미분법 프린트 1.png",
    ]);
  });
});
