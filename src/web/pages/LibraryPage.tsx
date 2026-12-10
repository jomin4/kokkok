// 설정(수집함) 화면 #/settings. 처리 흐름 세 단계, 폴더 고르기, 읽는 동안의 진행 표시,
// 자료 목록과 걸러 보기, 고른 자료에서 앱이 읽은 내용과 "이 자료에 앱이 한 일", 맨 아래 전체 처리 기록.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  api,
  type FolderListing,
  type LibraryFile,
  type LibraryFileDetail,
  type LibraryResponse,
  type Progress,
  type TraceLine,
} from "../api";
import { FolderPicker } from "../components/FolderPicker";
import { describeProgress, fileTitle, folderName, followReading, messageOf } from "../progress";
import "./settings.css";

type Filter = "all" | "ready" | "check";
type Scope = "all" | TraceLine["scope"];

const TRACE_PAGE = 100;

// 자료 하나를 불러오는 상태. 불러오는 중과 실패를 다른 상태로 둡니다(pitfalls 6장 #23).
type DetailState =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "loaded"; detail: LibraryFileDetail };

export function LibraryPage({
  onLibraryChange,
}: {
  // 폴더를 바꾸거나 새 자료를 다 읽었을 때 부릅니다. App이 사이드바의 자료 수를 다시 불러오게 합니다.
  onLibraryChange?: () => void;
}) {
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [concept, setConcept] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailNonce, setDetailNonce] = useState(0);
  const [detail, setDetail] = useState<DetailState>({ state: "loading" });
  const [trace, setTrace] = useState<TraceLine[] | null>(null);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [traceNonce, setTraceNonce] = useState(0);
  // 진행 상황 묻기를 멈추는 함수. 화면을 떠나면 멈춥니다(서버의 읽기는 계속됩니다).
  const stopReading = useRef<(() => void) | null>(null);

  // 처음: 수집함을 읽고, 이미 읽는 중이면(시작 단계에서 연결한 폴더 등) 그 진행을 따라갑니다.
  useEffect(() => {
    let alive = true;
    api.library().then(
      (lib) => {
        if (!alive) return;
        setLibrary(lib);
        setSelectedId((current) => current ?? defaultSelection(lib.files));
      },
      (error) => alive && setLibraryError(messageOf(error)),
    );
    api.progress().then(
      (now) => {
        if (alive && now.running) begin(null);
      },
      () => {},
    );
    return () => {
      alive = false;
      stopReading.current?.();
    };
    // 처음 한 번만
  }, []);

  useEffect(() => {
    let alive = true;
    setTraceError(null);
    api.trace().then(
      (lines) => alive && setTrace(lines),
      (error) => alive && setTraceError(messageOf(error)),
    );
    return () => {
      alive = false;
    };
  }, [traceNonce]);

  const selected = library?.files.find((file) => file.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    setDetail({ state: "loading" });
    api.libraryFile(selectedId).then(
      (loaded) => alive && setDetail({ state: "loaded", detail: loaded }),
      (error) => alive && setDetail({ state: "failed", message: messageOf(error) }),
    );
    return () => {
      alive = false;
    };
  }, [selectedId, detailNonce]);

  function begin(start: (() => Promise<LibraryResponse>) | null) {
    stopReading.current?.();
    setReading(true);
    setProgress(null);
    setReadError(null);
    const stop = followReading(start, {
      onProgress: setProgress,
      onDone: (lib) => {
        setReading(false);
        setLibrary(lib);
        setLibraryError(null);
        setSelectedId((current) =>
          current && lib.files.some((file) => file.id === current) ? current : defaultSelection(lib.files),
        );
        setDetailNonce((n) => n + 1);
        setTraceNonce((n) => n + 1);
        onLibraryChange?.();
      },
      onError: (message) => {
        setReading(false);
        setReadError(message);
        setTraceNonce((n) => n + 1);
      },
    });
    stopReading.current = stop;
  }

  function chooseFolder(listing: FolderListing) {
    setPickerOpen(false);
    begin(() => api.chooseFolder(listing.path));
    // 폴더가 바뀌었음을 사이드바에도 알립니다(서버는 읽기 전에 settings.json에 적습니다).
    onLibraryChange?.();
  }

  const files = library?.files ?? [];
  const concepts = useMemo(() => uniqueConcepts(files), [files]);
  const readyCount = files.filter((file) => file.status === "ready").length;
  const checkCount = files.filter(needsCheck).length;
  const shown = files.filter(
    (file) =>
      (filter === "all" || (filter === "ready" ? file.status === "ready" : needsCheck(file))) &&
      (!concept || file.concepts.includes(concept)),
  );

  return (
    <div className="settings-page">
      <header className="settings-head">
        <div>
          <p className="page-kicker">설정</p>
          <h1 className="page-title">자료 폴더와 수집함</h1>
          <p className="settings-lead">
            폴더에 자료를 넣어 두면, 앱이 읽어서 튜터가 찾아볼 수 있게 준비합니다. 한 번 연결해 두면 됩니다.
          </p>
        </div>
        <a className="button-primary settings-cta" href="#/learn">
          새 학습 시작
        </a>
      </header>

      {libraryError && (
        <p className="notice-orange settings-notice" role="alert">
          수집함을 불러오지 못했어요. {libraryError}
        </p>
      )}

      <section className="flow-card" aria-label="처리 흐름">
        <FlowStep title="폴더 연결" done={!!library?.chosen}>
          {library?.chosen ? (
            <>
              <p className="flow-value">{folderName(library.folder)}</p>
              <p className="flow-sub flow-path" title={library.folder}>
                {library.folder}
              </p>
            </>
          ) : !library ? (
            <p className="flow-value">불러오고 있어요</p>
          ) : (
            <>
              <p className="flow-value">아직 연결한 폴더가 없어요</p>
              <p className="flow-sub">공부 자료를 모아 둔 폴더 하나를 골라 주세요.</p>
            </>
          )}
          <button type="button" className="button-secondary flow-button" onClick={() => setPickerOpen(true)} disabled={reading || (!library && !libraryError)}>
            {library?.chosen ? "폴더 바꾸기" : "폴더 연결"}
          </button>
        </FlowStep>

        <FlowStep title="자료 읽기" done={!reading && !!library?.checked} busy={reading}>
          {reading ? (
            <ProgressBlock progress={progress} />
          ) : (
            <>
              <p className="flow-value">{library ? `${library.readyCount}개 준비됨` : "불러오고 있어요"}</p>
              {library && (
                <p className="flow-sub">
                  {library.needsCheck.length > 0
                    ? `전체 ${files.length}개 가운데 ${library.needsCheck.length}개는 확인이 필요해요`
                    : `전체 ${files.length}개`}
                </p>
              )}
            </>
          )}
          {readError && (
            <p className="flow-error" role="alert">
              읽다가 멈췄어요. {readError}
            </p>
          )}
          <button
            type="button"
            className="button-secondary flow-button"
            onClick={() => begin(() => api.refreshLibrary())}
            disabled={reading || !library?.chosen}
          >
            새 자료 확인
          </button>
        </FlowStep>

        <FlowStep title="배울 내용" done={!reading && (library?.conceptCount ?? 0) > 0}>
          <p className="flow-value">{library ? `개념 ${library.conceptCount}개` : "불러오고 있어요"}</p>
          {concepts.length > 0 ? (
            <div className="chip-row">
              {concepts.map((name) => (
                <span key={name} className="concept-chip">
                  {name}
                </span>
              ))}
            </div>
          ) : (
            library && <p className="flow-sub">자료를 읽으면 배울 수 있는 개념이 여기에 나와요.</p>
          )}
        </FlowStep>
      </section>

      <div className="library-grid">
        <section className="library-list" aria-labelledby="my-files">
          <div className="list-head">
            <h2 id="my-files">내 자료</h2>
            <div className="filters" role="group" aria-label="걸러 보기">
              <FilterButton current={filter} value="all" label="전체" count={files.length} onPick={setFilter} />
              <FilterButton current={filter} value="ready" label="준비됨" count={readyCount} onPick={setFilter} />
              <FilterButton current={filter} value="check" label="확인 필요" count={checkCount} onPick={setFilter} />
              <label className={concept ? "filter-select on" : "filter-select"}>
                <span className="visually-hidden">개념으로 걸러 보기</span>
                <select value={concept} onChange={(event) => setConcept(event.target.value)}>
                  <option value="">개념</option>
                  {concepts.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="file-card">
            {!library && !libraryError && <p className="list-note">불러오고 있어요</p>}
            {library && files.length === 0 && (
              <p className="list-note">아직 읽은 자료가 없어요. 폴더를 연결하면 여기에 자료가 나와요.</p>
            )}
            {library && files.length > 0 && shown.length === 0 && <p className="list-note">이 조건에 맞는 자료가 없어요.</p>}
            <ul>
              {shown.map((file) => (
                <li key={file.id}>
                  <FileRow file={file} selected={file.id === selectedId} onPick={() => setSelectedId(file.id)} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <aside className="detail-card" aria-label="고른 자료">
          {selected ? (
            <FileDetail file={selected} detail={detail} trace={trace} />
          ) : (
            <p className="list-note">자료를 고르면 앱이 읽은 내용이 여기에 나와요.</p>
          )}
        </aside>
      </div>

      <TraceSection trace={trace} error={traceError} onReload={() => setTraceNonce((n) => n + 1)} />

      {pickerOpen && (
        <FolderPicker
          initialPath={library?.chosen ? library.folder : undefined}
          onCancel={() => setPickerOpen(false)}
          onChoose={chooseFolder}
        />
      )}
    </div>
  );
}

function FlowStep({
  title,
  done,
  busy = false,
  children,
}: {
  title: string;
  done: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flow-step">
      <h2 className="flow-title">
        <span className={done ? "flow-mark done" : busy ? "flow-mark busy" : "flow-mark"} aria-hidden="true">
          {done && <CheckIcon />}
        </span>
        {title}
        {done && <span className="visually-hidden"> (끝남)</span>}
        {busy && <span className="visually-hidden"> (진행 중)</span>}
      </h2>
      {children}
    </div>
  );
}

function ProgressBlock({ progress }: { progress: Progress | null }) {
  const view = describeProgress(progress);
  return (
    <div className="progress-block">
      <p className="progress-label" aria-live="polite">
        {view.label}
      </p>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="자료 읽기 진행"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(view.percent)}
      >
        <span style={{ width: `${view.percent}%` }} />
      </div>
      {view.detail && <p className="progress-detail">{view.detail}</p>}
    </div>
  );
}

function FilterButton({
  current,
  value,
  label,
  count,
  onPick,
}: {
  current: Filter;
  value: Filter;
  label: string;
  count: number;
  onPick: (value: Filter) => void;
}) {
  const on = current === value;
  return (
    <button type="button" className={on ? "filter on" : "filter"} aria-pressed={on} onClick={() => onPick(value)}>
      {label} <span className="filter-count">{count}</span>
    </button>
  );
}

function FileRow({ file, selected, onPick }: { file: LibraryFile; selected: boolean; onPick: () => void }) {
  const badge = statusBadge(file);
  const extra = file.concepts.length - 2;
  return (
    <button type="button" className={selected ? "file-row selected" : "file-row"} aria-current={selected} onClick={onPick}>
      <FileTile file={file} />
      <span className="file-main">
        <span className="file-title">
          {fileTitle(file.path)}
          {file.tutorOnly && <span className="badge badge-key">해설 · 튜터만 봄</span>}
        </span>
        <span className="file-sub">
          {[kindLabel(file), topFolder(file.path)].filter(Boolean).join(" · ")}
          {needsCheck(file) && file.reason ? ` · ${file.reason}` : ""}
        </span>
      </span>
      <span className="file-side">
        {file.concepts.slice(0, 2).map((name) => (
          <span key={name} className="mini-chip">
            {name}
          </span>
        ))}
        {extra > 0 && <span className="mini-more">외 {extra}개</span>}
        <span className={`badge ${badge.tone}`}>{badge.label}</span>
      </span>
    </button>
  );
}

function FileDetail({ file, detail, trace }: { file: LibraryFile; detail: DetailState; trace: TraceLine[] | null }) {
  const badge = statusBadge(file);
  const done = (trace ?? []).filter((line) => traceMatches(line, file)).reverse();
  return (
    <div className="detail">
      <div className="detail-head">
        <FileTile file={file} />
        <div className="detail-name">
          <h2>{fileTitle(file.path)}</h2>
          <p>{file.path}</p>
        </div>
        <span className={`badge ${badge.tone}`}>{badge.label}</span>
      </div>
      {file.tutorOnly && <p className="badge badge-key detail-key">해설 · 튜터만 봄</p>}

      <h3 className="detail-heading blue">앱이 이렇게 읽었어요</h3>
      <div className="read-box">
        {file.tutorOnly ? (
          // 해설 자료의 내용은 띄우지 않습니다(튜터 규칙 6). 서버도 내용을 돌려주지 않습니다.
          <p className="read-note">해설 자료는 화면에 띄우지 않아요. 튜터만 참고하고, 답을 그대로 알려 주지 않습니다.</p>
        ) : detail.state === "loading" ? (
          <p className="read-note">불러오고 있어요</p>
        ) : detail.state === "failed" ? (
          <p className="read-error" role="alert">
            자료를 불러오지 못했어요. {detail.message}
          </p>
        ) : detail.detail.text ? (
          <>
            <pre className="read-text">{detail.detail.text}</pre>
            {detail.detail.truncated && <p className="read-note small">앞부분 4000자만 보여 드려요.</p>}
          </>
        ) : (
          <p className="read-note">{file.reason ?? "앱이 읽은 글이 아직 없어요."}</p>
        )}
      </div>

      <h3 className="detail-heading">여기서 배울 수 있는 것</h3>
      {file.concepts.length > 0 ? (
        <div className="chip-row">
          {file.concepts.map((name) => (
            <span key={name} className="concept-chip">
              {name}
            </span>
          ))}
        </div>
      ) : (
        <p className="detail-empty">아직 없어요</p>
      )}

      <h3 className="detail-heading">이 자료에 앱이 한 일</h3>
      {trace === null ? (
        <p className="detail-empty">불러오고 있어요</p>
      ) : done.length === 0 ? (
        <p className="detail-empty">아직 기록이 없어요</p>
      ) : (
        <ul className="did-list">
          {done.map((line, index) => (
            <li key={`${line.at}-${index}`}>
              <span className={line.ok ? "did-dot" : "did-dot fail"} aria-hidden="true" />
              <span className="did-what">
                {actionLabel(line.action)}
                <span className="did-who"> · {whoLabel(line)}</span>
                {!line.ok && <span className="did-fail"> · 실패</span>}
              </span>
              <span className="did-when">
                {clock(line.at)} · {line.ms}ms
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* docs/spec.md 10장: 단추만 있고 동작하지 않습니다. */}
      <button type="button" className="button-secondary detail-report">
        잘못 읽은 곳이 있어요
      </button>
    </div>
  );
}

function TraceSection({ trace, error, onReload }: { trace: TraceLine[] | null; error: string | null; onReload: () => void }) {
  const [scope, setScope] = useState<Scope>("all");
  const [limit, setLimit] = useState(TRACE_PAGE);
  const lines = (trace ?? []).filter((line) => scope === "all" || line.scope === scope).slice().reverse();
  const scopes: { value: Scope; label: string }[] = [
    { value: "all", label: "전체" },
    { value: "collect", label: "모으기" },
    { value: "tutor", label: "배우기" },
    { value: "graph", label: "남기기" },
  ];

  return (
    <section className="trace-section" aria-labelledby="trace-title">
      <div className="list-head">
        <div>
          <h2 id="trace-title">처리 과정 보기</h2>
          <p className="trace-lead">앱이 Qwen과 검색을 부르거나 파일을 쓴 기록이에요. 최근 것이 위에 있어요.</p>
        </div>
        <div className="filters" role="group" aria-label="처리 기록 걸러 보기">
          {scopes.map((item) => (
            <button
              key={item.value}
              type="button"
              className={scope === item.value ? "filter on" : "filter"}
              aria-pressed={scope === item.value}
              onClick={() => {
                setScope(item.value);
                setLimit(TRACE_PAGE);
              }}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="filter" onClick={onReload}>
            새로 고침
          </button>
        </div>
      </div>

      <div className="trace-card">
        {error ? (
          <p className="read-error" role="alert">
            처리 기록을 불러오지 못했어요. {error}
          </p>
        ) : trace === null ? (
          <p className="list-note">불러오고 있어요</p>
        ) : lines.length === 0 ? (
          <p className="list-note">아직 처리 기록이 없어요.</p>
        ) : (
          <>
            <ol className="trace-list">
              {lines.slice(0, limit).map((line, index) => (
                <li key={`${line.at}-${index}`} className={line.ok ? "trace-line" : "trace-line fail"}>
                  <details>
                    <summary>
                      <span className="trace-time" title={line.at}>
                        {clock(line.at)}
                      </span>
                      <span className={`trace-scope ${line.scope}`}>{scopeLabel(line.scope)}</span>
                      <span className="trace-action">
                        {actionLabel(line.action)}
                        <span className="did-who"> · {whoLabel(line)}</span>
                      </span>
                      <span className="trace-target">{line.target}</span>
                      <span className="trace-ms">
                        {line.ok ? "" : "실패 · "}
                        {line.ms}ms
                      </span>
                    </summary>
                    <pre className="trace-json">
                      {JSON.stringify(
                        { action: line.action, model: line.model, input: line.input, output: line.output },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
            {lines.length > limit && (
              <button type="button" className="button-secondary trace-more" onClick={() => setLimit(limit + TRACE_PAGE)}>
                더 보기 ({lines.length - limit}개 남음)
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function FileTile({ file }: { file: LibraryFile }) {
  const blocked = file.status === "skipped" || file.status === "failed";
  return (
    <span className={blocked ? "file-tile blocked" : "file-tile"} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={blocked ? TILE.blocked : file.kind === "image" ? TILE.image : TILE.document} />
      </svg>
    </span>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const TILE = {
  document: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1 1 0 1 0 0 .01",
  blocked: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6l12.8 12.8",
};

// ── 표시 문장 ──

function needsCheck(file: LibraryFile): boolean {
  return file.status === "skipped" || file.status === "failed";
}

function defaultSelection(files: LibraryFile[]): string | null {
  return (files.find((file) => file.status === "ready" && !file.tutorOnly) ?? files[0])?.id ?? null;
}

function uniqueConcepts(files: LibraryFile[]): string[] {
  const seen = new Set<string>();
  for (const file of files) for (const name of file.concepts) seen.add(name);
  return [...seen];
}

function statusBadge(file: LibraryFile): { label: string; tone: string } {
  switch (file.status) {
    case "ready":
      return { label: "준비됨", tone: "badge-ready" };
    case "processing":
      return { label: "읽는 중", tone: "badge-busy" };
    case "skipped":
      return { label: "아직 읽지 못함", tone: "badge-check" };
    default:
      return { label: "읽다가 실패", tone: "badge-check" };
  }
}

function kindLabel(file: LibraryFile): string {
  const ext = file.path.split(".").pop()?.toLowerCase() ?? "";
  if (file.kind === "image") return "사진";
  if (file.kind === "audio") return "음성";
  if (file.kind === "document") return ext === "pdf" ? "PDF" : "문서";
  return ext ? ext.toUpperCase() : "파일";
}

function topFolder(path: string): string | null {
  const parts = path.split(/[\\/]/);
  return parts.length > 1 ? parts[0]! : null;
}

function traceMatches(line: TraceLine, file: LibraryFile): boolean {
  if (line.scope !== "collect" && line.scope !== "graph") return false;
  return line.target === file.path || line.target === file.libraryPath || line.target.startsWith(`${file.path}.`);
}

const ACTION_LABELS: Record<string, string> = {
  copy: "문서를 작업 폴더로 복사",
  ocr: "사진의 글자와 수식 인식",
  classify: "인쇄물인지 손글씨인지 가리기",
  "image-kind": "인쇄물인지 손글씨인지 가리기",
  tag: "배울 내용 찾기",
  concepts: "배울 내용 찾기",
  "tag-concepts": "배울 내용 찾기",
  index: "찾아볼 수 있게 색인",
  search: "자료 검색",
  "search-connect": "검색 도구 연결",
  "tutor-reply": "튜터 응답 만들기",
  "answer-check": "답을 줬는지 판정",
  "rule-check": "튜터 규칙 검사",
  "write-node": "개념 노드 쓰기",
  "qwen-check": "Qwen 연결 확인",
  skip: "읽지 않고 건너뜀",
  write: "작업 폴더에 파일 쓰기",
  remove: "작업 폴더의 사본 지우기",
  "read-text": "색인에서 글 읽기",
  "session-write": "학습 기록 쓰기",
  "match-concept": "개념 이름 맞추기",
  "write-index": "그래프 목차 쓰기",
  "append-log": "그래프 일지 쓰기",
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

function whoLabel(line: TraceLine): string {
  if (!line.model) return "앱";
  return line.model === "fake" ? "가짜 Qwen" : line.model;
}

function scopeLabel(scope: TraceLine["scope"]): string {
  return scope === "collect" ? "모으기" : scope === "tutor" ? "배우기" : "남기기";
}

// "2026-11-25T10:12:03+09:00" → "10:12". 처리 기록의 시각은 이미 한국 시간입니다.
function clock(at: string): string {
  const match = /T(\d{2}:\d{2})/.exec(at);
  return match ? match[1]! : at;
}
