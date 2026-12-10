import { describe, expect, test } from "bun:test";
import { alignConcepts, isUsableConceptName } from "./concept-names";

describe("개념 이름 맞추기", () => {
  test("띄어쓰기만 다른 이름은 이미 붙인 이름으로 맞춤", () => {
    expect(alignConcepts(["작용 반작용"], ["작용반작용"])).toEqual(["작용반작용"]);
    expect(alignConcepts(["등차수열의  합"], ["등차수열의 합"])).toEqual(["등차수열의 합"]);
  });

  test("이미 붙인 이름에 없는 새 이름은 그대로 둠", () => {
    expect(alignConcepts(["관성", "작용 반작용"], ["작용반작용"])).toEqual(["관성", "작용반작용"]);
  });

  test("맞춘 뒤 겹치는 이름과 빈 이름은 하나만 남김", () => {
    expect(alignConcepts(["공차", " 공 차 ", "", "첫째항"], [])).toEqual(["공차", "첫째항"]);
    expect(alignConcepts(["공 차", "공차"], ["공차"])).toEqual(["공차"]);
  });

  test("이미 붙인 이름이 없으면 돌아온 이름을 그대로 씀", () => {
    expect(alignConcepts(["작용 반작용", "관성"], [])).toEqual(["작용 반작용", "관성"]);
  });

  test("가운데 연속 공백은 남기기와 같은 규칙으로 한 칸 (pitfalls 4장 #75)", () => {
    expect(alignConcepts(["곱의  미분법", "\t도함수\n"], [])).toEqual(["곱의 미분법", "도함수"]);
  });

  test("쓸 수 없는 이름 하나 때문에 나머지를 버리지 않음 (#54)", () => {
    expect(alignConcepts(["NUL", "미분", "con.txt", "가".repeat(100)], [])).toEqual(["미분"]);
  });
});

describe("쓸 수 있는 개념 이름", () => {
  test("평범한 이름은 쓸 수 있음", () => {
    expect(isUsableConceptName("곱의 미분법")).toBe(true);
    expect(isUsableConceptName("f(x)의 극한")).toBe(true);
  });

  test("빈 이름, Windows 장치 이름, 지나치게 긴 이름은 쓸 수 없음", () => {
    expect(isUsableConceptName("")).toBe(false);
    expect(isUsableConceptName("NUL")).toBe(false);
    expect(isUsableConceptName("nul.txt")).toBe(false);
    expect(isUsableConceptName("COM1")).toBe(false);
    expect(isUsableConceptName("가".repeat(100))).toBe(false);
  });
});
