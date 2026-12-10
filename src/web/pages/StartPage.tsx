// 시작 단계 #/start. 사이드바 없이 튜터와의 고정 대화로 네 단계를 밟습니다:
// 환영 → 자료 연결 → 다섯 활동과 튜터의 약속 → 첫 공부 한 줄. 튜터의 말은 start-script.ts의 고정 문장이고 Qwen을 부르지 않습니다.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, type FolderListing, type LibraryFile, type LibraryResponse, type Progress } from "../api";
import { FolderPicker } from "../components/FolderPicker";
import { PenMascot } from "../components/PenMascot";
import { SourceLogo } from "../components/SourceLogo";
import { describeProgress, fileTitle, folderName, followReading, messageOf } from "../progress";
import {
  ASK_SOURCE,
  ASK_TOPIC,
  BEGIN,
  CHOICE_LABELS,
  CONCEPTS_HINT,
  CONCEPTS_LATER,
  connectLine,
  doneLine,
  FIVE_ACTIVITIES,
  NOTHING_TO_READ,
  PROMISE_INTRO,
  PROMISES,
  READING_START,
  readLead,
  SOURCES,
  START_LEARNING,
  TOPIC_PLACEHOLDER,
  UNDERSTOOD,
  WANT_ANSWER,
  WANT_ANSWER_REPLY,
  WELCOME,
  DEMO_BADGE,
  DEMO_CONNECTED,
  DEMO_CONNECTING,
  DEMO_PANEL_NOTE,
  DEMO_PANEL_TITLE,
  type Source,
} from "../start-script";
import { connectionChoices, type Choice, type ReadKind, type StartStage } from "../start-flow";
import { STEP_DESCRIPTIONS, STEP_NAMES } from "../theme";
import "./settings.css";

const STAGE_COUNT = 4;
// 파일별 상태는 이만큼만 보이고 나머지는 "외 N개"로 줄입니다.
const STATUS_SHOWN = 8;

