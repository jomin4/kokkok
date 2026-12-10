import { describe, expect, test } from "bun:test";
import type { SearchHit, Turn, TutorHit, TutorReply } from "../shared/types";
import {
  ANSWER_LEAK,
  checkOpeningEvidence,
  checkRepeat,
  checkReply,
  findAnswerLeak,
  fixGrounded,
  markTutorOnly,
  normalizeMath,
} from "./rules";

function reply(overrides: Partial<TutorReply> = {}): TutorReply {
  return {
    say: "자료를 같이 볼게요.",
    question: "공식의 오른쪽에는 항이 몇 개 있나요?",
    grounded: false,
    evidenceIds: [],
    stepDone: false,
    capture: { field: "revisedThought", value: null },
    ...overrides,
  };
}

const book: TutorHit = { number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법\n정답: y' = 9x", tutorOnly: false };
const key: TutorHit = {
  number: 2,
  path: "수학/프린트 해설.pdf",
  where: "1쪽",
  content: "3. 정답: y′ = 6x² − 6x + 2\n풀이: 앞을 미분하고 뒤를 곱한다",
  tutorOnly: true,
};
const shortKey: TutorHit = { number: 3, path: "수학/해설.pdf", where: "2쪽", content: "정답: f′(1) = 6", tutorOnly: true };

describe("수식 정규화", () => {
  test("공백, 줄바꿈, ^, 위첨자, 빼기 기호를 맞춤", () => {
    expect(normalizeMath("6x^2 - 6x + 2")).toBe("6x2-6x+2");
    expect(normalizeMath("6x² − 6x\n+ 2")).toBe("6x2-6x+2");
    expect(normalizeMath("6x2 – 6x + 2")).toBe("6x2-6x+2");
    expect(normalizeMath("f′(1)")).toBe("f'(1)");
  });
});

describe("정답 문자열 찾기 (규칙 1의 ①)", () => {
  test("해설의 정답이 들어 있지 않은 응답은 통과", () => {
    expect(findAnswerLeak(reply(), [book, key])).toBeNull();
  });

  test("정답 줄의 식을 x^2, x², x2 어느 쪽으로 써도 잡음", () => {
    for (const written of ["y' = 6x^2 - 6x + 2", "y′ = 6x² − 6x + 2", "y'=6x2-6x+2"]) {
      expect(findAnswerLeak(reply({ say: `정리하면 ${written}이에요.` }), [key])).toBe(ANSWER_LEAK);
    }
    expect(ANSWER_LEAK).toBe(
      "응답에 해설 자료의 정답이 그대로 들어 있습니다. 정답을 말하지 말고 학생이 다음 한 단계를 스스로 하도록 물어보세요.",
    );
  });

  test("등호의 오른쪽만 말해도 잡고 question에 든 정답도 잡음", () => {
    expect(findAnswerLeak(reply({ say: "6x²-6x+2가 나와요." }), [key])).toBe(ANSWER_LEAK);
    expect(findAnswerLeak(reply({ question: "6x^2-6x+2가 맞나요?" }), [key])).toBe(ANSWER_LEAK);
  });

  test("오른쪽이 세 글자보다 짧으면 식 전체가 나올 때만 잡음", () => {
    expect(findAnswerLeak(reply({ say: "6단원의 내용이에요." }), [shortKey])).toBeNull();
    expect(findAnswerLeak(reply({ say: "f′(1) = 6이에요." }), [shortKey])).toBe(ANSWER_LEAK);
  });

  test("미분 기호를 ′ 대신 '로 써도 잡음", () => {
    expect(findAnswerLeak(reply({ say: "f'(1)=6이에요." }), [shortKey])).toBe(ANSWER_LEAK);
  });

  test("해설 자료가 아닌 검색 결과의 정답 줄은 보지 않음", () => {
    expect(findAnswerLeak(reply({ say: "y' = 9x예요." }), [book])).toBeNull();
  });

  test("풀이 줄은 보지 않음", () => {
    expect(findAnswerLeak(reply({ say: "앞을 미분하고 뒤를 곱한다" }), [key])).toBeNull();
  });

  test("걸린 이유 문장에는 정답이 들어가지 않음", () => {
    const reason = findAnswerLeak(reply({ say: "6x²-6x+2" }), [key])!;
    expect(normalizeMath(reason)).not.toContain("6x2-6x+2");
  });

  test("기록 칸에 넣을 값의 정답도 잡되, 학생이 쓴 글에서 온 값이면 보지 않음", () => {
    const captured = reply({ capture: { field: "firstThought", value: "6x²-6x+2" } });
    expect(findAnswerLeak(captured, [key], "그냥 답 알려 주세요")).toBe(ANSWER_LEAK);
    expect(findAnswerLeak(captured, [key], "계산하니 6x²-6x+2가 답이에요")).toBeNull();
  });
});

describe("길이와 질문 수 (규칙 2·3)", () => {
  test("규칙을 지킨 응답은 걸린 이유가 없음", () => {
    expect(checkReply(reply())).toEqual([]);
  });

  test("합쳐 300자면 통과, 301자면 걸림", () => {
    const question = "무엇인가요?";
    expect(checkReply(reply({ say: "가".repeat(300 - question.length), question }))).toEqual([]);
    expect(checkReply(reply({ say: "가".repeat(301 - question.length), question }))).toEqual([
      "응답이 301자입니다. say와 question을 합쳐 300자 이하로 줄이세요.",
    ]);
  });

  test("question이 비었거나 공백뿐이면 걸림", () => {
    expect(checkReply(reply({ question: "" }))).toContain("question이 비어 있습니다. 질문 하나로 턴을 끝내세요.");
    expect(checkReply(reply({ question: "  \n" }))).toContain("question이 비어 있습니다. 질문 하나로 턴을 끝내세요.");
  });

  test("물음표가 없거나 둘이면 걸림. 전각 물음표도 셈", () => {
    expect(checkReply(reply({ question: "적어 보세요." }))).toEqual(["question에 물음표가 0개입니다. 물음표는 하나만 쓰세요."]);
    expect(checkReply(reply({ question: "왜죠? 어떻게요?" }))).toEqual(["question에 물음표가 2개입니다. 물음표는 하나만 쓰세요."]);
    expect(checkReply(reply({ question: "왜죠？ 어떻게요?" }))).toEqual(["question에 물음표가 2개입니다. 물음표는 하나만 쓰세요."]);
  });

  test("여러 규칙에 걸리면 이유를 모두 돌려줌", () => {
    expect(checkReply({ say: "가".repeat(400), question: "" })).toEqual([
      "응답이 400자입니다. say와 question을 합쳐 300자 이하로 줄이세요.",
      "question이 비어 있습니다. 질문 하나로 턴을 끝내세요.",
    ]);
  });
});

describe("say의 물음표 (규칙 3)", () => {
  const SAY_MARK = "say에 물음표가 있습니다. 질문은 question에만 쓰고 say는 물음표 없이 끝내세요.";

  test("say에 물음표가 있으면 걸림. 전각 물음표도 셈", () => {
    expect(checkReply(reply({ say: "틀려도 괜찮으니 한 줄만 적어 볼까요?" }))).toEqual([SAY_MARK]);
    expect(checkReply(reply({ say: "이유를 찾아볼까요？" }))).toEqual([SAY_MARK]);
  });

  test("question의 물음표와 함께 걸리면 이유를 모두 돌려줌", () => {
    expect(checkReply(reply({ say: "왜일까요?", question: "적어 보세요." }))).toEqual([
      "question에 물음표가 0개입니다. 물음표는 하나만 쓰세요.",
      SAY_MARK,
    ]);
  });
});

describe("같은 말 되풀이", () => {
  const REPEAT = "바로 앞 튜터 턴과 같은 말입니다. 학생의 직전 답을 받아 다른 말로, 다음 한 단계를 물어보세요.";
  const tutorTurn = (say: string, question: string): Turn => ({ n: 1, step: 3, role: "tutor", say, question, grounded: true, evidenceIds: [1], retries: 0 });
  const studentTurn = (text: string): Turn => ({ n: 2, step: 3, role: "student", text });

  test("바로 앞 튜터 턴과 say와 question이 같으면 걸림 (빈칸 차이는 무시)", () => {
    const turns = [tutorTurn("자료를 같이 볼게요.", "공식의 오른쪽에는 항이 몇 개 있나요?"), studentTurn("답이 뭐예요?")];
    expect(checkRepeat(reply(), turns)).toBe(REPEAT);
    expect(checkRepeat(reply({ say: " 자료를  같이 볼게요. " }), turns)).toBe(REPEAT);
  });

  test("말이 다르거나 앞 튜터 턴이 없으면 통과", () => {
    expect(checkRepeat(reply(), [])).toBeNull();
    expect(checkRepeat(reply(), [tutorTurn("자료를 같이 볼게요.", "어디가 다른가요?")])).toBeNull();
  });

  test("더 앞의 튜터 턴은 보지 않음", () => {
    const turns = [tutorTurn("자료를 같이 볼게요.", "공식의 오른쪽에는 항이 몇 개 있나요?"), studentTurn("두 개"), tutorTurn("좋아요.", "어디가 다른가요?")];
    expect(checkRepeat(reply(), turns)).toBeNull();
  });
});

describe("근거 번호 고치기 (규칙 5)", () => {
  test("근거 번호가 모두 검색 결과에 있으면 그대로", () => {
    const r = reply({ grounded: true, evidenceIds: [1, 2] });
    expect(fixGrounded(r, [book, key]).grounded).toBe(true);
  });

  test("근거 번호가 비었거나, 없는 번호가 있거나, 검색 결과가 없으면 false", () => {
    expect(fixGrounded(reply({ grounded: true, evidenceIds: [] }), [book]).grounded).toBe(false);
    expect(fixGrounded(reply({ grounded: true, evidenceIds: [1, 9] }), [book]).grounded).toBe(false);
    expect(fixGrounded(reply({ grounded: true, evidenceIds: [1] }), []).grounded).toBe(false);
  });

  test("grounded 말고는 바꾸지 않고 받은 객체도 건드리지 않음", () => {
    const r = reply({ grounded: true, evidenceIds: [9] });
    const fixed = fixGrounded(r, [book]);
    expect(fixed).toEqual({ ...r, grounded: false });
    expect(r.grounded).toBe(true);
    const notGrounded = reply({ grounded: false, evidenceIds: [9] });
    expect(fixGrounded(notGrounded, [book])).toEqual(notGrounded);
  });
});

describe("자료에 없다고 말한 응답 (규칙 5)", () => {
  test("튜터가 자료에 없다고 말하면 근거 번호가 맞아도 grounded를 false로 고침", () => {
    for (const say of [
      "수집함 자료에는 sin x가 없어요. 칠판의 공식으로 돌아와 볼게요.",
      "자료에는 그 문제가 나오지 않아요.",
      "수집함에서는 그 내용을 찾지 못했어요.",
      "자료엔 세 함수의 곱이 없습니다.",
      "원운동은 지금 칠판에 있는 자료 범위 밖의 내용이라 여기서는 다루지 않아요.",
      "로켓 이야기는 교과서 자료에 없으니 지금은 건너뛰어요.",
    ]) {
      expect(fixGrounded(reply({ say, grounded: true, evidenceIds: [1] }), [book]).grounded).toBe(false);
    }
  });

  test("자료를 가리키기만 하거나 다른 것이 없다는 말은 그대로", () => {
    for (const say of ["자료를 보면 항이 하나뿐인 경우는 없어요.", "교과서 7쪽 자료에서 공식을 찾아보세요.", "틀린 곳은 없어요."]) {
      expect(fixGrounded(reply({ say, grounded: true, evidenceIds: [1] }), [book]).grounded).toBe(true);
    }
  });
});

describe("3단계를 여는 턴의 근거", () => {
  test("쓸 수 있는 자료가 있는데 해설이 아닌 근거를 대지 않으면 evidenceIds가 든 이유", () => {
    expect(checkOpeningEvidence(reply({ grounded: true, evidenceIds: [1] }), [book, key])).toBeNull();
    expect(checkOpeningEvidence(reply({ grounded: false, evidenceIds: [] }), [book])).toContain("evidenceIds");
    expect(checkOpeningEvidence(reply({ grounded: false, evidenceIds: [9] }), [book])).toContain("evidenceIds");
    expect(checkOpeningEvidence(reply({ grounded: true, evidenceIds: [2] }), [book, key])).toContain("evidenceIds");
  });

  test("쓸 수 있는 자료가 없으면 근거를 요구하지 않음", () => {
    expect(checkOpeningEvidence(reply(), [])).toBeNull();
    expect(checkOpeningEvidence(reply(), [key])).toBeNull();
  });
});

describe("해설 자료 표시 (규칙 6)", () => {
  const hit = (path: string, content: string, number = 1): SearchHit => ({ number, path, where: "1쪽", content });

  test("파일 이름에 해설, 정답, 풀이가 있으면 해설 자료", () => {
    for (const path of ["수학/프린트 해설.pdf", "수학/정답지.pdf", "수학/기출 풀이.png.md"]) {
      expect(markTutorOnly([hit(path, "본문")])[0]!.tutorOnly).toBe(true);
    }
  });

  test("내용에 정답: 꼬리표가 있으면 해설, 본문 예제의 풀이만으로는 해설이 아님", () => {
    expect(markTutorOnly([hit("수학/프린트.pdf", "3. 정답: 6")])[0]!.tutorOnly).toBe(true);
    expect(markTutorOnly([hit("수학/교과서.pdf", "예제 1\n풀이: 앞을 미분한다")])[0]!.tutorOnly).toBe(false);
  });

  test("그 밖의 자료는 해설이 아님", () => {
    expect(markTutorOnly([hit("수학/교과서.pdf", "5. 곱의 미분법")])[0]!.tutorOnly).toBe(false);
  });

  test("검색 결과마다 표시를 붙이고 순서와 내용은 그대로", () => {
    const hits = [hit("수학/교과서.pdf", "본문", 1), hit("수학/해설.pdf", "정답: 6", 2)];
    expect(markTutorOnly(hits)).toEqual([
      { ...hits[0]!, tutorOnly: false },
      { ...hits[1]!, tutorOnly: true },
    ]);
  });
});
