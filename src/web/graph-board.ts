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

// ── 겹쳐 보기 배치 ──
// 자료 상자를 한 줄에 몇 개씩 놓되, 개념을 함께 가진 이웃 상자는 겹쳐 놓고 함께 가진 개념을 겹친 곳에 둡니다.
// 개념은 화면에 한 번만 놓습니다(이웃이 아닌 자료와 함께 가진 개념은 먼저 나온 상자에 두고 자료 수 숫자로 알립니다).

export const LAYOUT = {
  margin: 28,
  perRow: 4,
  // 겹치지 않는 이웃 상자 사이 간격
  gap: 44,
  rowGap: 64,
  // 상자 머리(알약) 높이와 그 아래 여백. 카드는 이만큼 아래에서 시작합니다.
  head: 64,
  // 한 줄 안에서 홀수 번째 상자를 이만큼 내려 머리끼리 겹치지 않게 합니다.
  stagger: 64,
  headerWidth: 300,
  cardH: 44,
  cardGap: 14,
  zonePad: 16,
  minOwn: 150,
  minOverlap: 140,
  maxCard: 210,
  perZone: 3,
  moreH: 32,
  pad: 18,
} as const;

export interface PlacedBox {
  // 내가 정리한 개념 상자는 path가 null
  path: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  // 한 곳에 셋을 넘어 접히는 개념 수(펼친 상자는 보이지만 "접기" 칩을 위해 셉니다)와 칩 위치
  hidden: number;
  expanded: boolean;
  more: { x: number; y: number } | null;
  // 이 상자의 개념인데 다른 상자에 놓인 수(이 상자에 카드가 하나도 없을 때 안내에 씁니다)
  elsewhere: number;
  // 이 상자 안(겹친 곳 포함)에 놓인 카드 수
  placed: number;
}

export interface PlacedCard {
  name: string;
  level: Level;
  materials: number;
  x: number;
  y: number;
  w: number;
  // 겹친 곳에 놓인 카드면 두 상자의 path
  boxes: (string | null)[];
}

export interface OverlapLayout {
  width: number;
  height: number;
  boxes: PlacedBox[];
  cards: PlacedCard[];
  // 이어진 개념(그래프 기록의 related) 가운데 양쪽 카드가 다 놓인 것
  lines: { from: string; to: string }[];
}

// 글자 폭 어림(14px 굵은 글꼴). 한글은 글자 크기만큼, 영문과 숫자는 그보다 좁게 봅니다.
export function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/\s/.test(ch)) width += 4;
    else if (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch)) width += 14.5;
    else if (/[A-Z0-9]/.test(ch)) width += 9;
    else width += 7.5;
  }
  return width;
}

// 수준 표시(18) + 사이(8) + 좌우 여백(24)
export function cardWidth(name: string): number {
  return Math.min(LAYOUT.maxCard, Math.ceil(50 + textWidth(name)));
}

interface Zone {
  cards: BoardConcept[];
  width: number;
}

function zoneOf(cards: BoardConcept[], min: number): Zone {
  const widest = Math.max(0, ...cards.map((c) => cardWidth(c.name)));
  return { cards, width: Math.max(min, widest + LAYOUT.zonePad * 2) };
}

function shared(a: BoardBox, b: BoardBox): Set<string> {
  const names = new Set(a.concepts.map((c) => c.name));
  return new Set(b.concepts.map((c) => c.name).filter((n) => names.has(n)));
}

