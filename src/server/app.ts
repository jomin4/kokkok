import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { Hono, type Context } from "hono";
import {
  browseFolder,
  collectFolder,
  connectedFolder,
  FOLDER_NOT_FOUND,
  FOLDER_OVERLAPS_WORKSPACE,
  folderChosen,
  overlapsWorkspace,
  readManifest,
  readMaterialText,
  setFolder,
  type CollectProgress,
} from "../collect/collect";
import { recordSession, RecordError } from "../graph/record";
import { isSessionRecorded, readGraph, readNode, syncMaterialNodes } from "../graph/vault";
import { isAnswerKeyPath, hideAnswerParagraphs } from "../shared/answer-key";
import { normalizeConceptName } from "../shared/concept-name";
import type { Config } from "../shared/config";
import type { Qwen } from "../shared/qwen";
import type { Search } from "../shared/search";
import { createTrace, readTrace, type Trace, type TraceScope } from "../shared/trace";
import type { Manifest, Session } from "../shared/types";
import { createSession, listSessions, readSession, takeTurn, TutorError } from "../tutor/session";

// 세 모듈(collect, tutor, graph)을 차례로 부르는 유일한 곳입니다(docs/architecture.md "API").
// 모듈끼리는 서로를 모르고, 여기서 workspace/의 파일을 사이에 두고 잇습니다.

export interface AppDeps {
  config: Config;
  qwen: Qwen;
  search: Search;
  trace?: Trace;
  now?: () => Date;
}

const MESSAGES = {
  failed: "처리하다가 문제가 생겼어요",
  busy: "앞의 답을 아직 처리하고 있어요. 잠시 뒤에 다시 보내 주세요.",
  finished: "이미 끝난 학습이에요",
  fileNotFound: "자료를 찾지 못했어요",
  conceptNotFound: "개념을 찾지 못했어요",
  emptyText: "내용을 입력해 주세요",
  reading: "자료를 읽고 있어요. 다 읽을 때까지 기다려 주세요.",
} as const;

// 화면에 보여 줄 자료 글의 최대 길이
const MAX_DETAIL_CHARS = 4000;
// 사이드바의 최근 학습(화면은 6개를 보여 주고 나머지는 더 보기)
const RECENT_SESSIONS = 10;

type ProgressState = { running: boolean; phase: CollectProgress["phase"] | null; current: string | null; done: number; total: number };

