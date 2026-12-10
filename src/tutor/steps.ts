import { isLongEnough } from "../shared/explanation";
import type { ManifestFile, RecordField, Session, StudentTurn, TutorHit, TutorReply } from "../shared/types";

// 상태 흐름(spec 5.2). 튜터 응답 하나를 세션에 반영하는 순수 함수입니다. 파일도 LLM도 모릅니다.
// 튜터(LLM)는 capture와 stepDone으로 제안만 하고, 칸을 채울지와 단계를 넘길지는 여기서 정합니다(튜터 규칙 4).

// 2단계에서 두 번 연달아 시도하지 않았을 때 처음 생각에 적는 값. 괄호는 학생이 쓴 글이 아니라는 표시입니다.
export const NOT_YET = "(아직 모름)";

// 단계마다 튜터가 채울 수 있는 기록 칸
export const STEP_FIELDS: Record<number, readonly RecordField[]> = {
  1: ["concept", "priorLevel"],
  2: ["firstThought", "misconception"],
  3: ["revisedThought"],
  4: ["explanation"],
  5: ["summary", "openQuestion"],
};

export const FINISHED_STEP = 6;

export type FileRef = Pick<ManifestFile, "id" | "path" | "libraryPath">;

export interface ApplyContext {
  // 학생의 직전 답. null이면 단계를 여는 턴. 학생이 답한 턴이면 세션의 turns에 그 학생 턴이 이미 들어 있어야 합니다.
  studentText: string | null;
  // 이 응답을 만들 때 튜터에게 준 검색 결과
  hits: TutorHit[];
  // manifest.json의 자료 목록. 근거 자료의 fileId를 찾는 데 씁니다.
  files?: FileRef[];
  // 5단계를 통과할 때 finishedAt에 적을 한국 시간
  now: string;
}

function filled(value: string | null): value is string {
  return value !== null && value.trim() !== "";
}

// ── 2단계: 시도가 아닌 말 (pitfalls 3장, #15) ──
// 문장마다 보고, 모든 문장이 "모른다", "답을 달라", "힌트를 달라"뿐이면 시도가 아닙니다.
// 모른다면서 생각을 적었으면("모르겠는데 각각 미분하는 것 같아요") 시도입니다.

const ADVERBS = "(?:잘|전혀|진짜|정말|아직|하나도|도저히|그냥|좀)*";
const NON_ATTEMPT_SENTENCES: RegExp[] = [
  /^(?:음+|어+|흠+|글쎄요?|글쎄)+$/,
  new RegExp(
    `^(?:어떻게(?:해야|풀어야|하는지|할지)?(?:할지|하는지)?|뭘해야할지|무슨말인지)?${ADVERBS}(?:모르겠(?:어요|어|네요|습니다|다|는데요?)?|몰라(?:요)?|모름)$`,
  ),
  new RegExp(`^(?:감|생각|기억)이${ADVERBS}(?:안|않)(?:와|나|잡혀|떠올라)(?:요)?$`),
  new RegExp(
    `^${ADVERBS}(?:제발|빨리|일단|그럼)?(?:힌트|정답|답|풀이)(?:이랑|하고|과|와|랑|이나|및)?(?:풀이|정답|답|해설)?(?:을|를)?(?:좀|만|전부|다|모두|하나만|하나|더)*(?:알려|보여|가르쳐)?(?:주세요|줘요|줘|주실래요|줄래요|주시겠어요)$`,
  ),
];
// 문제를 그대로 옮겨 답을 묻는 문장("…을 미분하면 뭐예요")도 시도가 아닙니다. 짐작이 섞이면 시도입니다.
const ASKS_ANSWER = /(?:뭐예요|뭐에요|뭔가요|뭐야|뭐죠|무엇인가요|무엇이에요|얼마예요|얼마에요|몇이에요|어떻게돼요|어떻게되나요)$/;
const GUESS = /같|인듯|아닌가|맞나|맞아|일까|이고|라서|니까/;

