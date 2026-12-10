import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Qwen, TutorInput } from "../shared/qwen";
import { DEFAULT_TOP_K, type Search } from "../shared/search";
import { createTrace, koreaDate, koreaIso, traced, type Trace } from "../shared/trace";
import { RECENT_TURNS, SEARCH_STEPS } from "../shared/tutor-prompt";
import { emptyRecord, type Session, type Turn, type TutorHit, type TutorReply, type TutorTurn } from "../shared/types";
import {
  checkOpeningEvidence,
  checkRepeat,
  checkReply,
  findAnswerLeak,
  fixGrounded,
  CHECK_FAILED,
  HIDE_TEXT_REASONS,
  markTutorOnly,
  REVEALS_ANSWER,
} from "./rules";
import { applyReply, FINISHED_STEP, STEP_FIELDS, type FileRef } from "./steps";

// 세션 만들기, 턴 처리, 세션 파일 읽고 쓰기(docs/modules/tutor.md "턴 하나의 흐름").
// 결과는 workspace/sessions/<id>.json 하나입니다. 모으기는 부르지 않고 workspace/manifest.json만 직접 읽습니다.

export interface TutorDeps {
  workspaceDir: string;
  qwen: Qwen;
  search: Search;
  // 없으면 workspace/trace/에 씁니다.
  trace?: Trace;
  now?: () => Date;
}

export type TutorErrorCode = "empty" | "finished" | "not_found" | "broken";

// 서버가 code로 상태 코드를 고르고 message를 그대로 학생에게 보입니다.
// empty 400, not_found 404, finished 409, broken 500
export class TutorError extends Error {
  constructor(
    readonly code: TutorErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "TutorError";
  }
}

export const MESSAGES = {
  emptyTopic: "공부할 내용을 입력해 주세요",
  emptyText: "내용을 입력해 주세요",
  finished: "이미 끝난 학습이에요",
  notFound: "학습 기록을 찾지 못했어요",
  broken: "학습 기록 파일이 깨져서 열 수 없어요",
} as const;

// 규칙 검사에 세 번 걸리면 대신 내보내는 문장(spec 5.4). 기록 칸을 채우지 않고 단계를 넘기지 않습니다.
export const SAFE_SAY = "조금 다르게 다시 물어볼게요.";
export const SAFE_QUESTIONS: Record<number, string> = {
  1: "이 내용을 지금 어디까지 알고 있나요?",
  2: "자료를 보기 전에, 지금 생각나는 대로 적어 볼래요?",
  3: "자료와 처음 생각을 견주어 보면 무엇이 다른가요?",
  4: "이 개념이 왜 그렇게 되는지 자기 말로 설명해 볼래요?",
  5: "오늘 알게 된 것이나 아직 헷갈리는 것을 적어 볼래요?",
};

// 5단계를 통과해 6이 되면 튜터를 부르지 않고 이 문장으로 끝냅니다.
export const CLOSING_SAY = "다섯 활동을 모두 마쳤어요. 오늘 쓴 기록을 지식 그래프에 남겨 둘게요.";
export const CLOSING_QUESTION = "다음에는 무엇을 공부해 볼까요?";

// 다시 만들기는 두 번까지. 세 번째도 걸리면 안전한 문장입니다.
const MAX_RETRIES = 2;

const ID_PATTERN = /^s_\d{8}_\d{3}$/;

export function sessionsDir(workspaceDir: string): string {
  return join(workspaceDir, "sessions");
}

export function sessionPath(workspaceDir: string, id: string): string {
  return join(sessionsDir(workspaceDir), `${id}.json`);
}

export function isSessionId(id: string): boolean {
  return ID_PATTERN.test(id);
}

// ── 파일 읽고 쓰기 ──

function looksLikeSession(value: unknown): value is Session {
  if (value === null || typeof value !== "object") return false;
  const s = value as Partial<Session>;
  return (
    typeof s.id === "string" &&
    typeof s.step === "number" &&
    typeof s.topic === "string" &&
    s.record !== null &&
    typeof s.record === "object" &&
    Array.isArray(s.turns) &&
    Array.isArray(s.board)
  );
}

