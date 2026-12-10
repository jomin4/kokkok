// 폴더를 눌러 들어가며 고르는 창. 서버의 GET /api/folders로 하위 폴더만 읽고, 학생 폴더에는 아무것도 쓰지 않습니다.
// 설정 화면과 시작 단계가 함께 씁니다.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type FolderListing } from "../api";
import { messageOf } from "../progress";
import { Icon } from "./Marks";
import "../pages/settings.css";

export function FolderPicker({
  initialPath,
  onCancel,
  onChoose,
}: {
  // 처음 열 폴더. 비우면 서버가 정한 곳(지금 연결된 폴더나 기본 폴더)에서 시작합니다.
  initialPath?: string;
  onCancel: () => void;
  // "이 폴더 연결"을 누르면 고른 폴더의 목록 정보를 넘깁니다(path가 연결할 경로).
  onChoose: (listing: FolderListing) => void;
}) {
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [typed, setTyped] = useState(initialPath ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function open(path?: string) {
    setLoading(true);
    setError(null);
    api.folders(path).then(
      (next) => {
        setListing(next);
        setTyped(next.path);
        setLoading(false);
        // 긴 경로는 끝(지금 폴더 이름)이 보이게 칸을 오른쪽 끝으로 옮깁니다.
        requestAnimationFrame(() => {
          if (inputRef.current) inputRef.current.scrollLeft = inputRef.current.scrollWidth;
        });
      },
      (failure) => {
        // 불러오는 중과 실패를 따로 둡니다(pitfalls 6장 #23).
        setError(messageOf(failure));
        setLoading(false);
      },
    );
  }

  useEffect(() => {
    open(initialPath || undefined);
    inputRef.current?.focus();
    // 처음 한 번만 엽니다.
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function submitPath(event: FormEvent) {
    event.preventDefault();
    const path = typed.trim();
    if (path) open(path);
  }

  const canChoose = !!listing && !loading && !error && listing.connectable && listing.readable;
  let status: string | null = null;
  if (listing && !error) {
    if (!listing.readable) status = "이 폴더는 열 수 없어요.";
    else if (!listing.connectable) status = "이 폴더는 자료 폴더로 연결할 수 없어요.";
    else if (listing.connected) status = "지금 연결된 폴더예요.";
  }

  return (
    <div
      className="picker-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
        <div className="picker-head">
          <h2 id="picker-title">자료 폴더 고르기</h2>
          <p>공부 자료를 모아 둔 폴더를 골라 주세요. 폴더의 파일은 읽기만 하고 고치지 않아요.</p>
          <form className="picker-path" onSubmit={submitPath}>
            <label className="visually-hidden" htmlFor="picker-path-input">
              폴더 경로
            </label>
            <input
              id="picker-path-input"
              ref={inputRef}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="button-secondary">
              이동
            </button>
          </form>
        </div>

        <div className="picker-list" aria-busy={loading}>
          {loading && <p className="picker-note">폴더를 불러오고 있어요</p>}
          {!loading && error && (
            <p className="picker-error" role="alert">
              폴더를 열지 못했어요. {error}
            </p>
          )}
          {!loading && !error && listing && (
            <ul>
              {listing.parent !== null && (
                <li>
                  <button type="button" className="picker-row" onClick={() => open(listing.parent ?? undefined)}>
                    <ArrowUp />
                    <span className="picker-row-name">위 폴더로</span>
                  </button>
                </li>
              )}
              {listing.folders.map((folder) => (
                <li key={folder.path}>
                  <button type="button" className="picker-row" onClick={() => open(folder.path)}>
                    <span className="picker-folder-icon">
                      <Icon name="folder" size={18} />
                    </span>
                    <span className="picker-row-name">{folder.name}</span>
                    <Icon name="chevron-right" size={16} />
                  </button>
                </li>
              ))}
              {listing.folders.length === 0 && <li className="picker-note">안에 다른 폴더가 없어요.</li>}
            </ul>
          )}
        </div>

        <div className="picker-foot">
          <span className={listing && listing.connectable && listing.readable ? "picker-status" : "picker-status warn"}>
            {status}
          </span>
          <button type="button" className="button-secondary" onClick={onCancel}>
            취소
          </button>
          <button
            type="button"
            className="button-primary"
            disabled={!canChoose}
            onClick={() => listing && onChoose(listing)}
          >
            이 폴더 연결
          </button>
        </div>
      </div>
    </div>
  );
}

function ArrowUp() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 19V5M6 11l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
