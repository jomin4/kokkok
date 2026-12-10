import { expect, test } from "bun:test";
import type { GraphNode, Level, LibraryFile } from "./api";
import { buildBoard, levelCounts, linkedMaterials, materialKind } from "./graph-board";

function file(path: string, concepts: string[], tutorOnly = false): LibraryFile {
  return {
    id: path,
    path,
    kind: "document",
    status: "ready",
    reason: null,
    hash: "h",
    libraryPath: null,
    tool: null,
    processedAt: null,
    concepts,
    tutorOnly,
  };
}

function node(name: string, level: Level): GraphNode {
  return { name, level, updated: null, summary: null, related: [], sameMaterial: [] };
}

const FILES = [
  file("수학/수업 메모.txt", ["미분계수", "도함수", "곱의 미분법"]),
  file("수학/수학Ⅱ 교과서 2단원.pdf", ["함수의 극한", "미분계수", "도함수", "곱의 미분법"]),
  file("수학/미분법 프린트 1.png", ["곱의 미분법"]),
  file("수학/미분법 프린트 1 해설.pdf", ["곱의 미분법"], true),
  file("수학/기출 풀이 영상.mp4", []),
];

const NODES = [
  node("곱의 미분법", "스스로 설명함"),
  node("도함수", "도움받아 이해함"),
  node("미분계수", "자료만 있음"),
  node("함수의 극한", "자료만 있음"),
  node("곱으로 된 함수의 미분", "스스로 설명함"),
];

test("자료 하나가 상자 하나이고, 해설 자료와 개념 없는 자료는 상자로 띄우지 않는다", () => {
  const board = buildBoard(FILES, NODES);
  expect(board.boxes.map((b) => b.title).sort()).toEqual(["미분법 프린트 1", "수업 메모", "수학Ⅱ 교과서 2단원"]);
});

test("상자 안 개념은 이해 수준 순서로, 공부한 개념 수를 센다", () => {
  const board = buildBoard(FILES, NODES);
  const book = board.boxes.find((b) => b.title === "수학Ⅱ 교과서 2단원")!;
  expect(book.concepts.map((c) => [c.name, c.level])).toEqual([
    ["곱의 미분법", "스스로 설명함"],
    ["도함수", "도움받아 이해함"],
    ["함수의 극한", "자료만 있음"],
    ["미분계수", "자료만 있음"],
  ]);
  expect(book.learned).toBe(2);
  expect(book.kind).toBe("PDF");
});

test("공부한 개념이 많은 자료가 앞에 온다", () => {
  const board = buildBoard(FILES, NODES);
  expect(board.boxes.map((b) => b.learned)).toEqual([2, 2, 1]);
  expect(board.boxes[2].title).toBe("미분법 프린트 1");
});

test("개념이 나온 자료 수를 세되 해설 자료는 세지 않는다", () => {
  const board = buildBoard(FILES, NODES);
  const memo = board.boxes.find((b) => b.title === "수업 메모")!;
  expect(memo.concepts.find((c) => c.name === "곱의 미분법")!.materials).toBe(3);
  expect(memo.concepts.find((c) => c.name === "미분계수")!.materials).toBe(2);
});

test("어느 자료에도 없는 개념은 '자료 밖' 묶음으로 간다", () => {
  const board = buildBoard(FILES, NODES);
  expect(board.outside.map((c) => c.name)).toEqual(["곱으로 된 함수의 미분"]);
});

test("그래프에 아직 없는 개념은 자료만 있음으로 본다", () => {
  const board = buildBoard([file("a.pdf", ["새 개념"])], []);
  expect(board.boxes[0].concepts[0].level).toBe("자료만 있음");
  expect(board.total).toBe(0);
});

test("수준별 개수는 그래프의 개념 전체로 센다", () => {
  const board = buildBoard(FILES, NODES);
  expect(board.counts).toEqual({ "스스로 설명함": 2, "도움받아 이해함": 1, "자료만 있음": 2 });
  expect(board.total).toBe(5);
  const book = board.boxes.find((b) => b.title === "수학Ⅱ 교과서 2단원")!;
  expect(levelCounts(book.concepts)["자료만 있음"]).toBe(2);
});

test("이어진 자료는 겹치는 개념이 많은 순서", () => {
  const board = buildBoard(FILES, NODES);
  const linked = linkedMaterials(board, "수학/수업 메모.txt");
  expect(linked.map((m) => [m.title, m.shared.length])).toEqual([
    ["수학Ⅱ 교과서 2단원", 3],
    ["미분법 프린트 1", 1],
  ]);
  expect(linkedMaterials(board, "없는.pdf")).toEqual([]);
});

test("확장자로 자료 종류를 붙인다", () => {
  expect(materialKind("a/b.PNG")).toBe("사진");
  expect(materialKind("a.hwpx")).toBe("HWP");
  expect(materialKind("메모.txt")).toBe("메모");
  expect(materialKind("x.zip")).toBe("파일");
});

// ── 겹쳐 보기 배치 ──

import { chainOrder, LAYOUT, overlapLayout, type PlacedCard } from "./graph-board";

function intersects(a: PlacedCard, b: PlacedCard): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + LAYOUT.cardH && b.y < a.y + LAYOUT.cardH;
}

