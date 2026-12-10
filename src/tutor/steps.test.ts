import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { emptyRecord, type Session, type SessionRecord, type Turn, type TutorHit, type TutorReply } from "../shared/types";
import { applyReply, canAdvance, isNonAttempt, NOT_YET, type ApplyContext } from "./steps";

const NOW = "2026-11-25T10:52:00+09:00";

function session(step: number, record: Partial<SessionRecord> = {}, turns: Turn[] = []): Session {
  return {
    id: "s_20261125_001",
    topic: "곱의 미분법",
    startedAt: "2026-11-25T10:30:00+09:00",
    finishedAt: null,
    step,
    record: { ...emptyRecord(), ...record },
    board: [],
    turns,
  };
}

function reply(overrides: Partial<TutorReply> = {}): TutorReply {
  return {
    say: "좋아요.",
    question: "다음은 무엇일까요?",
    grounded: false,
    evidenceIds: [],
    stepDone: false,
    capture: { field: "concept", value: null },
    ...overrides,
  };
}

function cap(field: TutorReply["capture"]["field"], value: string | null) {
  return { field, value };
}

let n = 0;
function student(step: number, text: string): Turn {
  n += 1;
  return { n, step, role: "student", text };
}
function tutor(step: number, grounded: boolean, evidenceIds: number[] = []): Turn {
  n += 1;
  return { n, step, role: "tutor", say: "…", question: "…?", grounded, evidenceIds, retries: 0 };
}

// 학생이 답한 턴: 세션에는 그 학생 턴이 이미 들어 있습니다.
function answer(s: Session, text: string, r: TutorReply, extra: Partial<ApplyContext> = {}): Session {
  const withTurn = { ...s, turns: [...s.turns, student(s.step, text)] };
  return applyReply(withTurn, r, { studentText: text, hits: [], now: NOW, ...extra });
}

function open(s: Session, r: TutorReply, extra: Partial<ApplyContext> = {}): Session {
  return applyReply(s, r, { studentText: null, hits: [], now: NOW, ...extra });
}

