// 화면 로직: 수식 표시(docs/test-checklist.md "화면 로직" · 수식 표시)
import { expect, test } from "bun:test";
import { isFormulaLine, mathText } from "./math-text";

test("미분 기호 '는 ′로 바꾼다", () => {
  expect(mathText("(fg)' = f'g + fg'")).toBe("(fg)′ = f′g + fg′");
  expect(mathText("f''(x)")).toBe("f′′(x)");
});

test("지수는 위 첨자로, 바꿀 수 없으면 괄호로 남긴다", () => {
  expect(mathText("x^2")).toBe("x²");
  expect(mathText("x^{10}")).toBe("x¹⁰");
  expect(mathText("x^{-1}")).toBe("x⁻¹");
  expect(mathText("e^{a+b}")).toBe("e^(a+b)");
});

test("LaTeX의 흔한 표기를 기호로 바꾸고 $ 표시를 뗀다", () => {
  expect(mathText("$\\frac{f}{g}$ \\cdot 2")).toBe("(f)/(g) · 2");
  expect(mathText("\\{f(x)g(x)\\}'")).toBe("{f(x)g(x)}′");
  expect(mathText("$$\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)$$")).toBe("{f(x)g(x)}′ = f′(x)g(x) + f(x)g′(x)");
  expect(mathText("$y = (x^2 + 1)(2x - 3)$")).toBe("y = (x² + 1)(2x - 3)");
});

test("한글 문장의 따옴표는 그대로 둔다", () => {
  expect(mathText("'곱의 미분'을 공부해요")).toBe("'곱의 미분'을 공부해요");
  expect(mathText("자료 속 '한쪽씩 번갈아 미분해서 더합니다'라는 설명")).toBe(
    "자료 속 '한쪽씩 번갈아 미분해서 더합니다'라는 설명",
  );
});

test("수식만 있는 줄을 알아본다", () => {
  expect(isFormulaLine("(fg)' = f'g + fg'")).toBe(true);
  expect(isFormulaLine("$$\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)$$")).toBe(true);
  expect(isFormulaLine("1. $y = (x^2 + 1)(2x - 3)$")).toBe(true);
  expect(isFormulaLine("두 함수가 같다 = 아니다")).toBe(false);
  expect(isFormulaLine("문제 1. 다음 함수를 미분하시오.")).toBe(false);
  expect(isFormulaLine("")).toBe(false);
});
