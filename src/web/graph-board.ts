// 지식 그래프 보드의 상자 나누기. 자료 하나가 상자 하나이고, 그 자료에서 나온 개념이 상자 안에 이해 수준과 함께 들어갑니다.
// 서버의 GET /api/library(자료마다 붙은 개념)와 GET /api/graph(개념마다 이해 수준)를 화면에서 엮기만 하고, 서버 형식은 바꾸지 않습니다.
import { LEVELS, type GraphNode, type Level, type LibraryFile } from "./api";
import { fileTitle } from "./progress";

export interface BoardConcept {
  name: string;
  level: Level;
  // 이 개념이 나온 자료 상자 수. 둘 이상이면 개념 카드에 숫자를 붙입니다.
  materials: number;
}

export interface BoardBox {
  path: string;
  title: string;
  kind: string;
  concepts: BoardConcept[];
  // 공부한 개념(자료만 있음이 아닌 것) 수
  learned: number;
}

export interface Board {
  boxes: BoardBox[];
  // 어느 자료에도 붙지 않은 개념: 자료 밖에서 공부해 학생이 정리한 것
  outside: BoardConcept[];
  counts: Record<Level, number>;
  total: number;
}

const LEVEL_ORDER: Record<Level, number> = { "스스로 설명함": 0, "도움받아 이해함": 1, "자료만 있음": 2 };

// 상자 머리에 붙이는 자료 종류
export function materialKind(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "PDF";
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return "사진";
  if (["txt", "md"].includes(ext)) return "메모";
  if (["hwp", "hwpx"].includes(ext)) return "HWP";
  if (["doc", "docx", "ppt", "pptx", "xls", "xlsx"].includes(ext)) return "문서";
  return "파일";
}

export function isLearned(level: Level): boolean {
  return level !== "자료만 있음";
}

function byLevel(a: BoardConcept, b: BoardConcept): number {
  return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
}

export function buildBoard(files: LibraryFile[], nodes: GraphNode[]): Board {
  const levels = new Map(nodes.map((n) => [n.name, n.level]));
  // 해설 자료는 튜터만 보므로 상자로 띄우지 않습니다(튜터 규칙 6). 개념이 없는 자료도 뺍니다.
  const shown = files.filter((f) => !f.tutorOnly && f.concepts.length > 0);

  const appearances = new Map<string, number>();
  for (const file of shown) for (const name of new Set(file.concepts)) appearances.set(name, (appearances.get(name) ?? 0) + 1);

  const concept = (name: string): BoardConcept => ({
    name,
    level: levels.get(name) ?? "자료만 있음",
    materials: appearances.get(name) ?? 0,
  });

  const boxes = shown.map((file) => {
    const concepts = [...new Set(file.concepts)].map(concept).sort(byLevel);
    return {
      path: file.path,
      title: fileTitle(file.path),
      kind: materialKind(file.path),
      concepts,
      learned: concepts.filter((c) => isLearned(c.level)).length,
    };
  });
  // 공부한 개념이 많은 자료를 앞에 둡니다. 같으면 자료 경로 순서.
  boxes.sort((a, b) => b.learned - a.learned || a.path.localeCompare(b.path));

  const outside = nodes.filter((n) => !appearances.has(n.name)).map((n) => concept(n.name)).sort(byLevel);

  const counts = Object.fromEntries(LEVELS.map((level) => [level, 0])) as Record<Level, number>;
  for (const n of nodes) counts[n.level] += 1;

  return { boxes, outside, counts, total: nodes.length };
}

export interface LinkedMaterial {
  path: string;
  title: string;
  shared: string[];
}

// 고른 자료와 개념을 함께 가진 다른 자료. 겹치는 개념이 많은 순서입니다.
export function linkedMaterials(board: Board, path: string): LinkedMaterial[] {
  const box = board.boxes.find((b) => b.path === path);
  if (!box) return [];
  const mine = new Set(box.concepts.map((c) => c.name));
  return board.boxes
    .filter((b) => b.path !== path)
    .map((b) => ({ path: b.path, title: b.title, shared: b.concepts.map((c) => c.name).filter((name) => mine.has(name)) }))
    .filter((m) => m.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length);
}

export function levelCounts(concepts: BoardConcept[]): Record<Level, number> {
  const counts = Object.fromEntries(LEVELS.map((level) => [level, 0])) as Record<Level, number>;
  for (const c of concepts) counts[c.level] += 1;
  return counts;
}
