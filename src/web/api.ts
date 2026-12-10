// 화면이 부르는 서버 API와 응답 형식(docs/architecture.md "API", docs/test-checklist.md "서버 API").
// 화면은 이 파일의 함수로만 서버를 부르고, 다른 폴더에서는 형식(import type)만 가져옵니다.
import type { FileKind, FileStatus, ManifestFile, Session } from "../shared/types";

export type { BoardItem, Session, SessionRecord, Turn, TutorTurn, StudentTurn } from "../shared/types";

export type Level = "자료만 있음" | "도움받아 이해함" | "스스로 설명함";
export const LEVELS: Level[] = ["스스로 설명함", "도움받아 이해함", "자료만 있음"];

export interface LibraryFile extends ManifestFile {
  // 해설 자료면 true. 화면에 "해설 · 튜터만 봄"으로 표시하고 내용은 띄우지 않습니다.
  tutorOnly: boolean;
}

export interface LibraryResponse {
  folder: string;
  // 학생이 폴더를 직접 고른 적이 있는지(workspace/settings.json). false면 시작 단계로 보냅니다.
  chosen: boolean;
  // 자료를 한 번이라도 확인했는지
  checked: boolean;
  files: LibraryFile[];
  readyCount: number;
  conceptCount: number;
  needsCheck: { path: string; reason: string }[];
}

export interface LibraryFileDetail {
  file: LibraryFile;
  // 앱이 읽은 글(앞 4000자). 해설 자료면 null
  text: string | null;
  truncated: boolean;
  tutorOnly: boolean;
}

export interface Progress {
  running: boolean;
  phase: "reading" | "indexing" | "tagging" | null;
  // 지금 처리하는 파일의 경로
  current: string | null;
  done: number;
  total: number;
}

export interface FolderListing {
  path: string;
  parent: string | null;
  // 학생이 직접 고른 폴더일 때만 true
  connected: boolean;
  connectable: boolean;
  readable: boolean;
  folders: { name: string; path: string }[];
}

export interface SessionSummary {
  id: string;
  topic: string;
  concept: string | null;
  step: number;
  startedAt: string;
}

export interface SessionView extends Session {
  // 5단계를 마친 뒤 지식 그래프에 기록됐는지. 끝났는데 false면 다시 보내 기록할 수 있습니다(pitfalls 5장, #74).
  recorded: boolean;
}

export interface TurnResponse {
  session: SessionView;
  // 이 턴으로 기록된 노드. 5단계를 통과하기 전에는 null
  node: { name: string; file: string } | null;
}

export interface GraphNode {
  name: string;
  level: Level;
  updated: string | null;
  // 노드 이름 아래 한 줄 정리. 공부하기 전(자료만 있음)에는 null
  summary: string | null;
  // 실선: 기록할 때 정해진 이어진 개념
  related: string[];
  // 옅은 점선: 수집함에서 같은 자료에 함께 나온 개념
  sameMaterial: string[];
}

export interface GraphResponse {
  nodes: GraphNode[];
  counts: Record<Level, number>;
}

export interface NodeDetail {
  name: string;
  level: Level;
  updated: string | null;
  summary: string | null;
  sessions: string[];
  firstThought: string | null;
  // 학생이 쓴 그대로
  explanation: string | null;
  openQuestion: string | null;
  // "경로 · 위치"
  sources: string[];
  related: string[];
  // 이전 기록(새것부터). 다시 공부해도 앞의 설명은 지우지 않습니다.
  history: { date: string; sessionId: string; explanation: string | null }[];
}

export interface TraceLine {
  at: string;
  scope: "collect" | "tutor" | "graph";
  action: string;
  target: string;
  model?: string;
  input?: unknown;
  output?: unknown;
  ms: number;
  ok: boolean;
}

export type { FileKind, FileStatus };

// 서버가 { error } 를 돌려주면 그 문장을 담아 던집니다. status로 409 같은 경우를 가릴 수 있습니다.
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("서버에 연결하지 못했어요", 0);
  }
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new ApiError(body?.error ?? "처리하다가 문제가 생겼어요", response.status);
  return body as T;
}

function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const api = {
  library: () => request<LibraryResponse>("/api/library"),
  progress: () => request<Progress>("/api/library/progress"),
  refreshLibrary: () => post<LibraryResponse>("/api/library/refresh"),
  chooseFolder: (path: string) => post<LibraryResponse>("/api/library/folder", { path }),
  libraryFile: (id: string) => request<LibraryFileDetail>(`/api/library/files/${encodeURIComponent(id)}`),
  folders: (path?: string) =>
    request<FolderListing>(path === undefined ? "/api/folders" : `/api/folders?path=${encodeURIComponent(path)}`),
  sessions: () => request<SessionSummary[]>("/api/sessions"),
  createSession: (topic: string) => post<SessionView>("/api/sessions", { topic }),
  session: (id: string) => request<SessionView>(`/api/sessions/${encodeURIComponent(id)}`),
  sendTurn: (id: string, text: string) => post<TurnResponse>(`/api/sessions/${encodeURIComponent(id)}/turns`, { text }),
  graph: () => request<GraphResponse>("/api/graph"),
  node: (name: string) => request<NodeDetail>(`/api/graph/nodes/${encodeURIComponent(name)}`),
  trace: (scope?: "collect" | "tutor" | "graph") =>
    request<TraceLine[]>(scope ? `/api/trace?scope=${scope}` : "/api/trace"),
};
