import { expect, test } from "bun:test";
import { parseRoute } from "./route";

test("# 주소로 화면을 고른다", () => {
  expect(parseRoute("#/start")).toEqual({ name: "start" });
  expect(parseRoute("#/learn")).toEqual({ name: "learn" });
  expect(parseRoute("")).toEqual({ name: "learn" });
  expect(parseRoute("#/session/2026-12-10_001")).toEqual({ name: "session", id: "2026-12-10_001" });
  expect(parseRoute("#/graph?node=%EA%B3%B1%EC%9D%98%20%EB%AF%B8%EB%B6%84%EB%B2%95")).toEqual({
    name: "graph",
    node: "곱의 미분법",
  });
  expect(parseRoute("#/graph")).toEqual({ name: "graph", node: null });
  expect(parseRoute("#/settings")).toEqual({ name: "settings" });
});

test("예전 주소 #/library는 설정으로 보낸다", () => {
  expect(parseRoute("#/library")).toEqual({ name: "settings" });
});
