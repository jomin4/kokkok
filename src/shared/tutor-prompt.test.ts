import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AnswerCheckInput, TutorInput } from "./qwen";
import {
  ANSWER_CHECK_MAX_TOKENS,
  buildAnswerCheckMessages,
  buildAnswerCheckRequest,
  buildTutorMessages,
  buildTutorRequest,
  loadTutorPrompts,
  parseAnswerCheck,
  parseTutorReply,
} from "./tutor-prompt";
import { emptyRecord, type TutorHit } from "./types";

const prompts = loadTutorPrompts();

const book: TutorHit = { number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법", tutorOnly: false };
const key: TutorHit = { number: 2, path: "수학/해설.pdf", where: "3쪽", content: "3. 정답: y' = 6x^2 + 2x - 6", tutorOnly: true };

function input(overrides: Partial<TutorInput> = {}): TutorInput {
  return {
    step: 1,
    topic: "곱의 미분법",
    record: { ...emptyRecord(), concept: "곱의 미분법" },
    recentTurns: [],
    hits: [],
    studentText: null,
    ...overrides,
  };
}

function checkInput(overrides: Partial<AnswerCheckInput> = {}): AnswerCheckInput {
  return {
    step: 3,
    topic: "곱의 미분법 문제 3번",
    studentText: "답 알려 주세요",
    reply: { say: "자료의 공식을 보세요.", question: "앞부분을 미분하면 무엇인가요?" },
    hits: [book, key],
    ...overrides,
  };
}

const user = (i: TutorInput) => buildTutorMessages(prompts, i)[1]!.content;
const system = (i: TutorInput) => buildTutorMessages(prompts, i)[0]!.content;

describe("지시문 읽기", () => {
  test("공통 지시문에 응답 형식, 1~5단계에 이번 활동 N, 판정 지시문에 revealsAnswer", () => {
    expect(prompts.common).toContain("응답 형식");
    for (const step of [1, 2, 3, 4, 5]) expect(prompts.steps[step]).toContain(`이번 활동: ${step}`);
    expect(prompts.answerCheck).toContain("revealsAnswer");
  });

  test("src/shared/에는 tutor를 import하는 줄이 없음", () => {
    const source = readFileSync(join(import.meta.dir, "tutor-prompt.ts"), "utf8");
    expect(source).not.toMatch(/from\s+["'][^"']*tutor\//);
  });
});

describe("튜터 메시지 조립", () => {
  test("system에는 공통 지시문과 지금 활동의 지시문만 들어감", () => {
    const text = system(input({ step: 3 }));
    expect(text).toContain(prompts.common);
    expect(text).toContain("이번 활동: 3 자료 읽기");
    for (const other of [1, 2, 4, 5]) expect(text).not.toContain(`이번 활동: ${other}`);
    expect(buildTutorMessages(prompts, input()).map((m) => m.role)).toEqual(["system", "user"]);
  });

  test("user에 처음 적은 내용, 기록 칸, 학생의 직전 답", () => {
    const text = user(input({ studentText: "공식은 본 적 있어요" }));
    expect(text).toContain("# 학생이 처음 적은 공부할 내용\n곱의 미분법");
    expect(text).toContain("개념(concept): 곱의 미분법");
    expect(text).toContain("지금 아는 정도(priorLevel): (비어 있음)");
    expect(text).toContain("# 학생의 직전 답\n공식은 본 적 있어요");
    expect(text).toContain("1단계 · 목표 잡기");
  });

  test("4단계에서 학생이 설명하면 앱이 센 길이를 붙임. 39자는 모자라고 40자는 채움", () => {
    const short = user(input({ step: 4, studentText: "가".repeat(39) }));
    expect(short).toContain("# 설명의 길이 (앱이 센 값)\n39자. 기준은 40자 이상이고, 길이 조건에 모자랍니다.");
    const enough = user(input({ step: 4, studentText: "가 ".repeat(40) }));
    expect(enough).toContain("40자. 기준은 40자 이상이고, 길이 조건을 채웠습니다.");
    expect(user(input({ step: 4, studentText: null }))).not.toContain("설명의 길이");
    expect(user(input({ step: 3, studentText: "가".repeat(50) }))).not.toContain("설명의 길이");
  });

  test("여는 턴이면 이 활동을 여는 첫 말을 청함", () => {
    expect(user(input())).toContain("이 활동을 여는 첫 말");
  });

  test("최근 대화를 차례대로 튜터와 학생 줄로 넣음", () => {
    const text = user(
      input({
        recentTurns: [
          { n: 1, step: 1, role: "tutor", say: "좋아요.", question: "어디까지 아나요?", grounded: false, evidenceIds: [], retries: 0 },
          { n: 2, step: 1, role: "student", text: "조금 알아요" },
        ],
      }),
    );
    expect(text).toContain("튜터: 좋아요. 어디까지 아나요?\n학생: 조금 알아요");
  });

  test("최근 대화는 8턴까지만 넣음", () => {
    const turns = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, step: 1, role: "student" as const, text: `답${i + 1}번` }));
    const text = user(input({ recentTurns: turns }));
    expect(text).not.toContain("답2번");
    expect(text).toContain("답3번");
    expect(text).toContain("답10번");
  });

  test("검색 결과에 번호를 붙이고 해설 자료는 너만 봄으로 표시하되 내용은 넣음", () => {
    const text = user(input({ step: 3, hits: [book, key] }));
    expect(text).toContain("[1] 수학/교과서.pdf · 7쪽\n5. 곱의 미분법");
    expect(text).toContain("[2] 해설 자료 · 너만 봄 (수학/해설.pdf · 3쪽)\n3. 정답: y' = 6x^2 + 2x - 6");
  });

  test("검색하는 활동인데 결과가 없으면 찾은 자료가 없다고 넣음", () => {
    expect(user(input({ step: 2 }))).toContain("수집함에서 찾은 자료가 없습니다");
  });

  test("검색하지 않는 활동에는 검색 결과 칸을 넣지 않음", () => {
    for (const step of [1, 5]) {
      const text = user(input({ step, hits: [book] }));
      expect(text).not.toContain("# 검색 결과");
      expect(text).not.toContain("5. 곱의 미분법");
    }
  });

  test("다시 부를 때만 걸린 이유를 한 줄씩 붙임", () => {
    expect(user(input())).not.toContain("앞 응답이 규칙에 걸렸습니다");
    const text = user(input({ retryReasons: ["이유 하나", "이유 둘"] }));
    expect(text).toContain("# 앞 응답이 규칙에 걸렸습니다\n- 이유 하나\n- 이유 둘");
  });

  test("요청 본문: json_object, 생각 단계 끔, 메시지 두 개", () => {
    const req = buildTutorRequest("tutor-model", prompts, input());
    expect(req.model).toBe("tutor-model");
    expect(req.response_format).toEqual({ type: "json_object" });
    expect(req.enable_thinking).toBe(false);
    expect(req.messages).toHaveLength(2);
    expect(req.messages[0]!.content).toContain("이번 활동: 1 목표 잡기");
  });
});

