// 지식 그래프(#/graph?node=<이름>). 보기 전용입니다: 그래프에서 학습을 시작하는 단추를 넣지 않습니다.
// 노드 위치와 선은 graph-layout.ts가 정하고, 여기서는 라이브러리 없이 SVG로 그리기만 합니다.
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, LEVELS, type GraphResponse, type Level, type NodeDetail } from "../api";
import { LevelDot } from "../components/Marks";
import { PenMascot } from "../components/PenMascot";
import { connectedTo, layoutGraph, type GraphLayout, type LayoutEdge } from "../graph-layout";
import "./graph.css";

// 불러오는 중과 실패를 다른 상태로 둡니다(pitfalls 6장, #23).
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

const LEVEL_CLASS: Record<Level, string> = {
  "스스로 설명함": "self",
  "도움받아 이해함": "helped",
  "자료만 있음": "material",
};

// 알약 노드의 크기(px). 누르는 영역은 최소 높이 44px를 지키도록 보이지 않는 사각형으로 넓힙니다.
const PILL_H = 36;
const HIT_H = 44;
const MAX_LABEL = 14;

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "처리하다가 문제가 생겼어요";
}

function nodeHref(name: string): string {
  return `#/graph?node=${encodeURIComponent(name)}`;
}

// 이름이 너무 길면 줄여 보이고, 전체 이름은 title과 읽어 주는 이름에 둡니다.
function shortLabel(name: string): string {
  const chars = [...name];
  return chars.length > MAX_LABEL ? `${chars.slice(0, MAX_LABEL - 1).join("")}…` : name;
}

// 글자 폭 어림(14px 글꼴). 한글은 글자 크기만큼, 영문과 숫자는 그보다 좁게 봅니다.
function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/\s/.test(ch)) width += 4;
    else if (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch)) width += 14;
    else if (/[A-Z0-9]/.test(ch)) width += 9;
    else width += 7.5;
  }
  return width;
}

