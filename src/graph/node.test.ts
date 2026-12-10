import { describe, expect, test } from "bun:test";
import { emptyRecord, type SessionRecord } from "../shared/types";
import {
  higherLevel,
  indexLine,
  levelOfSessions,
  nameFromFileName,
  nodeFileName,
  parseFrontMatter,
  parseIndexNames,
  renderMaterialNode,
  renderNode,
  sourceLines,
  type NodeSession,
} from "./node";

function record(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    ...emptyRecord(),
    concept: "곱의 미분법",
    firstThought: "각각 미분해서 곱하면 된다고 생각함",
    evidence: [{ fileId: "f_aaaaaa", path: "수학/수학Ⅱ 교과서 2단원.pdf", where: "7쪽" }],
    explanation: "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 돼요.",
    explainedAlone: true,
    summary: "곱은 번갈아 미분해서 더한다.",
    openQuestion: "함수 세 개가 곱해질 때의 미분",
    ...over,
  };
}

function session(id: string, date: string, over: Partial<SessionRecord> = {}): NodeSession {
  return { id, date, record: record(over) };
}

describe("노드 글", () => {
  test("명세 6.2 예시와 같은 모양으로 쓴다", () => {
    const text = renderNode({
      name: "곱의 미분법",
      level: "스스로 설명함",
      sessions: [session("s_20261125_001", "2026-11-25")],
      related: ["합과 차의 미분"],
      materials: [],
    });
    expect(text).toBe(
      [
        "---",
        "concept: 곱의 미분법",
        "level: 스스로 설명함",
        "updated: 2026-11-25",
        "sessions: [s_20261125_001]",
        'related: ["합과 차의 미분"]',
        "---",
        "# 곱의 미분법",
        "",
        "## 처음 생각",
        "각각 미분해서 곱하면 된다고 생각함",
        "",
        "## 근거 자료",
        "- 수학/수학Ⅱ 교과서 2단원.pdf · 7쪽",
        "",
        "## 내 설명",
        "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 돼요.",
        "",
        "## 남은 의문",
        "함수 세 개가 곱해질 때의 미분",
        "",
        "## 이어진 개념",
        "- [[합과 차의 미분]]",
        "",
      ].join("\n"),
    );
  });

  test("학생의 설명은 공백, 줄바꿈, 제목·구분선처럼 보이는 줄까지 한 글자도 바뀌지 않는다", () => {
    const explanation = "  앞 공백과  연속 공백\n\n## 내 설명\n---\nconcept: 가짜\n---\r\n끝 공백  \n";
    const text = renderNode({
      name: "곱의 미분법",
      level: "스스로 설명함",
      sessions: [session("s_20261125_001", "2026-11-25", { explanation })],
      related: [],
      materials: [],
    });
    expect(text).toContain("## 내 설명\n" + explanation + "\n\n## 남은 의문\n");
  });

  test("머리말은 학생 글에 구분선과 가짜 머리말이 있어도 바르게 읽힌다", () => {
    const text = renderNode({
      name: "곱의 미분법",
      level: "도움받아 이해함",
      sessions: [
        session("s_20261125_001", "2026-11-25", {
          firstThought: "---\nconcept: 가짜\nlevel: 스스로 설명함\n---",
          explanation: "---\nconcept: 가짜\n---",
        }),
      ],
      related: ["도함수"],
      materials: [],
    });
    expect(parseFrontMatter(text)).toEqual({
      concept: "곱의 미분법",
      level: "도움받아 이해함",
      updated: "2026-11-25",
      sessions: ["s_20261125_001"],
      related: ["도함수"],
    });
  });

  test("근거가 없으면 '- 자료 근거 없음'이라고 적는다", () => {
    const text = renderNode({
      name: "곱의 미분법",
      level: "스스로 설명함",
      sessions: [session("s_20261125_001", "2026-11-25", { evidence: [] })],
      related: [],
      materials: [],
    });
    expect(text).toContain("## 근거 자료\n- 자료 근거 없음\n");
  });

  test("오개념이 있으면 처음 생각 아래 줄에 '오개념: …'으로 적는다", () => {
    const text = renderNode({
      name: "곱의 미분법",
      level: "스스로 설명함",
      sessions: [session("s_20261125_001", "2026-11-25", { misconception: "곱의 미분은 미분의 곱이다" })],
      related: [],
      materials: [],
    });
    expect(text).toContain("## 처음 생각\n각각 미분해서 곱하면 된다고 생각함\n오개념: 곱의 미분은 미분의 곱이다\n\n## 근거 자료");
  });

  test("다시 공부하면 최신 내용이 위에, 이전 내용은 '## 이전 기록' 아래로 옮겨진다", () => {
    const oldExplanation = "예전 설명\n## 내 설명\n---";
    const text = renderNode({
      name: "곱의 미분법",
      level: "스스로 설명함",
      sessions: [
        session("s_20261124_001", "2026-11-24", { explanation: oldExplanation }),
        session("s_20261125_002", "2026-11-25", { explanation: "새 설명입니다." }),
      ],
      related: [],
      materials: [],
    });
    const front = parseFrontMatter(text)!;
    expect(front.updated).toBe("2026-11-25");
    expect(front.sessions).toEqual(["s_20261124_001", "s_20261125_002"]);
    const historyAt = text.indexOf("\n## 이전 기록\n");
    expect(historyAt).toBeGreaterThan(0);
    expect(text.indexOf("## 내 설명\n새 설명입니다.\n")).toBeLessThan(historyAt);
    const history = text.slice(historyAt);
    expect(history).toContain("### 2026-11-24 · s_20261124_001\n");
    expect(history).toContain("**내 설명**\n" + oldExplanation + "\n");
  });

  test("자료만 있음 노드는 머리말과 근거 자료만 있다", () => {
    const text = renderMaterialNode("함수의 극한", ["수학/a.pdf", "수학/b.png"]);
    expect(parseFrontMatter(text)).toEqual({
      concept: "함수의 극한",
      level: "자료만 있음",
      updated: null,
      sessions: [],
      related: [],
    });
    expect(text).toContain("# 함수의 극한\n\n## 근거 자료\n- 수학/a.pdf\n- 수학/b.png\n");
  });
});

