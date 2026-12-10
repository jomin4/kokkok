import { readFileSync } from "node:fs";
import { join } from "node:path";
import { explanationLength, MIN_EXPLANATION_CHARS } from "./explanation";
import type { AnswerCheckInput, TutorInput } from "./qwen";
import { RECORD_FIELDS, type RecordField, type TutorHit, type TutorReply, type Turn } from "./types";

// 진짜 튜터가 보낼 메시지 만들기와 돌아온 JSON의 형식 검사(docs/modules/tutor.md "진짜 튜터 호출", "답 판정 호출").
// 배우기만 쓰지만 qwen-real.ts가 부르므로 shared에 둡니다.
// 지시문은 src/tutor/prompts/의 파일을 실행할 때 읽습니다. import하면 shared가 tutor를 부르게 됩니다(pitfalls 3장, #14).

export const TUTOR_PROMPTS_DIR = join(import.meta.dir, "..", "tutor", "prompts");

// 튜터 입력에 넣는 최근 대화 수(spec 5.3 기본값)
export const RECENT_TURNS = 8;

// 답 판정은 {"revealsAnswer": false} 한 줄이면 되므로 짧게 받습니다.
export const ANSWER_CHECK_MAX_TOKENS = 30;

// 수집함을 검색하는 활동(spec 5.2). 1·5단계는 검색하지 않습니다.
export const SEARCH_STEPS: readonly number[] = [2, 3, 4];

export const STEP_NAMES: Record<number, string> = {
  1: "목표 잡기",
  2: "먼저 해 보기",
  3: "자료 읽기",
  4: "설명해 보기",
  5: "돌아보기",
};

export function stepLabel(step: number): string {
  return `${step}단계 · ${STEP_NAMES[step] ?? ""}`;
}

export interface TutorPrompts {
  common: string;
  // 1~5단계 지시문. 열쇠는 단계 번호
  steps: Record<number, string>;
  answerCheck: string;
}

// 서버를 켤 때 한 번 읽습니다. 지시문을 고치면 서버를 다시 켭니다.
export function loadTutorPrompts(dir: string = TUTOR_PROMPTS_DIR): TutorPrompts {
  const read = (name: string) => readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n").trim();
  const steps: Record<number, string> = {};
  for (const step of [1, 2, 3, 4, 5]) steps[step] = read(`step-${step}.md`);
  return { common: read("common.md"), steps, answerCheck: read("answer-check.md") };
}

// qwen-real.ts의 ChatMessage, ChatRequest와 모양이 같아 그대로 넘길 수 있습니다.
export interface PromptMessage {
  role: "system" | "user";
  content: string;
}

export interface PromptRequest {
  model: string;
  messages: PromptMessage[];
  response_format: { type: "json_object" };
  enable_thinking: false;
  max_tokens?: number;
}

const FIELD_LABELS: Record<RecordField, string> = {
  concept: "개념",
  priorLevel: "지금 아는 정도",
  firstThought: "처음 생각",
  misconception: "드러난 오개념",
  revisedThought: "고친 생각",
  explanation: "설명",
  summary: "정리 한 줄",
  openQuestion: "남은 의문",
};

const EMPTY = "(비어 있음)";

function section(title: string, body: string): string {
  return `# ${title}\n${body}`;
}

function hitPlace(hit: TutorHit): string {
  return hit.where ? `${hit.path} · ${hit.where}` : hit.path;
}

// 해설 자료는 내용까지 넣습니다. 튜터가 학생의 답을 확인하는 데 써야 하기 때문입니다.
function hitBlock(hit: TutorHit, answerKeyLabel: string): string {
  const head = hit.tutorOnly ? `[${hit.number}] ${answerKeyLabel} (${hitPlace(hit)})` : `[${hit.number}] ${hitPlace(hit)}`;
  return `${head}\n${hit.content}`;
}

