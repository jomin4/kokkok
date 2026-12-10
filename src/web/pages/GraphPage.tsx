// 지식 그래프(#/graph?node=<이름>). 자료 하나가 상자 하나인 보드로, 정리되지 않은 자료에서 공부해 정리한 개념이 자료별로 쌓입니다.
// 보기 전용입니다: 그래프에서 학습을 시작하는 단추를 넣지 않습니다. 상자 나누기는 graph-board.ts가 합니다.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, ApiError, LEVELS, type GraphResponse, type Level, type LibraryResponse, type NodeDetail } from "../api";
import { LevelDot } from "../components/Marks";
import { PenMascot } from "../components/PenMascot";
import {
  buildBoard,
  isLearned,
  levelCounts,
  linkedMaterials,
  LAYOUT,
  overlapLayout,
  type Board,
  type BoardBox,
  type BoardConcept,
  type OverlapLayout,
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
// 겹쳐 보기: 자료 상자를 겹쳐 놓고 함께 가진 개념을 겹친 곳에 두는 한눈 보기. 펼쳐 보기: 자료 상자를 칸반처럼 늘어놓은 화면.
type Mode = "overlap" | "spread";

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
  const [mode, setMode] = useState<Mode>("overlap");
  // 펼쳐 보기로 열면서 보이게 할 상자
  const [focus, setFocus] = useState<{ path: string; at: number } | null>(null);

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
  const layout = useMemo(() => {
    if (!board || load.status !== "ready") return null;
    return overlapLayout(board, new Map(load.data.graph.nodes.map((n) => [n.name, n.related])));
  }, [board, load]);

  function chooseMaterial(path: string) {
    setMaterial(path);
    // 개념 기록 대신 자료 정리를 보이도록 주소의 node를 지웁니다.
    if (node !== null) window.location.hash = "#/graph";
  }

  // 겹쳐 보기에서 자료 상자를 누르면 펼쳐 보기로 열고 그 상자를 보여 줍니다.
  function openMaterial(path: string) {
    chooseMaterial(path);
    setMode("spread");
    setFocus({ path, at: Date.now() });
  }

  return (
    <div className="graph-page">
      <section className="graph-main">
        <header className="graph-head">
          <h1 className="graph-title">지식 그래프</h1>
          {board && !empty && (
            <div className="graph-head-side">
              <p className="graph-hint">
                {mode === "overlap" ? "자료 상자를 누르면 칸반으로 열려요" : "자료 상자를 누르면 오른쪽에 정리돼요"}
              </p>
              <div className="graph-modes" role="group" aria-label="보기 방식">
                <button type="button" aria-pressed={mode === "overlap"} onClick={() => setMode("overlap")}>
                  겹쳐 보기
                </button>
                <button type="button" aria-pressed={mode === "spread"} onClick={() => setMode("spread")}>
                  펼쳐 보기
                </button>
              </div>
            </div>
          )}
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
            {mode === "overlap" && layout ? (
              <OverlapView board={board} layout={layout} filter={filter} node={node} onOpen={openMaterial} />
            ) : (
              <BoardView
                board={board}
                filter={filter}
                node={node}
                material={material}
                focus={focus}
                onMaterial={chooseMaterial}
              />
            )}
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
  focus,
  onMaterial,
}: {
  board: Board;
  filter: Filter;
  node: string | null;
  material: string | null;
  focus: { path: string; at: number } | null;
  onMaterial: (path: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus || !ref.current) return;
    const target = [...ref.current.querySelectorAll<HTMLElement>("[data-path]")].find((el) => el.dataset.path === focus.path);
    target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focus]);
  const pass = (c: BoardConcept) => filter === "전체" || c.level === filter;
  const boxes = board.boxes.filter((b) => b.concepts.some(pass));
  const outside = board.outside.filter(pass);

  if (boxes.length === 0 && outside.length === 0) {
    return <p className="graph-status">이 수준의 개념은 아직 없어요.</p>;
  }

  return (
    <div className="kb" ref={ref}>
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
    <section className={selected ? "kb-box selected" : "kb-box"} aria-label={fileName(box.path)} data-path={box.path}>
      <button type="button" className="kb-box-head" onClick={onSelect} aria-pressed={selected}>
        <BoxHeadParts box={box} percent={percent} />
      </button>
      <ConceptList concepts={concepts} node={node} />
    </section>
  );
}

function BoxHeadParts({ box, percent }: { box: BoardBox; percent: number }) {
  return (
    <>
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
    </>
  );
}

// ── 겹쳐 보기 ──
// 반투명한 자료 상자를 겹쳐 놓아, 두 자료가 함께 가진 개념이 겹친 곳에 보입니다. 이어진 개념은 선으로 잇습니다.
// 자리는 graph-board.ts의 overlapLayout이 정하고 여기서는 그리기만 합니다.

const MINIMAP_W = 168;

