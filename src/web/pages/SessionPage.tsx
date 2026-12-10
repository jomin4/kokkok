// 학습 세션 #/session/<id> (#93, #115): 위쪽에 주제와 다섯 단계, 가운데 칠판, 오른쪽 튜터와의 대화.
// 화면은 단계를 바꾸지 못합니다. 서버가 돌려준 세션을 그대로 그리고, 보내는 것은 학생의 글({ text })뿐입니다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, ApiError, type SessionView, type TurnResponse } from "../api";
import { ConversationView, latestCited, pointedNumbers, citedNumbers } from "../components/ConversationView";
import { Icon } from "../components/Marks";
import { Whiteboard } from "../components/Whiteboard";
import { clearDraft, loadDraft, saveDraft } from "../remember";
import { STEP_NAMES } from "../theme";
import "./session.css";

const HINT_TEXT = "힌트를 하나만 더 주세요";
const DONT_KNOW_TEXT = "잘 모르겠어요";
// 끝났지만 기록하지 못한 세션에 다시 보내는 글. 서버는 이런 세션에 답이 오면 기록부터 다시 합니다(pitfalls 5장, #74).
const RETRY_RECORD_TEXT = "다시 기록해 주세요";
const BUSY_TEXT = "앞의 답을 아직 처리하고 있어요. 잠시 뒤에 다시 보내 주세요.";

type Load = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; session: SessionView };

function errorText(error: unknown): string {
  // 같은 세션에 겹쳐 보내면 서버가 409로 거절합니다(#18). 학생에게 그 문장을 그대로 보여 줍니다.
  if (error instanceof ApiError) return error.status === 409 ? BUSY_TEXT : error.message;
  return "처리하다가 문제가 생겼어요";
}

function StepTrack({ step }: { step: number }) {
  return (
    <ol className="step-track" aria-label="다섯 활동">
      {STEP_NAMES.map((name, i) => {
        const n = i + 1;
        const state = n < step ? "done" : n === step ? "current" : "";
        return (
          <li key={name} className={state} aria-current={state === "current" ? "step" : undefined}>
            {String(n).padStart(2, "0")} {name}
            {state === "done" && " ✓"}
            {state === "current" && " · 지금"}
          </li>
        );
      })}
    </ol>
  );
}

