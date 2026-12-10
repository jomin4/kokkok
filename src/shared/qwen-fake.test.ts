import { describe, expect, test } from "bun:test";
import { loadConfig } from "./config";
import { createQwen } from "./qwen";
import { createFakeQwen } from "./qwen-fake";
import type { TutorInput } from "./qwen";
import { emptyRecord, type SessionRecord, type TutorHit } from "./types";

const qwen = createFakeQwen();

const textbook: TutorHit = {
  number: 1,
  path: "수학/교과서.pdf",
  where: "7쪽",
  content: "곱의 미분법 …",
  tutorOnly: false,
};
const answerKey: TutorHit = {
  number: 1,
  path: "수학/미분법 프린트 1 해설.pdf",
  where: "1쪽",
  content: "정답: 6",
  tutorOnly: true,
};

function input(
  step: number,
  studentText: string | null,
  over: Partial<Omit<TutorInput, "record">> & { record?: Partial<SessionRecord> } = {},
): TutorInput {
  const { record, ...rest } = over;
  return {
    step,
    topic: "곱의 미분법",
    record: { ...emptyRecord(), ...record },
    recentTurns: [],
    hits: [],
    studentText,
    ...rest,
  };
}

function questionMarks(text: string) {
  return [...text].filter((c) => c === "?" || c === "？").length;
}

describe("가짜 튜터", () => {
  test("1단계 여는 턴: 처음 적은 내용을 concept로 뽑고 넘어가지 않음", async () => {
    const reply = await qwen.tutorReply(input(1, null, { topic: "삼각함수의 덧셈정리" }));
    expect(reply.capture).toEqual({ field: "concept", value: "삼각함수의 덧셈정리" });
    expect(reply.stepDone).toBe(false);
  });

  test("1단계 개념 뽑기: 띄어쓰기만 다른 아는 개념 이름은 그 이름으로", async () => {
    const reply = await qwen.tutorReply(input(1, null, { topic: "곱의미분법이 헷갈려요" }));
    expect(reply.capture).toEqual({ field: "concept", value: "곱의 미분법" });
  });

  test("1단계 학생 답은 priorLevel로 뽑고 넘어가자고 함", async () => {
    const reply = await qwen.tutorReply(input(1, "공식은 봤어요"));
    expect(reply.capture).toEqual({ field: "priorLevel", value: "공식은 봤어요" });
    expect(reply.stepDone).toBe(true);
  });

  test("2단계: 여는 턴은 뽑지 않고 '아는 만큼'을 묻고, 학생 답은 firstThought", async () => {
    const open = await qwen.tutorReply(input(2, null));
    expect(open.capture.value).toBeNull();
    expect(open.question).toContain("아는 만큼");
    const answer = await qwen.tutorReply(input(2, "각각 미분해서 곱해요"));
    expect(answer.capture).toEqual({ field: "firstThought", value: "각각 미분해서 곱해요" });
    expect(answer.stepDone).toBe(true);
  });

  test("3단계 여는 턴: 해설이 아닌 첫 결과를 근거로 들고 say에 경로와 위치", async () => {
    const reply = await qwen.tutorReply(input(3, null, { hits: [textbook] }));
    expect(reply.grounded).toBe(true);
    expect(reply.evidenceIds).toEqual([1]);
    expect(reply.say).toContain("수학/교과서.pdf 7쪽");
  });

  test("3단계 여는 턴: 해설 자료는 건너뛰고, 해설만 있으면 근거 없음", async () => {
    const skip = await qwen.tutorReply(
      input(3, null, { hits: [answerKey, { ...textbook, number: 2 }] }),
    );
    expect(skip.evidenceIds).toEqual([2]);
    expect(skip.grounded).toBe(true);
    expect(skip.say).not.toContain("해설");

    const onlyKey = await qwen.tutorReply(input(3, null, { hits: [answerKey] }));
    expect(onlyKey.grounded).toBe(false);
    expect(onlyKey.evidenceIds).toEqual([]);
    expect(onlyKey.say).not.toContain("해설");
  });

  test("3단계 여는 턴: 결과가 없으면 근거 없음과 '찾지 못했어요'", async () => {
    const reply = await qwen.tutorReply(input(3, null, { hits: [] }));
    expect(reply.grounded).toBe(false);
    expect(reply.evidenceIds).toEqual([]);
    expect(reply.say).toContain("찾지 못했어요");
  });

  test("3단계 학생 답은 revisedThought", async () => {
    const reply = await qwen.tutorReply(input(3, "항이 두 개예요", { hits: [textbook] }));
    expect(reply.capture).toEqual({ field: "revisedThought", value: "항이 두 개예요" });
    expect(reply.stepDone).toBe(true);
  });

  test("4단계: 40자 미만이면 다시 설명, 40자 이상이면 넘어가자고 함", async () => {
    const short = await qwen.tutorReply(input(4, "번갈아 미분해요"));
    expect(short.stepDone).toBe(false);
    expect(short.question).toContain("다시 설명");
    expect(short.capture).toEqual({ field: "explanation", value: "번갈아 미분해요" });

    const long = "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 돼요. 각각 미분해서 곱하면 안 돼요.";
    const ok = await qwen.tutorReply(input(4, long));
    expect(ok.stepDone).toBe(true);
    expect(ok.capture).toEqual({ field: "explanation", value: long });
  });

  test("학생 글은 앞뒤 공백, 줄바꿈, 문장부호까지 그대로 뽑음", async () => {
    const raw = "  처음엔\n각각 곱했어요...!  ";
    const reply = await qwen.tutorReply(input(2, raw));
    expect(reply.capture.value).toBe(raw);
  });

  test("5단계: summary가 비면 summary, 차 있으면 openQuestion", async () => {
    const first = await qwen.tutorReply(input(5, "곱은 번갈아 미분해서 더한다."));
    expect(first.capture).toEqual({ field: "summary", value: "곱은 번갈아 미분해서 더한다." });
    expect(first.stepDone).toBe(false);

    const second = await qwen.tutorReply(
      input(5, "없음", { record: { summary: "곱은 번갈아 미분해서 더한다." } }),
    );
    expect(second.capture).toEqual({ field: "openQuestion", value: "없음" });
    expect(second.stepDone).toBe(true);
  });

  test("모든 조합에서 300자 이하이고 질문의 물음표는 하나", async () => {
    const answers = [null, "몰라요", "가".repeat(400)];
    for (const step of [1, 2, 3, 4, 5]) {
      for (const studentText of answers) {
        for (const hits of [[], [textbook], [answerKey]]) {
          for (const summary of [null, "정리"]) {
            const reply = await qwen.tutorReply(input(step, studentText, { hits, record: { summary } }));
            expect([...(reply.say + reply.question)].length).toBeLessThanOrEqual(300);
            expect(questionMarks(reply.question)).toBe(1);
            expect(questionMarks(reply.say)).toBe(0);
          }
        }
      }
    }
  });
});

