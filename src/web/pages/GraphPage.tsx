// 지식 그래프(#/graph?node=<이름>). 자료 하나가 상자 하나인 보드로, 정리되지 않은 자료에서 공부해 정리한 개념이 자료별로 쌓입니다.
// 보기 전용입니다: 그래프에서 학습을 시작하는 단추를 넣지 않습니다. 상자 나누기는 graph-board.ts가 합니다.
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, LEVELS, type GraphResponse, type Level, type LibraryResponse, type NodeDetail } from "../api";
import { LevelDot } from "../components/Marks";
import { PenMascot } from "../components/PenMascot";
import {
  buildBoard,
  isLearned,
  levelCounts,
  linkedMaterials,
  type Board,
  type BoardBox,
  type BoardConcept,
} from "../graph-board";
import "./graph.css";

// 불러오는 중과 실패를 다른 상태로 둡니다(pitfalls 6장, #23).
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

const LEVEL_CLASS: Record<Level, string> = {
  "스스로 설명함": "self",
  "도움받아 이해함": "helped",
  "자료만 있음": "material",
};

type Filter = "전체" | Level;

// 상자 하나에 먼저 보이는 개념 수. 나머지는 "+ N개"로 접습니다.
const SHOWN_PER_BOX = 4;

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "처리하다가 문제가 생겼어요";
}

