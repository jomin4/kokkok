import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { loadConfig } from "../shared/config";
import type { Qwen } from "../shared/qwen";
import { createFakeQwen } from "../shared/qwen-fake";
import { createFakeSearch } from "../shared/search-fake";
import { createApp } from "./app";

// 서버 API 묶음(docs/test-checklist.md "서버 API"). 가짜 Qwen, 가짜 검색, 임시 폴더로 앱을 만들어 요청을 직접 보냅니다.

const SAMPLES = join(import.meta.dir, "..", "..", "samples", "학교자료");
const BOOK = "수학/수학Ⅱ 교과서 2단원.pdf";
const KEY = "수학/미분법 프린트 1 해설.pdf";
const DOCS = [
  { path: BOOK, where: "7쪽", content: "5. 곱의 미분법\n두 함수를 곱한 함수 y = f(x)g(x)는 어떻게 미분할까요? 도함수와 미분계수를 씁니다." },
  { path: KEY, where: "1쪽", content: "정답과 풀이\n1. y' = 6x^2 - 6x + 2" },
];
const ANSWERS = [
  "공식은 본 적 있는데 왜 그런지는 몰라요.",
  "각각 미분해서 곱하면 돼요.",
  "항이 두 개가 되어야 해요.",
  "  곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요.\n그래서 항이 두 개가 되고, 나머지 쪽은 그대로 곱해 둬요. ",
  "곱은 번갈아 미분해서 더한다.",
  "함수 세 개가 곱해질 때의 미분",
];

let root: string;
let student: string;
let ws: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "kokkok-app-"));
  student = join(root, "학교자료");
  ws = join(root, "workspace");
  cpSync(SAMPLES, student, { recursive: true });
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function makeApp(qwen: Qwen = createFakeQwen()) {
  const config = loadConfig({ STUDENT_FOLDER: student, WORKSPACE_DIR: ws }, root);
  return createApp({ config, qwen, search: createFakeSearch(DOCS), now: () => new Date("2026-12-10T05:00:00Z") });
}

type App = ReturnType<typeof makeApp>;

async function call(app: App, method: string, path: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(`${relative(dir, full)} ${statSync(full).size}`);
  }
  return out.sort();
}

async function finishSession(app: App, topic = "곱의 미분법") {
  const created = await call(app, "POST", "/api/sessions", { topic });
  let last: any = null;
  for (const text of ANSWERS) last = await call(app, "POST", `/api/sessions/${created.body.id}/turns`, { text });
  return { id: created.body.id as string, last };
}