function samePath(a: string, b: string): boolean {
  const x = resolve(a);
  const y = resolve(b);
  return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

const TUTOR_STATUS = { empty: 400, not_found: 404, finished: 409, broken: 500 } as const;

export function createApp(deps: AppDeps): Hono {
  const { config, qwen, search } = deps;
  const ws = config.workspaceDir;
  const now = deps.now ?? (() => new Date());
  const trace = deps.trace ?? createTrace(ws, now);
  const tutorDeps = { workspaceDir: ws, qwen, search, trace, now };
  const graphDeps = { workspaceDir: ws, qwen, trace, now };
  // 사진 사본의 tool. 진짜 모드에서는 OCR 모델 이름이라야 모델이 바뀌었을 때 다시 읽습니다.
  const ocrTool = config.qwenMode === "real" ? config.ocrModel : qwen.model;

  // 같은 세션의 답은 한 번에 하나만 처리합니다. 서버가 켜져 있는 동안만 지키는 잠금입니다(pitfalls 5장, #18).
  const busySessions = new Set<string>();
  let progress: ProgressState = { running: false, phase: null, current: null, done: 0, total: 0 };

  const app = new Hono();

  const fail = (c: Context, status: 400 | 404 | 409 | 500, error: string) => c.json({ error }, status);

  app.onError((error, c) => {
    // 오류 본문에는 학생 자료가 들어 있을 수 있어 화면에는 정해진 문장만 보냅니다.
    console.error(error instanceof Error ? error.message : error);
    return fail(c, 500, MESSAGES.failed);
  });

  // ── 수집함 ──

  function libraryResponse() {
    let manifest: Manifest | null = null;
    try {
      manifest = readManifest(ws);
    } catch {
      // 깨진 자료 목록은 확인하지 않은 것으로 보여 주고, 새 자료 확인으로 다시 만들게 합니다.
      manifest = null;
    }
    const files = (manifest?.files ?? []).map((f) => ({ ...f, tutorOnly: isAnswerKeyPath(f.path) }));
    const concepts = new Set(files.flatMap((f) => f.concepts.map(normalizeConceptName)).filter(Boolean));
    return {
      folder: connectedFolder(config),
      chosen: folderChosen(ws),
      checked: manifest !== null,
      files,
      readyCount: files.filter((f) => f.status === "ready").length,
      conceptCount: concepts.size,
      needsCheck: files
        .filter((f) => f.status !== "ready")
        .map((f) => ({ path: f.path, reason: f.reason ?? "확인이 필요한 자료예요" })),
    };
  }

  // 자료 읽기 → 자료만 있음 노드. 다른 읽기가 진행 중이면 409를 돌려주고, 화면은 진행 상황을 따라갑니다(#69).
  async function runCollect(c: Context) {
    if (progress.running) return fail(c, 409, MESSAGES.reading);
    progress = { running: true, phase: "reading", current: null, done: 0, total: 0 };
    try {
      await collectFolder(connectedFolder(config), {
        workspaceDir: ws,
        qwen,
        search,
        trace,
        now,
        ocrTool,
        onProgress: (p) => {
          progress = { running: true, ...p };
        },
      });
      syncMaterialNodes({ workspaceDir: ws, trace, now });
      return c.json(libraryResponse());
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === FOLDER_NOT_FOUND || message === FOLDER_OVERLAPS_WORKSPACE) return fail(c, 400, message);
      throw error;
    } finally {
      progress = { ...progress, running: false };
    }
  }

  app.get("/api/library", (c) => c.json(libraryResponse()));

  app.get("/api/library/progress", (c) => c.json(progress));

  app.post("/api/library/refresh", (c) => runCollect(c));

  app.post("/api/library/folder", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { path?: unknown } | null;
    const path = typeof body?.path === "string" ? body.path.trim() : "";
    if (!path || !isDirectory(path)) return fail(c, 400, FOLDER_NOT_FOUND);
    if (overlapsWorkspace(path, ws)) return fail(c, 400, FOLDER_OVERLAPS_WORKSPACE);
    if (progress.running) return fail(c, 409, MESSAGES.reading);
    setFolder(ws, path, trace);
    return runCollect(c);
  });

  app.get("/api/folders", (c) => {
    const start = c.req.query("path") || connectedFolder(config);
    const listing = browseFolder(start);
    if (!listing) return fail(c, 404, FOLDER_NOT_FOUND);
    return c.json({
      path: listing.path,
      parent: listing.parent,
      // .env의 기본 폴더는 "연결된 폴더"로 치지 않습니다(#69).
      connected: folderChosen(ws) && samePath(listing.path, connectedFolder(config)),
      connectable: !overlapsWorkspace(listing.path, ws),
      readable: listing.readable > 0,
      folders: listing.folders,
    });
  });

  app.get("/api/library/files/:id", async (c) => {
    let manifest: Manifest | null = null;
    try {
      manifest = readManifest(ws);
    } catch {
      manifest = null;
    }
    const file = manifest?.files.find((f) => f.id === c.req.param("id"));
    if (!file) return fail(c, 404, MESSAGES.fileNotFound);
    const tutorOnly = isAnswerKeyPath(file.path);
    const listed = { ...file, tutorOnly };
    // 해설 자료는 내용을 돌려주지 않습니다. 튜터만 검색으로 봅니다(튜터 규칙 6).
    if (tutorOnly) return c.json({ file: listed, text: null, truncated: false, tutorOnly: true });
    const raw = await readMaterialText(ws, search, file, trace);
    if (raw === null) return c.json({ file: listed, text: null, truncated: false, tutorOnly: false });
    // 이름으로 알 수 없는 해설은 해설로 보이는 문단만 가립니다.
    const text = hideAnswerParagraphs(raw, "screen");
    const chars = [...text];
    const truncated = chars.length > MAX_DETAIL_CHARS;
    return c.json({ file: listed, text: truncated ? chars.slice(0, MAX_DETAIL_CHARS).join("") : text, truncated, tutorOnly: false });
  });

  // ── 학습 세션 ──

  function view(session: Session) {
    return { ...session, recorded: session.step >= 6 && isSessionRecorded(ws, session.id) };
  }

  function tutorFail(c: Context, error: unknown) {
    if (error instanceof TutorError) return fail(c, TUTOR_STATUS[error.code], error.message);
    if (error instanceof RecordError) return fail(c, error.status, error.message);
    throw error;
  }

  app.get("/api/sessions", (c) => c.json(listSessions(ws, RECENT_SESSIONS)));

  app.post("/api/sessions", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { topic?: unknown } | null;
    const topic = typeof body?.topic === "string" ? body.topic : "";
    try {
      return c.json(view(await createSession(tutorDeps, topic)));
    } catch (error) {
      return tutorFail(c, error);
    }
  });

  app.get("/api/sessions/:id", (c) => {
    try {
      return c.json(view(readSession(ws, c.req.param("id"))));
    } catch (error) {
      return tutorFail(c, error);
    }
  });

  app.post("/api/sessions/:id/turns", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json().catch(() => null)) as { text?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text : "";
    if (busySessions.has(id)) return fail(c, 409, MESSAGES.busy);
    busySessions.add(id);
    try {
      const before = readSession(ws, id);
      if (!text.trim()) return fail(c, 400, MESSAGES.emptyText);

      // 끝났는데 기록이 없는 세션: 보낸 글은 턴으로 더하지 않고 기록부터 마칩니다(pitfalls 5장, #74).
      if (before.step >= 6) {
        if (isSessionRecorded(ws, id)) return fail(c, 409, MESSAGES.finished);
        const node = await recordSession(graphDeps, id);
        return c.json({ session: view(readSession(ws, id)), node });
      }

      const session = await takeTurn(tutorDeps, id, text);
      if (session.step < 6) return c.json({ session: view(session), node: null });
      try {
        const node = await recordSession(graphDeps, id);
        return c.json({ session: view(session), node });
      } catch (error) {
        // 세션은 이미 끝으로 저장됐습니다. 기록 실패는 recorded: false로 알려 화면이 다시 시도하게 합니다.
        console.error(error instanceof Error ? error.message : error);
        return c.json({ session: view(session), node: null });
      }
    } catch (error) {
      return tutorFail(c, error);
    } finally {
      busySessions.delete(id);
    }
  });

  // ── 지식 그래프와 처리 기록 ──

  app.get("/api/graph", (c) => c.json(readGraph(ws)));

  app.get("/api/graph/nodes/:name", (c) => {
    const node = readNode(ws, c.req.param("name"));
    return node ? c.json(node) : fail(c, 404, MESSAGES.conceptNotFound);
  });

  app.get("/api/trace", (c) => {
    const scope = c.req.query("scope");
    const valid = scope === "collect" || scope === "tutor" || scope === "graph" ? (scope as TraceScope) : undefined;
    return c.json(readTrace(ws, valid));
  });

  return app;
}