describe("가짜 OCR과 개념", () => {
  test("ocr: 아는 사진은 미리 써 둔 마크다운, 모르는 사진은 오류", async () => {
    const text = await qwen.ocr({ path: "수학/미분법 프린트 1.png", bytes: new Uint8Array([1]) });
    expect(text.startsWith("# 미분법 프린트 1")).toBe(true);
    expect(text).toContain("곱의 미분법");
    expect(text).toContain("$y = (x^2 + 1)(2x - 3)$");
    await expect(
      qwen.ocr({ path: "수학/모르는 사진.png", bytes: new Uint8Array([1]) }),
    ).rejects.toThrow("가짜 OCR은 이 사진을 읽지 못해요");
  });

  test("tagConcepts: 나온 개념만 정해진 순서로, 없으면 빈 배열", async () => {
    expect(await qwen.tagConcepts("곱의미분법 과 도함수를 배웠다")).toEqual(["도함수", "곱의 미분법"]);
    expect(await qwen.tagConcepts("오늘은 날씨가 맑다")).toEqual([]);
  });

  test("matchConcept: 띄어쓰기만 다른 목차 이름, 이어진 개념은 목차에 있는 이웃", async () => {
    const index = [
      "# 목차",
      "",
      "- [[도 함수]] · 자료만 있음",
      "- [[곱의 미분법]] · 자료만 있음",
      "- [[함수의 극한]] · 자료만 있음",
    ].join("\n");
    expect(await qwen.matchConcept("도함수", index)).toEqual({ name: "도 함수", related: [] });
    expect(await qwen.matchConcept("합과 차의 미분", index)).toEqual({
      name: "합과 차의 미분",
      related: ["도 함수", "곱의 미분법"],
    });
    expect(await qwen.matchConcept("새 개념", index)).toEqual({ name: "새 개념", related: [] });
    expect(await qwen.matchConcept("합과 차의 미분", "# 목차\n")).toEqual({
      name: "합과 차의 미분",
      related: [],
    });
  });

  test("revealsAnswer는 늘 false", async () => {
    expect(
      await qwen.revealsAnswer({
        step: 3,
        topic: "곱의 미분법",
        studentText: "답 알려 주세요",
        reply: { say: "정답은 6이에요.", question: "맞나요?" },
        hits: [],
      }),
    ).toBe(false);
  });
});

describe("createQwen", () => {
  test("fake면 키 없이 만들어지고 model은 fake", () => {
    expect(createQwen(loadConfig({}, "/app")).model).toBe("fake");
  });

  test("real인데 키가 없으면 DASHSCOPE_API_KEY가 든 오류", () => {
    expect(() => createQwen(loadConfig({ QWEN_MODE: "real" }, "/app"))).toThrow("DASHSCOPE_API_KEY");
  });
});
