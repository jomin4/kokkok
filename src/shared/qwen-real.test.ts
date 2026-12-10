import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config";
import { createQwen } from "./qwen";
import { checkConnection, openaiChat, type Chat, type ChatRequest } from "./qwen-real";
import { createTrace, readTrace } from "./trace";

const config = loadConfig(
  { QWEN_MODE: "real", DASHSCOPE_API_KEY: "test-key", QWEN_BASE_URL: "https://qwen.test/v1" },
  "/app",
);

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kokkok-qwen-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("진짜 Qwen 뼈대", () => {
  test("연결 확인은 { model, text }를 돌려주고 기록에는 모델과 글자 수만 남김", async () => {
    const sent: ChatRequest[] = [];
    const chat: Chat = async (req) => {
      sent.push(req);
      return { model: "qwen3.8-flash", content: "OK", finishReason: "stop" };
    };
    const trace = createTrace(dir);
    const result = await checkConnection(config, { chat, trace });
    expect(result).toEqual({ model: "qwen3.8-flash", text: "OK" });
    expect(sent[0]?.model).toBe(config.tutorModel);
    expect(sent[0]?.messages).toHaveLength(1);

    const [entry] = readTrace(dir);
    expect(entry?.action).toBe("qwen-check");
    expect(entry?.ok).toBe(true);
    expect(entry?.output).toEqual({ model: "qwen3.8-flash", responseChars: 2 });
    expect(JSON.stringify(entry)).not.toContain("test-key");
  });

  test("openaiChat은 QWEN_BASE_URL/chat/completions에 POST하고 응답을 줄여 돌려줌", async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: JSON.parse(String(init?.body)) });
      return Response.json({
        id: "x",
        object: "chat.completion",
        created: 0,
        model: "qwen3.8-flash",
        choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
      });
    }) as typeof fetch;
    const chat = openaiChat(config, fakeFetch);
    const result = await chat({
      model: "qwen3.8-flash",
      messages: [{ role: "user", content: "hi" }],
      enable_thinking: false,
    });
    expect(result).toEqual({ model: "qwen3.8-flash", content: "OK", finishReason: "stop" });
    expect(calls[0]?.url).toBe("https://qwen.test/v1/chat/completions");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.body.enable_thinking).toBe(false);
  });

  test("공급자 오류는 본문을 버리고 상태 코드 문장만 던짐", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ error: { message: "요청 내용: 비밀 자료" } }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const chat = openaiChat(config, fakeFetch);
    let message = "";
    try {
      await chat({ model: "m", messages: [{ role: "user", content: "x" }] });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe("Qwen 호출 실패 (HTTP 400)");
  });

  test("real이고 키가 있으면 만들어지지만 아직 연결하지 않은 메서드는 T4 안내 오류", async () => {
    const qwen = createQwen(config);
    expect(qwen.model).toBe(config.tutorModel);
    await expect(qwen.tagConcepts("글")).rejects.toThrow("T4");
  });
});