export function StartPage({
  onChosen,
}: {
  // 학생이 폴더를 고르거나 첫 학습을 만들 때 부릅니다. App은 이것으로 "폴더를 고름"을 기억하되,
  // 시작 단계에 있는 동안에는 쫓아내지 않아야 합니다(docs/modules/web.md). 첫 학습을 만들면 이 화면이 #/session/<id>로 갑니다.
  onChosen?: () => void;
}) {
  const [stage, setStage] = useState<StartStage>(0);
  const [folder, setFolder] = useState<{ name: string; path: string } | null>(null);
  const [kind, setKind] = useState<ReadKind>("idle");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [askedAnswer, setAskedAnswer] = useState(false);
  const [topic, setTopic] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const stopReading = useRef<(() => void) | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const topicRef = useRef<HTMLInputElement>(null);

  // 화면을 떠나면 진행 상황 묻기만 멈춥니다. 서버의 읽기는 계속됩니다.
  useEffect(() => () => stopReading.current?.(), []);

  // 새 말이 붙으면 아래로 내립니다.
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ block: "end", behavior: reduce ? "auto" : "smooth" });
  }, [stage, folder, kind, askedAnswer]);

  function read(path: string) {
    stopReading.current?.();
    setKind("reading");
    setProgress(null);
    setReadError(null);
    setLibrary(null);
    // 폴더 연결 요청은 다 읽을 때까지 응답하지 않으므로 기다리지 않고 진행 상황만 따라갑니다(pitfalls 5장 #69).
    stopReading.current = followReading(() => api.chooseFolder(path), {
      onProgress: setProgress,
      onDone: (lib) => {
        setLibrary(lib);
        setKind(lib.readyCount > 0 ? "done" : "empty");
      },
      onError: (message) => {
        setReadError(message);
        setKind("failed");
      },
    });
  }

  function choose(listing: FolderListing) {
    setPickerOpen(false);
    setFolder({ name: folderName(listing.path), path: listing.path });
    read(listing.path);
    onChosen?.();
  }

  function pick(choice: Choice) {
    if (choice === "howToStudy") setStage(2);
    else if (choice === "pickAnother") setPickerOpen(true);
    else if (folder) read(folder.path);
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    const text = topic.trim();
    if (!text || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const session = await api.createSession(text);
      stopReading.current?.();
      onChosen?.();
      window.location.hash = `#/session/${encodeURIComponent(session.id)}`;
    } catch (error) {
      setCreateError(messageOf(error));
      setCreating(false);
    }
  }

  const choices = folder ? connectionChoices(stage, kind) : [];
  const ready = kind === "done" || kind === "empty" ? (library?.readyCount ?? 0) : null;
  const lead = readLead(ready, kind === "reading");
  const concepts = kind === "done" && library ? uniqueConcepts(library.files) : [];
  const shownStage = stage + 1;

  return (
    <div className="start-page">
      <header className="start-head">
        <span className="start-head-title">시작 준비</span>
        <span
          className="start-head-track"
          role="progressbar"
          aria-label="시작 준비 단계"
          aria-valuemin={1}
          aria-valuemax={STAGE_COUNT}
          aria-valuenow={shownStage}
        >
          <span style={{ width: `${((stage + 0.5) / STAGE_COUNT) * 100}%` }} />
        </span>
        <span className="start-head-count">
          {shownStage} / {STAGE_COUNT}
        </span>
      </header>

      <div className="start-talk">
        <Tutor>
          {WELCOME.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Tutor>
        {stage === 0 && (
          <Actions>
            <button type="button" className="talk-choice" onClick={() => setStage(1)} autoFocus>
              {BEGIN}
            </button>
          </Actions>
        )}

        {stage >= 1 && (
          <>
            <Student>{BEGIN}</Student>
            <Tutor>
              <p>{ASK_SOURCE}</p>
            </Tutor>
            {!folder && <SourceGrid onFolder={() => setPickerOpen(true)} />}
          </>
        )}

        {folder && (
          <>
            <Student>{connectLine(folder.name)}</Student>
            <Tutor>
              <p>{READING_START}</p>
              {kind === "reading" && <ReadingLine name={folder.name} progress={progress} />}
              {kind === "done" && library && (
                <>
                  <p>{doneLine(folder.name, library.readyCount)}</p>
                  <StatusList files={library.files} />
                </>
              )}
              {kind === "empty" && <p>{NOTHING_TO_READ}</p>}
              {kind === "failed" && (
                <p className="talk-alert" role="alert">
                  {readError}
                </p>
              )}
            </Tutor>
            {choices.length > 0 && (
              <Actions>
                {choices.map((choice, index) => (
                  <button
                    key={choice}
                    type="button"
                    className="talk-choice"
                    onClick={() => pick(choice)}
                    autoFocus={index === 0}
                  >
                    {CHOICE_LABELS[choice]}
                  </button>
                ))}
              </Actions>
            )}
          </>
        )}

        {stage >= 2 && (
          <>
            <Student>{CHOICE_LABELS.howToStudy}</Student>
            <Tutor>
              <p>{FIVE_ACTIVITIES}</p>
              <ol className="activity-cards">
                {STEP_NAMES.map((name, index) => (
                  <li key={name}>
                    <span className="activity-number">{index + 1}</span>
                    <strong>{name}</strong>
                    <span>{STEP_DESCRIPTIONS[index]}</span>
                  </li>
                ))}
              </ol>
            </Tutor>
            <Tutor>
              <p>{PROMISE_INTRO}</p>
              <ul className="promise-cards">
                {PROMISES.map((promise) => (
                  <li key={promise.title} className={`promise ${promise.tone}`}>
                    <strong>{promise.title}</strong>
                    <span>{promise.body}</span>
                  </li>
                ))}
              </ul>
            </Tutor>
            {askedAnswer && (
              <>
                <Student>{WANT_ANSWER}</Student>
                <Tutor>
                  <p>{WANT_ANSWER_REPLY}</p>
                </Tutor>
              </>
            )}
            {stage === 2 && (
              <Actions>
                <button type="button" className="talk-choice" onClick={() => setStage(3)} autoFocus>
                  {UNDERSTOOD}
                </button>
                {!askedAnswer && (
                  <button type="button" className="talk-choice" onClick={() => setAskedAnswer(true)}>
                    {WANT_ANSWER}
                  </button>
                )}
              </Actions>
            )}
          </>
        )}

        {stage >= 3 && (
          <>
            <Student>{UNDERSTOOD}</Student>
            <Tutor>
              <p>{lead ? `${lead} ${ASK_TOPIC}` : ASK_TOPIC}</p>
            </Tutor>
            <form className="start-topic" onSubmit={start}>
              <label className="visually-hidden" htmlFor="start-topic-input">
                공부할 내용
              </label>
              <input
                id="start-topic-input"
                ref={topicRef}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder={TOPIC_PLACEHOLDER}
                autoComplete="off"
                autoFocus
              />
              <button type="submit" className="button-primary" disabled={!topic.trim() || creating}>
                {creating ? "준비하고 있어요" : START_LEARNING}
              </button>
            </form>
            {createError && (
              <p className="talk-alert start-topic-error" role="alert">
                학습을 시작하지 못했어요. {createError}
              </p>
            )}
            {concepts.length > 0 ? (
              <div className="start-concepts">
                <p className="start-hint">{CONCEPTS_HINT}</p>
                <div className="chip-row">
                  {concepts.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="concept-chip as-button"
                      onClick={() => {
                        // 누르면 칸에 들어가기만 하고 바로 시작하지 않습니다(docs/modules/web.md).
                        setTopic(name);
                        topicRef.current?.focus();
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              kind === "reading" && <p className="start-hint">{CONCEPTS_LATER}</p>
            )}
          </>
        )}
        <div ref={endRef} />
      </div>

      {pickerOpen && (
        <FolderPicker initialPath={folder?.path} onCancel={() => setPickerOpen(false)} onChoose={choose} />
      )}
    </div>
  );
}

function Tutor({ children }: { children: ReactNode }) {
  return (
    <div className="talk-row tutor">
      <span className="talk-face">
        <PenMascot pose="tilt" size={26} />
      </span>
      <div className="talk-bubble">
        <span className="talk-who">튜터</span>
        {children}
      </div>
    </div>
  );
}

function Student({ children }: { children: ReactNode }) {
  return (
    <div className="talk-row student">
      <p className="talk-bubble mine">{children}</p>
    </div>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="talk-actions">{children}</div>;
}

type DemoState = "connecting" | "connected";

// 연결하는 듯 보이는 시간. 시연 영상에서 "연결 중"이 잠깐 보이게 합니다.
const DEMO_CONNECT_MS = 900;

function SourceGrid({ onFolder }: { onFolder: () => void }) {
  // 시연용 예시 연결의 상태. 이 화면 안에서만 기억하고 서버에는 보내지 않습니다.
  const [demo, setDemo] = useState<Record<string, DemoState>>({});
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  function toggle(source: Source) {
    const state = demo[source.name];
    if (state === "connecting") return;
    if (state === "connected") {
      setDemo(({ [source.name]: _, ...rest }) => rest);
      return;
    }
    setDemo((d) => ({ ...d, [source.name]: "connecting" }));
    timers.current.push(
      window.setTimeout(() => setDemo((d) => ({ ...d, [source.name]: "connected" })), DEMO_CONNECT_MS),
    );
  }

  const connected = SOURCES.filter((s) => demo[s.name] === "connected" && s.demo);

  return (
    <div className="source-area">
      <ul className="source-grid" aria-label="자료 출처">
        {SOURCES.map((source) => {
          const state = demo[source.name];
          const badge = source.available
            ? "사용 가능"
            : state === "connected"
              ? DEMO_CONNECTED
              : state === "connecting"
                ? DEMO_CONNECTING
                : DEMO_BADGE;
          const className = ["source", source.available ? "available" : "demo", state ?? ""].join(" ").trim();
          return (
            <li key={source.name}>
              {/* 내 컴퓨터 폴더만 실제로 읽습니다. 나머지는 AutoRAG가 지원하는 연결을 예시로 보여 주는 단추이고,
                  배지("예시 연결")를 숨기지 않아 화면 낭독기에도 그대로 읽힙니다. */}
              <button
                type="button"
                className={className}
                onClick={source.available ? onFolder : () => toggle(source)}
                aria-pressed={source.available ? undefined : state === "connected"}
                autoFocus={source.available}
              >
                <span className="source-top">
                  <span className="source-icon">
                    <SourceLogo icon={source.icon} />
                  </span>
                  <span className={source.available || state === "connected" ? "source-badge on" : "source-badge"}>
                    {state === "connecting" && <span className="source-spinner" aria-hidden="true" />}
                    {badge}
                  </span>
                </span>
                <strong>{source.name}</strong>
                <span className="source-desc">{source.description}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {connected.length > 0 && (
        <section className="demo-panel" aria-label={DEMO_PANEL_TITLE} aria-live="polite">
          <header className="demo-panel-head">
            <strong>{DEMO_PANEL_TITLE}</strong>
            <span className="demo-panel-note">{DEMO_PANEL_NOTE}</span>
          </header>
          <ul className="demo-list">
            {connected.map((source) => (
              <li key={source.name}>
                <span className="demo-source">
                  <span className="source-icon small">
                    <SourceLogo icon={source.icon} />
                  </span>
                  <span>
                    <strong>{source.name}</strong>
                    <span className="demo-where">
                      {source.demo!.where} · {source.demo!.found}
                    </span>
                  </span>
                </span>
                <ul className="demo-items">
                  {source.demo!.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ReadingLine({ name, progress }: { name: string; progress: Progress | null }) {
  const view = describeProgress(progress);
  return (
    <div className="reading-line">
      <div className="reading-text">
        <span>
          <strong>{name}</strong> · {view.label}
        </span>
        {view.detail && <span className="reading-detail">{view.detail}</span>}
      </div>
      <span
        className="progress-track"
        role="progressbar"
        aria-label="자료 읽기 진행"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(view.percent)}
      >
        <span style={{ width: `${view.percent}%` }} />
      </span>
    </div>
  );
}

function StatusList({ files }: { files: LibraryFile[] }) {
  const shown = files.slice(0, STATUS_SHOWN);
  return (
    <ul className="status-list">
      {shown.map((file) => {
        const status = startStatus(file);
        return (
          <li key={file.id}>
            <span className="status-name">{fileTitle(file.path)}</span>
            <span className={`badge ${status.tone}`}>{status.label}</span>
          </li>
        );
      })}
      {files.length > STATUS_SHOWN && <li className="status-more">외 {files.length - STATUS_SHOWN}개</li>}
    </ul>
  );
}

// 시작 단계의 파일별 상태: 준비됨, 확인 필요, 해설 · 튜터만 봄
function startStatus(file: LibraryFile): { label: string; tone: string } {
  if (file.tutorOnly) return { label: "해설 · 튜터만 봄", tone: "badge-key" };
  if (file.status === "ready") return { label: "준비됨", tone: "badge-ready" };
  if (file.status === "processing") return { label: "읽는 중", tone: "badge-busy" };
  return { label: "확인 필요", tone: "badge-check" };
}

function uniqueConcepts(files: LibraryFile[]): string[] {
  const seen = new Set<string>();
  for (const file of files) for (const name of file.concepts) seen.add(name);
  return [...seen];
}