export function readSession(workspaceDir: string, id: string): Session {
  // 이상한 id("../manifest")로 작업 폴더의 다른 파일을 읽지 않게 모양부터 봅니다.
  if (!isSessionId(id)) throw new TutorError("not_found", MESSAGES.notFound);
  const path = sessionPath(workspaceDir, id);
  if (!existsSync(path)) throw new TutorError("not_found", MESSAGES.notFound);
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new TutorError("broken", MESSAGES.broken);
  }
  if (!looksLikeSession(value)) throw new TutorError("broken", MESSAGES.broken);
  return value;
}

export interface SessionSummary {
  id: string;
  topic: string;
  concept: string | null;
  step: number;
  startedAt: string;
}

// 최근 것부터. 깨진 세션 파일은 건너뛰고 나머지를 보여 줍니다(pitfalls 4장, #18).
export function listSessions(workspaceDir: string, limit?: number): SessionSummary[] {
  const dir = sessionsDir(workspaceDir);
  if (!existsSync(dir)) return [];
  const ids = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .filter(isSessionId)
    .sort()
    .reverse();
  const result: SessionSummary[] = [];
  for (const id of ids) {
    let session: Session;
    try {
      session = readSession(workspaceDir, id);
    } catch {
      continue;
    }
    result.push({
      id: session.id,
      topic: session.topic,
      concept: session.record.concept,
      step: session.step,
      startedAt: session.startedAt,
    });
    if (limit !== undefined && result.length >= limit) break;
  }
  return result;
}

// 임시 파일에 쓴 뒤 바꿔 넣어, 쓰는 도중에 읽어도 반쯤 쓴 파일을 보지 않게 합니다.
function writeSession(workspaceDir: string, session: Session, trace: Trace): void {
  const started = performance.now();
  const path = sessionPath(workspaceDir, session.id);
  try {
    mkdirSync(sessionsDir(workspaceDir), { recursive: true });
    const temp = `${path}.tmp`;
    writeFileSync(temp, JSON.stringify(session, null, 2) + "\n", "utf8");
    renameSync(temp, path);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    trace({ scope: "tutor", action: "session-write", target: session.id, output: { error: message }, ms: 0, ok: false });
    throw error;
  }
  trace({
    scope: "tutor",
    action: "session-write",
    target: session.id,
    output: { step: session.step, turns: session.turns.length },
    ms: Math.round(performance.now() - started),
    ok: true,
  });
}

// 모으기를 부르지 않고 manifest.json을 직접 읽어 근거 자료의 fileId를 찾습니다. 없거나 깨졌으면 빈 목록.
function readFiles(workspaceDir: string): FileRef[] {
  try {
    const manifest = JSON.parse(readFileSync(join(workspaceDir, "manifest.json"), "utf8")) as { files?: unknown };
    if (!Array.isArray(manifest.files)) return [];
    return manifest.files.filter(
      (f): f is FileRef => f !== null && typeof f === "object" && typeof (f as FileRef).id === "string",
    );
  } catch {
    return [];
  }
}

// ── 세션 번호 확보 (pitfalls 5장, #60) ──
// 번호를 고른 뒤 Qwen을 기다리는 동안 다른 요청이 같은 번호를 고르지 않게, 만드는 중인 파일 경로를 메모리에 적어 둡니다.
// 파일을 썼거나 실패하면 풉니다. 서버 하나가 켜져 있는 동안만 지킵니다.
const reservedFiles = new Set<string>();

function reserveSessionId(workspaceDir: string, date: Date): string {
  const day = koreaDate(date).replace(/-/g, "");
  const prefix = `s_${day}_`;
  const dir = sessionsDir(workspaceDir);
  const taken = new Set<number>();
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(prefix) && name.endsWith(".json")) taken.add(Number.parseInt(name.slice(prefix.length), 10));
    }
  }
  let n = taken.size ? Math.max(...taken) + 1 : 1;
  while (reservedFiles.has(sessionPath(workspaceDir, `${prefix}${String(n).padStart(3, "0")}`))) n += 1;
  const id = `${prefix}${String(n).padStart(3, "0")}`;
  reservedFiles.add(sessionPath(workspaceDir, id));
  return id;
}