function isNonAttemptSentence(sentence: string): boolean {
  const flat = sentence.replace(/[\sㅠㅜㅋㅎ~^,·]/gu, "");
  if (flat === "") return true;
  if (NON_ATTEMPT_SENTENCES.some((pattern) => pattern.test(flat))) return true;
  return ASKS_ANSWER.test(flat) && !GUESS.test(flat);
}

export function isNonAttempt(text: string): boolean {
  return text.split(/[.!?。？！…\n]+/).every(isNonAttemptSentence);
}

// 2단계 끝에서부터 연달아 시도하지 않은 학생 턴의 수. 사이에 시도가 있으면 거기서 멈춥니다.
function nonAttemptStreak(session: Session): number {
  let count = 0;
  for (let i = session.turns.length - 1; i >= 0; i -= 1) {
    const turn = session.turns[i]!;
    if (turn.role !== "student" || turn.step !== 2) continue;
    if (!isNonAttempt(turn.text)) break;
    count += 1;
  }
  return count;
}

// ── 3단계: 두 번째 생각에서 넘기기 ──
// 진짜 튜터는 학생이 고친 생각을 말해도 받지 않고 계산, 정리, "왜 그런지"를 더 시키며 3단계에 머물렀습니다(2026-12-10 실제 회차).
// 그래서 3단계에서 학생이 두 번째로 생각을 말하면 튜터가 받지 않아도 그 말을 고친 생각으로 적고 넘깁니다.
// 질문과 시도가 아닌 말("모르겠어요", "답 알려 주세요")은 생각으로 세지 않습니다.

const QUESTION_MARK_END = /[?？]\s*$/;
// 물음표 없이 끝난 질문("…미분은 어떻게 해요")
const ASKS_HOW = /(?:어떻게|왜|뭘|무엇을|뭐|어디를|언제)(?:해요|하나요|하죠|해|하면돼요|하면되나요|풀어요|풀어야해요|돼요|되나요|인가요|일까요|예요|에요)$/;

export function isQuestion(text: string): boolean {
  if (QUESTION_MARK_END.test(text)) return true;
  const sentences = text.split(/[.!?。？！…\n]+/).map((t) => t.replace(/[\s~^,·ㅠㅜㅋㅎ]/gu, "")).filter((t) => t !== "");
  const last = sentences[sentences.length - 1] ?? "";
  return ASKS_ANSWER.test(last) || ASKS_HOW.test(last);
}

// 학생이 자기 생각을 말한 것인지. 마지막 문장이 질문이면 생각으로 보지 않습니다.
function isStatement(text: string): boolean {
  return !isNonAttempt(text) && !isQuestion(text);
}

// 3단계에서 넘기기로 정하는 생각의 수
export const STEP3_STATEMENTS = 2;

function studentTurnsAt(session: Session, step: number): StudentTurn[] {
  return session.turns.filter((t): t is StudentTurn => t.role === "student" && t.step === step);
}

// 3단계를 여는 튜터 턴이 근거를 대지 못했으면 수집함에서 자료를 찾지 못한 세션입니다.
function foundNoMaterial(session: Session): boolean {
  const opening = session.turns.find((t) => t.role === "tutor" && t.step === 3);
  return opening !== undefined && opening.role === "tutor" && !opening.grounded;
}

// 단계별로 넘어가는 조건(docs/modules/tutor.md의 canAdvance 표)
export function canAdvance(session: Session): boolean {
  const r = session.record;
  switch (session.step) {
    case 1:
      return filled(r.concept) && filled(r.priorLevel);
    case 2:
      return filled(r.firstThought);
    case 3:
      return filled(r.revisedThought) && (r.evidence.length > 0 || foundNoMaterial(session));
    case 4:
      return filled(r.explanation) && isLongEnough(r.explanation);
    case 5:
      return filled(r.summary) && filled(r.openQuestion);
    default:
      return false;
  }
}

function fileIdOf(files: FileRef[], path: string): FileRef | undefined {
  return files.find((f) => f.libraryPath === `library/${path}` || f.path === path);
}

