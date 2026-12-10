import OpenAI, { APIConnectionError, APIError } from "openai";
import type { Config } from "./config";
import type { Qwen, QwenDeps } from "./qwen";
import { traced, type Trace } from "./trace";

// 진짜 Qwen(QWEN_MODE=real). openai 패키지에 baseURL만 QWEN_BASE_URL로 바꿔 씁니다.
// 모든 호출은 openaiChat이 만드는 chat 함수 하나로 나갑니다. 테스트는 가짜 chat이나 가짜 fetch를 넘겨 실제 API를 부르지 않습니다.
// T1에서는 뼈대만 둡니다: openaiChat과 checkConnection만 동작하고, 다섯 메서드는 T4에서 메인 세션이 넣습니다.

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  // JSON Schema 모드는 리전에 따라 지원되지 않아 json_object만 씁니다.
  response_format?: { type: "json_object" };
  // qwen3.8-flash는 이 값이 없으면 생각 단계를 거쳐 7초 넘게 걸립니다(pitfalls 1장, #14).
  enable_thinking?: boolean;
  max_tokens?: number;
}

export interface ChatResult {
  model: string;
  content: string;
  // "length"면 응답이 잘린 것입니다.
  finishReason: string | null;
}

export type Chat = (request: ChatRequest) => Promise<ChatResult>;

export function openaiChat(config: Config, fetchImpl?: typeof fetch): Chat {
  const client = new OpenAI({
    apiKey: config.qwenApiKey ?? "",
    baseURL: config.qwenBaseUrl,
    fetch: fetchImpl,
    maxRetries: 1,
    timeout: 120_000,
  });
  return async (request) => {
    try {
      // enable_thinking은 OpenAI 형식에 없는 DashScope 확장이라 그대로 본문에 실어 보냅니다.
      const response = await client.chat.completions.create(
        request as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
      );
      const choice = response.choices[0];
      return {
        model: response.model,
        content: choice?.message?.content ?? "",
        finishReason: choice?.finish_reason ?? null,
      };
    } catch (error) {
      // 공급자의 오류 본문에는 보낸 요청(학생 자료, 대화)이 들어 있을 수 있어 버리고 상태만 남깁니다.
      if (error instanceof APIConnectionError) throw new Error("Qwen에 연결하지 못했습니다");
      if (error instanceof APIError && error.status) throw new Error(`Qwen 호출 실패 (HTTP ${error.status})`);
      throw error;
    }
  };
}

export interface ConnectionCheck {
  model: string;
  text: string;
}

// 설정된 튜터 모델로 연결 확인 문장을 한 번 보냅니다. 처리 기록에는 응답 모델과 글자 수만 남깁니다.
export async function checkConnection(
  config: Config,
  deps: { chat?: Chat; trace?: Trace } = {},
): Promise<ConnectionCheck> {
  const chat = deps.chat ?? openaiChat(config);
  const call = async (): Promise<ConnectionCheck> => {
    const result = await chat({
      model: config.tutorModel,
      messages: [{ role: "user", content: "연결 확인입니다. OK라고 답해 주세요." }],
      enable_thinking: false,
    });
    return { model: result.model, text: result.content };
  };
  if (!deps.trace) return call();
  return traced(
    deps.trace,
    { scope: "tutor", action: "qwen-check", target: config.qwenBaseUrl, model: config.tutorModel },
    call,
    (r) => ({ model: r.model, responseChars: [...r.text].length }),
  );
}

function notYet(): never {
  throw new Error("진짜 Qwen의 이 기능은 T4에서 연결합니다.");
}

export function createRealQwen(config: Config, deps: QwenDeps = {}): Qwen {
  // T4에서 다섯 메서드가 이 chat과 trace를 씁니다.
  const _chat = deps.chat ?? openaiChat(config);
  const _trace = deps.trace;
  return {
    model: config.tutorModel,
    tutorReply: async () => notYet(),
    revealsAnswer: async () => notYet(),
    ocr: async () => notYet(),
    tagConcepts: async () => notYet(),
    matchConcept: async () => notYet(),
  };
}
