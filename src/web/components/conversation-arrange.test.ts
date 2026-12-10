// 화면 로직: 대화와 자료 카드 배치(docs/test-checklist.md "화면 로직" · ConversationView)
import { expect, test } from "bun:test";
import type { BoardItem, StudentTurn, Turn, TutorTurn } from "../../shared/types";
import { arrange, latestCited, previewLines, type Arranged } from "./ConversationView";

function tutor(n: number, step: number, evidenceIds: number[] = [], grounded = evidenceIds.length > 0): TutorTurn {
  return { n, step, role: "tutor", say: `말 ${n}`, question: `질문 ${n}?`, grounded, evidenceIds, retries: 0 };
}

function student(n: number, step: number): StudentTurn {
  return { n, step, role: "student", text: `답 ${n}` };
}

function item(number: number, path = `수학/자료${number}.md`): BoardItem {
  return { number, path, where: "1~10줄", content: `${path} 내용` };
}

// 배치 결과를 읽기 쉬운 줄로: 턴은 "t<n>", 카드는 "자료<화면 번호>"
function shape(list: Arranged[]): string[] {
  return list.map((a) => (a.kind === "turn" ? `t${a.turn.n}` : `자료${a.display}`));
}

test("자료 카드는 처음 든 튜터 말 바로 앞에 한 번만 나오고, 대화는 한 줄로 이어진다", () => {
  const turns: Turn[] = [tutor(1, 1), student(2, 1), tutor(3, 3, [1]), student(4, 3), tutor(5, 3, [1])];
  const list = arrange(turns, [item(1)]);
  expect(shape(list)).toEqual(["t1", "t2", "자료1", "t3", "t4", "t5"]);
});

test("한 말이 자료 둘을 들면 든 순서대로 두 카드가 나온다", () => {
  const turns: Turn[] = [tutor(1, 3, [2, 1])];
  const list = arrange(turns, [item(1), item(2)]);
  expect(shape(list)).toEqual(["자료2", "자료1", "t1"]);
  const first = list[2];
  expect(first.kind === "turn" && first.cites).toEqual([2, 1]);
});

test("근거 없는 말과 칠판에 없는 번호는 들지 않은 것으로 보고, 인용되지 않은 자료는 3단계가 시작되는 자리에 둔다", () => {
  const turns: Turn[] = [
    tutor(1, 1),
    student(2, 1),
    tutor(3, 2, [1], false),
    student(4, 2),
    tutor(5, 3, [7]),
    student(6, 3),
  ];
  const list = arrange(turns, [item(1)]);
  expect(shape(list)).toEqual(["t1", "t2", "t3", "t4", "자료1", "t5", "t6"]);
  for (const a of list) if (a.kind === "turn") expect(a.cites).toEqual([]);
});

test("화면의 자료 번호는 검색 결과 번호가 아니라 칠판 목록의 순서다", () => {
  const turns: Turn[] = [tutor(1, 3, [9]), student(2, 3), tutor(3, 3, [4])];
  const list = arrange(turns, [item(4), item(9)]);
  expect(shape(list)).toEqual(["자료2", "t1", "t2", "자료1", "t3"]);
  const t1 = list[1];
  expect(t1.kind === "turn" && t1.cites).toEqual([2]);
});

test("칠판에 띄울 자료는 마지막으로 근거를 든 튜터 말의 자료다", () => {
  const board = [item(4), item(9)];
  expect(latestCited([tutor(1, 3, [9]), student(2, 3), tutor(3, 3, [4]), student(4, 3), tutor(5, 3)], board)).toBe(1);
  expect(latestCited([tutor(1, 3, [4]), tutor(2, 3, [9])], board)).toBe(2);
  expect(latestCited([tutor(1, 3, [9], false)], board)).toBeNull();
  expect(latestCited([tutor(1, 3, [5])], board)).toBeNull();
  expect(latestCited([], [])).toBeNull();
});

test("자료 카드의 앞부분은 사진 머리말과 마크다운 기호를 떼고 앞의 세 줄만 보인다", () => {
  const content = [
    "---",
    "source: 수학/미분법 프린트 1.png",
    "kind: image",
    "tool: fake",
    "processedAt: 2026-11-25T10:12:00+09:00",
    "---",
    "# 미분법 프린트 1 · 곱의 미분법",
    "",
    "수학Ⅱ · Ⅱ. 미분법 · 교과서 58~60쪽",
    "",
    "**곱의 미분법**",
    "",
    "$$\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)$$",
  ].join("\n");
  expect(previewLines(content)).toEqual(["미분법 프린트 1 · 곱의 미분법", "수학Ⅱ · Ⅱ. 미분법 · 교과서 58~60쪽", "곱의 미분법"]);
  expect(previewLines("--- source: 수학/a.png ---\n## 문제 1\n본문")).toEqual(["문제 1", "본문"]);
});
