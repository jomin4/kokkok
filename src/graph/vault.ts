import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeConceptName } from "../shared/concept-name";
import { koreaDate, type Trace } from "../shared/trace";
import type { Session } from "../shared/types";
import {
  INDEX_HEADER,
  indexLine,
  LEVELS,
  parseFrontMatter,
  parseIndexNames,
  renderMaterialNode,
  sourceLines,
  upsertIndexLine,
  type FrontMatter,
  type Level,
  type MaterialSource,
  type NodeSession,
  nodeFileName,
} from "./node";

// workspace/vault/를 읽고 쓰는 곳입니다. 다른 모듈의 결과는 workspace/의 파일(sessions/*.json, manifest.json)로만 읽습니다.
// 튜터와 모으기를 import하지 않습니다(네 원칙 2).

export interface VaultDeps {
  workspaceDir: string;
  trace?: Trace;
  now?: () => Date;
}

const NODE_DIR = "개념";

export function vaultDir(workspaceDir: string): string {
  return join(workspaceDir, "vault");
}

export function nodePath(workspaceDir: string, name: string): string {
  return join(vaultDir(workspaceDir), NODE_DIR, nodeFileName(name));
}

// 처리 기록과 응답에 쓰는 workspace 기준 경로. 구분자는 언제나 /
export function nodeRelPath(name: string): string {
  return `vault/${NODE_DIR}/${nodeFileName(name)}`;
}

// 파일을 쓰고 처리 기록에 한 줄 남깁니다.
export function writeTraced(deps: VaultDeps, rel: string, text: string, action: string, append = false): void {
  const started = performance.now();
  const full = join(deps.workspaceDir, ...rel.split("/"));
  mkdirSync(join(full, ".."), { recursive: true });
  if (append) appendFileSync(full, text, "utf8");
  else writeFileSync(full, text, "utf8");
  deps.trace?.({
    scope: "graph",
    action,
    target: rel,
    output: { chars: text.length },
    ms: Math.round(performance.now() - started),
    ok: true,
  });
}

// ── 읽기 ──

export function readIndex(workspaceDir: string): string {
  const file = join(vaultDir(workspaceDir), "index.md");
  return existsSync(file) ? readFileSync(file, "utf8") : INDEX_HEADER;
}

export function readFront(workspaceDir: string, name: string): FrontMatter | null {
  const file = nodePath(workspaceDir, name);
  if (!existsSync(file)) return null;
  return parseFrontMatter(readFileSync(file, "utf8"));
}

// 세션 id에 경로 구분자가 들어오면 sessions/ 밖을 읽게 되므로 막습니다.
const SESSION_ID = /^[A-Za-z0-9_-]+$/;

export type SessionRead = { ok: true; session: Session } | { ok: false; reason: "missing" | "broken" };

export function readSession(workspaceDir: string, id: string): SessionRead {
  if (!SESSION_ID.test(id)) return { ok: false, reason: "missing" };
  const file = join(workspaceDir, "sessions", `${id}.json`);
  if (!existsSync(file)) return { ok: false, reason: "missing" };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Session;
    if (!parsed || typeof parsed !== "object" || typeof parsed.step !== "number" || !parsed.record || typeof parsed.record !== "object") {
      return { ok: false, reason: "broken" };
    }
    if (!Array.isArray(parsed.record.evidence)) parsed.record.evidence = [];
    return { ok: true, session: parsed };
  } catch {
    return { ok: false, reason: "broken" };
  }
}

// 끝난 한국 날짜. finishedAt이 없거나 읽을 수 없으면 시작 시각, 그것도 없으면 지금
export function sessionDate(session: Session, now: () => Date = () => new Date()): string {
  for (const at of [session.finishedAt, session.startedAt]) {
    if (at && !Number.isNaN(Date.parse(at))) return koreaDate(new Date(at));
  }
  return koreaDate(now());
}

function finishedTime(session: Session): number {
  const t = Date.parse(session.finishedAt ?? session.startedAt ?? "");
  return Number.isNaN(t) ? 0 : t;
}

// 노드에 적힌 세션들을 끝난 순서로 읽습니다. 깨졌거나 사라졌거나 끝나지 않은 세션 파일은 건너뜁니다(pitfalls 4장, #18).
export function loadNodeSessions(workspaceDir: string, ids: string[], now?: () => Date): NodeSession[] {
  const sessions: Session[] = [];
  for (const id of ids) {
    const read = readSession(workspaceDir, id);
    if (read.ok && read.session.step === 6) sessions.push(read.session);
  }
  sessions.sort((a, b) => finishedTime(a) - finishedTime(b) || a.id.localeCompare(b.id));
  return sessions.map((s) => ({ id: s.id, date: sessionDate(s, now), record: s.record }));
}

