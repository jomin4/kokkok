import { describe, expect, test } from "bun:test";
import { ANSWER_HIDDEN_NOTICE, hideAnswerParagraphs, isAnswerKey, isAnswerKeyPath } from "./answer-key";

const NOTICE = "(해설로 보이는 부분은 화면에 띄우지 않아요)";

describe("해설 가리기: 경로", () => {
  test("경로(폴더 이름 포함)에 해설·정답·풀이가 있으면 내용과 관계없이 해설", () => {
    for (const path of ["수학/미분법 프린트 1 해설.pdf", "수학/정답지.pdf", "해설/미분법 프린트 1.png.md", "내 풀이 모음.md"]) {
      expect(isAnswerKeyPath(path)).toBe(true);
      expect(isAnswerKey(path, "평범한 본문")).toBe(true);
      expect(isAnswerKey(path, "평범한 본문", "records")).toBe(true);
    }
    expect(isAnswerKeyPath("수학/수학Ⅱ 교과서 2단원.pdf")).toBe(false);
  });
});

describe("해설 가리기: 화면 기준", () => {
  const plain = "수학/교과서.pdf";

  test("내용에 '정답'이 있으면 모양과 관계없이 해설", () => {
    const samples = [
      "정답: 6",
      "정답 ①",
      "[정답] ③",
      "【정답】 ③",
      "■ 정답 6",
      "※ 정답: 6",
      "정답 = 6",
      "정 답: 6",
      "**정답:** 6",
      "### 정답: 6",
      "| 1 | 정답: ③ |",
      "１. 정답: 6",
      "따라서 정답: 6",
      "문제 3의 정답: 6",
      "　정답: 6",
    ];
    for (const text of samples) expect(isAnswerKey(plain, text), text).toBe(true);
  });

  test("답과 해설의 꼬리표가 있으면 해설", () => {
    const samples = [
      "답: 6",
      "답 : ③",
      "[답] 6",
      "**답:** 6",
      "1) 답: 6",
      "(2) 해설: 곱의 미분법을 쓴다",
      "[해설] 곱의 미분법을 쓴다",
      "【해설】 곱의 미분법을 쓴다",
      "**해설** 곱의 미분법을 쓴다",
      "해설\n곱의 미분법으로 미분하면 된다",
      "모범답안: 6",
      "모범 답안 6",
      "Answer: 6",
      "Solution: x=2",
    ];
    for (const text of samples) expect(isAnswerKey(plain, text), text).toBe(true);
  });

  test("답과 풀이 단원의 제목이 있으면 해설", () => {
    for (const text of ["정답과 해설", "정답 및 해설", "빠른 정답", "정답과 풀이", "해설 및 정답", "답과 풀이"]) {
      expect(isAnswerKey(plain, text), text).toBe(true);
    }
  });

  test("본문 예제의 풀이, 안내 문장, 물음은 해설이 아님", () => {
    const samples = [
      "풀이 곱의 미분법에 따라 미분한다.",
      "풀이: 곱의 미분법에 따라 미분한다.",
      "연습 문제의 풀이는 이 단원 뒤의 해설 자료에 따로 실려 있습니다.",
      "다음 물음에 답하시오.",
      "어떤 학생이 y′ = 4x라고 답했습니다.",
      "해설 자료는 책 뒤에 있습니다.",
    ];
    for (const text of samples) expect(isAnswerKey(plain, text), text).toBe(false);
  });
});

describe("해설 가리기: 문단 바꾸기", () => {
  test("꼬리표가 든 문단만 알림으로 바꾸고 나머지는 그대로", () => {
    const text = "5. 곱의 미분법\n두 함수의 곱\n\n답: 6\n\n다음 물음에 답하시오.";
    expect(hideAnswerParagraphs(text)).toBe(`5. 곱의 미분법\n두 함수의 곱\n\n${NOTICE}\n\n다음 물음에 답하시오.`);
    expect(ANSWER_HIDDEN_NOTICE).toBe(NOTICE);
  });

  test("짧은 제목 문단이 나오면 그 문단과 뒤의 모든 문단을 알림 하나로", () => {
    const text = "연습 문제\n\n## 정답과 해설\n\n1. 6\n\n곱의 미분법으로 미분하면 6이다.";
    expect(hideAnswerParagraphs(text)).toBe(`연습 문제\n\n${NOTICE}`);
    expect(hideAnswerParagraphs("본문\n\n답과 풀이\n\n1. ③")).toBe(`본문\n\n${NOTICE}`);
  });

  test("본문 문장 속의 '정답과 해설'은 그 문단만 가림", () => {
    const text = "자세한 내용은 책 뒤 정답과 해설을 보세요.\n\n다음 문단";
    expect(hideAnswerParagraphs(text)).toBe(`${NOTICE}\n\n다음 문단`);
  });

  test("CRLF여도 문단을 나누고 결과는 LF 두 개로 이음", () => {
    expect(hideAnswerParagraphs("본문\r\n\r\n정답: 6\r\n\r\n끝")).toBe(`본문\n\n${NOTICE}\n\n끝`);
  });
});

describe("해설 가리기: 기록 기준", () => {
  const plain = "수학/교과서.pdf";

  test("기록 기준은 내용의 해설·정답·풀이도 해설로 봄", () => {
    const text = "3. 극한값을 구하시오\n\n풀이: 마지막 값은 42입니다";
    expect(isAnswerKey(plain, text)).toBe(false);
    expect(hideAnswerParagraphs(text)).toBe(text);
    expect(isAnswerKey(plain, text, "records")).toBe(true);
    expect(hideAnswerParagraphs(text, "records")).toBe(`3. 극한값을 구하시오\n\n${NOTICE}`);
  });

  test("화면 기준으로 가리는 것은 기록 기준으로도 가림", () => {
    expect(isAnswerKey(plain, "[답] 6", "records")).toBe(true);
    expect(isAnswerKey(plain, "정답과 해설", "records")).toBe(true);
  });

  test("줄 맨 앞의 학생 풀이 꼬리표는 세지 않음", () => {
    const note = "오답 노트\n- 처음 떠올린 풀이: 각각 미분해서 곱했다\n내 풀이: 번갈아 미분\n나의 풀이 다시 해 봄";
    expect(isAnswerKey(plain, note, "records")).toBe(false);
    expect(hideAnswerParagraphs(note, "records")).toBe(note);
  });

  test("학생 풀이 꼬리표가 있어도 같은 문단의 별도 '풀이:' 줄은 가림", () => {
    const text = "내 풀이: 각각 미분\n풀이: 번갈아 미분해서 더한다";
    expect(isAnswerKey(plain, text, "records")).toBe(true);
  });

  test("줄 맨 앞이 아니거나 다른 말에 붙은 꼬리표는 해설로 셈", () => {
    for (const text of ["안내 풀이: x", "단원 내 풀이: x", "이내 풀이", "문제 처음 풀이: x", "[처음 풀이]", "원래 풀이: x", "교재 내풀이"]) {
      expect(isAnswerKey(plain, text, "records"), text).toBe(true);
    }
  });
});