// 함께 가진 개념이 많은 상자가 이웃하도록 줄을 세웁니다. 줄의 양 끝 가운데 더 많이 겹치는 쪽에 붙이고,
// 어느 쪽과도 겹치지 않으면 뒤에 붙입니다. 같으면 보드 순서(공부한 개념이 많은 순).
export function chainOrder(boxes: BoardBox[]): BoardBox[] {
  const left = [...boxes];
  const order: BoardBox[] = [];
  while (left.length > 0) {
    if (order.length === 0) {
      order.push(left.shift()!);
      continue;
    }
    const head = order[0];
    const tail = order[order.length - 1];
    let best = -1;
    let bestCount = 0;
    let atHead = false;
    left.forEach((b, i) => {
      const toTail = shared(tail, b).size;
      const toHead = order.length > 1 ? shared(head, b).size : 0;
      if (toTail > bestCount) {
        best = i;
        bestCount = toTail;
        atHead = false;
      }
      if (toHead > bestCount) {
        best = i;
        bestCount = toHead;
        atHead = true;
      }
    });
    if (best === -1) order.push(left.shift()!);
    else if (atHead) order.unshift(left.splice(best, 1)[0]);
    else order.push(left.splice(best, 1)[0]);
  }
  return order;
}

interface Slot {
  box: BoardBox | null;
  concepts: BoardConcept[];
}