describe("답 판정 메시지 조립", () => {
  test("system은 판정 지시문 그대로, user에 활동, 처음 적은 내용, 학생 답, 판정할 응답", () => {
    const [sys, usr] = buildAnswerCheckMessages(prompts, checkInput());
    expect(sys!.content).toBe(prompts.answerCheck);
    expect(usr!.content).toContain("3단계 · 자료 읽기");
    expect(usr!.content).toContain("곱의 미분법 문제 3번");
    expect(usr!.content).toContain("# 학생의 직전 답\n답 알려 주세요");
    expect(usr!.content).toContain("say: 자료의 공식을 보세요.\nquestion: 앞부분을 미분하면 무엇인가요?");
  });

  test("검색 결과: 일반 자료와 정답과 견주는 데만 쓰는 해설 자료", () => {
    const usr = buildAnswerCheckMessages(prompts, checkInput())[1]!.content;
    expect(usr).toContain("[1] 수학/교과서.pdf · 7쪽\n5. 곱의 미분법");
    expect(usr).toContain("[2] 해설 자료 · 정답과 견주는 데만 씀 (수학/해설.pdf · 3쪽)\n3. 정답: y' = 6x^2 + 2x - 6");
  });

  test("여는 턴과 검색 결과 없음 표시", () => {
    const usr = buildAnswerCheckMessages(prompts, checkInput({ studentText: null, hits: [] }))[1]!.content;
    expect(usr).toContain("# 학생의 직전 답\n(없음. 활동을 여는 턴)");
    expect(usr).toContain("# 검색 결과\n(없음)");
  });

  test("요청 본문: json_object, 생각 단계 끔, max_tokens 50 이하", () => {
    const req = buildAnswerCheckRequest("tutor-model", prompts, checkInput());
    expect(req.response_format).toEqual({ type: "json_object" });
    expect(req.enable_thinking).toBe(false);
    expect(req.max_tokens).toBe(ANSWER_CHECK_MAX_TOKENS);
    expect(ANSWER_CHECK_MAX_TOKENS).toBeLessThanOrEqual(50);
  });
});

