import type { Evidence, SessionRecord } from "../shared/types";

// 노드 마크다운과 목차 한 줄의 모양을 만드는 순수 함수, 이해 수준(spec 6.2, 6.3).
// 파일을 읽고 쓰는 일은 vault.ts가 합니다.

export type Level = "자료만 있음" | "도움받아 이해함" | "스스로 설명함";

// 낮은 것부터. 높은 쪽을 고를 때 이 순서를 씁니다.
export const LEVELS: readonly Level[] = ["자료만 있음", "도움받아 이해함", "스스로 설명함"];

export function isLevel(value: string): value is Level {
  return (LEVELS as readonly string[]).includes(value);
}

export function higherLevel(a: Level, b: Level): Level {
  return LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b;
}

// 노드에 들어갈 세션 하나. date는 끝난 한국 날짜입니다.
export interface NodeSession {
  id: string;
  date: string;
  record: SessionRecord;
}

// 이해 수준은 LLM이 아니라 코드가 정합니다. 세션 가운데 가장 높은 것이라 내려가지 않습니다.
export function levelOfSessions(sessions: NodeSession[]): Level {
  if (sessions.length === 0) return "자료만 있음";
  return sessions.some((s) => s.record.explainedAlone === true) ? "스스로 설명함" : "도움받아 이해함";
}

// ── 파일 이름 ──
// 쓸 수 없는 글자와 %를 %XX로 바꿔 되돌릴 수 있게 합니다. _로 바꾸면 a/b와 a_b가 한 파일이 됐습니다(pitfalls 4장, #21).
// 이름 끝의 공백과 마침표는 Windows가 지우므로 같은 방식으로 바꿉니다.

const UNSAFE = /[/\\:*?"<>|%\x00-\x1f\x7f]/g;

function hex(char: string): string {
  return "%" + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
}

export function nodeFileName(name: string): string {
  const safe = name.replace(UNSAFE, hex);
  const tail = /[ .]+$/.exec(safe);
  if (!tail) return `${safe}.md`;
  return `${safe.slice(0, tail.index)}${[...tail[0]].map(hex).join("")}.md`;
}

export function nameFromFileName(fileName: string): string {
  const base = fileName.endsWith(".md") ? fileName.slice(0, -3) : fileName;
  return base.replace(/%([0-9A-F]{2})/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16)));
}

// ── 머리말 ──
// 머리말에는 세션 id만 적고 본문은 매번 세션 기록(JSON)에서 다시 만듭니다.
// 이미 쓴 마크다운을 읽어 옮기면 학생 글 안의 "## 내 설명"이나 "---"에서 잘못 잘립니다(docs/modules/graph.md).

export interface FrontMatter {
  concept: string;
  level: Level;
  updated: string | null;
  sessions: string[];
  related: string[];
}

function renderFrontMatter(front: FrontMatter): string {
  return [
    "---",
    `concept: ${front.concept}`,
    `level: ${front.level}`,
    `updated: ${front.updated ?? "null"}`,
    `sessions: [${front.sessions.join(", ")}]`,
    `related: ${JSON.stringify(front.related)}`,
    "---",
  ].join("\n");
}

// 첫 줄의 "---"부터 다음 "---"까지만 읽습니다. 머리말 값에는 줄바꿈이 없어서
// 학생 글 안의 구분선이나 가짜 머리말은 그 뒤 본문에 있으므로 닿지 않습니다.
export function parseFrontMatter(markdown: string): FrontMatter | null {
  const lines = markdown.split("\n").map((line) => line.replace(/\r$/, ""));
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end < 0) return null;
  const values = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    const at = line.indexOf(": ");
    if (at > 0) values.set(line.slice(0, at), line.slice(at + 2));
  }
  const concept = values.get("concept");
  const level = values.get("level");
  if (!concept || !level || !isLevel(level)) return null;
  const updated = values.get("updated");
  const sessions = (values.get("sessions") ?? "[]").replace(/^\[|\]$/g, "").split(",").map((s) => s.trim()).filter(Boolean);
  let related: string[] = [];
  try {
    const parsed: unknown = JSON.parse(values.get("related") ?? "[]");
    if (Array.isArray(parsed)) related = parsed.filter((r): r is string => typeof r === "string");
  } catch {
    related = [];
  }
  return { concept, level, updated: updated && updated !== "null" ? updated : null, sessions, related };
}

// ── 근거 자료 ──

export interface MaterialSource {
  fileId: string;
  path: string;
}

// 세션의 근거(위치 포함)가 먼저, 그 밖의 자료가 뒤에 옵니다. 같은 자료(같은 id나 경로)는 한 번만 적습니다.
// 사진은 근거 경로가 사본(".png.md")이라 경로만으로는 겹침을 알 수 없어 id로도 견줍니다.
export function sourceLines(evidence: Evidence[], materials: MaterialSource[]): string[] {
  const lines: string[] = [];
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const e of evidence) {
    const line = e.where ? `${e.path} · ${e.where}` : e.path;
    if (!lines.includes(line)) lines.push(line);
    ids.add(e.fileId);
    paths.add(e.path);
  }
  for (const m of materials) {
    if (ids.has(m.fileId) || paths.has(m.path)) continue;
    ids.add(m.fileId);
    paths.add(m.path);
    lines.push(m.path);
  }
  return lines;
}