describe("수집함", () => {
  test("자료를 확인하기 전에는 빈 목록이고 chosen과 checked가 false", async () => {
    const res = await call(makeApp(), "GET", "/api/library");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ folder: student, chosen: false, checked: false, files: [], readyCount: 0, conceptCount: 0, needsCheck: [] });
  });

  test("새 자료 확인 뒤 checked, 준비된 수, 개념 수, 확인 필요 목록이 오고 GET도 같다. 그래프에는 자료만 있음 노드", async () => {
    const app = makeApp();
    const refreshed = await call(app, "POST", "/api/library/refresh");
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.checked).toBe(true);
    expect(refreshed.body.readyCount).toBe(5);
    expect(refreshed.body.conceptCount).toBeGreaterThan(0);
    expect(refreshed.body.needsCheck.map((n: any) => n.path)).toEqual(["수학/기출 풀이 영상.mp4"]);
    expect(refreshed.body.needsCheck[0].reason).toBeTruthy();
    expect((await call(app, "GET", "/api/library")).body).toEqual(refreshed.body);

    const graph = await call(app, "GET", "/api/graph");
    expect(graph.body.counts["자료만 있음"]).toBeGreaterThan(0);

    const progress = await call(app, "GET", "/api/library/progress");
    expect(progress.body.running).toBe(false);
    expect(progress.body.phase).toBe("tagging");
    expect(progress.body.total).toBe(6);
  });

  test("읽는 중이 아니면 진행 상황은 비어 있다", async () => {
    expect((await call(makeApp(), "GET", "/api/library/progress")).body).toEqual({
      running: false,
      phase: null,
      current: null,
      done: 0,
      total: 0,
    });
  });

  test("자료 상세: 사진은 머리말을 뺀 본문, 해설 자료는 text null과 tutorOnly, 없는 id는 404", async () => {
    const app = makeApp();
    const lib = (await call(app, "POST", "/api/library/refresh")).body;
    const photo = lib.files.find((f: any) => f.path === "수학/미분법 프린트 1.png");
    const detail = await call(app, "GET", `/api/library/files/${photo.id}`);
    expect(detail.body.text.startsWith("# 미분법 프린트 1")).toBe(true);
    expect(detail.body.truncated).toBe(false);

    const key = lib.files.find((f: any) => f.path === KEY);
    expect(key.status).toBe("ready");
    expect(key.tutorOnly).toBe(true);
    const hidden = await call(app, "GET", `/api/library/files/${key.id}`);
    expect(hidden.body.text).toBeNull();
    expect(hidden.body.tutorOnly).toBe(true);
    expect(JSON.stringify(hidden.body)).not.toContain("6x^2");

    const missing = await call(app, "GET", "/api/library/files/f_nope");
    expect(missing).toEqual({ status: 404, body: { error: "자료를 찾지 못했어요" } });
  });

  test("이름으로 알 수 없는 해설은 해설 문단만 가린다", async () => {
    writeFileSync(join(student, "수학", "답지.txt"), "곱의 미분법 연습\n\n정답: y' = 2x\n\n다음 시간에는 몫의 미분", "utf8");
    const app = makeApp();
    const lib = (await call(app, "POST", "/api/library/refresh")).body;
    const file = lib.files.find((f: any) => f.path === "수학/답지.txt");
    const detail = await call(app, "GET", `/api/library/files/${file.id}`);
    expect(detail.body.text).toContain("곱의 미분법 연습");
    expect(detail.body.text).toContain("해설로 보이는 부분은 화면에 띄우지 않아요");
    expect(detail.body.text).not.toContain("y' = 2x");
  });

  test("폴더 바꾸기: 겹치는 폴더와 없는 폴더는 400이고 연결된 폴더는 그대로. 바꾸면 chosen true", async () => {
    const app = makeApp();
    for (const path of [root, ws, join(ws, "library")]) {
      mkdirSync(path, { recursive: true });
      const res = await call(app, "POST", "/api/library/folder", { path });
      expect(res).toEqual({ status: 400, body: { error: "앱의 작업 폴더와 겹치는 폴더는 연결할 수 없어요" } });
    }
    for (const path of [join(root, "없는 폴더"), "", join(student, "수학", "수업 메모.txt")]) {
      const res = await call(app, "POST", "/api/library/folder", { path });
      expect(res).toEqual({ status: 400, body: { error: "폴더를 찾지 못했어요" } });
    }
    expect((await call(app, "GET", "/api/library")).body.chosen).toBe(false);

    const other = join(root, "다른자료");
    mkdirSync(other);
    writeFileSync(join(other, "도함수 메모.txt"), "도함수를 배웠다", "utf8");
    const before = listFiles(student);
    const res = await call(app, "POST", "/api/library/folder", { path: other });
    expect(res.status).toBe(200);
    expect(res.body.chosen).toBe(true);
    expect(res.body.files.map((f: any) => f.path)).toEqual(["도함수 메모.txt"]);
    expect(listFiles(student)).toEqual(before);
  });

  test("폴더 둘러보기: 직접 고르기 전에는 connected false, 작업 폴더를 품은 곳은 connectable false, 없는 경로 404", async () => {
    const app = makeApp();
    const first = await call(app, "GET", "/api/folders");
    expect(first.body.path).toBe(student);
    expect(first.body.connected).toBe(false);
    expect(first.body.connectable).toBe(true);
    expect(first.body.readable).toBe(true);
    expect(first.body.folders.map((f: any) => f.name)).toEqual(["수학"]);

    expect((await call(app, "GET", `/api/folders?path=${encodeURIComponent(root)}`)).body.connectable).toBe(false);
    expect((await call(app, "GET", `/api/folders?path=${encodeURIComponent(join(root, "없음"))}`)).status).toBe(404);

    await call(app, "POST", "/api/library/folder", { path: student });
    expect((await call(app, "GET", "/api/folders")).body.connected).toBe(true);
  });
});

