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