// ── 노드 본문 ──

const NOT_WRITTEN = "(적지 않음)";

function firstThoughtText(record: SessionRecord): string {
  const lines = [record.firstThought ?? NOT_WRITTEN];
  if (record.misconception) lines.push(`오개념: ${record.misconception}`);
  return lines.join("\n");
}

function sourcesText(lines: string[]): string {
  return lines.length > 0 ? lines.map((line) => `- ${line}`).join("\n") : "- 자료 근거 없음";
}

export interface NodeInput {
  name: string;
  level: Level;
  // 끝난 순서(오래된 것부터). 마지막이 최신
  sessions: NodeSession[];
  related: string[];
  // 수집함에서 이 개념이 나온 자료
  materials: MaterialSource[];
  // 머리말에 적을 세션 id. 파일이 사라져 읽지 못한 세션도 기록을 잃지 않게 남길 때 넘깁니다.
  sessionIds?: string[];
}

// 학생의 글(처음 생각, 설명, 남은 의문)은 JSON에서 꺼낸 그대로 넣습니다. 한 글자도 다듬지 않습니다.
export function renderNode(input: NodeInput): string {
  const latest = input.sessions[input.sessions.length - 1];
  if (!latest) return renderMaterialNode(input.name, input.materials.map((m) => m.path));
  const front = renderFrontMatter({
    concept: input.name,
    level: input.level,
    updated: latest.date,
    sessions: input.sessionIds ?? input.sessions.map((s) => s.id),
    related: input.related,
  });
  const r = latest.record;
  const sections = [
    `# ${input.name}`,
    `## 처음 생각\n${firstThoughtText(r)}`,
    `## 근거 자료\n${sourcesText(sourceLines(r.evidence, input.materials))}`,
    `## 내 설명\n${r.explanation ?? NOT_WRITTEN}`,
    `## 남은 의문\n${r.openQuestion ?? NOT_WRITTEN}`,
    `## 이어진 개념\n${input.related.length > 0 ? input.related.map((n) => `- [[${n}]]`).join("\n") : "(없음)"}`,
  ];
  // 이전 세션은 최근 것부터 적습니다.
  const previous = input.sessions.slice(0, -1).reverse();
  if (previous.length > 0) {
    sections.push("## 이전 기록");
    for (const s of previous) {
      sections.push(
        [
          `### ${s.date} · ${s.id}`,
          `**처음 생각**\n${firstThoughtText(s.record)}`,
          `**근거 자료**\n${sourcesText(sourceLines(s.record.evidence, []))}`,
          `**내 설명**\n${s.record.explanation ?? NOT_WRITTEN}`,
          `**남은 의문**\n${s.record.openQuestion ?? NOT_WRITTEN}`,
        ].join("\n\n"),
      );
    }
  }
  return `${front}\n${sections.join("\n\n")}\n`;
}

// 자료만 있음 노드. 학생 글이 없고 근거 자료만 있습니다.
export function renderMaterialNode(name: string, paths: string[]): string {
  const front = renderFrontMatter({ concept: name, level: "자료만 있음", updated: null, sessions: [], related: [] });
  return `${front}\n# ${name}\n\n## 근거 자료\n${sourcesText(paths)}\n`;
}

// ── 목차 ──

export const INDEX_HEADER = "# 목차\n";

// 정리 한 줄은 학생 글이지만 목차는 개념마다 한 줄이어야 해서 줄바꿈을 빈칸으로 바꿉니다.
// 줄바꿈이 남으면 학생 글이 "- [[이름]]"으로 시작하는 가짜 목차 줄이 될 수 있습니다.
export function indexLine(name: string, level: Level, updated: string | null, summary: string | null): string {
  const parts = [`- [[${name}]]`, level];
  if (level !== "자료만 있음") {
    if (updated) parts.push(updated);
    const oneLine = summary?.replace(/\s+/g, " ").trim();
    if (oneLine) parts.push(oneLine);
  }
  return parts.join(" · ");
}

const INDEX_LINE = /^- \[\[(.+?)\]\]/;

export function indexLineName(line: string): string | null {
  return INDEX_LINE.exec(line)?.[1] ?? null;
}

// "- [[이름]]"으로 시작하는 줄의 이름만 목차의 이름입니다. 줄 중간의 [[ ]]는 학생 글이라 세지 않습니다(pitfalls 4장, #19).
export function parseIndexNames(indexMarkdown: string): string[] {
  const names: string[] = [];
  for (const line of indexMarkdown.split(/\r?\n/)) {
    const name = indexLineName(line);
    if (name !== null && !names.includes(name)) names.push(name);
  }
  return names;
}

// 그 이름의 줄을 바꾸거나 끝에 덧붙입니다. 다른 줄의 순서는 그대로 둡니다.
export function upsertIndexLine(indexMarkdown: string, name: string, line: string): string {
  const lines = indexMarkdown.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  const at = lines.findIndex((l) => indexLineName(l) === name);
  if (at >= 0) {
    lines[at] = line;
  } else {
    // 머리말 바로 뒤에 처음 덧붙일 때는 빈 줄을 하나 둡니다("# 목차" + 빈 줄 + 한 줄).
    if (lines.length === 1) lines.push("");
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}