function OverlapView({
  board,
  layout,
  filter,
  node,
  onOpen,
}: {
  board: Board;
  layout: OverlapLayout;
  filter: Filter;
  node: string | null;
  onOpen: (path: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, top: 0, width: 0, height: 0 });
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const update = () => setView({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  const byPath = new Map(board.boxes.map((b) => [b.path, b]));
  const cardAt = new Map(layout.cards.map((c) => [c.name, c]));
  const pass = (level: Level) => filter === "전체" || level === filter;
  const center = (name: string) => {
    const c = cardAt.get(name)!;
    return { x: c.x + c.w / 2, y: c.y + LAYOUT.cardH / 2 };
  };
  // 상자가 다 보일 만큼 좁거나 짧으면 미니맵을 띄우지 않습니다.
  const needsMap = view.width > 0 && (layout.width > view.width + 4 || layout.height > view.height + 4);

  return (
    <div className="ov-wrap">
      <div className="ov-viewport" ref={viewport}>
        <div className="ov-canvas" style={{ width: layout.width, height: layout.height }}>
          <svg className="ov-lines" width={layout.width} height={layout.height} aria-hidden="true">
            <defs>
              <pattern id="ov-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M24 0H0V24" fill="none" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#ov-grid)" />
            {layout.lines.map(({ from, to }) => {
              const a = center(from);
              const b = center(to);
              const on = node === from || node === to;
              return <line key={`${from}\n${to}`} className={on ? "ov-line on" : "ov-line"} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </svg>

          {layout.boxes.map((placed) => {
            const box = placed.path ? byPath.get(placed.path) : undefined;
            const style: CSSProperties = { left: placed.x, top: placed.y, width: placed.w, height: placed.h };
            return (
              <section
                key={placed.path ?? "outside"}
                className={box ? "ov-box" : "ov-box outside"}
                style={style}
                aria-label={box ? fileName(box.path) : "내가 정리한 개념"}
              >
                {box ? (
                  <button type="button" className="kb-box-head ov-head" onClick={() => onOpen(box.path)} title="칸반으로 열기">
                    <BoxHeadParts box={box} percent={box.concepts.length ? (box.learned / box.concepts.length) * 100 : 0} />
                  </button>
                ) : (
                  <div className="kb-box-head static ov-head">
                    <span className="kb-kind">정리</span>
                    <span className="kb-box-title">내가 정리한 개념</span>
                  </div>
                )}
                {placed.placed === 0 && placed.elsewhere > 0 && (
                  <p className="ov-elsewhere">개념 {placed.elsewhere}개가 모두 다른 자료 상자에 함께 있어요</p>
                )}
              </section>
            );
          })}

          {layout.cards.map((card) => (
            <ConceptCard
              key={card.name}
              concept={card}
              selected={card.name === node}
              dim={!pass(card.level)}
              style={{ left: card.x, top: card.y, width: card.w }}
            />
          ))}

          {layout.boxes.map(
            (placed) =>
              placed.more && (
                <button
                  key={`more:${placed.path ?? "outside"}`}
                  type="button"
                  className="kb-more ov-more"
                  style={{ left: placed.more.x, top: placed.more.y }}
                  onClick={() => (placed.path ? onOpen(placed.path) : undefined)}
                  disabled={!placed.path}
                  aria-label={`개념 ${placed.hidden}개 더 보기`}
                >
                  + {placed.hidden}개
                </button>
              ),
          )}
        </div>
      </div>
      {needsMap && <Minimap layout={layout} view={view} onJump={(left, top) => viewport.current?.scrollTo({ left, top, behavior: "smooth" })} />}
    </div>
  );
}

// 보드 전체를 줄여 보이고, 지금 보이는 곳을 사각형으로 표시합니다. 누르면 그곳으로 옮깁니다.
function Minimap({
  layout,
  view,
  onJump,
}: {
  layout: OverlapLayout;
  view: { left: number; top: number; width: number; height: number };
  onJump: (left: number, top: number) => void;
}) {
  const scale = MINIMAP_W / layout.width;
  const h = layout.height * scale;
  return (
    <svg
      className="ov-minimap"
      width={MINIMAP_W}
      height={h}
      role="img"
      aria-label="보드 전체 미리 보기"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left) / scale - view.width / 2;
        const y = (event.clientY - rect.top) / scale - view.height / 2;
        onJump(Math.max(0, x), Math.max(0, y));
      }}
    >
      {layout.boxes.map((b) => (
        <rect key={b.path ?? "outside"} className="ov-mini-box" x={b.x * scale} y={b.y * scale} width={b.w * scale} height={b.h * scale} rx="2" />
      ))}
      {layout.cards.map((c) => (
        <rect
          key={c.name}
          className={`ov-mini-card ${LEVEL_CLASS[c.level]}`}
          x={c.x * scale}
          y={c.y * scale}
          width={c.w * scale}
          height={LAYOUT.cardH * scale}
          rx="1.5"
        />
      ))}
      <rect
        className="ov-mini-view"
        x={view.left * scale}
        y={view.top * scale}
        width={Math.min(view.width, layout.width) * scale}
        height={Math.min(view.height, layout.height) * scale}
      />
    </svg>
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

function ConceptCard({
  concept,
  selected,
  dim = false,
  style,
}: {
  concept: BoardConcept;
  selected: boolean;
  // 걸러 보기에 맞지 않는 개념(겹쳐 보기에서는 자리를 지키고 흐리게만 합니다)
  dim?: boolean;
  // 겹쳐 보기에서 놓을 자리
  style?: CSSProperties;
}) {
  const cls = ["kb-card", LEVEL_CLASS[concept.level], selected ? "selected" : "", dim ? "dim" : "", style ? "ov-card" : ""]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    <a
      style={style}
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