// "2026-12-05" → "12월 5일"
function formatDay(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${Number(match[2])}월 ${Number(match[3])}일` : value;
}

function touches(edge: LayoutEdge, name: string | null): boolean {
  return name !== null && (edge.from === name || edge.to === name);
}

export function GraphPage({ node }: { node: string | null }) {
  const [graph, setGraph] = useState<Load<GraphResponse>>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    api.graph().then(
      (data) => alive && setGraph({ status: "ready", data }),
      (error) => alive && setGraph({ status: "error", message: errorText(error) }),
    );
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="graph-page">
      <section className="graph-main">
        <h1 className="graph-title">지식 그래프</h1>
        {graph.status === "loading" && <p className="graph-status">그래프를 불러오고 있어요.</p>}
        {graph.status === "error" && (
          <div className="notice-orange graph-error" role="alert">
            그래프를 불러오지 못했어요. {graph.message}
          </div>
        )}
        {graph.status === "ready" && graph.data.nodes.length === 0 && (
          <div className="empty-state graph-empty">
            <PenMascot pose="tilt" size={56} />
            <span>아직 그래프에 개념이 없어요. 설정에서 자료를 연결하거나 학습 하나를 마치면 여기에 쌓여요.</span>
          </div>
        )}
        {graph.status === "ready" && graph.data.nodes.length > 0 && <GraphView data={graph.data} selected={node} />}
      </section>
      {graph.status === "ready" && graph.data.nodes.length > 0 && (
        <NodePanel node={node} levels={new Map(graph.data.nodes.map((n) => [n.name, n.level]))} />
      )}
    </div>
  );
}

function GraphView({ data, selected }: { data: GraphResponse; selected: string | null }) {
  const layout = useMemo(() => layoutGraph(data.nodes), [data]);
  const total = LEVELS.reduce((sum, level) => sum + (data.counts[level] ?? 0), 0);
  const studied = (data.counts["스스로 설명함"] ?? 0) + (data.counts["도움받아 이해함"] ?? 0);

  return (
    <>
      <p className="graph-lead">
        개념 {total}개 가운데 {studied}개를 공부했어요. 개념을 누르면 그때의 기록을 볼 수 있어요.
      </p>
      <ul className="graph-counts" aria-label="이해 수준별 개념 수">
        {LEVELS.map((level) => (
          <li key={level}>
            <LevelDot level={level} />
            {level} {data.counts[level] ?? 0}
          </li>
        ))}
      </ul>
      <div className="graph-legend">
        <span>
          <svg width="28" height="8" aria-hidden="true">
            <line className="graph-edge solid" x1="0" y1="4" x2="28" y2="4" />
          </svg>
          이어진 개념
        </span>
        <span>
          <svg width="28" height="8" aria-hidden="true">
            <line className="graph-edge dashed" x1="0" y1="4" x2="28" y2="4" />
          </svg>
          같은 자료에서 나옴
        </span>
      </div>
      <GraphCanvas layout={layout} levels={new Map(data.nodes.map((n) => [n.name, n.level]))} selected={selected} />
    </>
  );
}

function GraphCanvas({
  layout,
  levels,
  selected,
}: {
  layout: GraphLayout;
  levels: Map<string, Level>;
  selected: string | null;
}) {
  // SVG의 viewBox를 실제 크기(px)에 맞춰 글자와 선이 늘어나지 않게 합니다.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!box) return;
    const update = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);

  const near = new Set(selected ? connectedTo(layout, selected) : []);
  const position = new Map(layout.nodes.map((n) => [n.name, { x: (n.x / 100) * size.w, y: (n.y / 100) * size.h }]));

  // 고른 노드에 닿는 선은 다른 선 위에 그립니다.
  const edges = [
    ...layout.dashed.map((edge) => ({ edge, kind: "dashed" })),
    ...layout.solid.map((edge) => ({ edge, kind: "solid" })),
  ].sort((a, b) => Number(touches(a.edge, selected)) - Number(touches(b.edge, selected)));

  function select(name: string) {
    window.location.hash = nodeHref(name);
  }

  return (
    <div className="graph-canvas" ref={setBox}>
      {size.w > 0 && (
        <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} role="group" aria-label="개념 그래프">
          {edges.map(({ edge, kind }) => {
            const a = position.get(edge.from)!;
            const b = position.get(edge.to)!;
            const on = touches(edge, selected);
            return (
              <line
                key={`${kind}:${edge.from}\n${edge.to}`}
                className={on ? `graph-edge ${kind} on` : `graph-edge ${kind}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
              />
            );
          })}
          {layout.nodes.map((n) => {
            const p = position.get(n.name)!;
            const level = levels.get(n.name) ?? "자료만 있음";
            const label = shortLabel(n.name);
            const isSelected = n.name === selected;
            const width = Math.round(30 + textWidth(label) + 14 + (isSelected ? 6 : 0));
            const left = -width / 2;
            const state = isSelected ? " selected" : near.has(n.name) ? " near" : "";
            return (
              <g
                key={n.name}
                className={`graph-node${state}`}
                transform={`translate(${p.x} ${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${n.name}, ${level}`}
                aria-pressed={isSelected}
                onClick={() => select(n.name)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    select(n.name);
                  }
                }}
              >
                <title>{n.name}</title>
                <rect className="graph-hit" x={left} y={-HIT_H / 2} width={width} height={HIT_H} />
                <rect className="graph-pill" x={left} y={-PILL_H / 2} width={width} height={PILL_H} rx={8} />
                <circle className={`graph-dot ${LEVEL_CLASS[level]}`} cx={left + 18} cy={0} r={4} />
                <text x={left + 30} y={0} dominantBaseline="central">
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function NodePanel({ node, levels }: { node: string | null; levels: Map<string, Level> }) {
  const [detail, setDetail] = useState<Load<NodeDetail> | null>(null);

  useEffect(() => {
    if (node === null) {
      setDetail(null);
      return;
    }
    let alive = true;
    setDetail({ status: "loading" });
    api.node(node).then(
      (data) => alive && setDetail({ status: "ready", data }),
      (error) => alive && setDetail({ status: "error", message: errorText(error) }),
    );
    return () => {
      alive = false;
    };
  }, [node]);

  return (
    <aside className="graph-panel" aria-label="고른 개념의 기록">
      {detail === null && <p className="graph-status">개념을 누르면 그때의 기록이 여기에 나와요.</p>}
      {detail?.status === "loading" && <p className="graph-status">기록을 불러오고 있어요.</p>}
      {detail?.status === "error" && (
        <div className="notice-orange" role="alert">
          기록을 불러오지 못했어요. {detail.message}
        </div>
      )}
      {/* 노드가 바뀌면 이전 기록 펼침을 닫도록 이름을 key로 둡니다. */}
      {detail?.status === "ready" && <NodeRecord key={detail.data.name} data={detail.data} levels={levels} />}
    </aside>
  );
}

function NodeRecord({ data, levels }: { data: NodeDetail; levels: Map<string, Level> }) {
  const day = formatDay(data.updated);
  const [showHistory, setShowHistory] = useState(false);
  const history = data.history ?? [];
  return (
    <>
      <span className={`graph-badge ${LEVEL_CLASS[data.level]}`}>{data.level}</span>
      <h2 className="graph-node-name">{data.name}</h2>
      {data.summary && <p className="graph-summary">{data.summary}</p>}

      {/* 학생이 쓴 설명은 요약하거나 다듬지 않고 그대로 보여 줍니다. */}
      <div className="graph-words">
        <p className="graph-words-label">내 설명 · 내가 쓴 그대로</p>
        {data.explanation ? (
          <p className="graph-words-text">{data.explanation}</p>
        ) : (
          <p className="graph-words-text empty">아직 내가 쓴 설명이 없어요.</p>
        )}
      </div>

      {data.firstThought && (
        <section className="graph-field">
          <h3>처음 생각</h3>
          <p>{data.firstThought}</p>
        </section>
      )}
      {data.openQuestion && (
        <section className="graph-field">
          <h3>남은 의문</h3>
          <p>{data.openQuestion}</p>
        </section>
      )}
      {day && (
        <section className="graph-field">
          <h3>기록한 날</h3>
          <p>{day}</p>
        </section>
      )}
      {data.sources.length > 0 && (
        <section className="graph-field">
          <h3>근거 자료</h3>
          <ul>
            {data.sources.map((source) => (
              <li key={source}>{source}</li>
            ))}
          </ul>
        </section>
      )}
      {data.related.length > 0 && (
        <section className="graph-field">
          <h3>이어진 개념</h3>
          <div className="graph-chips">
            {data.related.map((name) => {
              const level = levels.get(name);
              return (
                <a key={name} className="graph-chip" href={nodeHref(name)}>
                  {level && <LevelDot level={level} />}
                  {name}
                </a>
              );
            })}
          </div>
        </section>
      )}
      {history.length > 0 && (
        <section className="graph-field graph-history">
          <button
            type="button"
            className="graph-history-toggle"
            aria-expanded={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            {showHistory ? "이전 기록 접기" : `이전 기록 ${history.length}개 보기`}
          </button>
          {showHistory && (
            <ol className="graph-history-list">
              {history.map((entry) => (
                <li key={`${entry.sessionId}:${entry.date}`}>
                  <p className="graph-history-date">{formatDay(entry.date)}</p>
                  {/* 그때 쓴 설명도 다듬지 않고 그대로 보여 줍니다. */}
                  {entry.explanation ? (
                    <p className="graph-words-text">{entry.explanation}</p>
                  ) : (
                    <p className="graph-words-text empty">이때 쓴 설명이 없어요.</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}
