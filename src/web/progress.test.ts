import { describe, expect, test } from "bun:test";
import type { Progress } from "./api";
import { describeProgress, fileTitle } from "./progress";

function progress(over: Partial<Progress>): Progress {
  return { running: true, phase: null, current: null, done: 0, total: 0, ...over };
}

describe("진행 표시", () => {
  test("파일 이름에서 폴더와 확장자를 뺀 제목을 만듭니다", () => {
    expect(fileTitle("수학/미분법 프린트 1.png")).toBe("미분법 프린트 1");
    expect(fileTitle("수학\\수업 메모.md")).toBe("수업 메모");
    expect(fileTitle("메모")).toBe("메모");
  });

  test("진행 상황을 아직 모르면 '자료를 살펴보고 있어요', 설명 없음, 4%", () => {
    expect(describeProgress(null)).toEqual({ label: "자료를 살펴보고 있어요", detail: null, percent: 4 });
    expect(describeProgress(progress({ phase: null }))).toEqual({
      label: "자료를 살펴보고 있어요",
      detail: null,
      percent: 4,
    });
  });

  test("읽는 중에는 '· done+1/total', 지금 파일의 제목, 5 + done/total × 45%", () => {
    const view = describeProgress(
      progress({ phase: "reading", current: "수학/미분법 프린트 1.png", done: 1, total: 4 }),
    );
    expect(view.label).toBe("자료를 읽고 있어요 · 2/4");
    expect(view.detail).toBe("미분법 프린트 1");
    expect(view.percent).toBeCloseTo(16.25);
  });

  test("색인 중에는 정리 문장과 '처음에는 몇 분 걸릴 수 있어요', 70%", () => {
    expect(describeProgress(progress({ phase: "indexing", done: 2, total: 4 }))).toEqual({
      label: "찾아볼 수 있게 정리하고 있어요",
      detail: "처음에는 몇 분 걸릴 수 있어요",
      percent: 70,
    });
  });

  test("개념 찾는 중에는 지금 파일의 제목, 88 + done/total × 12%", () => {
    const view = describeProgress(
      progress({ phase: "tagging", current: "수학/수업 메모.md", done: 1, total: 4 }),
    );
    expect(view.label).toBe("배울 수 있는 내용을 찾고 있어요");
    expect(view.detail).toBe("수업 메모");
    expect(view.percent).toBeCloseTo(91);
  });
});