// manifest.json을 읽어 자료마다 개념 이름(공백 정리, 자료 안에서 겹친 것 뺌)을 돌려줍니다.
// 없거나 깨졌거나 모양이 다르면 null. 그래프는 점선과 자료 근거만 빠지고 나머지는 그대로 나옵니다(pitfalls 4장, #20).
export function readManifestConcepts(workspaceDir: string): { fileId: string; path: string; concepts: string[] }[] | null {
  const file = join(workspaceDir, "manifest.json");
  if (!existsSync(file)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { files?: unknown }).files)) return null;
  const result: { fileId: string; path: string; concepts: string[] }[] = [];
  for (const f of (parsed as { files: unknown[] }).files) {
    if (!f || typeof f !== "object") return null;
    const { id, path, concepts } = f as { id?: unknown; path?: unknown; concepts?: unknown };
    if (typeof path !== "string" || !Array.isArray(concepts) || !concepts.every((c) => typeof c === "string")) return null;
    const names: string[] = [];
    for (const c of concepts as string[]) {
      const name = normalizeConceptName(c);
      if (name && !names.includes(name)) names.push(name);
    }
    result.push({ fileId: typeof id === "string" ? id : path, path, concepts: names });
  }
  return result;
}

// 수집함에서 이 개념이 나온 자료들(자료 순서)
export function materialsFor(workspaceDir: string, name: string): MaterialSource[] {
  const files = readManifestConcepts(workspaceDir) ?? [];
  return files.filter((f) => f.concepts.includes(name)).map((f) => ({ fileId: f.fileId, path: f.path }));
}

function listNodes(workspaceDir: string): FrontMatter[] {
  const dir = join(vaultDir(workspaceDir), NODE_DIR);
  if (!existsSync(dir)) return [];
  const nodes: FrontMatter[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".md")) continue;
    let front: FrontMatter | null = null;
    try {
      front = parseFrontMatter(readFileSync(join(dir, file), "utf8"));
    } catch {
      front = null;
    }
    // 머리말을 읽을 수 없는 파일은 건너뜁니다.
    if (front && !nodes.some((n) => n.concept === front!.concept)) nodes.push(front);
  }
  return nodes;
}

// ── 자료만 있음 노드 ──

// manifest.json의 개념 가운데 노드가 없는 것을 "자료만 있음" 노드로 만듭니다. LLM을 쓰지 않습니다.
// 이미 있는 노드(공부한 노드 포함)는 건드리지 않습니다. 만든 이름을 자료 순서대로 돌려줍니다.
export function syncMaterialNodes(deps: VaultDeps): string[] {
  const files = readManifestConcepts(deps.workspaceDir);
  if (!files) return [];
  const order: string[] = [];
  const paths = new Map<string, string[]>();
  for (const f of files) {
    for (const name of f.concepts) {
      if (!paths.has(name)) {
        paths.set(name, []);
        order.push(name);
      }
      const list = paths.get(name)!;
      if (!list.includes(f.path)) list.push(f.path);
    }
  }
  const created = order.filter((name) => !existsSync(nodePath(deps.workspaceDir, name)));
  if (created.length === 0) return [];

  const today = koreaDate((deps.now ?? (() => new Date()))());
  let index = readIndex(deps.workspaceDir);
  let log = "";
  for (const name of created) {
    writeTraced(deps, nodeRelPath(name), renderMaterialNode(name, paths.get(name)!), "write-node");
    index = upsertIndexLine(index, name, indexLine(name, "자료만 있음", null, null));
    log += `- ${today} · 자료 연결 · 자료만 있음 노드 만듦: [[${name}]]\n`;
  }
  writeTraced(deps, "vault/index.md", index, "write-index");
  writeTraced(deps, "vault/log.md", log, "append-log", true);
  return created;
}

// ── 그래프 화면이 읽을 데이터 ──

export interface GraphNode {
  name: string;
  level: Level;
  updated: string | null;
  // 가장 최근 세션의 정리 한 줄. 자료만 있음이거나 세션 파일을 읽지 못하면 null
  summary: string | null;
  // 실선: 기록할 때 정해진 이어진 개념
  related: string[];
  // 옅은 점선: 수집함에서 같은 자료에 함께 나온 개념(가나다순)
  sameMaterial: string[];
}