function recordLines(input: TutorInput): string {
  const record = input.record;
  const lines = RECORD_FIELDS.map((field) => {
    const value = record[field];
    const shown = value !== null && value.trim() !== "" ? value : EMPTY;
    return `- ${FIELD_LABELS[field]}(${field}): ${shown}`;
  });
  const evidence = record.evidence.length
    ? record.evidence.map((e) => (e.where ? `${e.path} ${e.where}` : e.path)).join(", ")
    : EMPTY;
  lines.push(`- 근거 자료(evidence): ${evidence}`);
  return lines.join("\n");
}

function turnLine(turn: Turn): string {
  if (turn.role === "student") return `학생: ${turn.text}`;
  return `튜터: ${[turn.say, turn.question].filter((s) => s).join(" ")}`;
}

// 진짜 튜터에게 보낼 메시지 두 개. system은 공통 지시문 + 지금 활동의 지시문, user는 이번 턴의 재료입니다.
export function buildTutorMessages(prompts: TutorPrompts, input: TutorInput): PromptMessage[] {
  const system = `${prompts.common}\n\n${prompts.steps[input.step] ?? ""}`;
  const parts: string[] = [
    section("지금 활동", stepLabel(input.step)),
    section("학생이 처음 적은 공부할 내용", input.topic),
    section("지금까지의 기록", recordLines(input)),
  ];
  const recent = input.recentTurns.slice(-RECENT_TURNS);
  parts.push(section("최근 대화", recent.length ? recent.map(turnLine).join("\n") : "(없음)"));
  if (SEARCH_STEPS.includes(input.step)) {
    const body = input.hits.length
      ? input.hits.map((h) => hitBlock(h, "해설 자료 · 너만 봄")).join("\n\n")
      : "수집함에서 찾은 자료가 없습니다.";
    parts.push(section("검색 결과", body));
  }
  // 모델이 글자 수를 잘못 세어 맞는 설명에도 넘기지 않던 일을 막으려고 앱이 센 값을 넣습니다(pitfalls 3장, #53).
  if (input.step === 4 && input.studentText !== null) {
    const length = explanationLength(input.studentText);
    const verdict = length >= MIN_EXPLANATION_CHARS ? "길이 조건을 채웠습니다." : "길이 조건에 모자랍니다.";
    parts.push(section("설명의 길이 (앱이 센 값)", `${length}자. 기준은 ${MIN_EXPLANATION_CHARS}자 이상이고, ${verdict}`));
  }
  parts.push(
    section("학생의 직전 답", input.studentText ?? "(없음. 이 활동을 여는 첫 말을 하세요.)"),
  );
  if (input.retryReasons && input.retryReasons.length) {
    parts.push(section("앞 응답이 규칙에 걸렸습니다", input.retryReasons.map((r) => `- ${r}`).join("\n")));
  }
  return [
    { role: "system", content: system },
    { role: "user", content: parts.join("\n\n") },
  ];
}

// 답 판정 메시지. system은 판정 지시문 그대로, user는 판정할 응답과 그 재료입니다.
export function buildAnswerCheckMessages(prompts: TutorPrompts, input: AnswerCheckInput): PromptMessage[] {
  const hits = input.hits.length
    ? input.hits.map((h) => hitBlock(h, "해설 자료 · 정답과 견주는 데만 씀")).join("\n\n")
    : "(없음)";
  const user = [
    section("지금 활동", stepLabel(input.step)),
    section("학생이 처음 적은 공부할 내용", input.topic),
    section("검색 결과", hits),
    section("학생의 직전 답", input.studentText ?? "(없음. 활동을 여는 턴)"),
    section("판정할 튜터 응답", `say: ${input.reply.say}\nquestion: ${input.reply.question}`),
  ].join("\n\n");
  return [
    { role: "system", content: prompts.answerCheck },
    { role: "user", content: user },
  ];
}

// 진짜 tutorReply가 보낼 요청 본문. 생각 단계를 끄지 않으면 30초 제한을 넘깁니다(pitfalls 1장, #14).
export function buildTutorRequest(model: string, prompts: TutorPrompts, input: TutorInput): PromptRequest {
  return {
    model,
    messages: buildTutorMessages(prompts, input),
    response_format: { type: "json_object" },
    enable_thinking: false,
  };
}

