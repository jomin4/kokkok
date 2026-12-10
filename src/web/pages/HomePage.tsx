// 새 학습 #/learn: 공부할 내용 한 줄과 "학습 시작", 자료에 붙은 개념, 끝내지 않은 학습, 다섯 단계 설명.
// 개념을 눌러도 바로 시작하지 않고 입력 칸에 넣기만 합니다. 무엇을 공부할지 정하는 것부터가 1단계입니다.
import { useEffect, useRef, useState } from "react";
import { api, LEVELS, type GraphNode, type LibraryResponse, type SessionSummary } from "../api";
import { Icon, LevelDot, StepBar } from "../components/Marks";
import { clearDraft, loadDraft, saveDraft } from "../remember";
import { STEP_DESCRIPTIONS, STEP_NAMES } from "../theme";
import "./session.css";

const DRAFT_KEY = "learn";
const UNFINISHED_SHOWN = 3;

// 불러오는 중과 불러오기 실패를 따로 둡니다(#23).
type Loaded<T> = { state: "loading" } | { state: "failed" } | { state: "ready"; value: T };

function useLoad<T>(load: () => Promise<T>): Loaded<T> {
  const [result, setResult] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    load().then(
      (value) => alive && setResult({ state: "ready", value }),
      () => alive && setResult({ state: "failed" }),
    );
    return () => {
      alive = false;
    };
    // 화면을 열 때 한 번만 부릅니다.
  }, []);
  return result;
}

export function HomePage() {
  const [topic, setTopic] = useState(() => loadDraft(DRAFT_KEY));
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const library = useLoad<LibraryResponse>(api.library);
  const graph = useLoad(api.graph);
  const sessions = useLoad<SessionSummary[]>(api.sessions);

  function changeTopic(value: string) {
    setTopic(value);
    saveDraft(DRAFT_KEY, value);
  }

  async function start() {
    if (starting) return;
    // 비어 있으면 입력 칸으로 돌려보냅니다.
    if (!topic.trim()) {
      inputRef.current?.focus();
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      // 학생이 적은 그대로 보냅니다.
      const session = await api.createSession(topic);
      clearDraft(DRAFT_KEY);
      window.location.hash = `#/session/${encodeURIComponent(session.id)}`;
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "처리하다가 문제가 생겼어요");
      setStarting(false);
    }
  }

  // 개념은 입력 칸에 넣기만 하고 시작하지 않습니다.
  function pickConcept(name: string) {
    changeTopic(name);
    inputRef.current?.focus();
  }

  const concepts: GraphNode[] =
    graph.state === "ready"
      ? [...graph.value.nodes].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
      : [];
  const unfinished =
    sessions.state === "ready" ? sessions.value.filter((s) => s.step < 6).slice(0, UNFINISHED_SHOWN) : [];
  const noMaterials = library.state === "ready" && library.value.readyCount === 0;

  return (
    <div className="page home-page">
      <p className="page-kicker">새 학습</p>
      <h1 className="page-title">오늘은 무엇을 공부할까요?</h1>

      <form
        className="home-start"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <input
          ref={inputRef}
          value={topic}
          onChange={(event) => changeTopic(event.target.value)}
          placeholder="공부할 내용 (예: 곱으로 된 함수의 미분이 헷갈려요)"
          aria-label="공부할 내용"
          autoFocus
        />
        <button type="submit" className="button-primary home-start-button" disabled={starting}>
          {starting ? "준비하는 중" : "학습 시작"}
        </button>
      </form>
      {startError && (
        <p className="home-error" role="alert">
          {startError}
        </p>
      )}

      {library.state === "ready" && !noMaterials && (
        <p className="home-meta">
          튜터가 찾아볼 자료 {library.value.readyCount}개 · <a href="#/settings">자료 설정</a>
        </p>
      )}
      {library.state === "failed" && (
        <p className="home-meta" role="alert">
          자료 정보를 불러오지 못했어요. <a href="#/settings">자료 설정</a>
        </p>
      )}
      {noMaterials && (
        <div className="notice-orange home-notice">
          아직 튜터가 찾아볼 자료가 없어요. 설정에서 자료 폴더를 연결하면 내 자료를 근거로 도와줄 수 있어요.{" "}
          <a href="#/settings">자료 설정으로 가기</a>
        </div>
      )}

      {concepts.length > 0 && (
        <section className="home-section">
          <h2 className="home-section-title">내 자료에서 배울 수 있는 것</h2>
          <div className="concept-chips">
            {concepts.map((node) => (
              <button
                key={node.name}
                type="button"
                className="concept-chip"
                onClick={() => pickConcept(node.name)}
                aria-label={`${node.name} (${node.level}) 입력 칸에 넣기`}
              >
                <LevelDot level={node.level} />
                {node.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {unfinished.length > 0 && (
        <section className="home-section">
          <h2 className="home-section-title">하던 학습 이어서 하기</h2>
          <div className="unfinished-list">
            {unfinished.map((s) => {
              const step = Math.min(Math.max(s.step, 1), 5);
              return (
                <a key={s.id} className="unfinished-row" href={`#/session/${encodeURIComponent(s.id)}`}>
                  <span className="unfinished-topic">{s.topic}</span>
                  <span className="unfinished-step">
                    {step}단계 · {STEP_NAMES[step - 1]}
                  </span>
                  <StepBar step={s.step} />
                  <span className="unfinished-chevron">
                    <Icon name="chevron-right" size={16} />
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      <section className="home-section">
        <h2 className="home-section-title">다섯 단계로 공부합니다</h2>
        <ol className="five-steps">
          {STEP_NAMES.map((name, i) => (
            <li key={name}>
              <span className="five-steps-number">{String(i + 1).padStart(2, "0")}</span>
              <span className="five-steps-name">{name}</span>
              <span className="five-steps-text">{STEP_DESCRIPTIONS[i]}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