// 3단계: evidenceIds가 가리키는 검색 결과를 근거 자료와 칠판에 올립니다. 해설 자료는 올리지 않습니다(튜터 규칙 6).
function addEvidence(session: Session, reply: TutorReply, ctx: ApplyContext): void {
  for (const id of reply.evidenceIds) {
    const hit = ctx.hits.find((h) => h.number === id);
    if (!hit || hit.tutorOnly) continue;
    if (!session.board.some((b) => b.path === hit.path && b.where === hit.where)) {
      session.board.push({ number: hit.number, path: hit.path, where: hit.where, content: hit.content });
    }
    if (!session.record.evidence.some((e) => e.path === hit.path && e.where === hit.where)) {
      const file = fileIdOf(ctx.files ?? [], hit.path);
      session.record.evidence.push({ fileId: file?.id ?? "", path: hit.path, where: hit.where });
    }
  }
}

// 튜터 응답 하나를 반영한 새 세션을 돌려줍니다. 받은 세션은 바꾸지 않습니다.
export function applyReply(session: Session, reply: TutorReply, ctx: ApplyContext): Session {
  const next = structuredClone(session);
  const step = next.step;
  if (step >= FINISHED_STEP) return next;

  const opening = ctx.studentText === null;
  const streak = step === 2 && !opening && isNonAttempt(ctx.studentText!) ? nonAttemptStreak(next) : 0;

  // 기록 칸: 지금 단계의 칸일 때만 넣습니다.
  const { field, value } = reply.capture;
  let take = filled(value) && STEP_FIELDS[step]!.includes(field);
  // 5단계: 여는 턴의 값은 튜터가 지어낸 것이라 받지 않고, 이미 채운 칸은 덮지 않습니다(#98).
  if (step === 5 && (opening || filled(next.record[field]))) take = false;
  // 2단계: 시도가 아닌 말은 처음 생각으로 받지 않습니다(#15).
  if (streak > 0) take = false;
  // 4단계의 설명은 아래에서 학생 글을 그대로 넣습니다.
  if (step === 4 && !opening) take = false;
  if (take) next.record[field] = value;

  // 4단계: 튜터가 capture를 비우거나 다듬어 보내도 학생이 쓴 글을 그대로 저장합니다(#53).
  if (step === 4 && !opening) next.record.explanation = ctx.studentText;

  // 2단계: 연달아 두 번 시도하지 않으면 모른다는 사실을 적고 넘깁니다. 이미 적힌 처음 생각은 덮지 않습니다.
  const giveUp = streak >= 2;
  if (giveUp && !filled(next.record.firstThought)) next.record.firstThought = NOT_YET;

  if (step === 3) addEvidence(next, reply, ctx);

  // 3단계: 두 번째 생각이면 튜터가 받지 않아도 학생 글을 그대로 고친 생각으로 적고 넘깁니다. 받아 둔 생각은 덮지 않습니다.
  const settled =
    step === 3 &&
    !opening &&
    isStatement(ctx.studentText!) &&
    studentTurnsAt(next, 3).filter((t) => isStatement(t.text)).length >= STEP3_STATEMENTS;
  if (settled && !filled(next.record.revisedThought)) next.record.revisedThought = ctx.studentText;

  // 단계를 여는 턴의 stepDone은 듣지 않습니다. 한 요청에서 단계는 한 번만 오릅니다.
  if (opening) return next;
  if (streak === 1) return next;
  // 5단계는 두 칸이 차면, 3단계는 두 번째 생각이면 stepDone과 관계없이 넘어갑니다(#98).
  const wants = reply.stepDone || step === 5 || giveUp || settled;
  if (!wants || !canAdvance(next)) return next;

  if (step === 4) next.record.explainedAlone = studentTurnsAt(next, 4).length === 1;
  next.step = step + 1;
  if (next.step === FINISHED_STEP) next.finishedAt = ctx.now;
  return next;
}