describe("학습 세션", () => {
  test("세션을 끝까지 하면 노드가 생기고 설명이 그대로 남는다. 그래프와 세션 조회가 같은 기록을 준다", async () => {
    const app = makeApp();
    await call(app, "POST", "/api/library/refresh");
    const created = await call(app, "POST", "/api/sessions", { topic: "곱의 미분법" });
    expect(created.status).toBe(200);
    expect(created.body.step).toBe(1);
    expect(created.body.topic).toBe("곱의 미분법");
    expect(created.body.recorded).toBe(false);

    let res: any = null;
    for (const [i, text] of ANSWERS.entries()) {
      res = await call(app, "POST", `/api/sessions/${created.body.id}/turns`, { text });
      expect(res.status).toBe(200);
      if (i < ANSWERS.length - 1) expect(res.body.node).toBeNull();
    }
    expect(res.body.session.step).toBe(6);
    expect(res.body.session.recorded).toBe(true);
    expect(res.body.node.name).toBe("곱의 미분법");
    const nodeFile = readFileSync(join(ws, res.body.node.file), "utf8");
    expect(nodeFile).toContain(ANSWERS[3]!);

    const graph = await call(app, "GET", "/api/graph");
    expect(graph.body.counts["스스로 설명함"]).toBe(1);
    const node = await call(app, "GET", `/api/graph/nodes/${encodeURIComponent("곱의 미분법")}`);
    expect(node.body.level).toBe("스스로 설명함");
    expect(node.body.explanation).toBe(ANSWERS[3]);
    expect(node.body.sources).toContain(`${BOOK} · 7쪽`);
    expect((await call(app, "GET", `/api/sessions/${created.body.id}`)).body.step).toBe(6);

    const done = await call(app, "POST", `/api/sessions/${created.body.id}/turns`, { text: "더 할래요" });
    expect(done).toEqual({ status: 409, body: { error: "이미 끝난 학습이에요" } });
  });

  test("기록에 실패한 채 끝난 세션은 다시 보내면 기록부터 하고 보낸 글은 턴에 더하지 않는다", async () => {
    let failOnce = true;
    const fake = createFakeQwen();
    const qwen: Qwen = {
      ...fake,
      matchConcept: async (concept, index) => {
        if (failOnce) {
          failOnce = false;
          throw new Error("연결 끊김");
        }
        return fake.matchConcept(concept, index);
      },
    };
    const app = makeApp(qwen);
    await call(app, "POST", "/api/library/refresh");
    const { id, last } = await finishSession(app);
    expect(last.status).toBe(200);
    expect(last.body.session.step).toBe(6);
    expect(last.body.session.recorded).toBe(false);
    expect(last.body.node).toBeNull();
    const turns = last.body.session.turns.length;

    const retry = await call(app, "POST", `/api/sessions/${id}/turns`, { text: "다시 기록해 주세요" });
    expect(retry.status).toBe(200);
    expect(retry.body.node.name).toBe("곱의 미분법");
    expect(retry.body.session.recorded).toBe(true);
    expect(retry.body.session.turns).toHaveLength(turns);
  });

  test("줄바꿈과 탭이 든 주제도 공백 하나로 맞춘 이름의 노드가 된다", async () => {
    const app = makeApp();
    const { last } = await finishSession(app, "몫의\t미분\n규칙");
    expect(last.body.node.name).toBe("몫의 미분 규칙");
    const graph = await call(app, "GET", "/api/graph");
    expect(graph.body.nodes.map((n: any) => n.name)).toContain("몫의 미분 규칙");
  });

  test("빈 입력과 없는 세션, 없는 개념의 오류 문장", async () => {
    const app = makeApp();
    expect(await call(app, "POST", "/api/sessions", { topic: "  " })).toEqual({
      status: 400,
      body: { error: "공부할 내용을 입력해 주세요" },
    });
    const { body } = await call(app, "POST", "/api/sessions", { topic: "곱의 미분법" });
    for (const payload of [{ text: "" }, {}, { text: 3 }]) {
      expect(await call(app, "POST", `/api/sessions/${body.id}/turns`, payload)).toEqual({
        status: 400,
        body: { error: "내용을 입력해 주세요" },
      });
    }
    const missing = { status: 404, body: { error: "학습 기록을 찾지 못했어요" } };
    expect(await call(app, "GET", "/api/sessions/s_20261210_099")).toEqual(missing);
    expect(await call(app, "POST", "/api/sessions/s_20261210_099/turns", { text: "안녕" })).toEqual(missing);
    expect(await call(app, "GET", "/api/graph/nodes/없는개념")).toEqual({ status: 404, body: { error: "개념을 찾지 못했어요" } });
  });

  test("세션 목록은 최근 것부터, 깨진 세션 파일은 건너뛰고 열면 500", async () => {
    const app = makeApp();
    const a = (await call(app, "POST", "/api/sessions", { topic: "도함수" })).body;
    const b = (await call(app, "POST", "/api/sessions", { topic: "곱의 미분법" })).body;
    writeFileSync(join(ws, "sessions", "s_20261210_009.json"), "{ 깨진", "utf8");
    const list = await call(app, "GET", "/api/sessions");
    expect(list.body.map((s: any) => s.id)).toEqual([b.id, a.id]);
    expect(list.body[0]).toMatchObject({ topic: "곱의 미분법", step: 1 });
    expect(await call(app, "GET", "/api/sessions/s_20261210_009")).toEqual({
      status: 500,
      body: { error: "학습 기록 파일이 깨져서 열 수 없어요" },
    });
  });

  test("같은 세션에 답 두 개가 동시에 오면 하나는 409, 처리가 끝나면 다시 받는다", async () => {
    let release!: () => void;
    let hold = false;
    const gate = new Promise<void>((r) => (release = r));
    const fake = createFakeQwen();
    const qwen: Qwen = {
      ...fake,
      tutorReply: async (input) => {
        if (hold) await gate;
        return fake.tutorReply(input);
      },
    };
    const app = makeApp(qwen);
    const { body } = await call(app, "POST", "/api/sessions", { topic: "곱의 미분법" });
    hold = true;
    const first = call(app, "POST", `/api/sessions/${body.id}/turns`, { text: ANSWERS[0] });
    await Bun.sleep(20);
    const second = await call(app, "POST", `/api/sessions/${body.id}/turns`, { text: "두 번째" });
    expect(second).toEqual({ status: 409, body: { error: "앞의 답을 아직 처리하고 있어요. 잠시 뒤에 다시 보내 주세요." } });
    hold = false;
    release();
    const done = await first;
    expect(done.status).toBe(200);
    expect(JSON.stringify(done.body.session.turns)).not.toContain("두 번째");
    const third = await call(app, "POST", `/api/sessions/${body.id}/turns`, { text: ANSWERS[1] });
    expect(third.status).toBe(200);
  }, 5000);

  test("튜터 호출이 실패하면 500이고 그 세션은 다시 답을 받는다", async () => {
    let failNext = false;
    const fake = createFakeQwen();
    const qwen: Qwen = {
      ...fake,
      tutorReply: async (input) => {
        if (failNext) {
          failNext = false;
          throw new Error("연결 끊김");
        }
        return fake.tutorReply(input);
      },
    };
    const app = makeApp(qwen);
    const { body } = await call(app, "POST", "/api/sessions", { topic: "곱의 미분법" });
    failNext = true;
    expect(await call(app, "POST", `/api/sessions/${body.id}/turns`, { text: ANSWERS[0] })).toEqual({
      status: 500,
      body: { error: "처리하다가 문제가 생겼어요" },
    });
    expect((await call(app, "POST", `/api/sessions/${body.id}/turns`, { text: ANSWERS[0] })).status).toBe(200);
  });
});

