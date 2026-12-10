import { expect, test } from "bun:test";
import { normalizeConceptName } from "./concept-name";

test("가운데 연속 공백, 탭, 줄바꿈을 한 칸으로 줄이고 앞뒤를 지운다", () => {
  expect(normalizeConceptName("  곱의  미분법 ")).toBe("곱의 미분법");
  expect(normalizeConceptName("몫의\t미분\n규칙")).toBe("몫의 미분 규칙");
  expect(normalizeConceptName("도함수")).toBe("도함수");
});