export function SessionPage({ id, onChange }: { id: string; onChange?: () => void }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [text, setText] = useState(() => loadDraft(id));
  const [pending, setPending] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [tapKey, setTapKey] = useState(0);
  const [node, setNode] = useState<TurnResponse["node"]>(null);
  const currentId = useRef(id);
  const chatRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    currentId.current = id;
    let alive = true;
    setLoad({ state: "loading" });
    setText(loadDraft(id));
    setPending(null);
    setSendError(null);
    setNode(null);
    setTapKey(0);
    api.session(id).then(
      (session) => {
        if (!alive) return;
        setLoad({ state: "ready", session });
        // 세션을 열면 마지막으로 든 자료를 띄웁니다. 든 자료가 없으면 첫 자료를 띄웁니다.
        setShown(latestCited(session.turns, session.board) ?? (session.board.length > 0 ? 1 : null));
      },
      (error) => alive && setLoad({ state: "failed", message: errorText(error) }),
    );
    return () => {
      alive = false;
    };
  }, [id, reloadKey]);

  const session = load.state === "ready" ? load.session : null;
  const turnCount = session?.turns.length ?? 0;

  // 새 말이 오면 대화를 맨 아래로 내립니다.
  useLayoutEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turnCount, pending]);

  const shownRef = useRef(shown);
  shownRef.current = shown;

  const showMaterial = useCallback((display: number) => {
    if (shownRef.current !== display) setTapKey((k) => k + 1);
    setShown(display);
    // 휴대폰 폭에서는 칠판이 대화 위에 있으므로 칠판이 보이게 올립니다.
    if (window.matchMedia("(max-width: 640px)").matches) {
      boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // 서버가 돌려준 새 세션을 받습니다. 새로 근거를 든 튜터 말이 오면 칠판을 그 자료로 바꿉니다.
  function receive(previous: SessionView, next: SessionView) {
    setLoad({ state: "ready", session: next });
    const added = next.turns.slice(previous.turns.length);
    let target: number | null = null;
    for (const turn of added) {
      const cites = citedNumbers(turn, next.board);
      if (cites.length > 0) target = cites[0]!;
    }
    if (target === null && shown === null && next.board.length > 0) target = 1;
    if (target !== null) {
      if (target !== shown) setTapKey((k) => k + 1);
      setShown(target);
    } else if (shown !== null && shown > next.board.length) {
      setShown(next.board.length > 0 ? 1 : null);
    }
  }

  async function send(message: string, fromInput: boolean) {
    if (!session || pending !== null || !message.trim()) return;
    const sentFor = id;
    setPending(message);
    setSendError(null);
    if (fromInput) {
      setText("");
      clearDraft(id);
    }
    try {
      // 학생의 글은 다듬지 않고 그대로 보냅니다.
      const result = await api.sendTurn(id, message);
      if (currentId.current !== sentFor) return;
      receive(session, result.session);
      setNode(result.node);
    } catch (error) {
      if (currentId.current !== sentFor) return;
      setSendError(errorText(error));
      // 보내지 못한 글은 입력 칸에 돌려놓아 다시 보낼 수 있게 합니다.
      if (fromInput) {
        setText(message);
        saveDraft(id, message);
      }
    } finally {
      if (currentId.current === sentFor) {
        setPending(null);
        inputRef.current?.focus();
      }
      // 답을 보낼 때마다 사이드바(단계 막대)를 새로 고칩니다.
      onChange?.();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 한글 조합 중의 Enter는 글자를 확정하는 것이므로 보내지 않습니다.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(text, true);
    }
  }

  if (load.state === "loading") {
    return (
      <div className="session-page">
        <p className="session-status" role="status">
          학습을 불러오고 있어요
        </p>
      </div>
    );
  }

  if (load.state === "failed") {
    return (
      <div className="session-page">
        <div className="session-status">
          <p className="notice-orange" role="alert">
            학습을 불러오지 못했어요. {load.message}
          </p>
          <div className="session-status-actions">
            <button type="button" className="button-secondary" onClick={() => setReloadKey((k) => k + 1)}>
              다시 불러오기
            </button>
            <a className="button-secondary as-link" href="#/learn">
              새 학습
            </a>
          </div>
        </div>
      </div>
    );
  }

  const s = load.session;
  const finished = s.step >= 6;
  const concept = node?.name ?? s.record.concept ?? s.topic;
  const quickReplies = !finished && s.step >= 2 && s.step <= 4;

  return (
    <div className="session-page">
      <header className="session-head">
        <div className="session-title-row">
          <h1 className="session-title">{s.topic}</h1>
          {finished && s.recorded && <span className="recorded-chip">지식 그래프에 기록됨</span>}
        </div>
        <StepTrack step={s.step} />
      </header>

      <div className="session-body">
        <Whiteboard
          ref={boardRef}
          topic={s.topic}
          step={s.step}
          board={s.board}
          shown={shown}
          pointed={pointedNumbers(s.turns, s.board)}
          onShow={showMaterial}
          tapKey={tapKey}
        />

        <section className="chat" aria-label="튜터와의 대화">
          <div className="chat-scroll" ref={chatRef}>
            <ConversationView turns={s.turns} board={s.board} shownNumber={shown} pending={pending} onShow={showMaterial} />
          </div>

          <div className="chat-bottom">
            {sendError && (
              <p className="send-error" role="alert">
                {sendError}
              </p>
            )}

            {finished && s.recorded && (
              <div className="finish-panel">
                <p className="finish-text">학습을 마쳤습니다. 오늘 배운 내용이 지식 그래프에 남았어요.</p>
                <div className="finish-actions">
                  <a className="button-secondary as-link" href="#/learn">
                    새 학습
                  </a>
                  <a className="button-primary as-link" href={`#/graph?node=${encodeURIComponent(concept)}`}>
                    지식 그래프에서 보기
                  </a>
                </div>
              </div>
            )}

            {finished && !s.recorded && (
              <div className="finish-panel unrecorded">
                <p className="finish-text" role="alert">
                  다섯 활동을 마쳤지만 지식 그래프에 기록하지 못했어요. 다시 보내면 기록을 다시 시도해요.
                </p>
                <div className="finish-actions">
                  <button
                    type="button"
                    className="button-primary"
                    disabled={pending !== null}
                    onClick={() => void send(RETRY_RECORD_TEXT, false)}
                  >
                    {pending !== null ? "기록하는 중" : "다시 기록하기"}
                  </button>
                </div>
              </div>
            )}

            {!finished && (
              <>
                {quickReplies && (
                  <div className="quick-replies">
                    <button
                      type="button"
                      className="quick-reply"
                      disabled={pending !== null}
                      onClick={() => void send(HINT_TEXT, false)}
                    >
                      힌트 하나 더
                    </button>
                    <button
                      type="button"
                      className="quick-reply"
                      disabled={pending !== null}
                      onClick={() => void send(DONT_KNOW_TEXT, false)}
                    >
                      잘 모르겠어요
                    </button>
                  </div>
                )}
                <form
                  className="composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send(text, true);
                  }}
                >
                  <div className="composer-field">
                    <textarea
                      ref={inputRef}
                      value={text}
                      rows={2}
                      placeholder="내 생각을 적어요"
                      aria-label="내 생각을 적어요"
                      aria-describedby="composer-hint"
                      onChange={(event) => {
                        setText(event.target.value);
                        saveDraft(id, event.target.value);
                      }}
                      onKeyDown={onKeyDown}
                    />
                    <span id="composer-hint" className="composer-hint">
                      Enter로 보내기 · Shift+Enter로 줄바꿈
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="send-button"
                    disabled={pending !== null || !text.trim()}
                    aria-label="보내기"
                  >
                    <Icon name="send" size={20} />
                  </button>
                </form>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