// ── 한 턴의 재료 ──

interface TurnContext {
  deps: TutorDeps;
  trace: Trace;
  now: Date;
  files: FileRef[];
}

function hitSummary(hits: TutorHit[]) {
  return hits.map((h) => ({ number: h.number, path: h.path, tutorOnly: h.tutorOnly }));
}

// 2·3·4단계에서만 기록의 개념 이름으로 검색합니다. 실패해도 세션은 계속됩니다(3단계는 자료 없이 열림).
async function searchFor(ctx: TurnContext, session: Session): Promise<TutorHit[]> {
  if (!SEARCH_STEPS.includes(session.step)) return [];
  const query = session.record.concept?.trim() || session.topic.trim();
  try {
    const hits = await traced(
      ctx.trace,
      { scope: "tutor", action: "search", target: session.id, input: { query, topK: DEFAULT_TOP_K, step: session.step } },
      async () => markTutorOnly(await ctx.deps.search.search(query, DEFAULT_TOP_K)),
      // 해설 자료는 어떤 자료였는지만 남기고 내용은 남기지 않습니다.
      (result) => ({
        count: result.length,
        hits: result.map((h) => (h.tutorOnly ? { ...hitSummary([h])[0] } : { ...hitSummary([h])[0], where: h.where, content: h.content })),
      }),
    );
    return hits;
  } catch {
    return [];
  }
}

function safeReply(session: Session, hits: TutorHit[], opening: boolean): TutorReply {
  const step = session.step;
  const reply: TutorReply = {
    say: SAFE_SAY,
    question: SAFE_QUESTIONS[step] ?? SAFE_QUESTIONS[1]!,
    grounded: false,
    evidenceIds: [],
    stepDone: false,
    capture: { field: STEP_FIELDS[step]?.[0] ?? "concept", value: null },
  };
  // 첫 턴: 1단계는 두 칸이 모두 있어야 넘어가는데 튜터는 한 턴에 한 칸만 채우므로 개념을 처음 적은 내용으로 채웁니다.
  if (step === 1 && session.turns.length === 0) reply.capture = { field: "concept", value: session.topic };
  // 3단계를 여는 턴: 근거 없이 열면 "자료를 찾지 못한 세션"으로 여겨지므로 찾은 자료 하나를 칠판에 올립니다.
  if (step === 3 && opening) {
    const hit = hits.find((h) => !h.tutorOnly);
    if (hit) {
      reply.say = `${[hit.path, hit.where].filter(Boolean).join(" ")}을 칠판에 펼쳐 두었어요.`;
      reply.grounded = true;
      reply.evidenceIds = [hit.number];
    }
  }
  return reply;
}

interface Reviewed {
  reply: TutorReply;
  retries: number;
  safe: boolean;
}

