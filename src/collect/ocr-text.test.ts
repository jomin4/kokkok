import { describe, expect, test } from "bun:test";
import { plainOcrText } from "./ocr-text";

// 진짜 qwen-vl-ocr이 돌려준 모양들입니다(docs/modules/collect.md, pitfalls 2장 #99).

describe("OCR 글 정리: 글 array", () => {
  test("글 전체를 감싼 array를 벗기고 \\\\를 줄바꿈으로 바꿈", () => {
    const raw = "\\begin{array}{l} \\text { 핵심 정리 } \\\\ a_{n}=a+(n-1) d \\\\ \\text { 공차는 } d \\text { 입니다. } \\end{array}";
    expect(plainOcrText(raw)).toBe("핵심 정리\na_{n}=a+(n-1) d\n공차는 d 입니다.");
  });

  test("\\text { … }는 글자만 남기고 수식 줄은 그대로 둠", () => {
    const raw = "\\begin{array}{l}\n\\text { 등차수열 }  \\\\\nS_{n}=\\frac{n(a+l)}{2}\n\\end{array}";
    expect(plainOcrText(raw)).toBe("등차수열\nS_{n}=\\frac{n(a+l)}{2}");
  });

  test("글 array가 둘이면 빈 줄로 나눔", () => {
    const raw = "\\begin{array}{l} \\text { 첫째 묶음 } \\\\ \\text { 둘째 줄 } \\end{array}\n\\begin{array}{l} \\text { 다음 묶음 } \\end{array}";
    expect(plainOcrText(raw)).toBe("첫째 묶음\n둘째 줄\n\n다음 묶음");
  });

  test("한글이 없는 array(수식만)는 건드리지 않음", () => {
    const raw = String.raw`\begin{array}{ll} x & y \\ 1 & 2 \end{array}`;
    expect(plainOcrText(raw)).toBe(raw);
  });

  test("$$ 수식 안의 array는 한글 꼬리표가 있어도 건드리지 않음", () => {
    const raw = "풀이 앞 문장\n\n$$f(x)=\\left\\{\\begin{array}{ll} x^{2} & \\text{일 때} \\\\ 0 & \\text{그 밖} \\end{array}\\right.$$";
    expect(plainOcrText(raw)).toBe(raw);
  });

  test("글 array 안에 든 수식 array는 한 줄로 그대로 남김", () => {
    const raw = "\\begin{array}{l} \\text { 행렬 } \\\\ \\begin{array}{ll} 1 & 2 \\\\\n3 & 4 \\end{array} \\end{array}";
    expect(plainOcrText(raw)).toBe("행렬\n\\begin{array}{ll} 1 & 2 \\\\ 3 & 4 \\end{array}");
  });
});

describe("OCR 글 정리: latex 울타리와 문서 명령", () => {
  test("```latex 울타리를 벗기고 \\section*을 #으로 (실험 B의 실제 응답)", () => {
    const raw = "```latex\n\\section*{곱의 미분법}\n\n두 함수의 곱을 미분해 봅시다.\n\n첫째 함수와 둘째 함수를 각각 확인하세요.\n\n다음 식의 도함수를 구하세요.\n```";
    expect(plainOcrText(raw)).toBe(
      "# 곱의 미분법\n\n두 함수의 곱을 미분해 봅시다.\n\n첫째 함수와 둘째 함수를 각각 확인하세요.\n\n다음 식의 도함수를 구하세요.",
    );
  });

  test("\\subsection*, \\textbf, enumerate의 \\item, \\textasciitilde를 마크다운으로", () => {
    const raw = [
      "```latex",
      "\\subsection*{문제 1}",
      "\\textbf{다음} 함수를 미분하시오. 1\\textasciitilde 3번",
      "\\begin{enumerate}",
      "  \\item $y=(x^2+1)(2x-3)$",
      "  \\item $y=x^3$",
      "\\end{enumerate}",
      "$$",
      "\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)",
      "$$",
      "```",
    ].join("\n");
    expect(plainOcrText(raw)).toBe(
      ["## 문제 1", "다음 함수를 미분하시오. 1~3번", "- $y=(x^2+1)(2x-3)$", "- $y=x^3$", "$$", "\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)", "$$"].join(
        "\n",
      ),
    );
  });

  test("제목 안에 든 $ 수식도 그대로 둠", () => {
    expect(plainOcrText("\\section*{함수 $f(x)$의 극한}")).toBe("# 함수 $f(x)$의 극한");
  });

  test("$ 수식 안의 \\textbf는 그대로 둠", () => {
    const raw = "\\textbf{벡터} $\\textbf{v} = (1, 2)$";
    expect(plainOcrText(raw)).toBe("벡터 $\\textbf{v} = (1, 2)$");
  });

  test("이미 평범한 마크다운이면 그대로 둠", () => {
    const raw = "# 미분법 프린트 1 · 곱의 미분법\n\n**곱의 미분법**\n\n$$\\{f(x)g(x)\\}' = f'(x)g(x) + f(x)g'(x)$$\n\n1. $y = (x^2 + 1)(2x - 3)$\n";
    expect(plainOcrText(raw)).toBe(raw);
  });
});
