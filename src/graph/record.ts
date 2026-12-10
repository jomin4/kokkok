import { normalizeConceptName } from "../shared/concept-name";
import type { ConceptMatch, Qwen } from "../shared/qwen";
import { traced } from "../shared/trace";
import { higherLevel, indexLine, levelOfSessions, parseIndexNames, renderNode, upsertIndexLine } from "./node";
import {
  loadNodeSessions,
  materialsFor,
  nodeRelPath,
  readFront,
  readIndex,
  readSession,
  sessionDate,
  writeTraced,
  type VaultDeps,
} from "./vault";

// 끝난 세션 하나를 개념 노드로 기록하는 흐름(docs/modules/graph.md "세션 기록이 노드 파일로 바뀌는 과정").
// LLM이 하는 일은 matchConcept(이름 맞추기, 이어진 개념 고르기)뿐이고, 노드 파일은 코드가 정해진 형식으로 씁니다.

export interface RecordDeps extends VaultDeps {
  qwen: Pick<Qwen, "model" | "matchConcept">;
}

export interface RecordedNode {
  name: string;
  // workspace 기준. 예: "vault/개념/곱의 미분법.md"
  file: string;
}

// 서버가 그대로 상태 코드와 학생에게 보일 문장으로 돌려줄 수 있게 둡니다.
export class RecordError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 500,
  ) {
    super(message);
    this.name = "RecordError";
  }
}

const MAX_RELATED = 3;

// 모델이 돌려준 답을 목차로 다시 거릅니다(pitfalls 4장, #19).
// 이름은 목차에 있는 이름이거나 학생의 개념 이름일 때만 씁니다. 모델이 새 이름을 지어도 노드 이름이 되지 못합니다.
// 이어진 개념은 목차에 없는 것, 자기 자신, 중복을 버리고 앞에서부터 3개까지.
export function filterMatch(concept: string, match: ConceptMatch, indexNames: string[]): ConceptMatch {
  const name = indexNames.includes(match.name) ? match.name : concept;
  const related: string[] = [];
  for (const r of Array.isArray(match.related) ? match.related : []) {
    if (typeof r !== "string" || r === name || !indexNames.includes(r) || related.includes(r)) continue;
    related.push(r);
    if (related.length >= MAX_RELATED) break;
  }
  return { name, related };
}

export async function recordSession(deps: RecordDeps, sessionId: string): Promise<RecordedNode> {
  // 1. 세션 읽기. 끝나지 않았으면 vault/를 만들지 않고 멈춥니다.
  const read = readSession(deps.workspaceDir, sessionId);
  if (!read.ok) {
    throw read.reason === "missing"
      ? new RecordError("학습 기록을 찾지 못했어요", 404)
      : new RecordError("학습 기록 파일이 깨져서 열 수 없어요", 500);
  }
  const session = read.session;
  if (session.step !== 6) throw new RecordError("끝나지 않은 학습은 기록하지 않아요", 409);

  // 모으기와 같은 공백 정리 함수를 씁니다. 따로 정리하면 "곱의  미분법"이 노드 둘로 갈라졌습니다(pitfalls 4장, #75).
  const concept = normalizeConceptName(session.record.concept ?? session.topic ?? "");
  if (!concept) throw new RecordError("개념 이름이 비어 있어 기록하지 못했어요", 500);

  // 2~3. 목차와 이름 맞추기. 노드를 쓰기 전에 부르므로 실패하면 아무 파일도 쓰지 않습니다.
  const index = readIndex(deps.workspaceDir);
  const names = parseIndexNames(index);
  let match: ConceptMatch = { name: concept, related: [] };
  // 목차가 비면 맞출 것이 없으므로 Qwen을 부르지 않습니다.
  if (names.length > 0) {
    const noop = () => {};
    match = await traced(
      deps.trace ?? noop,
      { scope: "graph", action: "match-concept", target: sessionId, model: deps.qwen.model, input: { concept, index } },
      async () => filterMatch(concept, await deps.qwen.matchConcept(concept, index), names),
      (result) => result,
    );
  }
  const name = match.name;

  // 4~5. 이전 세션들과 이번 세션을 끝난 순서로 줄 세웁니다.
  const previous = readFront(deps.workspaceDir, name);
  const ids = [...(previous?.sessions ?? [])];
  if (!ids.includes(session.id)) ids.push(session.id);
  const sessions = loadNodeSessions(deps.workspaceDir, ids, deps.now);
  // 이전 세션 파일을 읽지 못해도 수준이 내려가지 않도록 머리말의 수준과도 견줍니다.
  const level = higherLevel(previous?.level ?? "자료만 있음", levelOfSessions(sessions));
  // 다시 공부할 때 이번에 고르지 않은 이전의 이어진 개념도 남겨 선이 사라지지 않게 합니다.
  const related = [...match.related];
  for (const r of previous?.related ?? []) if (r !== name && !related.includes(r)) related.push(r);

  // 6. 노드 파일을 세션 기록으로 통째로 다시 씁니다.
  const file = nodeRelPath(name);
  // 읽지 못한 세션의 id도 머리말에서 지우지 않습니다(앞쪽에 둠).
  const sessionIds = [...ids.filter((id) => !sessions.some((s) => s.id === id)), ...sessions.map((s) => s.id)];
  const text = renderNode({ name, level, sessions, related, materials: materialsFor(deps.workspaceDir, name), sessionIds });
  writeTraced(deps, file, text, "write-node");

  // 7. 목차 줄을 바꾸거나 덧붙입니다.
  const latest = sessions[sessions.length - 1];
  const updated = latest?.date ?? sessionDate(session, deps.now);
  const summary = latest?.record.summary ?? null;
  writeTraced(deps, "vault/index.md", upsertIndexLine(index, name, indexLine(name, level, updated, summary)), "write-index");

  // 8. 일지에 한 줄 덧붙입니다.
  // 자료만 있음 노드를 처음 공부한 것도 있던 파일을 고친 것이라 "노드 고침"입니다.
  const made = previous ? "노드 고침" : "노드 만듦";
  writeTraced(deps, "vault/log.md", `- ${sessionDate(session, deps.now)} · ${session.id} · ${made}: [[${name}]]\n`, "append-log", true);

  return { name, file };
}
