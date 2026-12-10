import { isAnswerKey } from "../shared/answer-key";
import type { SearchHit, TutorHit, TutorReply } from "../shared/types";

// 튜터 규칙 검사(spec 5.4). LLM 없이 도는 순수 함수입니다. 규칙 1의 ②(답 판정 호출)만 session.ts에 있습니다.
// 걸린 이유는 튜터에게 그대로 붙여 보낼 수 있는 문장이고, 정답을 담지 않습니다(처리 기록에 남기 때문).

export const MAX_REPLY_CHARS = 300;

export const ANSWER_LEAK =
  "응답에 해설 자료의 정답이 그대로 들어 있습니다. 정답을 말하지 말고 학생이 다음 한 단계를 스스로 하도록 물어보세요.";
export const REVEALS_ANSWER =
  "응답이 최종 답이나 전체 풀이를 담고 있다고 판정되었습니다. 답과 풀이 과정을 말하지 말고, 학생이 바로 다음 한 단계를 스스로 하도록 물어보세요.";
export const CHECK_FAILED =
  "응답이 최종 답이나 전체 풀이를 담았는지 판정하지 못했습니다. 답과 풀이 과정을 말하지 말고, 학생이 바로 다음 한 단계를 스스로 하도록 물어보세요.";
export const OPENING_EVIDENCE =
  "3단계를 여는 턴에는 해설 자료가 아닌 검색 결과 하나를 골라 그 번호를 evidenceIds에 넣고 grounded를 true로 하세요.";

// 이 이유로 걸린 응답은 정답을 담았을 수 있어 처리 기록에 말을 남기지 않습니다(pitfalls 3장, #13 #30).
export const HIDE_TEXT_REASONS: readonly string[] = [ANSWER_LEAK, REVEALS_ANSWER, CHECK_FAILED];

const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-",
};

// 색인이 지수를 평평하게 뽑고(x² → x2) 모델은 프라임을 다르게 써서, 모양을 맞춘 뒤 비교합니다(pitfalls 3장, #12).
export function normalizeMath(text: string): string {
  return text
    .replace(/\s/gu, "")
    .replace(/\^/g, "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (c) => SUPERSCRIPTS[c] ?? c)
    .replace(/[−–—]/g, "-")
    .replace(/[′’]/g, "'")
    .replace(/″/g, "''");
}

// 맞춘 뒤 세 글자보다 짧은 정답은 비교하지 않습니다. 정답이 "6"이면 "6단원"에도 걸리기 때문입니다.
const MIN_ANSWER_CHARS = 3;

// 해설 자료의 "정답: …" 줄에서 식 전체와 마지막 등호의 오른쪽을 뽑습니다. "풀이: …" 줄은 보지 않습니다.
function answerStrings(hits: TutorHit[]): string[] {
  const found = new Set<string>();
  for (const hit of hits) {
    if (!hit.tutorOnly) continue;
    for (const line of hit.content.split(/\r?\n/)) {
      const match = /정[ \t　]*답[ \t　]*[:：][ \t　]*(.+)$/.exec(line);
      if (!match) continue;
      const whole = normalizeMath(match[1]!);
      const right = whole.includes("=") ? whole.slice(whole.lastIndexOf("=") + 1) : whole;
      for (const candidate of [whole, right]) {
        if ([...candidate].length >= MIN_ANSWER_CHARS) found.add(candidate);
      }
    }
  }
  return [...found];
}

// 규칙 1의 ①. 기록 칸에 넣을 값이 학생이 쓴 글에서 온 것이면(학생이 스스로 낸 답) 보지 않습니다.
export function findAnswerLeak(
  reply: Pick<TutorReply, "say" | "question" | "capture">,
  hits: TutorHit[],
  studentText: string | null = null,
): string | null {
  const answers = answerStrings(hits);
  if (answers.length === 0) return null;
  const texts = [reply.say, reply.question];
  const value = reply.capture.value;
  if (value !== null) {
    const fromStudent = studentText !== null && normalizeMath(studentText).includes(normalizeMath(value));
    if (!fromStudent) texts.push(value);
  }
  const leaked = texts.some((text) => {
    const flat = normalizeMath(text);
    return answers.some((answer) => flat.includes(answer));
  });
  return leaked ? ANSWER_LEAK : null;
}

// 규칙 2(300자 이하)와 규칙 3(질문 하나). 비어 있으면 통과입니다.
export function checkReply(reply: Pick<TutorReply, "say" | "question">): string[] {
  const reasons: string[] = [];
  const chars = [...(reply.say + reply.question)].length;
  if (chars > MAX_REPLY_CHARS) {
    reasons.push(`응답이 ${chars}자입니다. say와 question을 합쳐 ${MAX_REPLY_CHARS}자 이하로 줄이세요.`);
  }
  if (reply.question.trim() === "") {
    reasons.push("question이 비어 있습니다. 질문 하나로 턴을 끝내세요.");
  } else {
    const marks = (reply.question.match(/[?？]/g) ?? []).length;
    if (marks !== 1) reasons.push(`question에 물음표가 ${marks}개입니다. 물음표는 하나만 쓰세요.`);
  }
  return reasons;
}

// 규칙 5. 근거 번호가 틀리면 다시 만들지 않고 grounded만 false로 고칩니다.
export function fixGrounded(reply: TutorReply, hits: TutorHit[]): TutorReply {
  if (!reply.grounded) return reply;
  const numbers = new Set(hits.map((h) => h.number));
  const valid = reply.evidenceIds.length > 0 && reply.evidenceIds.every((id) => numbers.has(id));
  return valid ? reply : { ...reply, grounded: false };
}

// 3단계를 여는 턴은 쓸 수 있는 자료가 있으면 해설이 아닌 근거를 대야 합니다.
// 근거 없이 열면 단계 조건이 "자료를 찾지 못한 세션"으로 보고 근거 없이 통과시킵니다(pitfalls 3장, #13).
export function checkOpeningEvidence(reply: TutorReply, hits: TutorHit[]): string | null {
  const usable = new Set(hits.filter((h) => !h.tutorOnly).map((h) => h.number));
  if (usable.size === 0) return null;
  const fixed = fixGrounded(reply, hits);
  const cited = fixed.grounded && fixed.evidenceIds.some((id) => usable.has(id));
  return cited ? null : OPENING_EVIDENCE;
}

// 규칙 6. 검색 결과마다 해설 자료인지 표시합니다. 해설 자료는 튜터만 보고 칠판에 올리지 않습니다.
export function markTutorOnly(hits: SearchHit[]): TutorHit[] {
  return hits.map((hit) => ({ ...hit, tutorOnly: isAnswerKey(hit.path, hit.content) }));
}
