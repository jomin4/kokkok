import { describe, expect, test } from "bun:test";
import { explanationLength, isLongEnough, MIN_EXPLANATION_CHARS } from "./explanation";

describe("설명 길이 세기", () => {
  test("띄어쓰기, 줄바꿈, 탭은 세지 않음", () => {
    expect(explanationLength("곱의 미분은  번갈아\n미분해요")).toBe(12);
    expect(explanationLength("가\t나")).toBe(2);
    expect(explanationLength("   \n\t ")).toBe(0);
  });

  test("기준은 40자이고 공백으로는 넘지 못함", () => {
    expect(MIN_EXPLANATION_CHARS).toBe(40);
    expect(isLongEnough("가".repeat(39) + " ".repeat(100))).toBe(false);
    expect(isLongEnough("가 ".repeat(40))).toBe(true);
  });

  test("코드 포인트 단위로 셈", () => {
    expect(explanationLength("x²′")).toBe(3);
    expect(explanationLength("𝑥")).toBe(1);
  });
});