describe("이해 수준", () => {
  test("explainedAlone이 true인 세션이 있으면 스스로 설명함, 없으면 도움받아 이해함, 세션이 없으면 자료만 있음", () => {
    expect(levelOfSessions([session("a", "2026-11-25", { explainedAlone: true })])).toBe("스스로 설명함");
    expect(levelOfSessions([session("a", "2026-11-25", { explainedAlone: false })])).toBe("도움받아 이해함");
    expect(levelOfSessions([session("a", "2026-11-25", { explainedAlone: null })])).toBe("도움받아 이해함");
    expect(levelOfSessions([])).toBe("자료만 있음");
    expect(
      levelOfSessions([
        session("a", "2026-11-24", { explainedAlone: true }),
        session("b", "2026-11-25", { explainedAlone: false }),
      ]),
    ).toBe("스스로 설명함");
  });

  test("높은 쪽 고르기: 자료만 있음 < 도움받아 이해함 < 스스로 설명함", () => {
    expect(higherLevel("자료만 있음", "도움받아 이해함")).toBe("도움받아 이해함");
    expect(higherLevel("스스로 설명함", "도움받아 이해함")).toBe("스스로 설명함");
    expect(higherLevel("도움받아 이해함", "자료만 있음")).toBe("도움받아 이해함");
  });
});

