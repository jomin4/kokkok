// 지식 그래프의 노드 위치와 선을 정하는 순수 함수(docs/modules/web.md "지식 그래프").
// 좌표는 그림 영역의 퍼센트(0~100)이고, 화면(GraphPage)이 실제 크기로 바꿔 그립니다.
// 같은 입력이면 입력 순서와 상관없이 같은 배치가 나오도록 이름 순서로만 줄 세웁니다.

export interface LayoutInput {
  name: string;
  // 실선: 기록할 때 정해진 이어진 개념
  related: string[];
  // 옅은 점선: 같은 자료에 함께 나온 개념. 없을 수도 있습니다.
  sameMaterial?: string[];
}

export interface LayoutNode {
  name: string;
  x: number;
  y: number;
}

// 선 하나. 이름 순서로 from < to 입니다.
export interface LayoutEdge {
  from: string;
  to: string;
}

export interface GraphLayout {
  // 이름 순서
  nodes: LayoutNode[];
  // 가운데에 놓인 노드. 연결 수가 가장 많은 노드가 하나일 때만 있습니다.
  center: string | null;
  solid: LayoutEdge[];
  // 실선과 겹치는 쌍은 빠져 있습니다(한 쌍이 둘 다면 실선만 그림, pitfalls #20).
  dashed: LayoutEdge[];
}

// 노드 하나가 차지하는 크기(퍼센트). 겹침을 따질 때 씁니다. 그림 영역 약 800×640px에서 알약 하나 크기입니다.
export const NODE_W = 16;
export const NODE_H = 7;

// 타원의 반지름. 가운데(50, 50)에서 좌표가 5~95를 넘지 않고 알약이 잘리지 않을 만큼 둡니다.
const RX = 38;
const RY = 40;
// 바깥 타원에는 14개까지 둡니다. 더 많으면 나머지를 안쪽 타원(크기 0.55)에 반 칸씩 엇갈려 놓습니다.
// 이 값이면 둘레의 노드 21개까지 겹치지 않습니다.
const MAX_OUTER = 14;
const INNER = 0.55;

// 지역 설정과 상관없이 늘 같은 순서가 되도록 글자 코드로 비교합니다.
function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\n${b}` : `${b}\n${a}`;
}

function toEdge(key: string): LayoutEdge {
  const [from = "", to = ""] = key.split("\n");
  return { from, to };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function layoutGraph(input: LayoutInput[]): GraphLayout {
  // 같은 이름이 두 번 오면 선을 합쳐 하나로 봅니다(어느 쪽이 먼저 와도 결과가 같게).
  const related = new Map<string, Set<string>>();
  const sameMaterial = new Map<string, Set<string>>();
  for (const node of input) {
    if (!related.has(node.name)) {
      related.set(node.name, new Set());
      sameMaterial.set(node.name, new Set());
    }
    for (const r of node.related) related.get(node.name)!.add(r);
    for (const s of node.sameMaterial ?? []) sameMaterial.get(node.name)!.add(s);
  }
  const names = [...related.keys()].sort(byName);

  // 실선: 양쪽이 서로 가리켜도 하나. 없는 노드와 자기 자신은 버립니다.
  const solidKeys = new Set<string>();
  for (const name of names) {
    for (const other of related.get(name)!) {
      if (other !== name && related.has(other)) solidKeys.add(pairKey(name, other));
    }
  }
  // 점선: 실선과 겹치는 쌍을 빼고 한 번만.
  const dashedKeys = new Set<string>();
  for (const name of names) {
    for (const other of sameMaterial.get(name)!) {
      if (other === name || !related.has(other)) continue;
      const key = pairKey(name, other);
      if (!solidKeys.has(key)) dashedKeys.add(key);
    }
  }
  const solid = [...solidKeys].sort(byName).map(toEdge);
  const dashed = [...dashedKeys].sort(byName).map(toEdge);

  // 연결 수: 실선과 점선을 합친 이웃 수
  const degree = new Map<string, number>(names.map((name) => [name, 0]));
  for (const edge of [...solid, ...dashed]) {
    degree.set(edge.from, degree.get(edge.from)! + 1);
    degree.set(edge.to, degree.get(edge.to)! + 1);
  }

  // 가운데 노드: 노드가 하나면 그 노드, 아니면 연결 수가 가장 많은 노드가 하나일 때만.
  // 억지로 고르면 다른 쌍의 선이 그 노드 뒤로 지나가 잘못 읽힙니다(pitfalls #20).
  let center: string | null = null;
  if (names.length === 1) {
    center = names[0]!;
  } else if (names.length > 1) {
    const max = Math.max(...degree.values());
    const top = names.filter((name) => degree.get(name) === max);
    if (max > 0 && top.length === 1) center = top[0]!;
  }

  // 나머지는 맨 위에서 시작해 시계 방향으로 타원 위에 놓습니다.
  const ring = names.filter((name) => name !== center);
  const outerCount = ring.length <= MAX_OUTER ? ring.length : Math.max(MAX_OUTER, Math.ceil(ring.length / (1 + INNER)));
  const innerCount = ring.length - outerCount;
  const placed = new Map<string, LayoutNode>();
  if (center) placed.set(center, { name: center, x: 50, y: 50 });
  ring.forEach((name, i) => {
    const outer = i < outerCount;
    const index = outer ? i : i - outerCount;
    const count = outer ? outerCount : innerCount;
    // 안쪽 타원은 반 칸 돌려 바깥 노드와 같은 방향에 서지 않게 합니다.
    const angle = -Math.PI / 2 + (outer ? 0 : Math.PI / count) + (2 * Math.PI * index) / count;
    const scale = outer ? 1 : INNER;
    placed.set(name, {
      name,
      x: round(50 + RX * scale * Math.cos(angle)),
      y: round(50 + RY * scale * Math.sin(angle)),
    });
  });

  return { nodes: names.map((name) => placed.get(name)!), center, solid, dashed };
}

// 고른 노드와 실선이나 점선으로 이어진 노드들(이름 순서)
export function connectedTo(layout: GraphLayout, name: string): string[] {
  const result = new Set<string>();
  for (const edge of [...layout.solid, ...layout.dashed]) {
    if (edge.from === name) result.add(edge.to);
    if (edge.to === name) result.add(edge.from);
  }
  return [...result].sort(byName);
}
