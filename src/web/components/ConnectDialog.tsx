// 시작 단계의 "예시 연결" 창. 폴더 고르기 창과 같은 모양이지만 서버를 부르지 않고, 연결도 이 화면 안에서만 된 것처럼 보입니다.
// AutoRAG가 지원하는 연결을 시연 영상에서 보이려는 화면입니다(docs/spec.md 10장).
import { useEffect, useRef, useState } from "react";
import { DEMO_CONNECT_NOTE, DEMO_ONLY_NOTE, type Source } from "../start-script";
import { SourceLogo } from "./SourceLogo";
import "../pages/settings.css";

// "연결 중"이 잠깐 보이게 하는 시간
const CONNECT_MS = 900;

export function ConnectDialog({
  source,
  connectedPlace,
  onCancel,
  onConnect,
  onDisconnect,
}: {
  source: Source;
  // 이미 연결된 것처럼 보이는 출처면 고른 곳을 보이고 "연결 해제"를 둡니다.
  connectedPlace: string | null;
  onCancel: () => void;
  onConnect: (place: string) => void;
  onDisconnect: () => void;
}) {
  const connect = source.connect!;
  const connected = connectedPlace !== null;
  const [picked, setPicked] = useState(connectedPlace ?? connect.places[0]);
  const [connecting, setConnecting] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !connecting) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, connecting]);

  function start() {
    setConnecting(true);
    timer.current = window.setTimeout(() => onConnect(picked), CONNECT_MS);
  }

  return (
    <div
      className="picker-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !connecting) onCancel();
      }}
    >
      <div className="picker connect" role="dialog" aria-modal="true" aria-labelledby="connect-title">
        <div className="picker-head connect-head">
          <span className="source-icon connect-logo">
            <SourceLogo icon={source.icon} />
          </span>
          <div>
            <h2 id="connect-title">{source.name} 연결</h2>
            <p>{connect.how}</p>
          </div>
        </div>

        <div className="picker-list">
          <p className="connect-pick">{connect.pick}</p>
          <ul role="radiogroup" aria-label={connect.pick}>
            {connect.places.map((place) => (
              <li key={place}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={picked === place}
                  className={picked === place ? "picker-row connect-row on" : "picker-row connect-row"}
                  onClick={() => setPicked(place)}
                  disabled={connecting || connected}
                >
                  <span className="connect-radio" aria-hidden="true" />
                  <span className="picker-row-name">{place}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="picker-note">{DEMO_CONNECT_NOTE}</p>
        </div>

        <div className="picker-foot">
          <span className="picker-status connect-status">{DEMO_ONLY_NOTE}</span>
          <button type="button" className="button-secondary" onClick={onCancel} disabled={connecting}>
            {connected ? "닫기" : "취소"}
          </button>
          {connected ? (
            <button type="button" className="button-primary" onClick={onDisconnect}>
              연결 해제
            </button>
          ) : (
            <button type="button" className="button-primary" onClick={start} disabled={connecting} autoFocus>
              {connecting && <span className="source-spinner light" aria-hidden="true" />}
              {connecting ? "연결 중" : "연결"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
