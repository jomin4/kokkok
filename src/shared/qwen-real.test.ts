import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config";
import { createQwen } from "./qwen";
import { checkConnection, openaiChat, type Chat, type ChatRequest } from "./qwen-real";
import { createTrace, readTrace } from "./trace";
import { emptyRecord } from "./types";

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

  test("real이고 키가 있으면 진짜 구현이 만들어지고 이름은 튜터 모델", () => {
    const qwen = createQwen(config);
    expect(qwen.model).toBe(config.tutorModel);
  });
});

// 보낸 요청을 모으고, 차례로 정해 둔 응답을 돌려주는 가짜 chat
function scripted(...replies: { content: string; finishReason?: string }[]) {
  const sent: ChatRequest[] = [];
  const chat: Chat = async (req) => {
    sent.push(req);
    const next = replies.shift() ?? { content: "{}" };
    return { model: req.model, content: next.content, finishReason: next.finishReason ?? "stop" };
  };
  return { sent, chat };
}

const record = emptyRecord();

function textOf(content: ChatRequest["messages"][number]["content"]): string {
  return typeof content === "string" ? content : content.map((p) => (p.type === "text" ? p.text : p.image_url.url)).join("\n");
}

describe("진짜 Qwen 튜터와 답 판정", () => {
  test("튜터 요청은 튜터 모델, json_object, 생각 끔, system과 user 두 메시지이고 system에 실제 지시문이 들어 있다", async () => {
    const reply = { say: "좋아요.", question: "무엇을 공부할까요?", grounded: false, stepDone: false, evidenceIds: [] };
    const { sent, chat } = scripted({ content: JSON.stringify(reply) });
    const qwen = createQwen(config, { chat });
    const got = await qwen.tutorReply({ step: 1, topic: "곱의 미분법", record, recentTurns: [], hits: [], studentText: null });
    expect(got.say).toBe("좋아요.");
    expect(got.question).toBe("무엇을 공부할까요?");
    const req = sent[0]!;
    expect(req.model).toBe(config.tutorModel);
    expect(req.response_format).toEqual({ type: "json_object" });
    expect(req.enable_thinking).toBe(false);
    expect(req.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(textOf(req.messages[0]!.content)).toContain("이번 활동: 1 목표 잡기");
  });

  test("튜터 응답이 JSON이 아니면 JSON이 든 오류", async () => {
    const { chat } = scripted({ content: "알겠습니다!" });
    const qwen = createQwen(config, { chat });
    await expect(
      qwen.tutorReply({ step: 1, topic: "곱의 미분법", record, recentTurns: [], hits: [], studentText: null }),
    ).rejects.toThrow("JSON");
  });

  test("답 판정은 튜터 모델, json_object, 생각 끔, max_tokens 50 이하이고 판정할 질문이 user에 들어간다", async () => {
    const { sent, chat } = scripted({ content: '{"revealsAnswer": true}' }, { content: '{"revealsAnswer": false}' });
    const qwen = createQwen(config, { chat });
    const input = {
      step: 2,
      topic: "곱의 미분법",
      studentText: "모르겠어요",
      reply: { say: "곱이네요.", question: "앞의 함수를 미분하면 무엇일까요?" },
      hits: [],
    };
    expect(await qwen.revealsAnswer(input)).toBe(true);
    expect(await qwen.revealsAnswer(input)).toBe(false);
    const req = sent[0]!;
    expect(req.model).toBe(config.tutorModel);
    expect(req.response_format).toEqual({ type: "json_object" });
    expect(req.enable_thinking).toBe(false);
    expect(req.max_tokens).toBeLessThanOrEqual(50);
    expect(textOf(req.messages[0]!.content)).toContain("revealsAnswer");
    expect(textOf(req.messages[1]!.content)).toContain("앞의 함수를 미분하면 무엇일까요?");
  });

  test("답 판정 형식이 틀리면 '답 판정', 잘리면 '끝까지'가 든 오류", async () => {
    const input = { step: 2, topic: "t", studentText: null, reply: { say: "a", question: "b?" }, hits: [] };
    await expect(createQwen(config, scripted({ content: '{"x":1}' })).revealsAnswer(input)).rejects.toThrow("답 판정");
    await expect(
      createQwen(config, scripted({ content: '{"revealsAnswer":', finishReason: "length" })).revealsAnswer(input),
    ).rejects.toThrow("끝까지");
  });
});

describe("진짜 Qwen 사진 읽기와 개념", () => {
  const image = { path: "수학/프린트.JPEG", bytes: new Uint8Array([1, 2, 3]) };

  test("사진은 튜터 모델로 인쇄체를 묻고 OCR 모델로 읽는다. data URL의 MIME은 확장자를 따른다", async () => {
    const { sent, chat } = scripted({ content: '{"kind":"printed"}' }, { content: "  # 미분법\n$x^2$  " });
    const text = await createQwen(config, { chat }).ocr(image);
    expect(text).toBe("# 미분법\n$x^2$");
    expect(sent).toHaveLength(2);
    expect(sent[0]!.model).toBe(config.tutorModel);
    expect(sent[0]!.response_format).toEqual({ type: "json_object" });
    expect(sent[1]!.model).toBe(config.ocrModel);
    const url = textOf(sent[1]!.messages[0]!.content);
    expect(url).toContain("data:image/jpeg;base64,AQID");
    expect(url).toContain("LaTeX");
  });

  test("손글씨이거나 판별하지 못하면 OCR 모델을 부르지 않고 확인이 필요한 오류", async () => {
    const hand = scripted({ content: '{"kind":"handwritten"}' });
    await expect(createQwen(config, { chat: hand.chat }).ocr(image)).rejects.toThrow("손글씨 자료는 아직 읽지 못해요.");
    expect(hand.sent).toHaveLength(1);
    const unknown = scripted({ content: "모르겠어요" });
    await expect(createQwen(config, { chat: unknown.chat }).ocr(image)).rejects.toThrow("인쇄된 글자를 확인하지 못했어요.");
    expect(unknown.sent).toHaveLength(1);
  });

  test("잘린 OCR 응답은 '끝까지 오지 않았습니다' 오류", async () => {
    const { chat } = scripted({ content: '{"kind":"printed"}' }, { content: "# 미분", finishReason: "length" });
    await expect(createQwen(config, { chat }).ocr(image)).rejects.toThrow("끝까지 오지 않았습니다");
  });

  test("개념 붙이기: system에 JSON, user에 자료 글 그대로. 이름은 공백을 떼고 겹침을 합치며 빈 배열도 받는다", async () => {
    const { sent, chat } = scripted({ content: '{"concepts":[" 도함수 ","도함수","곱의 미분법"]}' }, { content: '{"concepts":[]}' });
    const qwen = createQwen(config, { chat });
    expect(await qwen.tagConcepts("자료 글입니다")).toEqual(["도함수", "곱의 미분법"]);
    expect(await qwen.tagConcepts("빈 자료")).toEqual([]);
    expect(sent[0]!.response_format).toEqual({ type: "json_object" });
    expect(textOf(sent[0]!.messages[0]!.content)).toContain("JSON");
    expect(textOf(sent[0]!.messages[1]!.content)).toBe("자료 글입니다");
  });

  test("이미 붙인 이름을 함께 보낸다. 줄바꿈이 든 이름은 버리고 300개까지", async () => {
    const known = ["작용과 반작용", "관성", "줄\n바꿈", ...Array.from({ length: 400 }, (_, i) => `개념${i}`)];
    const { sent, chat } = scripted({ content: '{"concepts":["관성"]}' });
    await createQwen(config, { chat }).tagConcepts("<자료 글>", known);
    expect(textOf(sent[0]!.messages[0]!.content)).toContain("이미 붙인 개념 이름");
    const user = textOf(sent[0]!.messages[1]!.content);
    expect(user.startsWith("이미 붙인 개념 이름:\n- 작용과 반작용\n- 관성\n- 개념0")).toBe(true);
    expect(user.endsWith("\n\n자료:\n<자료 글>")).toBe(true);
    expect(user).not.toContain("줄\n바꿈");
    expect(user.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(300);
  });

  test("틀린 이름 하나 때문에 전체를 버리지 않는다(#54). 문자열이 아닌 값, 100자 이름, 예약 이름만 뺀다", async () => {
    const long = "가".repeat(100);
    const { chat } = scripted({ content: JSON.stringify({ concepts: [1, long, "NUL.txt", "도함수"] }) });
    expect(await createQwen(config, { chat }).tagConcepts("글")).toEqual(["도함수"]);
    const broken = scripted({ content: '{"concepts":"도함수"}' });
    await expect(createQwen(config, { chat: broken.chat }).tagConcepts("글")).rejects.toThrow("응답 형식이 올바르지 않습니다");
  });

  test("개념 맞추기: 목차가 비면 부르지 않고, 돌아온 이름은 목차로 다시 거른다", async () => {
    const none = scripted();
    expect(await createQwen(config, { chat: none.chat }).matchConcept("곱의  미분법", "# 목차\n")).toEqual({
      name: "곱의 미분법",
      related: [],
    });
    expect(none.sent).toHaveLength(0);

    const index = "# 목차\n- [[곱의 미분법]] · 스스로 설명함\n- [[도함수]] · 자료만 있음\n- [[미분계수]] · 자료만 있음\n";
    const { sent, chat } = scripted({
      content: JSON.stringify({ name: "새로 지은 이름", related: ["도함수", "없는 개념", "도함수", "곱의 미분법", "미분계수"] }),
    });
    const got = await createQwen(config, { chat }).matchConcept("곱의 미분법", index);
    expect(got).toEqual({ name: "곱의 미분법", related: ["도함수", "미분계수"] });
    expect(sent[0]!.max_tokens).toBe(300);
    expect(textOf(sent[0]!.messages[1]!.content)).toBe(`학생이 공부한 개념: 곱의 미분법\n\n목차:\n${index}`);
  });
});