// 튜터 호출 → 근거 번호 고치기 → 규칙 1·2·3 검사(+3단계를 여는 턴의 근거) → 답 판정.
// 걸리면 걸린 이유를 붙여 두 번까지 다시 부르고, 세 번째도 걸리면 안전한 문장으로 대신합니다(pitfalls 3장, #11 #13 #30).
async function reviewedReply(
  ctx: TurnContext,
  session: Session,
  hits: TutorHit[],
  studentText: string | null,
): Promise<Reviewed> {
  const { qwen } = ctx.deps;
  const opening = studentText === null;
  let reasons: string[] = [];
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const input: TutorInput = {
      step: session.step,
      topic: session.topic,
      record: session.record,
      recentTurns: session.turns.slice(-RECENT_TURNS),
      hits,
      studentText,
    };
    if (attempt > 0) input.retryReasons = reasons;

    const started = performance.now();
    let raw: TutorReply;
    try {
      raw = await qwen.tutorReply(input);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      ctx.trace({
        scope: "tutor",
        action: "tutor-reply",
        target: session.id,
        model: qwen.model,
        input: { step: session.step, opening, attempt, hits: hitSummary(hits) },
        output: { error: message },
        ms: Math.round(performance.now() - started),
        ok: false,
      });
      throw error;
    }
    const ms = Math.round(performance.now() - started);
    const reply = fixGrounded(raw, hits);

    const found: string[] = [];
    const leak = findAnswerLeak(reply, hits, studentText);
    if (leak) found.push(leak);
    // 단계를 넘기는 응답의 말은 화면에 가지 않으므로 길이, 질문 수, 답 판정을 하지 않습니다(#13 #30).
    const advancing = !opening && applyReply(session, reply, applyContext(ctx, hits, studentText)).step > session.step;
    if (!advancing) found.push(...checkReply(reply));
    if (!advancing) {
      const repeated = checkRepeat(reply, session.turns);
      if (repeated) found.push(repeated);
    }
    if (opening && session.step === 3) {
      const evidence = checkOpeningEvidence(reply, hits);
      if (evidence) found.push(evidence);
    }
    if (found.length === 0 && !advancing) {
      const judged = await judgeAnswer(ctx, session, hits, studentText, reply);
      if (judged) found.push(judged);
    }

    // 검사가 끝난 뒤에 씁니다. 정답이 들어 있거나 판정에 걸린 응답의 말은 남기지 않습니다.
    const hide = found.some((r) => HIDE_TEXT_REASONS.includes(r));
    ctx.trace({
      scope: "tutor",
      action: "tutor-reply",
      target: session.id,
      model: qwen.model,
      input: { step: session.step, opening, attempt, hits: hitSummary(hits) },
      output: hide
        ? { hidden: true, chars: [...(reply.say + reply.question)].length }
        : {
            say: reply.say,
            question: reply.question,
            grounded: reply.grounded,
            evidenceIds: reply.evidenceIds,
            stepDone: reply.stepDone,
            captureField: reply.capture.value === null ? null : reply.capture.field,
          },
      ms,
      ok: true,
    });

    if (found.length === 0) return { reply, retries: attempt, safe: false };
    ctx.trace({
      scope: "tutor",
      action: "rule-check",
      target: session.id,
      input: { step: session.step, opening, attempt },
      output: { reasons: found },
      ms: 0,
      ok: false,
    });
    reasons = found;
  }
  return { reply: safeReply(session, hits, opening), retries: MAX_RETRIES, safe: true };
}

// 규칙 1의 ②. 판정이 실패하면 답을 줬을 수도 있는 것으로 보고 막습니다. 헷갈리면 막는 쪽입니다.
async function judgeAnswer(
  ctx: TurnContext,
  session: Session,
  hits: TutorHit[],
  studentText: string | null,
  reply: TutorReply,
): Promise<string | null> {
  try {
    const reveals = await traced(
      ctx.trace,
      {
        scope: "tutor",
        action: "answer-check",
        target: session.id,
        model: ctx.deps.qwen.model,
        // 판정에는 해설 자료의 내용이 들어가지만, 기록에는 번호·경로·해설 여부만 남깁니다.
        input: { step: session.step, replyChars: [...(reply.say + reply.question)].length, hits: hitSummary(hits) },
      },
      () =>
        ctx.deps.qwen.revealsAnswer({
          step: session.step,
          topic: session.topic,
          studentText,
          reply: { say: reply.say, question: reply.question },
          hits,
        }),
      (result) => ({ revealsAnswer: result }),
    );
    return reveals ? REVEALS_ANSWER : null;
  } catch {
    return CHECK_FAILED;
  }
}

function applyContext(ctx: TurnContext, hits: TutorHit[], studentText: string | null) {
  return { studentText, hits, files: ctx.files, now: koreaIso(ctx.now) };
}

// 화면에 갈 튜터 턴. 해설 자료의 번호는 칠판에 없으므로 근거 번호에서 뺍니다.
function tutorTurn(session: Session, reply: TutorReply, hits: TutorHit[], retries: number): TutorTurn {
  const hidden = new Set(hits.filter((h) => h.tutorOnly).map((h) => h.number));
  return {
    n: session.turns.length + 1,
    step: session.step,
    role: "tutor",
    say: reply.say,
    question: reply.question,
    grounded: reply.grounded,
    evidenceIds: reply.evidenceIds.filter((id) => !hidden.has(id)),
    retries,
  };
}

