// 지식 그래프(#/graph?node=<이름>). 반투명한 자료 상자를 겹쳐 놓은 캔버스 하나로, 정리되지 않은 자료에서 공부해 정리한 개념이 자료별로 쌓입니다.
// 개념을 함께 가진 자료는 상자가 겹치고 그 개념은 겹친 곳에 놓입니다. 캔버스는 끌어서 옮기고 확대·축소합니다.
// 보기 전용입니다: 그래프에서 학습을 시작하는 단추를 넣지 않습니다. 자리는 graph-board.ts의 overlapLayout이 정합니다.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { api, ApiError, LEVELS, type GraphResponse, type Level, type LibraryResponse, type NodeDetail } from "../api";
import { LevelDot } from "../components/Marks";
import { PenMascot } from "../components/PenMascot";
import {
  buildBoard,
  LAYOUT,
  levelCounts,
  linkedMaterials,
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
  // "+ N개"로 펼친 자료 상자
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [panelOpen, setPanelOpen] = useState(true);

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

  // 개념을 고르면(주소의 node) 자료 고르기는 풀고, 닫아 둔 패널을 엽니다.
  useEffect(() => {
    if (node !== null) {
      setMaterial(null);
      setPanelOpen(true);
    }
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
    return overlapLayout(board, new Map(load.data.graph.nodes.map((n) => [n.name, n.related])), expanded);
  }, [board, load, expanded]);

  function chooseMaterial(path: string) {
    setMaterial(path);
    setPanelOpen(true);
    // 개념 기록 대신 자료 정리를 보이도록 주소의 node를 지웁니다.
    if (node !== null) window.location.hash = "#/graph";
  }

  function toggleExpanded(path: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const showPanel = board !== null && !empty && panelOpen;

  return (
    <div className={showPanel ? "graph-page" : "graph-page no-panel"}>
      <section className="graph-main">
        <header className="graph-head">
          <h1 className="graph-title">지식 그래프</h1>
          {board && !empty && <p className="graph-hint">끌어서 옮기고 Ctrl + 휠로 확대·축소해요 · 자료 상자를 누르면 오른쪽에 정리돼요</p>}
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
        {board && !empty && layout && (
          <>
            <FilterBar board={board} filter={filter} onFilter={setFilter} />
            <Canvas
              board={board}
              layout={layout}
              filter={filter}
              node={node}
              material={material}
              onMaterial={chooseMaterial}
              onToggle={toggleExpanded}
              panelOpen={showPanel}
              onOpenPanel={() => setPanelOpen(true)}
            />
          </>
        )}
      </section>
      {showPanel && (
        <aside className="graph-panel" aria-label={node ? "고른 개념의 기록" : "고른 자료의 정리"}>
          <button type="button" className="graph-panel-close" onClick={() => setPanelOpen(false)} aria-label="정보 패널 닫기" title="패널 닫기">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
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

// ── 캔버스 ──
// 모눈 위에 반투명한 자료 상자를 겹쳐 그립니다. 빈 곳을 끌면 옮기고, Ctrl(또는 ⌘) + 휠이나 아래 단추로 확대·축소합니다.

const MINIMAP_W = 168;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;
// 이만큼 넘게 움직이면 끌기로 보고, 손을 뗄 때 누르기를 막습니다.
const DRAG_PX = 4;

interface View {
  x: number;
  y: number;
  k: number;
}

function clampZoom(k: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
}

function Canvas({
  board,
  layout,
  filter,
  node,
  material,
  onMaterial,
  onToggle,
  panelOpen,
  onOpenPanel,
}: {
  board: Board;
  layout: OverlapLayout;
  filter: Filter;
  node: string | null;
  material: string | null;
  onMaterial: (path: string) => void;
  onToggle: (path: string) => void;
  panelOpen: boolean;
  onOpenPanel: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const drag = useRef<{ id: number; sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null);
  // 끌기를 마친 직후 잠깐 동안의 누르기는 막습니다(끌기 뒤에 누르기가 오지 않을 때 다음 누르기를 먹지 않도록 시간으로 둡니다).
  const suppressUntil = useRef(0);

  const fit = useCallback(
    (w: number, h: number): View => {
      const k = clampZoom(Math.min(1, (w - 48) / layout.width, (h - 48) / layout.height));
      return { k, x: Math.max(24, (w - layout.width * k) / 2), y: 24 };
    },
    [layout.width, layout.height],
  );

  // 칸 크기를 재고, 처음 한 번 보드 전체가 들어오게 맞춥니다.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (view === null && size.w > 0) setView(fit(size.w, size.h));
  }, [size, view, fit]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      if (!v) return v;
      const k = clampZoom(v.k * factor);
      const r = k / v.k;
      return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r };
    });
  }, []);

  // 휠: Ctrl/⌘와 함께면 확대·축소(노트북 손가락 모으기도 이것으로 옴), 아니면 옮기기. 페이지가 스크롤되지 않게 passive를 끕니다.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.0025), event.clientX - rect.left, event.clientY - rect.top);
      } else {
        setView((v) => (v ? { ...v, x: v.x - event.deltaX, y: v.y - event.deltaY } : v));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !view) return;
    drag.current = { id: event.pointerId, sx: event.clientX, sy: event.clientY, x: view.x, y: view.y, moved: false };
  }
  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.sx;
    const dy = event.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    if (!d.moved) {
      d.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setView((v) => (v ? { ...v, x: d.x + dx, y: d.y + dy } : v));
  }
  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (d && d.id === event.pointerId) {
      if (d.moved) suppressUntil.current = Date.now() + 250;
      drag.current = null;
    }
  }
  // 끌고 난 뒤 손을 뗀 곳의 카드나 상자가 눌리지 않게 합니다.
  function onClickCapture(event: ReactMouseEvent) {
    if (Date.now() < suppressUntil.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressUntil.current = 0;
    }
  }

  function onKeyDown(event: ReactKeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    const step = 60;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (event.key in moves) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      setView((v) => (v ? { ...v, x: v.x + dx, y: v.y + dy } : v));
    } else if (event.key === "+" || event.key === "=") {
      zoomAt(1.2, size.w / 2, size.h / 2);
    } else if (event.key === "-") {
      zoomAt(1 / 1.2, size.w / 2, size.h / 2);
    } else if (event.key === "0") {
      setView(fit(size.w, size.h));
    }
  }

  const byPath = new Map(board.boxes.map((b) => [b.path, b]));
  const cardAt = new Map(layout.cards.map((c) => [c.name, c]));
  const pass = (level: Level) => filter === "전체" || level === filter;
  const center = (name: string) => {
    const c = cardAt.get(name)!;
    return { x: c.x + c.w / 2, y: c.y + LAYOUT.cardH / 2 };
  };
  const v = view ?? { x: 0, y: 0, k: 1 };
  const grid = 24 * v.k;

  return (
    <div className="ov-wrap">
      <div
        className="ov-viewport"
        ref={viewport}
        tabIndex={0}
        role="application"
        aria-label="지식 그래프 캔버스. 화살표로 옮기고 +, -로 확대·축소, 0으로 전체 보기"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        onKeyDown={onKeyDown}
      >
        {/* 모눈은 캔버스 밖에서 끝없이 이어지도록 칸 전체에 그리고, 옮기기·확대에 맞춰 무늬만 움직입니다. */}
        <svg className="ov-grid" width="100%" height="100%" aria-hidden="true">
          <defs>
            <pattern
              id="ov-grid"
              width={grid}
              height={grid}
              patternUnits="userSpaceOnUse"
              x={((v.x % grid) + grid) % grid}
              y={((v.y % grid) + grid) % grid}
            >
              <path d={`M${grid} 0H0V${grid}`} fill="none" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ov-grid)" />
        </svg>

        <div
          className="ov-canvas"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`,
            visibility: view ? "visible" : "hidden",
          }}
        >
          <svg className="ov-lines" width={layout.width} height={layout.height} aria-hidden="true">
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
            const selected = !!box && box.path === material;
            return (
              <section
                key={placed.path ?? "outside"}
                className={["ov-box", box ? "" : "outside", selected ? "selected" : ""].join(" ").trim()}
                style={style}
                aria-label={box ? fileName(box.path) : "내가 정리한 개념"}
              >
                {box ? (
                  <button type="button" className="kb-box-head ov-head" onClick={() => onMaterial(box.path)} aria-pressed={selected}>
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
              placed.more &&
              placed.path && (
                <button
                  key={`more:${placed.path}`}
                  type="button"
                  className="kb-more ov-more"
                  style={{ left: placed.more.x, top: placed.more.y }}
                  onClick={() => onToggle(placed.path!)}
                  aria-expanded={placed.expanded}
                >
                  {placed.expanded ? "접기" : `+ ${placed.hidden}개`}
                </button>
              ),
          )}
        </div>

        <div className="ov-zoom" onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => zoomAt(1 / 1.2, size.w / 2, size.h / 2)} aria-label="축소" title="축소">
            −
          </button>
          <button type="button" className="ov-zoom-value" onClick={() => setView((cur) => (cur ? { ...cur, k: 1 } : cur))} title="100%로">
            {Math.round(v.k * 100)}%
          </button>
          <button type="button" onClick={() => zoomAt(1.2, size.w / 2, size.h / 2)} aria-label="확대" title="확대">
            +
          </button>
          <button type="button" className="ov-zoom-fit" onClick={() => setView(fit(size.w, size.h))} title="전체 보기">
            전체 보기
          </button>
        </div>

        {!panelOpen && (
          <button type="button" className="ov-panel-open" onClick={onOpenPanel} onPointerDown={(event) => event.stopPropagation()}>
            정보 패널 열기
          </button>
        )}

        {view && size.w > 0 && (
          <Minimap
            layout={layout}
            view={view}
            size={size}
            onCenter={(cx, cy) => setView((cur) => (cur ? { ...cur, x: size.w / 2 - cx * cur.k, y: size.h / 2 - cy * cur.k } : cur))}
          />
        )}
      </div>
    </div>
  );
}

// 보드 전체를 줄여 보이고, 지금 보이는 곳을 사각형으로 표시합니다. 누르면 그곳을 가운데로 옮깁니다.
function Minimap({
  layout,
  view,
  size,
  onCenter,
}: {
  layout: OverlapLayout;
  view: View;
  size: { w: number; h: number };
  onCenter: (x: number, y: number) => void;
}) {
  const scale = MINIMAP_W / layout.width;
  const h = layout.height * scale;
  // 지금 보이는 곳(캔버스 좌표). 미니맵 밖으로 나가는 부분은 잘라 그립니다.
  const vx = -view.x / view.k;
  const vy = -view.y / view.k;
  const vw = size.w / view.k;
  const vh = size.h / view.k;
  const x0 = Math.max(0, vx);
  const y0 = Math.max(0, vy);
  const x1 = Math.min(layout.width, vx + vw);
  const y1 = Math.min(layout.height, vy + vh);
  return (
    <svg
      className="ov-minimap"
      width={MINIMAP_W}
      height={h}
      role="img"
      aria-label="보드 전체 미리 보기"
      onPointerDown={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onCenter((event.clientX - rect.left - 8) / scale, (event.clientY - rect.top - 8) / scale);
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
      {x1 > x0 && y1 > y0 && (
        <rect className="ov-mini-view" x={x0 * scale} y={y0 * scale} width={(x1 - x0) * scale} height={(y1 - y0) * scale} />
      )}
    </svg>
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
      // 캔버스를 끌 때 링크가 끌려가지 않게 합니다.
      draggable={false}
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
