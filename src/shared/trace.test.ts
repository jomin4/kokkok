import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTrace, readTrace, traced } from "./trace";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kokkok-trace-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function lines(date: string) {
  return readFileSync(join(dir, "trace", `${date}.jsonl`), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

describe("처리 기록", () => {
  test("한 번 기록하면 한국 날짜 파일에 한 줄이 생기고 at은 +09:00", () => {
    const trace = createTrace(dir, () => new Date("2026-11-25T01:12:03Z"));
    trace({ scope: "collect", action: "copy", target: "수학/a.pdf", ms: 5, ok: true });
    const [entry] = lines("2026-11-25");
    expect(entry).toEqual({
      at: "2026-11-25T10:12:03+09:00",
      scope: "collect",
      action: "copy",
      target: "수학/a.pdf",
      ms: 5,
      ok: true,
    });
  });

  test("두 번 기록하면 넣은 순서대로 두 줄", () => {
    const trace = createTrace(dir, () => new Date("2026-11-25T01:12:03Z"));
    trace({ scope: "collect", action: "copy", target: "a", ms: 1, ok: true });
    trace({ scope: "tutor", action: "tutor-reply", target: "b", ms: 2, ok: false });
    expect(lines("2026-11-25").map((e) => e.target)).toEqual(["a", "b"]);
  });

  test("날짜는 한국 날짜로 정함", () => {
    const trace = createTrace(dir, () => new Date("2026-11-24T16:00:00Z"));
    trace({ scope: "graph", action: "write-node", target: "x", ms: 0, ok: true });
    const [entry] = lines("2026-11-25");
    expect(entry.at).toBe("2026-11-25T01:00:00+09:00");
  });

  test("traced는 결과를 그대로 돌려주고 input, 요약한 output, ms를 적음", async () => {
    const trace = createTrace(dir, () => new Date("2026-11-25T01:12:03Z"));
    const result = await traced(
      trace,
      { scope: "tutor", action: "search", target: "곱의 미분법", input: { query: "곱의 미분법" } },
      async () => ["a", "b"],
      (r) => ({ count: r.length }),
    );
    expect(result).toEqual(["a", "b"]);
    const [entry] = lines("2026-11-25");
    expect(entry.ok).toBe(true);
    expect(entry.input).toEqual({ query: "곱의 미분법" });
    expect(entry.output).toEqual({ count: 2 });
    expect(typeof entry.ms).toBe("number");
  });

  test("traced로 감싼 작업이 실패하면 ok false와 오류를 적고 같은 오류를 다시 던짐", async () => {
    const trace = createTrace(dir, () => new Date("2026-11-25T01:12:03Z"));
    const boom = new Error("연결 끊김");
    await expect(
      traced(trace, { scope: "tutor", action: "search", target: "q" }, async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    const [entry] = lines("2026-11-25");
    expect(entry.ok).toBe(false);
    expect(entry.output).toEqual({ error: "연결 끊김" });
  });

  test("readTrace는 최근 것부터, scope로 고르고, 개수를 자름", () => {
    const day1 = createTrace(dir, () => new Date("2026-11-24T01:00:00Z"));
    const day2 = createTrace(dir, () => new Date("2026-11-25T01:00:00Z"));
    day1({ scope: "collect", action: "copy", target: "1", ms: 0, ok: true });
    day2({ scope: "tutor", action: "x", target: "2", ms: 0, ok: true });
    day2({ scope: "collect", action: "copy", target: "3", ms: 0, ok: true });
    expect(readTrace(dir).map((e) => e.target)).toEqual(["3", "2", "1"]);
    expect(readTrace(dir, "collect").map((e) => e.target)).toEqual(["3", "1"]);
    expect(readTrace(dir, undefined, 1).map((e) => e.target)).toEqual(["3"]);
  });

  test("기록이 없으면 readTrace는 빈 배열", () => {
    expect(readTrace(dir)).toEqual([]);
  });
});