export interface Graph {
  nodes: GraphNode[];
  counts: Record<Level, number>;
}

function latestSession(workspaceDir: string, front: FrontMatter): NodeSession | null {
  const sessions = loadNodeSessions(workspaceDir, front.sessions);
  return sessions[sessions.length - 1] ?? null;
}

// 노드 순서는 목차 순서이고, 목차에 없는 노드는 뒤에 이름순으로 붙입니다.
export function readGraph(workspaceDir: string): Graph {
  const counts = Object.fromEntries(LEVELS.map((level) => [level, 0])) as Record<Level, number>;
  const fronts = listNodes(workspaceDir);
  const indexOrder = parseIndexNames(readIndex(workspaceDir));
  const rank = (name: string) => {
    const at = indexOrder.indexOf(name);
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  fronts.sort((a, b) => rank(a.concept) - rank(b.concept) || a.concept.localeCompare(b.concept, "ko"));
  const names = new Set(fronts.map((f) => f.concept));

  // 같은 자료에서 나온 개념은 읽을 때 manifest.json으로 계산합니다. 튜터와 Qwen을 부르지 않습니다.
  const same = new Map<string, Set<string>>();
  for (const f of readManifestConcepts(workspaceDir) ?? []) {
    const present = f.concepts.filter((c) => names.has(c));
    for (const a of present) {
      for (const b of present) {
        if (a === b) continue;
        if (!same.has(a)) same.set(a, new Set());
        same.get(a)!.add(b);
      }
    }
  }

  const nodes = fronts.map((front): GraphNode => {
    counts[front.level] += 1;
    const latest = front.level === "자료만 있음" ? null : latestSession(workspaceDir, front);
    return {
      name: front.concept,
      level: front.level,
      updated: front.updated,
      summary: latest?.record.summary ?? null,
      related: front.related.filter((r) => r !== front.concept && names.has(r)),
      sameMaterial: [...(same.get(front.concept) ?? [])].sort((a, b) => a.localeCompare(b, "ko")),
    };
  });
  return { nodes, counts };
}

export interface NodeDetail {
  name: string;
  level: Level;
  updated: string | null;
  // 이름 아래 한 줄 정리(마지막 세션의 정리). 공부하기 전에는 null
  summary: string | null;
  sessions: string[];
  firstThought: string | null;
  // 학생이 쓴 그대로
  explanation: string | null;
  openQuestion: string | null;
  // "경로 · 위치"
  sources: string[];
  related: string[];
  // 이전 세션들(최근 것부터). 설명은 쓴 그대로
  history: { date: string; sessionId: string; explanation: string | null }[];
}

// 노드 하나. 없는 개념이면 null. 학생 글은 노드 마크다운이 아니라 세션 기록(JSON)에서 꺼냅니다.
export function readNode(workspaceDir: string, name: string): NodeDetail | null {
  const normalized = normalizeConceptName(name);
  if (!normalized) return null;
  const front = readFront(workspaceDir, normalized);
  if (!front) return null;
  const sessions = loadNodeSessions(workspaceDir, front.sessions);
  const latest = sessions[sessions.length - 1] ?? null;
  const names = new Set(listNodes(workspaceDir).map((f) => f.concept));
  return {
    name: front.concept,
    level: front.level,
    updated: front.updated,
    summary: latest?.record.summary ?? null,
    sessions: front.sessions,
    firstThought: latest?.record.firstThought ?? null,
    explanation: latest?.record.explanation ?? null,
    openQuestion: latest?.record.openQuestion ?? null,
    sources: sourceLines(latest?.record.evidence ?? [], materialsFor(workspaceDir, front.concept)),
    related: front.related.filter((r) => r !== front.concept && names.has(r)),
    history: sessions
      .slice(0, -1)
      .reverse()
      .map((s) => ({ date: s.date, sessionId: s.id, explanation: s.record.explanation })),
  };
}

// 끝난 세션이 어느 노드에 기록됐는지. 서버가 기록에 실패한 세션을 다시 기록할지 정할 때 씁니다(pitfalls 5장, #74).
export function isSessionRecorded(workspaceDir: string, sessionId: string): boolean {
  return listNodes(workspaceDir).some((front) => front.sessions.includes(sessionId));
}