const MANY = [
  file("a/교과서 1단원.pdf", ["함수의 극한", "연속", "도함수"]),
  file("a/교과서 2단원.pdf", ["도함수", "미분계수", "곱의 미분법", "합과 차의 미분", "평균변화율"]),
  file("a/미분 프린트.jpg", ["곱의 미분법", "접선의 기울기"]),
  file("a/교과서 3단원.pdf", ["부정적분", "정적분"]),
  file("a/확률 교과서.pdf", ["경우의 수"]),
];

test("함께 가진 개념이 많은 상자끼리 이웃한다", () => {
  const board = buildBoard(MANY, []);
  const order = chainOrder(board.boxes).map((b) => b.title);
  expect(order.indexOf("교과서 2단원")).toBe(order.indexOf("교과서 1단원") + 1);
  expect(order.indexOf("미분 프린트")).toBe(order.indexOf("교과서 2단원") + 1);
});

test("개념은 화면에 한 번만 놓이고, 이웃이 함께 가진 개념은 두 상자가 겹친 곳에 놓인다", () => {
  const board = buildBoard(MANY, [node("곱의 미분법", "스스로 설명함")]);
  const layout = overlapLayout(board);
  const names = layout.cards.map((c) => c.name);
  expect(new Set(names).size).toBe(names.length);

  const shared = layout.cards.find((c) => c.name === "도함수")!;
  expect(shared.boxes).toEqual(["a/교과서 1단원.pdf", "a/교과서 2단원.pdf"]);
  for (const path of shared.boxes) {
    const box = layout.boxes.find((b) => b.path === path)!;
    expect(shared.x).toBeGreaterThanOrEqual(box.x);
    expect(shared.x + shared.w).toBeLessThanOrEqual(box.x + box.w);
    expect(shared.y + LAYOUT.cardH).toBeLessThanOrEqual(box.y + box.h);
    expect(shared.y).toBeGreaterThanOrEqual(box.y + LAYOUT.head);
  }
});

test("카드끼리 겹치지 않고, 모든 카드는 자기 상자 안에 있다", () => {
  const layout = overlapLayout(buildBoard(MANY, []));
  for (let i = 0; i < layout.cards.length; i++) {
    for (let j = i + 1; j < layout.cards.length; j++) expect(intersects(layout.cards[i], layout.cards[j])).toBe(false);
  }
  for (const card of layout.cards) {
    const box = layout.boxes.find((b) => b.path === card.boxes[0])!;
    expect(card.y + LAYOUT.cardH).toBeLessThanOrEqual(box.y + box.h);
  }
  expect(layout.width).toBeGreaterThan(0);
  for (const box of layout.boxes) expect(box.y + box.h).toBeLessThanOrEqual(layout.height);
});

test("한 곳에 세 개를 넘는 개념은 접고 상자에 '+ N개'를 단다", () => {
  const layout = overlapLayout(buildBoard(MANY, []));
  const book2 = layout.boxes.find((b) => b.path === "a/교과서 2단원.pdf")!;
  // 도함수는 1단원과 겹친 곳, 곱의 미분법은 프린트와 겹친 곳 → 자기 칸에 셋(미분계수, 합과 차의 미분, 평균변화율)이라 접지 않음
  expect(book2.hidden).toBe(0);
  const big = overlapLayout(buildBoard([file("x.pdf", ["가", "나", "다", "라", "마"])], []));
  expect(big.boxes[0].hidden).toBe(2);
  expect(big.boxes[0].more).not.toBeNull();
});

test("자료 밖 개념은 따로 상자에 놓이고, 이어진 개념은 양쪽 카드가 다 있을 때만 선이 된다", () => {
  const board = buildBoard(MANY, [node("곱의 미분법", "스스로 설명함"), node("내 주제", "도움받아 이해함")]);
  const layout = overlapLayout(
    board,
    new Map([
      ["곱의 미분법", ["접선의 기울기", "없는 개념"]],
      ["접선의 기울기", ["곱의 미분법"]],
    ]),
  );
  expect(layout.boxes.some((b) => b.path === null)).toBe(true);
  expect(layout.cards.find((c) => c.name === "내 주제")!.boxes).toEqual([null]);
  expect(layout.lines).toEqual([{ from: "곱의 미분법", to: "접선의 기울기" }]);
});

test("같은 입력에는 같은 배치", () => {
  const a = overlapLayout(buildBoard(MANY, []));
  const b = overlapLayout(buildBoard(MANY, []));
  expect(a).toEqual(b);
});

test("세 상자가 줄지어 같은 개념을 가져도 그 개념은 한 번만 놓인다", () => {
  const layout = overlapLayout(buildBoard(FILES, NODES));
  const names = layout.cards.map((c) => c.name);
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter((n) => n === "곱의 미분법")).toHaveLength(1);
});

test("'+ N개'로 펼친 상자는 개념을 모두 보이고, 접을 수 있게 칩을 남긴다", () => {
  const board = buildBoard([file("x.pdf", ["가", "나", "다", "라", "마"])], []);
  const open = overlapLayout(board, new Map(), new Set(["x.pdf"]));
  expect(open.cards).toHaveLength(5);
  expect(open.boxes[0].expanded).toBe(true);
  expect(open.boxes[0].hidden).toBe(2);
  expect(open.boxes[0].more).not.toBeNull();
  const box = open.boxes[0];
  for (const card of open.cards) expect(card.y + LAYOUT.cardH).toBeLessThanOrEqual(box.y + box.h);
  expect(box.more!.y + LAYOUT.moreH).toBeLessThanOrEqual(box.y + box.h);
});
