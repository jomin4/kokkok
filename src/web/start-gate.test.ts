import { describe, expect, test } from "bun:test";
import { startRedirect } from "./start-gate";

describe("화면 이동", () => {
  test("폴더를 고른 적이 없으면 어느 화면이든 #/start로 보내고, 시작 단계에 있으면 보내지 않습니다", () => {
    for (const name of ["learn", "session", "graph", "settings"] as const) {
      expect(startRedirect(name, false)).toBe("#/start");
    }
    expect(startRedirect("start", false)).toBeNull();
  });

  test("고른 적이 있는데 시작 단계로 오면 #/learn으로 보내고, 다른 화면은 그대로 둡니다", () => {
    expect(startRedirect("start", true)).toBe("#/learn");
    for (const name of ["learn", "session", "graph", "settings"] as const) {
      expect(startRedirect(name, true)).toBeNull();
    }
  });

  test("서버에 묻지 못해 모르면(null) 보내지 않습니다", () => {
    for (const name of ["start", "learn", "session", "graph", "settings"] as const) {
      expect(startRedirect(name, null)).toBeNull();
    }
  });
});
