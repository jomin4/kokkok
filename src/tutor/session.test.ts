import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnswerCheckInput, Qwen, TutorInput } from "../shared/qwen";
import { createFakeQwen } from "../shared/qwen-fake";
import type { Search } from "../shared/search";
import { createFakeSearch, type FakeDoc } from "../shared/search-fake";
import type { TutorReply, TutorTurn } from "../shared/types";
import { ANSWER_LEAK, CHECK_FAILED, checkReply, REPEATED, REVEALS_ANSWER } from "./rules";
import {
  createSession,
  listSessions,
  readSession,
  SAFE_QUESTIONS,
  SAFE_SAY,
  takeTurn,
  TutorError,
  type TutorDeps,
} from "./session";
import { NOT_YET } from "./steps";

const NOW = new Date("2026-11-25T01:12:00Z");
const TOPIC = "곱의 미분법";
const ANSWER = "6x² − 6x + 2";

const BOOK = { path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법\n(fg)' = f'g + fg'" } satisfies FakeDoc;
const KEY = { path: "수학/프린트 해설.pdf", where: "1쪽", content: `곱의 미분법 문제 3\n정답: y′ = ${ANSWER}` } satisfies FakeDoc;

const ANSWERS = {
  prior: "공식은 본 적 있는데 왜 그런지는 몰라요.",
  first: "각각 미분해서 곱하면 돼요.",
  revised: "항이 두 개가 되어야 해요.",
  explanation: "  곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요.\n그래서 항이 두 개가 되고, 나머지 쪽은 그대로 곱해 둬요. ",
  summary: "곱은 번갈아 미분해서 더한다.",
  open: "함수 세 개가 곱해질 때의 미분",
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kokkok-tutor-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Spy {
  qwen: Qwen;
  inputs: TutorInput[];
  checks: AnswerCheckInput[];
}

type ReplyFn = (input: TutorInput, call: number, base: TutorReply) => TutorReply | Promise<TutorReply>;
type JudgeFn = (input: AnswerCheckInput, call: number) => boolean | Promise<boolean>;

// 가짜 Qwen을 감싸 정해 둔 횟수만큼 규칙을 어기게 하거나 판정 결과를 바꿉니다.
function spy(replyFn?: ReplyFn, judgeFn?: JudgeFn): Spy {
  const fake = createFakeQwen();
  const inputs: TutorInput[] = [];
  const checks: AnswerCheckInput[] = [];
  const qwen: Qwen = {
    ...fake,
    async tutorReply(input) {
      inputs.push(structuredClone(input));
      const base = await fake.tutorReply(input);
      return replyFn ? replyFn(input, inputs.length, base) : base;
    },
    async revealsAnswer(input) {
      checks.push(structuredClone(input));
      return judgeFn ? judgeFn(input, checks.length) : false;
    },
  };
  return { qwen, inputs, checks };
}

function deps(qwen: Qwen, docs: FakeDoc[] = [BOOK], search?: Search): TutorDeps & { search: Search } {
  return { workspaceDir: dir, qwen, search: search ?? createFakeSearch(docs), now: () => NOW };
}

function traceText(): string {
  const traceDir = join(dir, "trace");
  if (!existsSync(traceDir)) return "";
  return readdirSync(traceDir)
    .map((f) => readFileSync(join(traceDir, f), "utf8"))
    .join("");
}

function traceEntries(): Array<Record<string, unknown>> {
  return traceText()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

function lastTutor(turns: { role: string }[]): TutorTurn {
  return [...turns].reverse().find((t) => t.role === "tutor") as TutorTurn;
}

function fileOf(id: string): string {
  return readFileSync(join(dir, "sessions", `${id}.json`), "utf8");
}

async function caught(promise: Promise<unknown>): Promise<TutorError> {
  try {
    await promise;
  } catch (error) {
    return error as TutorError;
  }
  throw new Error("오류가 나지 않았습니다");
}

// 1단계부터 원하는 단계까지 정해 둔 답으로 진행합니다.
async function walkTo(d: TutorDeps, step: number) {
  let s = await createSession(d, TOPIC);
  const plan = [ANSWERS.prior, ANSWERS.first, ANSWERS.revised, ANSWERS.explanation];
  for (const text of plan.slice(0, step - 1)) s = await takeTurn(d, s.id, text);
  return s;
}

const bad = (base: TutorReply): TutorReply => ({ ...base, say: "가".repeat(320), question: "왜죠? 어떻게요?", stepDone: false });

describe("세션", () => {
  test("세션을 만들면 첫 턴 하나와 파일이 생김", async () => {
    const s = await createSession(deps(createFakeQwen()), TOPIC);
    expect(s.id).toBe("s_20261125_001");
    expect(s.topic).toBe(TOPIC);
    expect(s.step).toBe(1);
    expect(s.startedAt).toBe("2026-11-25T10:12:00+09:00");
    expect(s.finishedAt).toBeNull();
    expect(s.record.concept).toBe(TOPIC);
    expect(s.turns).toHaveLength(1);
    expect(s.turns[0]).toMatchObject({ n: 1, step: 1, role: "tutor" });
    expect(existsSync(join(dir, "sessions", "s_20261125_001.json"))).toBe(true);
  });

  test("같은 날 두 번째 세션은 순번이 하나 늘어남", async () => {
    const d = deps(createFakeQwen());
    await createSession(d, TOPIC);
    expect((await createSession(d, TOPIC)).id).toBe("s_20261125_002");
  });

  test("답 여섯 개로 다섯 활동을 끝내고 기록이 보낸 글 그대로 채워짐", async () => {
    const d = deps(createFakeQwen());
    let s = await createSession(d, TOPIC);
    const steps: number[] = [];
    for (const text of [ANSWERS.prior, ANSWERS.first, ANSWERS.revised, ANSWERS.explanation, ANSWERS.summary, ANSWERS.open]) {
      s = await takeTurn(d, s.id, text);
      steps.push(s.step);
    }
    expect(steps).toEqual([2, 3, 4, 5, 5, 6]);
    expect(s.finishedAt).toBe("2026-11-25T10:12:00+09:00");
    expect(s.record).toEqual({
      concept: TOPIC,
      priorLevel: ANSWERS.prior,
      firstThought: ANSWERS.first,
      misconception: null,
      evidence: [{ fileId: "", path: BOOK.path, where: BOOK.where }],
      revisedThought: ANSWERS.revised,
      explanation: ANSWERS.explanation,
      explainedAlone: true,
      summary: ANSWERS.summary,
      openQuestion: ANSWERS.open,
    });
    expect(JSON.parse(fileOf(s.id))).toEqual(s);
    // 모든 기록 칸이 채워짐 (misconception은 튜터가 드러난 오개념을 뽑았을 때만)
    for (const [field, value] of Object.entries(s.record)) {
      if (field === "misconception") continue;
      expect([field, value === null || (Array.isArray(value) && value.length === 0)]).toEqual([field, false]);
    }
    const closing = lastTutor(s.turns);
    expect(closing.step).toBe(6);
    expect(checkReply(closing)).toEqual([]);
  });

  test("근거 자료의 fileId는 manifest.json에서 찾음", async () => {
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({ folder: "x", updatedAt: "", files: [{ id: "f_1c20aa", path: BOOK.path, libraryPath: `library/${BOOK.path}` }] }),
    );
    const s = await walkTo(deps(createFakeQwen()), 3);
    expect(s.record.evidence).toEqual([{ fileId: "f_1c20aa", path: BOOK.path, where: BOOK.where }]);
  });

  test("턴 번호는 차례로 붙고 단계가 넘어간 턴에는 새 단계를 여는 말이 옴", async () => {
    const d = deps(createFakeQwen());
    const created = await createSession(d, TOPIC);
    const s = await takeTurn(d, created.id, ANSWERS.prior);
    expect(s.turns.map((t) => [t.n, t.role, t.step])).toEqual([
      [1, "tutor", 1],
      [2, "student", 1],
      [3, "tutor", 2],
    ]);
  });

  test("학생 턴의 text는 보낸 글 그대로", async () => {
    const d = deps(createFakeQwen());
    const created = await createSession(d, TOPIC);
    const text = "  공식은\t본 적 있어요\n";
    const s = await takeTurn(d, created.id, text);
    expect(s.turns[1]).toMatchObject({ role: "student", text });
  });

  test("칠판은 3단계 전에는 비고, 3단계에 근거가 올라가며 여는 턴은 grounded와 [1]", async () => {
    const d = deps(createFakeQwen());
    const s2 = await walkTo(d, 2);
    expect(s2.board).toEqual([]);
    const s3 = await takeTurn(d, s2.id, ANSWERS.first);
    expect(s3.board).toEqual([{ number: 1, path: BOOK.path, where: BOOK.where, content: BOOK.content }]);
    expect(lastTutor(s3.turns)).toMatchObject({ step: 3, grounded: true, evidenceIds: [1] });
  });

  test("해설 자료가 먼저 검색돼도 칠판과 근거에 올라가지 않지만 튜터 입력에는 tutorOnly로 감", async () => {
    const q = spy();
    const s = await walkTo(deps(q.qwen, [KEY, BOOK]), 3);
    expect(s.board.map((b) => b.path)).toEqual([BOOK.path]);
    expect(s.record.evidence.map((e) => e.path)).toEqual([BOOK.path]);
    expect(JSON.stringify(s)).not.toContain("6x²");
    const withKey = q.inputs.find((i) => i.hits.some((h) => h.path === KEY.path))!;
    expect(withKey.hits.find((h) => h.path === KEY.path)!.tutorOnly).toBe(true);
  });

  test("단계를 여는 턴에서는 튜터가 넘어가자고 해도 넘어가지 않음", async () => {
    const q = spy((input, _call, base) =>
      input.step === 2 && input.studentText === null
        ? { ...base, stepDone: true, capture: { field: "firstThought", value: "튜터가 채운 값" } }
        : base,
    );
    const s = await walkTo(deps(q.qwen), 2);
    expect(s.step).toBe(2);
  });

  test("내 설명은 튜터가 다듬어 돌려줘도 학생 글 그대로 저장됨", async () => {
    const q = spy((input, _call, base) =>
      input.step === 4 && input.studentText !== null ? { ...base, capture: { field: "explanation", value: "다듬은 설명" } } : base,
    );
    const d = deps(q.qwen);
    const s4 = await walkTo(d, 4);
    const s5 = await takeTurn(d, s4.id, ANSWERS.explanation);
    expect(s5.record.explanation).toBe(ANSWERS.explanation);
  });

  test("처리 기록에 해설 자료의 내용은 없고 본 자료의 경로와 해설이 아닌 내용은 남음", async () => {
    await walkTo(deps(createFakeQwen(), [KEY, BOOK]), 4);
    const text = traceText();
    expect(text).toContain(KEY.path);
    expect(text).toContain("5. 곱의 미분법");
    expect(text).not.toContain("6x²");
    expect(text).not.toContain("6x2");
  });

  test("검색은 2·3·4단계에서만 기록의 개념 이름으로 함", async () => {
    const search = createFakeSearch([BOOK]);
    const d = deps(createFakeQwen(), [], search);
    const s = await createSession(d, TOPIC);
    expect(search.queries).toEqual([]);
    await takeTurn(d, s.id, ANSWERS.prior);
    expect(search.queries).toEqual([TOPIC]);
  });

  test("4단계에서 짧게 답하면 머물고, 다시 설명해 통과하면 explainedAlone false", async () => {
    const d = deps(createFakeQwen());
    const s4 = await walkTo(d, 4);
    const short = await takeTurn(d, s4.id, "번갈아 미분해요");
    expect(short.step).toBe(4);
    expect(lastTutor(short.turns).step).toBe(4);
    const done = await takeTurn(d, s4.id, ANSWERS.explanation);
    expect(done.step).toBe(5);
    expect(done.record.explainedAlone).toBe(false);
    expect(done.record.explanation).toBe(ANSWERS.explanation);
  });

  test("2단계에서 두 번 모르겠다고 하면 (아직 모름)을 남기고 3단계로 감", async () => {
    const d = deps(createFakeQwen());
    const s2 = await walkTo(d, 2);
    const once = await takeTurn(d, s2.id, "모르겠어요");
    expect(once.step).toBe(2);
    const twice = await takeTurn(d, s2.id, "잘 몰라요");
    expect(twice.step).toBe(3);
    expect(twice.record.firstThought).toBe(NOT_YET);
    const texts = twice.turns.filter((t) => t.role === "student").map((t) => (t as { text: string }).text);
    expect(texts).toContain("모르겠어요");
    expect(texts).toContain("잘 몰라요");
  });

  test("빈 답은 empty 오류이고 세션 파일이 바뀌지 않음", async () => {
    const d = deps(createFakeQwen());
    const s = await createSession(d, TOPIC);
    const before = fileOf(s.id);
    for (const text of ["", "   ", "\n\t"]) {
      const error = await caught(takeTurn(d, s.id, text));
      expect(error).toBeInstanceOf(TutorError);
      expect(error.code).toBe("empty");
      expect(error.message).toBe("내용을 입력해 주세요");
    }
    expect(fileOf(s.id)).toBe(before);
  });

  test("끝난 세션에 답을 보내면 finished 오류이고 파일이 바뀌지 않음", async () => {
    const d = deps(createFakeQwen());
    let s = await walkTo(d, 5);
    s = await takeTurn(d, s.id, ANSWERS.summary);
    s = await takeTurn(d, s.id, ANSWERS.open);
    const before = fileOf(s.id);
    const error = await caught(takeTurn(d, s.id, "하나 더요"));
    expect(error.code).toBe("finished");
    expect(error.message).toBe("이미 끝난 학습이에요");
    expect(fileOf(s.id)).toBe(before);
  });

  test("검색이 실패해도 끝까지 가고 3단계를 여는 턴은 근거 없이 찾지 못했다고 함", async () => {
    const broken: Search = { ...createFakeSearch(), search: async () => Promise.reject(new Error("검색 서버 끊김")) };
    const d = deps(createFakeQwen(), [], broken);
    const s3 = await walkTo(d, 3);
    const opening = lastTutor(s3.turns);
    expect(opening.grounded).toBe(false);
    expect(opening.say).toContain("찾지 못했어요");
    let s = await takeTurn(d, s3.id, ANSWERS.revised);
    expect(s.step).toBe(4);
    s = await takeTurn(d, s.id, ANSWERS.explanation);
    s = await takeTurn(d, s.id, ANSWERS.summary);
    s = await takeTurn(d, s.id, ANSWERS.open);
    expect(s.step).toBe(6);
    expect(s.record.evidence).toEqual([]);
    expect(traceEntries().some((e) => e.action === "search" && e.ok === false)).toBe(true);
  });

  test("없는 세션과 이상한 id는 not_found", async () => {
    const d = deps(createFakeQwen());
    await createSession(d, TOPIC);
    for (const id of ["s_20261125_999", "../manifest", ""]) {
      const error = await caught(takeTurn(d, id, "답"));
      expect(error.code).toBe("not_found");
      expect(error.message).toBe("학습 기록을 찾지 못했어요");
      expect(() => readSession(dir, id)).toThrow("학습 기록을 찾지 못했어요");
    }
  });

  test("빈 topic은 empty 오류이고 sessions 폴더를 만들지 않음", async () => {
    const error = await caught(createSession(deps(createFakeQwen()), "  \n"));
    expect(error.code).toBe("empty");
    expect(error.message).toBe("공부할 내용을 입력해 주세요");
    expect(existsSync(join(dir, "sessions"))).toBe(false);
  });

  test("세션 목록은 최근 것부터 요약으로, 개수 제한 가능, 없으면 빈 배열", async () => {
    expect(listSessions(dir)).toEqual([]);
    const d = deps(createFakeQwen());
    await createSession(d, "함수의 극한");
    await createSession(d, TOPIC);
    expect(listSessions(dir)).toEqual([
      { id: "s_20261125_002", topic: TOPIC, concept: TOPIC, step: 1, startedAt: "2026-11-25T10:12:00+09:00" },
      { id: "s_20261125_001", topic: "함수의 극한", concept: "함수의 극한", step: 1, startedAt: "2026-11-25T10:12:00+09:00" },
    ]);
    expect(listSessions(dir, 1).map((s) => s.id)).toEqual(["s_20261125_002"]);
  });

  test("깨진 세션 파일은 목록에서 건너뛰고, 열면 broken 오류", async () => {
    const d = deps(createFakeQwen());
    await createSession(d, TOPIC);
    writeFileSync(join(dir, "sessions", "s_20261125_002.json"), "{ 깨진");
    expect(listSessions(dir).map((s) => s.id)).toEqual(["s_20261125_001"]);
    let error: TutorError | undefined;
    try {
      readSession(dir, "s_20261125_002");
    } catch (e) {
      error = e as TutorError;
    }
    expect(error?.code).toBe("broken");
    expect(error?.message).toBe("학습 기록 파일이 깨져서 열 수 없어요");
    expect((await caught(takeTurn(d, "s_20261125_002", "답"))).code).toBe("broken");
  });

  test("튜터 호출이 실패하면 오류를 내고 세션 파일은 바뀌지 않음", async () => {
    const q = spy((input, _call, base) => {
      if (input.studentText !== null) throw new Error("튜터 응답이 JSON이 아닙니다");
      return base;
    });
    const d = deps(q.qwen);
    const s = await createSession(d, TOPIC);
    const before = fileOf(s.id);
    await expect(takeTurn(d, s.id, ANSWERS.prior)).rejects.toThrow("JSON");
    expect(fileOf(s.id)).toBe(before);
  });

  test("세션을 거의 동시에 두 번 만들어도 서로 다른 번호를 받고 두 파일이 모두 남음", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const q = spy(async (_input, _call, base) => {
      await gate;
      return base;
    });
    const d = deps(q.qwen);
    const both = Promise.all([createSession(d, TOPIC), createSession(d, "함수의 극한")]);
    await Bun.sleep(10);
    release();
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("1초 안에 끝나지 않음")), 1000));
    const [a, b] = await Promise.race([both, timeout]);
    expect(a.id).not.toBe(b.id);
    expect(readdirSync(join(dir, "sessions")).sort()).toEqual(["s_20261125_001.json", "s_20261125_002.json"]);
  });

  test("세션을 만들다 실패하면 잡아 둔 번호가 풀려 다음 세션이 그 번호를 씀", async () => {
    const failing = spy(() => {
      throw new Error("연결 끊김");
    });
    await expect(createSession(deps(failing.qwen), TOPIC)).rejects.toThrow("연결 끊김");
    expect((await createSession(deps(createFakeQwen()), TOPIC)).id).toBe("s_20261125_001");
  });
});