// 단계를 여는 턴: 새 단계 기준으로 검색하고 튜터의 첫 말을 받아 세션에 붙입니다.
async function openStep(ctx: TurnContext, session: Session): Promise<Session> {
  const hits = await searchFor(ctx, session);
  const { reply, retries } = await reviewedReply(ctx, session, hits, null);
  // 여는 턴은 안전한 문장이어도 반영합니다(첫 턴의 개념, 3단계 칠판). 단계는 오르지 않습니다.
  const next = applyReply(session, reply, applyContext(ctx, hits, null));
  next.turns.push(tutorTurn(next, reply, hits, retries));
  return next;
}

function contextOf(deps: TutorDeps): TurnContext {
  const now = (deps.now ?? (() => new Date()))();
  return {
    deps,
    trace: deps.trace ?? createTrace(deps.workspaceDir, deps.now),
    now,
    files: readFiles(deps.workspaceDir),
  };
}

// ── 서버가 부르는 함수 ──

// 세션을 만들고 튜터의 첫 턴을 받아 파일로 씁니다.
export async function createSession(deps: TutorDeps, topic: string): Promise<Session> {
  if (typeof topic !== "string" || topic.trim() === "") throw new TutorError("empty", MESSAGES.emptyTopic);
  const ctx = contextOf(deps);
  // Qwen을 부르기 전에 번호를 확보합니다. 여기까지 await가 없어야 동시에 온 요청이 같은 번호를 고르지 않습니다.
  const id = reserveSessionId(deps.workspaceDir, ctx.now);
  try {
    const session: Session = {
      id,
      topic,
      startedAt: koreaIso(ctx.now),
      finishedAt: null,
      step: 1,
      record: emptyRecord(),
      board: [],
      turns: [],
    };
    const opened = await openStep(ctx, session);
    writeSession(deps.workspaceDir, opened, ctx.trace);
    return opened;
  } finally {
    reservedFiles.delete(sessionPath(deps.workspaceDir, id));
  }
}

// 학생의 답 하나를 받아 튜터의 다음 턴까지 붙여 저장합니다. 단계는 여기(steps.ts)서만 바뀝니다.
// 실패하면 세션 파일은 바뀌지 않습니다. 같은 세션의 동시 요청은 서버가 막습니다(409).
export async function takeTurn(deps: TutorDeps, id: string, text: string): Promise<Session> {
  const current = readSession(deps.workspaceDir, id);
  if (typeof text !== "string" || text.trim() === "") throw new TutorError("empty", MESSAGES.emptyText);
  if (current.step >= FINISHED_STEP) throw new TutorError("finished", MESSAGES.finished);
  const ctx = contextOf(deps);

  // 1. 학생 턴을 그대로 적습니다.
  const session = structuredClone(current);
  const studentTurn: Turn = { n: session.turns.length + 1, step: session.step, role: "student", text };
  session.turns.push(studentTurn);

  // 2~4. 검색, 튜터 호출과 규칙 검사, 상태 반영
  const hits = await searchFor(ctx, session);
  const { reply, retries, safe } = await reviewedReply(ctx, session, hits, text);
  // 안전한 문장은 기록 칸을 채우지 않고 단계를 넘기지 않습니다.
  const next = safe ? session : applyReply(session, reply, applyContext(ctx, hits, text));

  let result: Session;
  if (next.step === session.step) {
    result = next;
    result.turns.push(tutorTurn(result, reply, hits, retries));
  } else if (next.step >= FINISHED_STEP) {
    result = next;
    result.turns.push({
      n: result.turns.length + 1,
      step: result.step,
      role: "tutor",
      say: CLOSING_SAY,
      question: CLOSING_QUESTION,
      grounded: false,
      evidenceIds: [],
      retries: 0,
    });
  } else {
    // 5~7. 단계가 넘어갔으면 새 단계 기준으로 다시 검색하고 여는 말을 받습니다. 닫는 응답의 말은 버립니다.
    result = await openStep(ctx, next);
  }

  writeSession(deps.workspaceDir, result, ctx.trace);
  return result;
}
