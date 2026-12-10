// 공통 틀: 왼쪽 사이드바와 본문. 시작 단계(#/start)에는 쓰지 않습니다.
import { useEffect, useState, type ReactNode } from "react";
import { api, type LibraryResponse, type SessionSummary } from "../api";
import wordmark from "../assets/kokkok-wordmark.png";
import { Icon, StepBar, stepLabel } from "./Marks";

export type Section = "learn" | "graph" | "settings" | "session";

const RECENT_SHOWN = 6;
const COLLAPSE_KEY = "kokkok.sidebarCollapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

export function Layout({
  section,
  sessionId,
  refreshKey = 0,
  children,
}: {
  section: Section;
  // 지금 열린 학습 세션(최근 목록에서 표시)
  sessionId?: string;
  // 값이 바뀌면 사이드바의 학습 목록과 자료 수를 다시 불러옵니다(답을 보낼 때마다).
  refreshKey?: number;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    api.sessions().then((list) => alive && setSessions(list), () => {});
    api.library().then((lib) => alive && setLibrary(lib), () => {});
    return () => {
      alive = false;
    };
  }, [refreshKey, sessionId]);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      // 브라우저가 저장을 막아도 접기는 동작합니다.
    }
  }

  const recent = showAll ? sessions : sessions.slice(0, RECENT_SHOWN);

  return (
    <div className="app">
      <nav className={collapsed ? "sidebar collapsed" : "sidebar"} aria-label="메뉴">
        <div className="sidebar-head">
          <a href="#/learn" aria-label="kokkok 새 학습">
            <img className="wordmark" src={wordmark} alt="kokkok" />
          </a>
          <button
            type="button"
            className="icon-button collapse-toggle"
            onClick={toggle}
            aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"}
            aria-expanded={!collapsed}
          >
            <Icon name={collapsed ? "chevron-right" : "chevron-left"} size={16} />
          </button>
        </div>

        <a className={section === "learn" ? "nav-link current" : "nav-link"} href="#/learn" title="새 학습">
          <Icon name="edit" />
          {!collapsed && <span>새 학습</span>}
        </a>
        <a className={section === "graph" ? "nav-link current" : "nav-link"} href="#/graph" title="지식 그래프">
          <Icon name="graph" />
          {!collapsed && <span>지식 그래프</span>}
        </a>

        {!collapsed && sessions.length > 0 && (
          <div className="recent-area">
            <p className="sidebar-section">최근</p>
            {recent.map((s) => (
              <a
                key={s.id}
                className={s.id === sessionId ? "recent-link current" : "recent-link"}
                href={`#/session/${encodeURIComponent(s.id)}`}
              >
                <span className="recent-topic">{s.topic}</span>
                <span className={s.step >= 6 ? "recent-step done" : "recent-step"}>{stepLabel(s.step)}</span>
                <StepBar step={s.step} />
              </a>
            ))}
            {sessions.length > RECENT_SHOWN && (
              <button type="button" className="more-button" onClick={() => setShowAll(!showAll)}>
                {showAll ? "접기" : "더 보기"}
              </button>
            )}
          </div>
        )}

        <div className="sidebar-foot">
          <a className={section === "settings" ? "nav-link current" : "nav-link"} href="#/settings" title="설정">
            <Icon name="settings" />
            {!collapsed && (
              <span>
                설정
                {library?.checked && <span className="settings-sub">자료 {library.readyCount}개 준비됨</span>}
              </span>
            )}
          </a>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