function nodeHref(name: string): string {
  return `#/graph?node=${encodeURIComponent(name)}`;
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

// "2026-12-05" → "12월 5일"
function formatDay(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${Number(match[2])}월 ${Number(match[3])}일` : value;
}

export function GraphPage({ node }: { node: string | null }) {
  const [load, setLoad] = useState<Load<{ graph: GraphResponse; library: LibraryResponse }>>({ status: "loading" });
  const [filter, setFilter] = useState<Filter>("전체");
  const [material, setMaterial] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.graph(), api.library()]).then(
      ([graph, library]) => alive && setLoad({ status: "ready", data: { graph, library } }),
      (error) => alive && setLoad({ status: "error", message: errorText(error) }),
    );
    return () => {
      alive = false;
    };
  }, []);

  // 개념을 고르면(주소의 node) 자료 고르기는 풉니다.
  useEffect(() => {
    if (node !== null) setMaterial(null);
  }, [node]);

  const board = useMemo(
    () => (load.status === "ready" ? buildBoard(load.data.library.files, load.data.graph.nodes) : null),
    [load],
  );
  const levels = useMemo(
    () => new Map(load.status === "ready" ? load.data.graph.nodes.map((n) => [n.name, n.level] as const) : []),
    [load],
  );
  const empty = board !== null && board.boxes.length === 0 && board.outside.length === 0;

  function chooseMaterial(path: string) {
    setMaterial(path);
    // 개념 기록 대신 자료 정리를 보이도록 주소의 node를 지웁니다.
    if (node !== null) window.location.hash = "#/graph";
  }

  return (
    <div className="graph-page">
      <section className="graph-main">
        <header className="graph-head">
          <h1 className="graph-title">지식 그래프</h1>
          {board && !empty && <p className="graph-hint">자료 상자를 누르면 오른쪽에 정리돼요</p>}
        </header>
        {load.status === "loading" && <p className="graph-status">그래프를 불러오고 있어요.</p>}
        {load.status === "error" && (
          <div className="notice-orange graph-error" role="alert">
            그래프를 불러오지 못했어요. {load.message}
          </div>
        )}
        {empty && (
          <div className="empty-state graph-empty">
            <PenMascot pose="tilt" size={56} />
            <span>아직 그래프에 개념이 없어요. 설정에서 자료를 연결하거나 학습 하나를 마치면 여기에 쌓여요.</span>
          </div>
        )}
        {board && !empty && (
          <>
            <FilterBar board={board} filter={filter} onFilter={setFilter} />
            <BoardView board={board} filter={filter} node={node} material={material} onMaterial={chooseMaterial} />
          </>
        )}
      </section>
      {board && !empty && (
        <aside className="graph-panel" aria-label={node ? "고른 개념의 기록" : "고른 자료의 정리"}>
          {node !== null ? (
            <NodePanel node={node} levels={levels} />
          ) : material !== null && board.boxes.some((b) => b.path === material) ? (
            <MaterialPanel board={board} path={material} onMaterial={chooseMaterial} />
          ) : (
            <Overview board={board} />
          )}
        </aside>
      )}
    </div>
  );
}

function FilterBar({ board, filter, onFilter }: { board: Board; filter: Filter; onFilter: (f: Filter) => void }) {
  const options: { key: Filter; count: number }[] = [
    { key: "전체", count: board.total },
    ...LEVELS.map((level) => ({ key: level as Filter, count: board.counts[level] ?? 0 })),
  ];
  return (
    <div className="graph-filters" role="group" aria-label="이해 수준으로 보기">
      {options.map(({ key, count }) => (
        <button
          key={key}
          type="button"
          className={filter === key ? "graph-filter on" : "graph-filter"}
          aria-pressed={filter === key}
          onClick={() => onFilter(key)}
        >
          {key !== "전체" && <LevelDot level={key} />}
          {key} {count}
        </button>
      ))}
    </div>
  );
}

function BoardView({
  board,
  filter,
  node,
  material,
  onMaterial,
}: {
  board: Board;
  filter: Filter;
  node: string | null;
  material: string | null;
  onMaterial: (path: string) => void;
}) {
  const pass = (c: BoardConcept) => filter === "전체" || c.level === filter;
  const boxes = board.boxes.filter((b) => b.concepts.some(pass));
  const outside = board.outside.filter(pass);

  if (boxes.length === 0 && outside.length === 0) {
    return <p className="graph-status">이 수준의 개념은 아직 없어요.</p>;
  }

  return (
    <div className="kb">
      {boxes.map((box) => (
        <MaterialBox
          key={box.path}
          box={box}
          concepts={box.concepts.filter(pass)}
          node={node}
          selected={material === box.path}
          onSelect={() => onMaterial(box.path)}
        />
      ))}
      {outside.length > 0 && <OutsideBox concepts={outside} node={node} />}
    </div>
  );
}

function MaterialBox({
  box,
  concepts,
  node,
  selected,
  onSelect,
}: {
  box: BoardBox;
  concepts: BoardConcept[];
  node: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const percent = box.concepts.length ? (box.learned / box.concepts.length) * 100 : 0;
  return (
    <section className={selected ? "kb-box selected" : "kb-box"} aria-label={fileName(box.path)}>
      <button type="button" className="kb-box-head" onClick={onSelect} aria-pressed={selected}>
        <span className="kb-kind">{box.kind}</span>
        <span className="kb-box-title" title={box.path}>
          {fileName(box.path)}
        </span>
        <span className="kb-progress" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </span>
        <span className="kb-count" aria-label={`개념 ${box.concepts.length}개 가운데 ${box.learned}개 공부함`}>
          {box.learned}/{box.concepts.length}
        </span>
      </button>
      <ConceptList concepts={concepts} node={node} />
    </section>
  );
}

// 어느 자료에도 붙지 않은 개념. 자료 밖에서 공부해 학생이 정리한 것입니다.
function OutsideBox({ concepts, node }: { concepts: BoardConcept[]; node: string | null }) {
  return (
    <section className="kb-box outside" aria-label="내가 정리한 개념">
      <div className="kb-box-head static">
        <span className="kb-kind">정리</span>
        <span className="kb-box-title">내가 정리한 개념</span>
        <span className="kb-count">{concepts.filter((c) => isLearned(c.level)).length}개</span>
      </div>
      <ConceptList concepts={concepts} node={node} />
    </section>
  );
}

function ConceptList({ concepts, node }: { concepts: BoardConcept[]; node: string | null }) {
  const [open, setOpen] = useState(false);
  const hidden = concepts.length - SHOWN_PER_BOX;
  const shown = open || hidden <= 0 ? concepts : concepts.slice(0, SHOWN_PER_BOX);
  return (
    <div className="kb-cards">
      {shown.map((c) => (
        <ConceptCard key={c.name} concept={c} selected={c.name === node} />
      ))}
      {hidden > 0 && (
        <button type="button" className="kb-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "접기" : `+ ${hidden}개`}
        </button>
      )}
    </div>
  );
}

function ConceptCard({ concept, selected }: { concept: BoardConcept; selected: boolean }) {
  const cls = ["kb-card", LEVEL_CLASS[concept.level], selected ? "selected" : ""].join(" ").trim();
  return (
    <a
      className={cls}
      href={nodeHref(concept.name)}
      title={concept.name}
      aria-label={`${concept.name}, ${concept.level}${concept.materials > 1 ? `, 자료 ${concept.materials}개에 나옴` : ""}`}
      aria-current={selected ? "true" : undefined}
    >
      <LevelMark level={concept.level} />
      <span className="kb-card-name">{concept.name}</span>
      {concept.materials > 1 && (
        <span className="kb-card-badge" aria-hidden="true">
          {concept.materials}
        </span>
      )}
    </a>
  );
}

// 이해 수준 표시: 스스로 설명함은 체크, 도움받아 이해함은 반쯤 찬 원, 자료만 있음은 점선 원
function LevelMark({ level }: { level: Level }) {
  return (
    <svg className="kb-mark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {level === "스스로 설명함" && (
        <>
          <circle cx="9" cy="9" r="8" fill="currentColor" />
          <path d="M5.5 9.2l2.3 2.3 4.7-4.8" fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {level === "도움받아 이해함" && (
        <>
          <circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M9 1.8a7.2 7.2 0 0 0 0 14.4z" fill="currentColor" />
        </>
      )}
      {level === "자료만 있음" && (
        <circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.4 2.2" />
      )}
    </svg>
  );
}

function LevelSwatch({ level }: { level: Level }) {
  return <span className={`kb-swatch ${LEVEL_CLASS[level]}`} aria-hidden="true" />;
}

function LevelRows({ counts }: { counts: Record<Level, number> }) {
  return (
    <ul className="kb-levels">
      {LEVELS.map((level) => (
        <li key={level}>
          <LevelSwatch level={level} />
          <span>{level}</span>
          <strong>{counts[level] ?? 0}개</strong>
        </li>
      ))}
    </ul>
  );
}

// 아무것도 고르지 않았을 때: 전체 정리 정도와 표시의 뜻
function Overview({ board }: { board: Board }) {
  const studied = (board.counts["스스로 설명함"] ?? 0) + (board.counts["도움받아 이해함"] ?? 0);
  return (
    <>
      <p className="panel-label">한눈에 보기</p>
      <h2 className="graph-node-name">
        개념 {board.total}개 가운데 {studied}개를 정리했어요
      </h2>
      <p className="graph-summary">자료 {board.boxes.length}개에서 나온 개념이 자료별 상자에 쌓여 있어요.</p>
      <section className="graph-field">
        <h3>이해 수준</h3>
        <LevelRows counts={board.counts} />
      </section>
      <p className="graph-status">자료 상자를 누르면 그 자료의 정리가, 개념을 누르면 그때의 기록이 여기에 나와요.</p>
    </>
  );
}

function MaterialPanel({ board, path, onMaterial }: { board: Board; path: string; onMaterial: (path: string) => void }) {
  const box = board.boxes.find((b) => b.path === path)!;
  const linked = linkedMaterials(board, path);
  return (
    <>
      <p className="panel-label">선택한 자료</p>
      <h2 className="graph-node-name">{fileName(box.path)}</h2>
      <p className="graph-summary">
        {box.kind} · 개념 {box.concepts.length}개
      </p>
      <section className="graph-field">
        <h3>이해 수준</h3>
        <LevelRows counts={levelCounts(box.concepts)} />
      </section>
      <section className="graph-field">
        <h3>중심 개념</h3>
        <div className="graph-chips">
          {box.concepts.map((c) => (
            <a key={c.name} className="graph-chip" href={nodeHref(c.name)}>
              <LevelDot level={c.level} />
              {c.name}
            </a>
          ))}
        </div>
      </section>
      {linked.length > 0 && (
        <section className="graph-field">
          <h3>이어진 자료</h3>
          <ul className="kb-linked">
            {linked.map((m) => (
              <li key={m.path}>
                <button type="button" onClick={() => onMaterial(m.path)}>
                  <strong>{fileName(m.path)}</strong>
                  <span>
                    같이 나온 개념: {m.shared[0]}
                    {m.shared.length > 1 ? ` 외 ${m.shared.length - 1}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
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
    <>
      {detail === null && <p className="graph-status">개념을 누르면 그때의 기록이 여기에 나와요.</p>}
      {detail?.status === "loading" && <p className="graph-status">기록을 불러오고 있어요.</p>}
      {detail?.status === "error" && (
        <div className="notice-orange" role="alert">
          기록을 불러오지 못했어요. {detail.message}
        </div>
      )}
      {/* 노드가 바뀌면 이전 기록 펼침을 닫도록 이름을 key로 둡니다. */}
      {detail?.status === "ready" && <NodeRecord key={detail.data.name} data={detail.data} levels={levels} />}
    </>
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
