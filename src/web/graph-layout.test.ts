import { expect, test } from "bun:test";
import { connectedTo, layoutGraph, NODE_H, NODE_W, type LayoutInput } from "./graph-layout";

function n(name: string, related: string[] = [], sameMaterial?: string[]): LayoutInput {
  return sameMaterial === undefined ? { name, related } : { name, related, sameMaterial };
}

function at(layout: ReturnType<typeof layoutGraph>, name: string) {
  const node = layout.nodes.find((x) => x.name === name);
  if (!node) throw new Error(`없는 노드: ${name}`);
  return node;
}

const TWELVE = [
  "곱의 미분법",
  "합과 차의 미분",
  "도함수",
  "함수의 극한",
  "멱함수의 미분",
  "상수항의 미분",
  "미분계수",
  "미분법",
  "등차수열",
  "등비수열",
  "일반항",
  "수열",
];

test("노드가 없으면 빈 배치, 하나면 가운데(x 50, y 50)", () => {
  expect(layoutGraph([])).toEqual({ nodes: [], center: null, solid: [], dashed: [] });
  const one = layoutGraph([n("곱의 미분법")]);
  expect(one.nodes).toEqual([{ name: "곱의 미분법", x: 50, y: 50 }]);
  expect(one.center).toBe("곱의 미분법");
});

test("선이 가장 많은 노드가 가운데에 온다", () => {
  const layout = layoutGraph([
    n("가", ["나", "다", "라"]),
    n("나", ["다"]),
    n("다"),
    n("라"),
    n("마"),
  ]);
  expect(layout.center).toBe("가");
  expect(at(layout, "가")).toEqual({ name: "가", x: 50, y: 50 });
  for (const name of ["나", "다", "라", "마"]) {
    const node = at(layout, name);
    expect(node.x === 50 && node.y === 50).toBe(false);
  }
});

test("선이 하나도 없으면 가운데를 비워 둔다", () => {
  const layout = layoutGraph([n("가"), n("나"), n("다"), n("라")]);
  expect(layout.center).toBeNull();
  for (const node of layout.nodes) expect(node.x === 50 && node.y === 50).toBe(false);
});

test("좌표는 모두 5~95 안이고 노드 12개가 겹치지 않는다", () => {
  // 가운데 노드가 있을 때와 없을 때 모두
  const withCenter = layoutGraph(TWELVE.map((name, i) => n(name, i === 0 ? TWELVE.slice(1, 4) : [])));
  const noCenter = layoutGraph(TWELVE.map((name) => n(name)));
  expect(withCenter.center).toBe("곱의 미분법");
  expect(noCenter.center).toBeNull();
  for (const layout of [withCenter, noCenter]) {
    expect(layout.nodes).toHaveLength(12);
    for (const node of layout.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(5);
      expect(node.x).toBeLessThanOrEqual(95);
      expect(node.y).toBeGreaterThanOrEqual(5);
      expect(node.y).toBeLessThanOrEqual(95);
    }
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const a = layout.nodes[i]!;
        const b = layout.nodes[j]!;
        const apart = Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H;
        expect(apart).toBe(true);
      }
    }
  }
});

test("같은 입력에는 같은 배치가 나오고, 입력 순서가 달라도 같다", () => {
  const input = [
    n("곱의 미분법", ["합과 차의 미분"], ["도함수", "미분법"]),
    n("합과 차의 미분", [], ["도함수"]),
    n("도함수", [], ["곱의 미분법", "합과 차의 미분", "미분법"]),
    n("미분법", ["도함수"], ["곱의 미분법"]),
    n("함수의 극한"),
  ];
  const first = layoutGraph(input);
  expect(layoutGraph(input)).toEqual(first);
  const shuffled = [input[3]!, input[0]!, input[4]!, input[2]!, input[1]!].map((x) => ({
    ...x,
    related: [...x.related].reverse(),
    sameMaterial: x.sameMaterial ? [...x.sameMaterial].reverse() : undefined,
  }));
  expect(layoutGraph(shuffled)).toEqual(first);
});

test("실선은 양쪽이 서로 가리켜도 하나이고, 없는 노드와 자기 자신을 가리키는 선은 버린다", () => {
  const layout = layoutGraph([n("가", ["나", "가", "없는 개념"]), n("나", ["가", "가"]), n("다")]);
  expect(layout.solid).toEqual([{ from: "가", to: "나" }]);
});

test("점선은 실선과 겹치는 쌍을 빼고 한 번만 세며, 없는 노드와 자기 자신은 버린다", () => {
  const layout = layoutGraph([
    n("가", ["나"], ["나", "다", "가", "없는 개념"]),
    n("나", [], ["가", "다"]),
    n("다", [], ["가", "나"]),
    // sameMaterial이 없는 노드도 받는다
    n("라", ["다"]),
  ]);
  expect(layout.solid).toEqual([
    { from: "가", to: "나" },
    { from: "다", to: "라" },
  ]);
  expect(layout.dashed).toEqual([
    { from: "가", to: "다" },
    { from: "나", to: "다" },
  ]);
});

test("실선이 없어도 점선으로 가운데 노드를 정한다", () => {
  const layout = layoutGraph([
    n("가", [], ["나", "다", "라"]),
    n("나", [], ["가"]),
    n("다", [], ["가"]),
    n("라", [], ["가"]),
  ]);
  expect(layout.solid).toEqual([]);
  expect(layout.center).toBe("가");
  expect(at(layout, "가")).toEqual({ name: "가", x: 50, y: 50 });
});

test("연결 수가 가장 많은 노드가 여럿이면 가운데를 비워 둔다", () => {
  // 가와 나가 둘 다 연결 2개
  const layout = layoutGraph([n("가", ["나", "다"]), n("나", ["라"]), n("다"), n("라")]);
  expect(layout.center).toBeNull();
  for (const node of layout.nodes) expect(node.x === 50 && node.y === 50).toBe(false);
  // 둘만 이어져 있으면 둘 다 연결 1개라 가운데가 없다
  expect(layoutGraph([n("가", ["나"]), n("나")]).center).toBeNull();
});

test("고른 노드와 이어진 노드는 실선과 점선을 모두 따라 찾는다", () => {
  const layout = layoutGraph([n("가", ["나"], ["다"]), n("나"), n("다"), n("라")]);
  expect(connectedTo(layout, "가")).toEqual(["나", "다"]);
  expect(connectedTo(layout, "다")).toEqual(["가"]);
  expect(connectedTo(layout, "라")).toEqual([]);
  expect(connectedTo(layout, "없는 개념")).toEqual([]);
});