describe("처리 기록과 원본 보호", () => {
  test("처리 기록은 세 scope가 모두 있고 scope로 거를 수 있으며, collect에 ocr 줄이 있고 키와 사진 원본이 없다", async () => {
    const config = loadConfig({ STUDENT_FOLDER: student, WORKSPACE_DIR: ws, DASHSCOPE_API_KEY: "sk-test-secret-123" }, root);
    const app = createApp({ config, qwen: createFakeQwen(), search: createFakeSearch(DOCS) });
    const before = listFiles(student);
    await call(app, "POST", "/api/library/refresh");
    await finishSession(app);

    const all = await call(app, "GET", "/api/trace");
    expect(new Set(all.body.map((e: any) => e.scope))).toEqual(new Set(["collect", "tutor", "graph"]));
    const ats = all.body.map((e: any) => e.at);
    expect([...ats].sort().reverse()).toEqual(ats);
    const collect = await call(app, "GET", "/api/trace?scope=collect");
    expect(collect.body.every((e: any) => e.scope === "collect")).toBe(true);
    const ocr = collect.body.find((e: any) => e.action === "ocr");
    expect(ocr).toBeTruthy();
    expect(ocr.input.imageBytes).toBeGreaterThan(0);

    const raw = readdirSync(join(ws, "trace")).map((f) => readFileSync(join(ws, "trace", f), "utf8")).join("");
    expect(raw).not.toContain("sk-test-secret-123");
    expect(raw).not.toContain("base64");
    // 원본 보호: 학생 폴더에 새 파일(.autorag 포함)이 생기지 않고 목록이 그대로입니다.
    expect(listFiles(student)).toEqual(before);
  });
});
