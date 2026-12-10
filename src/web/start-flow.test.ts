import { describe, expect, test } from "bun:test";
import type { Progress } from "./api";
import { connectionChoices, nextReadWatch } from "./start-flow";

const idle: Progress = { running: false, phase: null, current: null, done: 0, total: 0 };
const reading: Progress = { running: true, phase: "reading", current: "수학/a.pdf", done: 0, total: 3 };

describe("시작 단계의 선택지", () => {
  test("폴더 연결 단계(1)에서 읽는 중이거나 다 읽었으면 다음으로 넘어가는 선택지만 줍니다", () => {
    expect(connectionChoices(1, "reading")).toEqual(["howToStudy"]);
    expect(connectionChoices(1, "done")).toEqual(["howToStudy"]);
  });

  test("연결이 실패하면 다시 시도와 다른 폴더 고르기를 줍니다(다음 단계로 넘어간 뒤에도 같음)", () => {
    expect(connectionChoices(1, "failed")).toEqual(["retry", "pickAnother"]);
    expect(connectionChoices(2, "failed")).toEqual(["retry", "pickAnother"]);
    expect(connectionChoices(3, "failed")).toEqual(["retry", "pickAnother"]);
  });

  test("읽을 자료가 없으면 1단계에서는 계속하기와 다른 폴더 고르기를, 다음 단계(3)에서는 다른 폴더 고르기만 줍니다", () => {
    expect(connectionChoices(1, "empty")).toEqual(["howToStudy", "pickAnother"]);
    expect(connectionChoices(3, "empty")).toEqual(["pickAnother"]);
  });

  test("다음 단계(2)에서 실패도 없고 자료도 있으면 선택지가 없습니다", () => {
    expect(connectionChoices(2, "done")).toEqual([]);
    expect(connectionChoices(2, "reading")).toEqual([]);
  });

  test("폴더를 고르기 전에는 선택지가 없습니다(출처 목록을 보여 줌)", () => {
    expect(connectionChoices(1, "idle")).toEqual([]);
  });
});

describe("읽기 진행 따라가기", () => {
  test("읽기가 시작되기 전의 쉬는 중은 끝으로 보지 않습니다", () => {
    expect(nextReadWatch(false, idle)).toEqual({ seenRunning: false, finished: false });
  });

  test("읽는 중을 한 번 본 뒤 쉬는 중이 되면 끝났습니다", () => {
    const first = nextReadWatch(false, reading);
    expect(first).toEqual({ seenRunning: true, finished: false });
    const second = nextReadWatch(first.seenRunning, reading);
    expect(second.finished).toBe(false);
    expect(nextReadWatch(second.seenRunning, idle)).toEqual({ seenRunning: true, finished: true });
  });
});