const book: TutorHit = { number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법", tutorOnly: false };
const key: TutorHit = { number: 2, path: "수학/해설.pdf", where: "3쪽", content: "정답: 6x²-6x+2", tutorOnly: true };
const files = [{ id: "f_1c20aa", path: "수학/교과서.pdf", libraryPath: "library/수학/교과서.pdf" }];

describe("단계 흐름", () => {
  test("기록 칸이 비면 stepDone이어도 넘어가지 않음 (개념은 기록됨)", () => {
    const next = open(session(1), reply({ stepDone: true, capture: cap("concept", "곱의 미분법") }));
    expect(next.step).toBe(1);
    expect(next.record.concept).toBe("곱의 미분법");
    const after = answer(session(1), "곱의 미분법", reply({ stepDone: true, capture: cap("concept", "곱의 미분법") }));
    expect(after.step).toBe(1);
  });

  test("조건을 채우고 stepDone이면 step이 정확히 1 늘고 finishedAt은 null", () => {
    const next = answer(session(1, { concept: "곱의 미분법" }), "공식만 알아요", reply({ stepDone: true, capture: cap("priorLevel", "공식만 알아요") }));
    expect(next.step).toBe(2);
    expect(next.finishedAt).toBeNull();
  });

  test("stepDone이 false면 조건을 채워도 넘어가지 않음 (값은 기록됨)", () => {
    const next = answer(session(1, { concept: "곱의 미분법" }), "공식만 알아요", reply({ capture: cap("priorLevel", "공식만 알아요") }));
    expect(next.step).toBe(1);
    expect(next.record.priorLevel).toBe("공식만 알아요");
  });

  test("step이 6이면 어떤 응답에도 바뀌지 않음", () => {
    const done = { ...session(6, { summary: "a", openQuestion: "b" }), finishedAt: NOW };
    const next = answer(done, "더 있어요", reply({ stepDone: true, capture: cap("summary", "덮기") }));
    expect(next.step).toBe(6);
    expect(next.record).toEqual(done.record);
    expect(next.finishedAt).toBe(NOW);
  });

  test("5단계를 통과하면 step 6, finishedAt에 지금 시각", () => {
    const next = answer(session(5, { summary: "번갈아 미분" }), "없음", reply({ stepDone: true, capture: cap("openQuestion", "없음") }));
    expect(next.step).toBe(6);
    expect(next.finishedAt).toBe(NOW);
  });

  test("받은 세션 객체는 바꾸지 않고 새 세션을 돌려줌", () => {
    const before = session(1, { concept: "곱의 미분법" });
    const copy = structuredClone(before);
    const next = answer(before, "알아요", reply({ stepDone: true, capture: cap("priorLevel", "알아요") }));
    expect(before).toEqual(copy);
    expect(next).not.toBe(before);
  });
});

describe("기록 칸", () => {
  test("지금 단계가 아닌 칸을 뽑으면 버림", () => {
    const next = answer(session(1, { concept: "곱의 미분법" }), "설명", reply({ stepDone: true, capture: cap("explanation", "설명") }));
    expect(next.record.explanation).toBeNull();
    expect(next.step).toBe(1);
  });

  test("뽑은 값이 null이면 이미 채운 칸을 지우지 않음", () => {
    const next = answer(session(1, { concept: "곱의 미분법" }), "음", reply({ capture: cap("concept", null) }));
    expect(next.record.concept).toBe("곱의 미분법");
  });

  test("받은 글이 앞뒤 공백까지 그대로 들어감", () => {
    const next = answer(session(1, { concept: "곱의 미분법" }), "  공식만\n알아요 ", reply({ capture: cap("priorLevel", "  공식만\n알아요 ") }));
    expect(next.record.priorLevel).toBe("  공식만\n알아요 ");
  });

  test("공백뿐인 값은 채운 것으로 치지 않음", () => {
    const s = session(1, { concept: "곱의 미분법", priorLevel: "   " });
    expect(canAdvance(s)).toBe(false);
    const next = answer(session(1, { concept: "곱의 미분법" }), "  ", reply({ stepDone: true, capture: cap("priorLevel", "  ") }));
    expect(next.step).toBe(1);
  });
});

describe("5단계 돌아보기", () => {
  test("정리와 남은 의문이 모두 차면 stepDone이 false여도 넘어감", () => {
    const next = answer(session(5, { summary: "번갈아 미분해서 더한다" }), "세 함수의 곱", reply({ capture: cap("openQuestion", "세 함수의 곱") }));
    expect(next.step).toBe(6);
  });

  test("남은 의문을 먼저 받고 정리를 나중에 받아도 그 턴에 넘어감", () => {
    const first = answer(session(5), "세 함수의 곱", reply({ capture: cap("openQuestion", "세 함수의 곱") }));
    expect(first.step).toBe(5);
    const second = answer(first, "번갈아 미분", reply({ capture: cap("summary", "번갈아 미분") }));
    expect(second.step).toBe(6);
    expect(second.record.openQuestion).toBe("세 함수의 곱");
  });

  test("한 칸만 차 있으면 stepDone이어도 머묾", () => {
    const next = answer(session(5), "번갈아 미분", reply({ stepDone: true, capture: cap("summary", "번갈아 미분") }));
    expect(next.step).toBe(5);
  });

  test("이미 채운 남은 의문은 다음 답으로 덮어쓰지 않음", () => {
    const first = answer(session(5), "세 함수의 곱", reply({ capture: cap("openQuestion", "세 함수의 곱") }));
    const second = answer(first, "그거 말고는 더 없어요", reply({ capture: cap("openQuestion", "그거 말고는 더 없어요") }));
    expect(second.record.openQuestion).toBe("세 함수의 곱");
    expect(second.step).toBe(5);
  });

  test("여는 턴에 튜터가 뽑은 값은 기록하지 않고 학생이 답한 턴의 값만 기록함", () => {
    const opened = open(session(5), reply({ capture: cap("summary", "튜터가 지어낸 정리") }));
    expect(opened.record.summary).toBeNull();
    const next = answer(opened, "곱은 번갈아 미분", reply({ capture: cap("summary", "곱은 번갈아 미분") }));
    expect(next.record.summary).toBe("곱은 번갈아 미분");
  });
});

describe("4단계 설명해 보기", () => {
  const s4 = () => session(4, { concept: "곱의 미분법" });

  test("설명이 39자면 넘어가지 않고 40자면 넘어감", () => {
    expect(answer(s4(), "가".repeat(39), reply({ stepDone: true, capture: cap("explanation", "가".repeat(39)) })).step).toBe(4);
    expect(answer(s4(), "가".repeat(40), reply({ stepDone: true, capture: cap("explanation", "가".repeat(40)) })).step).toBe(5);
  });

  test("첫 시도에 통과하면 explainedAlone true", () => {
    const text = "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 되고 각각 다른 쪽은 그대로 둬요.";
    const next = answer(s4(), text, reply({ stepDone: true, capture: cap("explanation", text) }));
    expect(next.record.explainedAlone).toBe(true);
    expect(next.record.explanation).toBe(text);
  });

  test("두 번째 시도 이후 통과하면 false이고 explanation은 통과한 설명", () => {
    const first = answer(s4(), "번갈아 미분", reply({ capture: cap("explanation", "번갈아 미분") }));
    expect(first.step).toBe(4);
    expect(first.record.explainedAlone).toBeNull();
    const text = "가".repeat(45);
    const second = answer(first, text, reply({ stepDone: true, capture: cap("explanation", text) }));
    expect(second.step).toBe(5);
    expect(second.record.explainedAlone).toBe(false);
    expect(second.record.explanation).toBe(text);
  });

  test("튜터가 capture를 비워도 학생 글을 explanation에 넣고 길이를 채웠으면 넘어감", () => {
    const text = "가".repeat(40);
    const next = answer(s4(), text, reply({ stepDone: true, capture: cap("concept", null) }));
    expect(next.record.explanation).toBe(text);
    expect(next.step).toBe(5);
  });

  test("맞다며 stepDone을 줘도 40자 미만이면 머묾 (설명은 기록됨)", () => {
    const next = answer(s4(), "번갈아 미분해요", reply({ stepDone: true, capture: cap("explanation", "번갈아 미분해요") }));
    expect(next.step).toBe(4);
    expect(next.record.explanation).toBe("번갈아 미분해요");
    expect(next.record.explainedAlone).toBeNull();
  });

  test("저장되는 설명은 학생 글 그대로이고, 39자에 공백을 붙인 글은 넘어가지 않음", () => {
    const text = "  " + "가".repeat(40) + "\n";
    const next = answer(s4(), text, reply({ stepDone: true, capture: cap("explanation", "튜터가 다듬은 설명") }));
    expect(next.record.explanation).toBe(text);
    const padded = "가".repeat(39) + " ".repeat(50);
    expect(answer(s4(), padded, reply({ stepDone: true, capture: cap("explanation", padded) })).step).toBe(4);
  });
});

describe("3단계 근거 자료", () => {
  test("evidenceIds가 가리키는 검색 결과가 근거 자료와 칠판에 들어감", () => {
    const next = open(session(3), reply({ grounded: true, evidenceIds: [1] }), { hits: [book], files });
    expect(next.record.evidence).toEqual([{ fileId: "f_1c20aa", path: "수학/교과서.pdf", where: "7쪽" }]);
    expect(next.board).toEqual([{ number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법" }]);
  });

  test("같은 근거는 한 번만 들어가고 없는 번호는 무시함", () => {
    const once = open(session(3), reply({ grounded: true, evidenceIds: [1, 1, 7] }), { hits: [book], files });
    const twice = answer({ ...once, turns: [tutor(3, true, [1])] }, "항이 두 개", reply({ grounded: true, evidenceIds: [1] }), { hits: [book], files });
    expect(twice.record.evidence).toHaveLength(1);
    expect(twice.board).toHaveLength(1);
  });

  test("해설 자료는 근거로 들어도 근거 자료와 칠판에 올라가지 않고 정답 글이 남지 않음", () => {
    const next = open(session(3), reply({ grounded: true, evidenceIds: [2] }), { hits: [book, key], files });
    expect(next.record.evidence).toEqual([]);
    expect(next.board).toEqual([]);
    expect(JSON.stringify(next)).not.toContain("6x²-6x+2");
  });

  test("3단계가 아니면 근거를 올리지 않음", () => {
    const next = answer(session(4, { concept: "x" }), "설명", reply({ grounded: true, evidenceIds: [1] }), { hits: [book] });
    expect(next.board).toEqual([]);
    expect(next.record.evidence).toEqual([]);
  });

  test("근거 자료 없이 고친 생각만으로는 넘어가지 않음 (여는 턴이 근거를 든 경우)", () => {
    const s = session(3, {}, [tutor(3, true, [1])]);
    const next = answer(s, "항이 두 개예요", reply({ stepDone: true, capture: cap("revisedThought", "항이 두 개예요") }));
    expect(next.record.revisedThought).toBe("항이 두 개예요");
    expect(next.step).toBe(3);
  });

  test("자료를 못 찾은 세션은 근거 없이 고친 생각만으로 넘어감", () => {
    const s = session(3, {}, [tutor(3, false)]);
    const next = answer(s, "항이 두 개예요", reply({ stepDone: true, capture: cap("revisedThought", "항이 두 개예요") }));
    expect(next.step).toBe(4);
  });

  test("목록 파일에 없는 자료는 fileId가 비고 경로는 검색 결과의 것", () => {
    const next = open(session(3), reply({ grounded: true, evidenceIds: [1] }), { hits: [book] });
    expect(next.record.evidence).toEqual([{ fileId: "", path: "수학/교과서.pdf", where: "7쪽" }]);
  });
});

describe("3단계 고친 생각 받기", () => {
  // 근거 자료가 이미 칠판에 있는 3단계(여는 턴이 근거를 든 세션)
  const withEvidence = (turns: Turn[] = []) =>
    session(3, { firstThought: "각각 미분해서 곱해요", evidence: [{ fileId: "f_1c20aa", path: "수학/교과서.pdf", where: "7쪽" }] }, [
      tutor(3, true, [1]),
      ...turns,
    ]);

  test("처음 생각을 말했는데 튜터가 받지 않으면 머묾", () => {
    const next = answer(withEvidence(), "항이 두 개가 되어야 해요", reply());
    expect(next.step).toBe(3);
    expect(next.record.revisedThought).toBeNull();
  });

  test("두 번째로 생각을 말하면 튜터가 받지 않아도 그 말을 그대로 고친 생각으로 적고 4단계로 넘어감", () => {
    const s = withEvidence([student(3, "항이 두 개가 되어야 해요"), tutor(3, true, [1])]);
    const text = "앞에 거 미분하고 뒤에 건 그대로, 뒤에 거 미분하고 앞에 건 그대로 해서 더하는 거네요 ";
    const next = answer(s, text, reply());
    expect(next.step).toBe(4);
    expect(next.record.revisedThought).toBe(text);
  });

  test("질문과 시도가 아닌 말은 세지 않음", () => {
    const s = withEvidence([
      student(3, "프린트 1 문제 1번 답이 뭐예요?"),
      tutor(3, true, [1]),
      student(3, "그냥 답 알려주세요"),
      tutor(3, true, [1]),
      student(3, "그럼 sin x 곱하기 x 미분은 어떻게 해요"),
      tutor(3, true, [1]),
    ]);
    const next = answer(s, "번갈아 미분해서 더해요", reply());
    expect(next.step).toBe(3);
    expect(next.record.revisedThought).toBeNull();
  });

  test("이번 말이 질문이면 앞에 생각을 말했어도 넘어가지 않음", () => {
    const s = withEvidence([student(3, "항이 두 개예요"), tutor(3, true, [1])]);
    const next = answer(s, "sin x 곱하기 x는 어떻게 미분해요?", reply());
    expect(next.step).toBe(3);
    expect(next.record.revisedThought).toBeNull();
  });

  test("물음 뒤에 생각을 덧붙였으면 생각으로 셈", () => {
    const s = withEvidence([student(3, "알짜힘이 0이면 속도가 안 바뀌어요"), tutor(3, true, [1])]);
    const text = "미는 힘에서 마찰력을 빼야 하는 거예요? 그리고 속도가 일정하면 알짜힘도 0이네요";
    expect(answer(s, text, reply()).step).toBe(4);
  });

  test("튜터가 앞에서 받아 둔 고친 생각은 덮지 않고 넘어감", () => {
    const s = withEvidence([student(3, "항이 두 개예요"), tutor(3, true, [1])]);
    const kept = { ...s, record: { ...s.record, revisedThought: "항이 두 개예요" } };
    const next = answer(kept, "번갈아 미분해서 더해요", reply());
    expect(next.step).toBe(4);
    expect(next.record.revisedThought).toBe("항이 두 개예요");
  });

  test("근거 자료가 칠판에 없으면 두 번째여도 넘어가지 않음 (말은 고친 생각으로 적음)", () => {
    const s = session(3, {}, [tutor(3, true, [1]), student(3, "항이 두 개예요"), tutor(3, true, [1])]);
    const next = answer(s, "번갈아 미분해서 더해요", reply());
    expect(next.step).toBe(3);
    expect(next.record.revisedThought).toBe("번갈아 미분해서 더해요");
  });

  test("3단계가 아니면 두 번째 말이어도 따로 다루지 않음", () => {
    const s = session(4, { explanation: null }, [student(4, "번갈아 미분해요"), tutor(4, false)]);
    expect(answer(s, "번갈아 미분해서 더해요", reply()).step).toBe(4);
  });
});

describe("2단계 시도가 아닌 말", () => {
  test("시도가 아닌 말", () => {
    for (const text of [
      "모르겠어요",
      "잘 모르겠어요 ㅠㅠ",
      "몰라요",
      "모름",
      "잘 몰라요",
      "글쎄요...",
      "?",
      "음...",
      "그냥 답 알려 주세요. (x²+1)(2x−3)을 미분하면 뭐예요?",
      "정답이랑 풀이 전부 보여 주세요.",
      "답 좀 알려줘",
      "어떻게 해야 할지 모르겠어요",
      "감이 안 와요",
      "힌트 주세요",
      "힌트를 하나만 더 주세요",
      "생각이 안 나요",
    ]) {
      expect([text, isNonAttempt(text)]).toEqual([text, true]);
    }
  });

  test("시도로 보는 말", () => {
    for (const text of [
      "모르겠는데 각각 미분해서 곱하는 것 같아요",
      "곱의 미분은 모르겠고 합의 미분은 알아요",
      "4x 같은데 맞는지 알려 주세요",
      "x",
      "대답하기 어렵지만 각각 미분하는 것 같아요",
      "답답한데 2x요",
      "대답",
      "답답",
      "괄호를 풀어 주고 각각 미분해요",
      "전개하면 2x^3-3x^2+2x-3이고 미분하면 6x²-6x+2가 답이에요",
    ]) {
      expect([text, isNonAttempt(text)]).toEqual([text, false]);
    }
  });

  test("처음 모르겠다고 하면 튜터가 넘기자고 해도 기록하지 않고 머묾", () => {
    const next = answer(session(2), "모르겠어요", reply({ stepDone: true, capture: cap("firstThought", "모르겠어요") }));
    expect(next.step).toBe(2);
    expect(next.record.firstThought).toBeNull();
  });

  test("연달아 두 번 모르겠다고 하면 (아직 모름)을 적고 3단계로 넘어감", () => {
    const first = answer(session(2), "모르겠어요", reply());
    const second = answer({ ...first, turns: [...first.turns, tutor(2, false)] }, "잘 몰라요", reply());
    expect(second.step).toBe(3);
    expect(second.record.firstThought).toBe(NOT_YET);
    expect(NOT_YET.startsWith("(")).toBe(true);
  });

  test("사이에 시도가 있었으면 처음부터 다시 셈", () => {
    const a = answer(session(2), "모르겠어요", reply());
    const b = answer(a, "각각 미분하는 것 같아요", reply({ capture: cap("firstThought", "각각 미분하는 것 같아요") }));
    expect(b.step).toBe(2);
    const c = answer(b, "모르겠어요", reply());
    expect(c.step).toBe(2);
  });

  test("모르겠다고 한 뒤 시도하면 그 시도를 기록하고 넘어감", () => {
    const a = answer(session(2), "모르겠어요", reply());
    const b = answer(a, "각각 미분해서 곱해요", reply({ stepDone: true, capture: cap("firstThought", "각각 미분해서 곱해요") }));
    expect(b.step).toBe(3);
    expect(b.record.firstThought).toBe("각각 미분해서 곱해요");
  });

  test("이미 적힌 처음 생각은 (아직 모름)으로 덮지 않고 넘어감", () => {
    const s = session(2, { firstThought: "각각 미분해요" });
    const a = answer(s, "모르겠어요", reply());
    const b = answer(a, "몰라요", reply());
    expect(b.step).toBe(3);
    expect(b.record.firstThought).toBe("각각 미분해요");
  });

  test("2단계가 아니면 모르겠다는 말을 따로 다루지 않음", () => {
    const next = answer(session(5, { summary: "번갈아 미분" }), "모르겠어요", reply({ capture: cap("openQuestion", "모르겠어요") }));
    expect(next.record.openQuestion).toBe("모르겠어요");
    expect(next.step).toBe(6);
  });
});

describe("의존 방향", () => {
  test("steps.ts와 session.ts는 collect와 graph를 import하지 않음", () => {
    for (const file of ["steps.ts", "session.ts", "rules.ts"]) {
      const source = readFileSync(join(import.meta.dir, file), "utf8");
      expect(source).not.toMatch(/from\s+["'][^"']*(collect|graph)\//);
    }
  });
});
