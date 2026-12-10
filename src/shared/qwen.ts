import type { Config } from "./config";
import { createFakeQwen } from "./qwen-fake";
import { createRealQwen, type Chat } from "./qwen-real";
import type { Trace } from "./trace";
import type { SessionRecord, TutorHit, Turn, TutorReply } from "./types";

// Qwen이 맡는 일은 이 다섯 가지뿐입니다(contracts 7절). 앱의 나머지는 이 인터페이스만 압니다.

export interface TutorInput {
  // 지금 활동 1~5
  step: number;
  topic: string;
  record: SessionRecord;
  recentTurns: Turn[];
  // 2·3·4단계에서만 들어옵니다.
  hits: TutorHit[];
  // 학생의 직전 답. null이면 그 단계를 여는 턴
  studentText: string | null;
  // 규칙 검사에 걸려 다시 만들게 할 때 걸린 이유들(spec 5.4)
  retryReasons?: string[];
}

export interface AnswerCheckInput {
  step: number;
  topic: string;
  studentText: string | null;
  reply: { say: string; question: string };
  hits: TutorHit[];
}

export interface OcrImage {
  // 학생 폴더 기준 상대 경로
  path: string;
  bytes: Uint8Array;
}

export interface ConceptMatch {
  name: string;
  // 최대 3개
  related: string[];
}

export interface Qwen {
  // 처리 기록에 남길 이름. 가짜는 "fake"
  readonly model: string;
  tutorReply(input: TutorInput): Promise<TutorReply>;
  revealsAnswer(input: AnswerCheckInput): Promise<boolean>;
  ocr(image: OcrImage): Promise<string>;
  tagConcepts(text: string, known?: string[]): Promise<string[]>;
  matchConcept(concept: string, indexMarkdown: string): Promise<ConceptMatch>;
}

export interface QwenDeps {
  trace?: Trace;
  // 테스트에서 실제 API 대신 넘기는 chat
  chat?: Chat;
}

export function createQwen(config: Config, deps: QwenDeps = {}): Qwen {
  if (config.qwenMode === "fake") return createFakeQwen();
  if (!config.qwenApiKey) {
    throw new Error("QWEN_MODE=real이면 .env에 DASHSCOPE_API_KEY가 있어야 합니다.");
  }
  return createRealQwen(config, deps);
}
