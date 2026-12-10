// 시작 단계에서 폴더 연결 뒤에 보여 줄 선택지와, 읽기 진행을 따라가는 규칙(docs/test-checklist.md "화면 로직").
import type { Progress } from "./api";

// 시작 단계의 네 단계: 0 환영, 1 자료 연결, 2 다섯 활동과 약속, 3 첫 공부 한 줄
export type StartStage = 0 | 1 | 2 | 3;

// 폴더 읽기의 상태. idle은 아직 폴더를 고르지 않음
export type ReadKind = "idle" | "reading" | "done" | "empty" | "failed";

// howToStudy: 다음 단계로 넘어가기, retry: 같은 폴더 다시 읽기, pickAnother: 다른 폴더 고르기
export type Choice = "howToStudy" | "retry" | "pickAnother";

export function connectionChoices(stage: number, kind: ReadKind): Choice[] {
  // 실패는 어느 단계에서든 다시 시도할 길을 남깁니다(pitfalls 5장 #69).
  if (kind === "failed") return ["retry", "pickAnother"];
  if (kind === "empty") return stage <= 1 ? ["howToStudy", "pickAnother"] : ["pickAnother"];
  // 읽는 동안에도 다음 단계로 넘어갈 수 있습니다. 다 읽기를 기다리지 않습니다.
  if (kind === "reading" || kind === "done") return stage <= 1 ? ["howToStudy"] : [];
  return [];
}

// 진행 상황을 한 번 받을 때마다 부릅니다. 읽기가 시작되기 전의 "쉬는 중"은 끝으로 보지 않고,
// 읽는 중을 한 번 본 뒤에 쉬는 중이 되어야 끝난 것으로 봅니다.
export function nextReadWatch(seenRunning: boolean, progress: Progress): { seenRunning: boolean; finished: boolean } {
  if (progress.running) return { seenRunning: true, finished: false };
  return { seenRunning, finished: seenRunning };
}