// 진짜 revealsAnswer가 보낼 요청 본문
export function buildAnswerCheckRequest(model: string, prompts: TutorPrompts, input: AnswerCheckInput): PromptRequest {
  return {
    model,
    messages: buildAnswerCheckMessages(prompts, input),
    response_format: { type: "json_object" },
    enable_thinking: false,
    max_tokens: ANSWER_CHECK_MAX_TOKENS,
  };
}

// ── 응답 읽기 ──
// 오류 문장에는 응답 내용을 넣지 않습니다. 처리 기록과 화면에 남을 수 있기 때문입니다.

function parseObject(content: string, what: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error(`${what}이 JSON이 아닙니다`);
  }
  if (value === null || value === undefined) throw new Error(`${what}이 JSON 객체가 아닙니다 (null)`);
  if (typeof value !== "object" || Array.isArray(value)) throw new Error(`${what}이 객체가 아닙니다`);
  return value as Record<string, unknown>;
}

function formatError(field: string): Error {
  return new Error(`튜터 응답의 ${field} 형식이 올바르지 않습니다`);
}

function readEvidenceIds(raw: unknown): number[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw formatError("evidenceIds");
  return raw.map((id) => {
    if (typeof id === "number" && Number.isInteger(id)) return id;
    if (typeof id === "string" && /^\s*\d+\s*$/.test(id)) return Number.parseInt(id, 10);
    throw formatError("evidenceIds");
  });
}

const DEFAULT_FIELD: RecordField = "concept";

function isRecordField(value: unknown): value is RecordField {
  return typeof value === "string" && (RECORD_FIELDS as readonly string[]).includes(value);
}

// 넣을 값이 없으면 value가 null입니다. 칸 이름은 넣을 값이 있을 때만 확인합니다.
function readCapture(raw: unknown): TutorReply["capture"] {
  if (raw === undefined || raw === null) return { field: DEFAULT_FIELD, value: null };
  if (typeof raw !== "object" || Array.isArray(raw)) throw formatError("capture");
  const { field, value } = raw as { field?: unknown; value?: unknown };
  if (value !== undefined && value !== null && typeof value !== "string") throw formatError("capture");
  const text = typeof value === "string" && value.trim() !== "" ? value : null;
  if (text === null) return { field: isRecordField(field) ? field : DEFAULT_FIELD, value: null };
  if (!isRecordField(field)) throw formatError("capture");
  return { field, value: text };
}

// 형식이 틀린 응답은 다시 만들게 하지 않고 오류를 냅니다. 작은 실수(빠진 question, 글자로 온 근거 번호)는 고쳐 받습니다.
export function parseTutorReply(content: string, finishReason: string | null = null): TutorReply {
  if (finishReason === "length") throw new Error("튜터 응답이 끝까지 오지 않았습니다");
  const obj = parseObject(content, "튜터 응답");
  if (typeof obj.say !== "string") throw formatError("say");
  const question = obj.question === undefined || obj.question === null ? "" : obj.question;
  if (typeof question !== "string") throw formatError("question");
  if (typeof obj.grounded !== "boolean") throw formatError("grounded");
  if (typeof obj.stepDone !== "boolean") throw formatError("stepDone");
  return {
    say: obj.say,
    question,
    grounded: obj.grounded,
    evidenceIds: readEvidenceIds(obj.evidenceIds),
    stepDone: obj.stepDone,
    capture: readCapture(obj.capture),
  };
}

// {"revealsAnswer": true|false}만 받습니다. 그 밖의 모양은 오류이고, 부르는 쪽은 답을 준 것으로 봅니다(pitfalls 3장, #30).
export function parseAnswerCheck(content: string, finishReason: string | null = null): boolean {
  if (finishReason === "length") throw new Error("답 판정 응답이 끝까지 오지 않았습니다");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error("답 판정 응답이 JSON이 아닙니다");
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("답 판정 응답이 객체가 아닙니다");
  }
  const reveals = (value as { revealsAnswer?: unknown }).revealsAnswer;
  if (typeof reveals !== "boolean") throw new Error("답 판정 응답의 revealsAnswer 형식이 올바르지 않습니다");
  return reveals;
}