describe("다시 만들기", () => {
  test("규칙을 지킨 응답은 한 번만 부르고 retryReasons 없이 retries 0", async () => {
    const q = spy();
    const s = await createSession(deps(q.qwen), TOPIC);
    expect(q.inputs).toHaveLength(1);
    expect(q.inputs[0]!.retryReasons).toBeUndefined();
    expect((s.turns[0] as TutorTurn).retries).toBe(0);
  });

  test("걸린 응답은 걸린 이유를 모두 붙여 다시 부르고 다시 만든 응답이 화면으로 감", async () => {
    const q = spy((_input, call, base) => (call === 1 ? bad(base) : base));
    const s = await createSession(deps(q.qwen), TOPIC);
    expect(q.inputs).toHaveLength(2);
    expect(q.inputs[1]!.retryReasons).toEqual([
      "응답이 329자입니다. say와 question을 합쳐 300자 이하로 줄이세요.",
      "question에 물음표가 2개입니다. 물음표는 하나만 쓰세요.",
    ]);
    const turn = s.turns[0] as TutorTurn;
    expect(turn.retries).toBe(1);
    expect(turn.say).toBe("오늘 공부할 내용을 정했어요.");
  });

  test("바로 앞 튜터 턴을 글자 그대로 되풀이한 응답은 다시 만듦", async () => {
    let opening: TutorReply | null = null;
    const q = spy((_input, call, base) => {
      if (call === 1) opening = base;
      return call === 2 ? { ...opening!, stepDone: false, capture: { field: "priorLevel", value: null } } : base;
    });
    const d = deps(q.qwen);
    const s = await createSession(d, TOPIC);
    await takeTurn(d, s.id, "답이 뭐예요?");
    expect(q.inputs[2]!.retryReasons).toEqual([REPEATED]);
  });

  test("두 번 다시 만들어도 걸리면 안전한 문장으로 대신하고 retries 2", async () => {
    const q = spy((_input, _call, base) => bad(base));
    const s = await createSession(deps(q.qwen), TOPIC);
    expect(q.inputs).toHaveLength(3);
    const turn = s.turns[0] as TutorTurn;
    expect(turn.retries).toBe(2);
    expect(turn.say).toBe(SAFE_SAY);
    expect(turn.question).toBe(SAFE_QUESTIONS[1]);
    expect(turn.say).not.toContain("가".repeat(10));
    expect(checkReply(turn)).toEqual([]);
  });

  test("안전한 문장은 단계별로 정해 두었고 모두 규칙 검사를 통과함", () => {
    expect(SAFE_SAY).toBe("조금 다르게 다시 물어볼게요.");
    expect(SAFE_QUESTIONS).toEqual({
      1: "이 내용을 지금 어디까지 알고 있나요?",
      2: "자료를 보기 전에, 지금 생각나는 대로 적어 볼래요?",
      3: "자료와 처음 생각을 견주어 보면 무엇이 다른가요?",
      4: "이 개념이 왜 그렇게 되는지 자기 말로 설명해 볼래요?",
      5: "오늘 알게 된 것이나 아직 헷갈리는 것을 적어 볼래요?",
    });
    for (const step of [1, 2, 3, 4, 5]) expect(checkReply({ say: SAFE_SAY, question: SAFE_QUESTIONS[step]! })).toEqual([]);
  });

  test("안전한 문장으로 대신한 턴은 기록 칸을 채우지 않고 단계를 넘기지 않음", async () => {
    const q = spy((input, _call, base) =>
      input.studentText !== null ? { ...bad(base), capture: { field: "priorLevel", value: input.studentText } } : base,
    );
    const d = deps(q.qwen);
    const created = await createSession(d, TOPIC);
    const s = await takeTurn(d, created.id, ANSWERS.prior);
    expect(s.step).toBe(1);
    expect(s.record.priorLevel).toBeNull();
    expect(lastTutor(s.turns)).toMatchObject({ say: SAFE_SAY, retries: 2 });
  });

  test("해설의 정답이 들어간 응답은 다시 만들고, 화면과 처리 기록 어디에도 정답이 없음", async () => {
    const q = spy((input, call, base) =>
      input.step === 2 && input.studentText === null && !input.retryReasons ? { ...base, say: `답은 y′ = ${ANSWER}예요.` } : base,
    );
    const d = deps(q.qwen, [KEY, BOOK]);
    const s = await walkTo(d, 2);
    const opening = lastTutor(s.turns);
    expect(opening.retries).toBe(1);
    expect(JSON.stringify(s)).not.toContain("6x²");
    expect(traceText()).not.toContain("6x²");
    const ruleCheck = traceEntries().find((e) => e.action === "rule-check");
    expect(ruleCheck).toMatchObject({ scope: "tutor", ok: false, output: { reasons: [ANSWER_LEAK] } });
  });

  test("근거 번호가 틀린 응답(3단계에 머무는 턴)은 다시 만들지 않고 grounded만 고침", async () => {
    const q = spy((input, _call, base) =>
      input.step === 3 && input.studentText !== null
        ? { ...base, grounded: true, evidenceIds: [9], stepDone: false, question: "어디가 다른가요?" }
        : base,
    );
    const d = deps(q.qwen);
    const s3 = await walkTo(d, 3);
    const s = await takeTurn(d, s3.id, "잘 보니 항이 두 개네요");
    const turn = lastTutor(s.turns);
    expect(turn.grounded).toBe(false);
    expect(turn.retries).toBe(0);
  });

  test("3단계를 여는 턴을 안전한 문장으로 대신해도 찾은 자료 하나를 칠판에 올림", async () => {
    const q = spy((input, _call, base) => (input.step === 3 && input.studentText === null ? bad(base) : base));
    const s = await walkTo(deps(q.qwen, [KEY, BOOK]), 3);
    const opening = lastTutor(s.turns);
    expect(opening.say).toBe(`${BOOK.path} ${BOOK.where}을 칠판에 펼쳐 두었어요.`);
    expect(opening.grounded).toBe(true);
    expect(opening.retries).toBe(2);
    expect(s.board.map((b) => b.path)).toEqual([BOOK.path]);
    expect(s.record.evidence).toHaveLength(1);
  });

  test("3단계를 여는 턴이 없는 번호를 근거로 대면 evidenceIds가 든 이유로 다시 만듦", async () => {
    const q = spy((input, call, base) =>
      input.step === 3 && input.studentText === null && !input.retryReasons ? { ...base, evidenceIds: [9] } : base,
    );
    const s = await walkTo(deps(q.qwen), 3);
    const retried = q.inputs.find((i) => i.retryReasons);
    expect(retried!.retryReasons!.some((r) => r.includes("evidenceIds"))).toBe(true);
    expect(lastTutor(s.turns)).toMatchObject({ grounded: true, evidenceIds: [1], retries: 1 });
  });

  test("3단계를 여는 턴이 해설 자료만 근거로 대도 다시 만듦", async () => {
    const q = spy((input, _call, base) =>
      input.step === 3 && input.studentText === null && !input.retryReasons ? { ...base, grounded: true, evidenceIds: [1] } : base,
    );
    const s = await walkTo(deps(q.qwen, [KEY, BOOK]), 3);
    expect(lastTutor(s.turns).retries).toBe(1);
    expect(s.board.map((b) => b.path)).toEqual([BOOK.path]);
  });

  test("단계를 넘기는 응답은 길어도 다시 만들지 않고 넘어감", async () => {
    const q = spy((input, _call, base) =>
      input.step === 4 && input.studentText !== null ? { ...base, say: "가".repeat(400) } : base,
    );
    const d = deps(q.qwen);
    const s4 = await walkTo(d, 4);
    const before = q.inputs.length;
    const s = await takeTurn(d, s4.id, ANSWERS.explanation);
    expect(q.inputs.length - before).toBe(2);
    expect(s.step).toBe(5);
    expect(s.record.explainedAlone).toBe(true);
  });

  test("첫 턴을 안전한 문장으로 대신해도 개념은 처음 적은 내용으로 채워 다음 답으로 넘어감", async () => {
    const q = spy((input, _call, base) => (input.studentText === null && input.step === 1 ? bad(base) : base));
    const d = deps(q.qwen);
    const topic = "곱으로 된 함수의 미분이 헷갈려요";
    const s = await createSession(d, topic);
    expect(s.record.concept).toBe(topic);
    const next = await takeTurn(d, s.id, ANSWERS.prior);
    expect(next.step).toBe(2);
  });

  test("기록 칸에 넣을 값에 해설의 정답이 있으면 다시 만들고 기록에는 학생 글이 들어감", async () => {
    const q = spy((input, _call, base) =>
      input.step === 3 && input.studentText !== null && !input.retryReasons
        ? { ...base, capture: { field: "revisedThought", value: `y′ = ${ANSWER}` } }
        : base,
    );
    const d = deps(q.qwen, [KEY, BOOK]);
    const s3 = await walkTo(d, 3);
    const s = await takeTurn(d, s3.id, ANSWERS.revised);
    expect(s.record.revisedThought).toBe(ANSWERS.revised);
    expect(s.step).toBe(4);
    expect(traceText()).not.toContain("6x²");
  });

  test("학생이 스스로 쓴 정답을 기록 칸에 옮기는 것은 막지 않음", async () => {
    const q = spy();
    const d = deps(q.qwen, [KEY, BOOK]);
    const s2 = await walkTo(d, 2);
    const before = q.inputs.length;
    const own = `전개해서 미분하면 ${ANSWER}가 답이에요`;
    const s = await takeTurn(d, s2.id, own);
    expect(q.inputs.length - before).toBe(2);
    expect(s.record.firstThought).toBe(own);
    expect(s.step).toBe(3);
  });
});