export function overlapLayout(
  board: Board,
  related: Map<string, string[]> = new Map(),
  // 학생이 "+ N개"로 펼친 자료 상자의 path. 펼친 상자의 칸(겹친 곳 포함)은 개념을 모두 보입니다.
  expanded: Set<string> = new Set(),
): OverlapLayout {
  const L = LAYOUT;
  const slots: Slot[] = chainOrder(board.boxes).map((box) => ({ box, concepts: box.concepts }));
  if (board.outside.length > 0) slots.push({ box: null, concepts: board.outside });

  const placedNames = new Set<string>();
  const boxes: PlacedBox[] = [];
  const cards: PlacedCard[] = [];
  let rowTop: number = L.margin;
  let width = 0;

  for (let start = 0; start < slots.length; start += L.perRow) {
    const row = slots.slice(start, start + L.perRow);
    // 이웃과 겹치는지, 겹친 곳에 놓을 개념
    // 한 개념이 두 쌍에 걸치면 앞 쌍의 겹친 곳에 한 번만 둡니다.
    const between: BoardConcept[][] = row.slice(0, -1).map((slot, i) => {
      const next = row[i + 1];
      if (!slot.box || !next.box) return [];
      const both = shared(slot.box, next.box);
      const here = slot.concepts.filter((c) => both.has(c.name) && !placedNames.has(c.name));
      here.forEach((c) => placedNames.add(c.name));
      return here;
    });
    const own = row.map((slot) => {
      const mine = slot.concepts.filter((c) => !placedNames.has(c.name));
      mine.forEach((c) => placedNames.add(c.name));
      return mine;
    });

    const overlapZones = between.map((cs) => (cs.length > 0 ? zoneOf(cs, L.minOverlap) : null));
    const ownZones = own.map((cs) => zoneOf(cs, L.minOwn));

    // 머리 알약이 들어가도록 상자 폭을 맞춥니다(모자라면 자기 칸을 넓힘).
    row.forEach((_, i) => {
      const leftW = overlapZones[i - 1]?.width ?? 0;
      const rightW = overlapZones[i]?.width ?? 0;
      const need = L.headerWidth + 32 - leftW - rightW;
      if (ownZones[i].width < need) ownZones[i].width = need;
    });

    // 가로 위치
    const xs: number[] = [];
    let x = L.margin;
    row.forEach((_, i) => {
      xs.push(x);
      const w = (overlapZones[i - 1]?.width ?? 0) + ownZones[i].width + (overlapZones[i]?.width ?? 0);
      x += overlapZones[i] ? w - overlapZones[i]!.width : w + L.gap;
    });
    const tops = row.map((_, i) => rowTop + (i % 2 === 1 ? L.stagger : 0));

    const isOpen = (slot: Slot) => !!slot.box && expanded.has(slot.box.path);
    const stack = (zone: Zone, zoneX: number, top: number, owners: (string | null)[], open: boolean) => {
      const shown = open ? zone.cards : zone.cards.slice(0, L.perZone);
      shown.forEach((c, k) => {
        const w = Math.min(cardWidth(c.name), zone.width - L.zonePad * 2);
        cards.push({
          name: c.name,
          level: c.level,
          materials: c.materials,
          x: zoneX + (zone.width - w) / 2,
          y: top + k * (L.cardH + L.cardGap),
          w,
          boxes: owners,
        });
      });
      const bottom = top + shown.length * (L.cardH + L.cardGap) - (shown.length ? L.cardGap : 0);
      return { bottom, hidden: Math.max(0, zone.cards.length - L.perZone) };
    };

    // 겹친 곳: 두 상자 머리 아래에서 시작
    const overlapResults = overlapZones.map((zone, i) => {
      if (!zone) return null;
      const zoneX = xs[i + 1];
      const top = Math.max(tops[i], tops[i + 1]) + L.head;
      return stack(zone, zoneX, top, [row[i].box?.path ?? null, row[i + 1].box?.path ?? null], isOpen(row[i]) || isOpen(row[i + 1]));
    });

    let rowBottom = rowTop;
    row.forEach((slot, i) => {
      const leftW = overlapZones[i - 1]?.width ?? 0;
      const ownX = xs[i] + leftW;
      const top = tops[i];
      const ownResult = stack(ownZones[i], ownX, top + L.head, [slot.box?.path ?? null], isOpen(slot));
      // 겹친 곳에서 넘친 개념은 왼쪽 상자의 "+ N개"로 셉니다.
      const hidden = ownResult.hidden + (overlapResults[i]?.hidden ?? 0);
      let bottom = Math.max(
        ownResult.bottom,
        overlapResults[i - 1]?.bottom ?? 0,
        overlapResults[i]?.bottom ?? 0,
        top + L.head + L.cardH,
      );
      let more: PlacedBox["more"] = null;
      if (hidden > 0) {
        more = { x: ownX + ownZones[i].width / 2, y: ownResult.bottom + L.cardGap };
        bottom = Math.max(bottom, more.y + L.moreH);
      }
      const w = leftW + ownZones[i].width + (overlapZones[i]?.width ?? 0);
      const h = bottom + L.pad - top;
      const inside = ownZones[i].cards.length + (overlapZones[i - 1]?.cards.length ?? 0) + (overlapZones[i]?.cards.length ?? 0);
      boxes.push({
        path: slot.box?.path ?? null,
        x: xs[i],
        y: top,
        w,
        h,
        hidden,
        expanded: isOpen(slot),
        more,
        elsewhere: slot.concepts.length - inside,
        placed: inside,
      });
      rowBottom = Math.max(rowBottom, top + h);
      width = Math.max(width, xs[i] + w);
    });

    // 겹친 두 상자는 겹친 곳의 카드를 함께 덮어야 하므로 바닥을 맞춥니다.
    const rowBoxes = boxes.slice(boxes.length - row.length);
    overlapZones.forEach((zone, i) => {
      if (!zone) return;
      const a = rowBoxes[i];
      const b = rowBoxes[i + 1];
      const bottom = Math.max(a.y + a.h, b.y + b.h);
      a.h = bottom - a.y;
      b.h = bottom - b.y;
    });

    rowTop = rowBottom + L.rowGap;
  }

  const onCanvas = new Set(cards.map((c) => c.name));
  const seen = new Set<string>();
  const lines: OverlapLayout["lines"] = [];
  for (const [from, tos] of related) {
    for (const to of tos) {
      if (from === to || !onCanvas.has(from) || !onCanvas.has(to)) continue;
      const key = [from, to].sort().join("\n");
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ from, to });
    }
  }

  return {
    width: width + L.margin,
    height: (boxes.length ? Math.max(...boxes.map((b) => b.y + b.h)) : 0) + L.margin,
    boxes,
    cards,
    lines,
  };
}
