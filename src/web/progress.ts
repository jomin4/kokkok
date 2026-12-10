// 자료를 읽는 동안의 진행 표시. 설정 화면과 시작 단계가 함께 씁니다.
import { api, ApiError, type LibraryResponse, type Progress } from "./api";
import { nextReadWatch } from "./start-flow";

// "수학/미분법 프린트 1.png" → "미분법 프린트 1"
export function fileTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

// 폴더 경로의 마지막 이름. "C:\Users\me\학교자료" → "학교자료"
export function folderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export interface ProgressView {
  label: string;
  detail: string | null;
  // 0~100
  percent: number;
}

export function describeProgress(progress: Progress | null): ProgressView {
  if (!progress || progress.phase === null) {
    return { label: "자료를 살펴보고 있어요", detail: null, percent: 4 };
  }
  const ratio = progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;
  const current = progress.current ? fileTitle(progress.current) : null;
  if (progress.phase === "reading") {
    const at = progress.total > 0 ? Math.min(progress.done + 1, progress.total) : progress.done + 1;
    return { label: `자료를 읽고 있어요 · ${at}/${progress.total}`, detail: current, percent: 5 + ratio * 45 };
  }
  if (progress.phase === "indexing") {
    return { label: "찾아볼 수 있게 정리하고 있어요", detail: "처음에는 몇 분 걸릴 수 있어요", percent: 70 };
  }
  return { label: "배울 수 있는 내용을 찾고 있어요", detail: current, percent: 88 + ratio * 12 };
}

// 화면이 진행 상황을 묻는 간격. 폴더 연결 요청은 다 읽을 때까지 응답하지 않으므로 이것만 따라갑니다(pitfalls 5장 #69).
export const PROGRESS_INTERVAL_MS = 800;

export interface ReadingHandlers {
  onProgress: (progress: Progress) => void;
  onDone: (library: LibraryResponse) => void;
  onError: (message: string) => void;
}

// 폴더 연결이나 새 자료 확인을 시작하고 끝날 때까지 진행 상황을 따라갑니다. 멈추는 함수를 돌려줍니다.
// - 요청이 끝나면 그 응답(수집함)으로 마칩니다.
// - 409(다른 읽기가 진행 중)는 오류로 보이지 않고, 그 읽기가 끝날 때까지 진행 상황을 따라간 뒤 수집함을 다시 읽습니다.
// - start가 null이면 이미 돌고 있는 읽기(예: 시작 단계에서 연결한 폴더)를 따라가기만 합니다.
export function followReading(start: (() => Promise<LibraryResponse>) | null, handlers: ReadingHandlers): () => void {
  let stopped = false;
  // 읽는 중을 이미 본 상태에서 시작하므로, 다음에 쉬는 중을 보면 끝난 것입니다.
  let followOnly = start === null;
  let seenRunning = start === null;

  const finish = (library: LibraryResponse) => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    handlers.onDone(library);
  };
  const fail = (message: string) => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    handlers.onError(message);
  };
  const finishFromServer = () => {
    api.library().then(finish, (error) => fail(messageOf(error)));
  };

  const poll = () => {
    api.progress().then(
      (progress) => {
        if (stopped) return;
        handlers.onProgress(progress);
        const watch = nextReadWatch(seenRunning, progress);
        seenRunning = watch.seenRunning;
        if (followOnly && watch.finished) finishFromServer();
      },
      // 진행 상황을 한 번 못 받아도 다음에 다시 묻습니다.
      () => {},
    );
  };

  const timer = setInterval(poll, PROGRESS_INTERVAL_MS);
  poll();

  start?.().then(finish, (error) => {
    if (error instanceof ApiError && error.status === 409) {
      // 409를 받은 순간에는 다른 읽기가 돌고 있었으므로, 다음에 쉬는 중을 보면 끝난 것입니다.
      followOnly = true;
      seenRunning = true;
      return;
    }
    fail(messageOf(error));
  });

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

export function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "처리하다가 문제가 생겼어요";
}