describe("답 판정", () => {
  test("코드 검사를 통과한 응답은 한 번 판정하고 입력은 정해 둔 모양", async () => {
    const q = spy();
    await createSession(deps(q.qwen), TOPIC);
    expect(q.checks).toHaveLength(1);
    expect(q.checks[0]).toEqual({
      step: 1,
      topic: TOPIC,
      studentText: null,
      reply: { say: "오늘 공부할 내용을 정했어요.", question: "이 개념을 지금 어디까지 알고 있나요?" },
      hits: [],
    });
  });

  test("판정이 답을 줬다고 하면 이유를 붙여 다시 만들고 다시 만든 응답도 판정함", async () => {
    const q = spy(undefined, (_input, call) => call === 1);
    const s = await createSession(deps(q.qwen), TOPIC);
    expect(q.inputs[1]!.retryReasons).toEqual([REVEALS_ANSWER]);
    expect(REVEALS_ANSWER).toContain("최종 답이나 전체 풀이");
    expect(q.checks).toHaveLength(2);
    expect((s.turns[0] as TutorTurn).retries).toBe(1);
  });

  test("세 번 모두 답을 줬다고 판정되면 안전한 문장, 안전한 문장은 판정하지 않음", async () => {
    const q = spy(undefined, () => true);
    const d = deps(q.qwen);
    const created = await createSession(d, TOPIC);
    expect(q.checks).toHaveLength(3);
    expect(created.turns[0]).toMatchObject({ say: SAFE_SAY, retries: 2 });
    expect(created.step).toBe(1);
  });

  test("코드 검사에 걸린 응답은 판정을 부르지 않음", async () => {
    const q = spy((_input, call, base) => (call === 1 ? bad(base) : base));
    await createSession(deps(q.qwen), TOPIC);
    expect(q.inputs).toHaveLength(2);
    expect(q.checks).toHaveLength(1);
  });

  test("단계를 넘기는 응답은 판정하지 않고 새 단계를 여는 응답만 판정함", async () => {
    const q = spy();
    const d = deps(q.qwen);
    const s = await createSession(d, TOPIC);
    const before = q.checks.length;
    await takeTurn(d, s.id, ANSWERS.prior);
    expect(q.checks.length - before).toBe(1);
    expect(q.checks.at(-1)!.studentText).toBeNull();
    expect(q.checks.at(-1)!.step).toBe(2);
  });

  test("판정이 실패하면 판정하지 못했다는 이유로 다시 만들고, 세 번 실패하면 안전한 문장", async () => {
    const once = spy(undefined, (_input, call) => {
      if (call === 1) throw new Error("답 판정 응답이 JSON이 아닙니다");
      return false;
    });
    await createSession(deps(once.qwen), TOPIC);
    expect(once.inputs[1]!.retryReasons).toEqual([CHECK_FAILED]);
    expect(CHECK_FAILED).toContain("판정하지 못");
    expect(traceEntries().some((e) => e.action === "answer-check" && e.ok === false)).toBe(true);

    rmSync(join(dir, "sessions"), { recursive: true, force: true });
    const always = spy(undefined, () => {
      throw new Error("연결 끊김");
    });
    const s = await createSession(deps(always.qwen), TOPIC);
    expect(s.turns[0]).toMatchObject({ say: SAFE_SAY, retries: 2 });
  });

  test("판정에는 해설 자료의 내용이 그대로 들어감", async () => {
    const q = spy();
    await walkTo(deps(q.qwen, [KEY, BOOK]), 2);
    const withKey = q.checks.find((c) => c.hits.some((h) => h.tutorOnly))!;
    expect(withKey.hits.find((h) => h.tutorOnly)!.content).toBe(KEY.content);
  });

  test("판정마다 answer-check 기록을 남기되 해설 내용은 남기지 않고, 걸린 이유는 rule-check에도 남음", async () => {
    const q = spy(undefined, (_input, call) => call === 2);
    const d = deps(q.qwen, [KEY, BOOK]);
    await walkTo(d, 2);
    const checks = traceEntries().filter((e) => e.action === "answer-check");
    expect(checks.length).toBeGreaterThanOrEqual(2);
    for (const c of checks) {
      expect(c.scope).toBe("tutor");
      expect(c.target).toBe("s_20261125_001");
      expect(typeof (c.output as { revealsAnswer: boolean }).revealsAnswer).toBe("boolean");
    }
    expect(JSON.stringify(checks)).not.toContain("6x²");
    expect(traceEntries().some((e) => e.action === "rule-check" && JSON.stringify(e.output).includes(REVEALS_ANSWER))).toBe(true);
  });

  test("판정에 걸린 응답의 말은 tutor-reply 기록에 없고 통과한 응답의 말은 있음", async () => {
    const q = spy(
      (_input, call, base) => (call === 1 ? { ...base, say: "말로 풀어 쓴 비밀 답이에요." } : base),
      (_input, call) => call === 1,
    );
    await createSession(deps(q.qwen), TOPIC);
    const text = traceText();
    expect(text).not.toContain("말로 풀어 쓴 비밀 답");
    expect(text).toContain("오늘 공부할 내용을 정했어요.");
    expect(traceEntries().filter((e) => e.action === "tutor-reply")).toHaveLength(2);
  });
});