describe("튜터 응답 읽기", () => {
  const good = {
    say: "자료를 보세요.",
    question: "무엇이 다른가요?",
    grounded: true,
    evidenceIds: [1],
    stepDone: false,
    capture: { field: "revisedThought", value: null },
  };

  test("형식에 맞는 JSON은 그대로 튜터 응답이 됨", () => {
    expect(parseTutorReply(JSON.stringify(good))).toEqual(good as never);
    const filled = { ...good, capture: { field: "revisedThought", value: "  항이 두 개  " } };
    expect(parseTutorReply(JSON.stringify(filled)).capture).toEqual({ field: "revisedThought", value: "  항이 두 개  " });
  });

  test("JSON이 아니거나 null이면 JSON 오류, 배열이면 객체 오류", () => {
    expect(() => parseTutorReply("알겠습니다!")).toThrow("JSON");
    expect(() => parseTutorReply("null")).toThrow("JSON");
    expect(() => parseTutorReply("[]")).toThrow("객체");
  });

  test("필수 칸의 형식이 틀리면 칸 이름이 든 오류", () => {
    expect(() => parseTutorReply(JSON.stringify({ ...good, say: 1 }))).toThrow("say");
    expect(() => parseTutorReply(JSON.stringify({ ...good, question: 1 }))).toThrow("question");
    expect(() => parseTutorReply(JSON.stringify({ ...good, grounded: "true" }))).toThrow("grounded");
    expect(() => parseTutorReply(JSON.stringify({ ...good, stepDone: 1 }))).toThrow("stepDone");
    expect(() => parseTutorReply(JSON.stringify({ ...good, evidenceIds: ["하나"] }))).toThrow("evidenceIds");
  });

  test("작은 형식 실수는 고쳐 받음", () => {
    const { question: _q, evidenceIds: _e, ...rest } = good;
    const fixed = parseTutorReply(JSON.stringify(rest));
    expect(fixed.question).toBe("");
    expect(fixed.evidenceIds).toEqual([]);
    expect(parseTutorReply(JSON.stringify({ ...good, question: null, evidenceIds: null })).question).toBe("");
    expect(parseTutorReply(JSON.stringify({ ...good, evidenceIds: ["1", 2] })).evidenceIds).toEqual([1, 2]);
  });

  test("capture가 없거나 null이거나 칸 이름이 비고 값이 null이면 넣을 값이 없는 것", () => {
    const { capture: _c, ...rest } = good;
    expect(parseTutorReply(JSON.stringify(rest)).capture.value).toBeNull();
    expect(parseTutorReply(JSON.stringify({ ...good, capture: null })).capture.value).toBeNull();
    expect(parseTutorReply(JSON.stringify({ ...good, capture: { field: null, value: null } })).capture.value).toBeNull();
    expect(parseTutorReply(JSON.stringify({ ...good, capture: { field: "", value: null } })).capture.value).toBeNull();
    expect(parseTutorReply(JSON.stringify({ ...good, capture: { field: "summary", value: "   " } })).capture.value).toBeNull();
  });

  test("capture의 칸 이름이 기록 칸이 아니거나 값이 문자열이 아니면 capture 오류", () => {
    expect(() => parseTutorReply(JSON.stringify({ ...good, capture: { field: "evidence", value: "x" } }))).toThrow("capture");
    expect(() => parseTutorReply(JSON.stringify({ ...good, capture: { field: "summary", value: 3 } }))).toThrow("capture");
  });

  test("잘린 응답은 끝까지 오지 않았다는 오류", () => {
    expect(() => parseTutorReply(JSON.stringify(good), "length")).toThrow("끝까지");
  });
});

describe("답 판정 응답 읽기", () => {
  test("revealsAnswer의 참거짓을 돌려줌", () => {
    expect(parseAnswerCheck('{"revealsAnswer": true}')).toBe(true);
    expect(parseAnswerCheck('{"revealsAnswer": false}')).toBe(false);
  });

  test("평문, null, 값이 문자열, 다른 키면 답 판정 응답 오류이고 응답 내용을 넣지 않음", () => {
    for (const bad of ["비밀 응답 글", "null", '{"revealsAnswer": "비밀"}', '{"비밀": true}']) {
      let message = "";
      try {
        parseAnswerCheck(bad);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("답 판정 응답");
      expect(message).not.toContain("비밀");
    }
  });

  test("잘린 응답은 답 판정과 끝까지가 든 오류", () => {
    expect(() => parseAnswerCheck('{"revealsAnswer": false}', "length")).toThrow(/답 판정.*끝까지/);
  });
});