describe("노드 파일 이름", () => {
  test("쓸 수 없는 글자와 %를 %XX로 바꾸고 concept은 원래 이름으로 다시 읽힌다", () => {
    const name = 'f(x)/g(x)의 미분: "몫"?';
    expect(nodeFileName(name)).toBe("f(x)%2Fg(x)의 미분%3A %22몫%22%3F.md");
    expect(nameFromFileName(nodeFileName(name))).toBe(name);
    const text = renderMaterialNode(name, ["수학/a.pdf"]);
    expect(parseFrontMatter(text)!.concept).toBe(name);
  });

  test("평범한 이름은 그대로", () => {
    expect(nodeFileName("곱의 미분법")).toBe("곱의 미분법.md");
    expect(nodeFileName("f(x)의 극한")).toBe("f(x)의 극한.md");
    expect(nodeFileName("a_b")).toBe("a_b.md");
    expect(nodeFileName("v1.2")).toBe("v1.2.md");
  });

  test("이름 끝의 공백과 마침표도 바꾼다", () => {
    expect(nodeFileName("도함수 ")).toBe("도함수%20.md");
    expect(nodeFileName("도함수.")).toBe("도함수%2E.md");
  });

  test("이름이 다르면 파일 이름도 다르고 쓸 수 없는 글자가 남지 않는다", () => {
    const names = ["a/b", "a_b", "a%2Fb", "100%", "100%25", "도함수", "도함수 ", "도함수.", "a\\b", "a:b", "a*b", "a\tb", "a|b", "<a>"];
    const files = names.map(nodeFileName);
    expect(new Set(files).size).toBe(names.length);
    for (const file of files) {
      expect(file).not.toMatch(/[/\\:*?"<>|\x00-\x1f\x7f]/);
      expect(file.slice(0, -3)).not.toMatch(/[ .]$/);
    }
    for (const name of names) expect(nameFromFileName(nodeFileName(name))).toBe(name);
  });
});

describe("근거 자료 줄", () => {
  test("세션 근거(위치 포함)가 먼저, 그 밖의 자료가 뒤에, 같은 자료는 한 번만", () => {
    const lines = sourceLines(
      [
        { fileId: "f_1", path: "수학/a.pdf", where: "7쪽" },
        { fileId: "f_1", path: "수학/a.pdf", where: "7쪽" },
        { fileId: "f_2", path: "수학/b.png.md", where: "1~7줄" },
      ],
      [
        { fileId: "f_1", path: "수학/a.pdf" },
        { fileId: "f_2", path: "수학/b.png" },
        { fileId: "f_3", path: "수학/c.pdf" },
      ],
    );
    expect(lines).toEqual(["수학/a.pdf · 7쪽", "수학/b.png.md · 1~7줄", "수학/c.pdf"]);
  });
});

describe("목차", () => {
  test("공부한 개념은 이름 · 수준 · 날짜 · 정리 한 줄, 자료만 있는 개념은 이름 · 자료만 있음", () => {
    expect(indexLine("곱의 미분법", "스스로 설명함", "2026-11-25", "곱은 번갈아 미분해서 더한다.")).toBe(
      "- [[곱의 미분법]] · 스스로 설명함 · 2026-11-25 · 곱은 번갈아 미분해서 더한다.",
    );
    expect(indexLine("함수의 극한", "자료만 있음", null, null)).toBe("- [[함수의 극한]] · 자료만 있음");
  });

  test("정리에 줄바꿈이 있어도 목차는 한 줄이다", () => {
    expect(indexLine("a", "도움받아 이해함", "2026-11-25", "첫 줄\n- [[가짜]] · 자료만 있음")).toBe(
      "- [[a]] · 도움받아 이해함 · 2026-11-25 · 첫 줄 - [[가짜]] · 자료만 있음",
    );
  });

  test("목차의 이름은 '- [[이름]]'으로 시작하는 줄에서만 읽는다", () => {
    const index = [
      "# 목차",
      "",
      "- [[곱의 미분법]] · 스스로 설명함 · 2026-11-25 · [[학생 글]]에 든 링크",
      "- [[도함수]] · 자료만 있음",
      "그냥 [[줄 중간]]",
    ].join("\n");
    expect(parseIndexNames(index)).toEqual(["곱의 미분법", "도함수"]);
    expect(parseIndexNames("# 목차\n")).toEqual([]);
  });
});
