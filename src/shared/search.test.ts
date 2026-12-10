import { describe, expect, test } from "bun:test";
import { pathOf, toHit, whereOf } from "./search";
import { createFakeSearch } from "./search-fake";

describe("AutoRAG 결과 바꾸기", () => {
  test("위치 표기: 쪽이 있으면 쪽, 없으면 줄, 둘 다 없으면 빈 글자", () => {
    expect(whereOf({ pageStart: 7, pageEnd: 7 })).toBe("7쪽");
    expect(whereOf({ pageStart: 8, pageEnd: 9 })).toBe("8~9쪽");
    expect(whereOf({ pageStart: 3 })).toBe("3쪽");
    expect(whereOf({ pageStart: 7, lineNumber: 165, lineEnd: 183 })).toBe("7쪽");
    expect(whereOf({ lineNumber: 1, lineEnd: 16 })).toBe("1~16줄");
    expect(whereOf({ lineNumber: 4, lineEnd: 4 })).toBe("4줄");
    expect(whereOf({ lineNumber: 4 })).toBe("4줄");
    expect(whereOf({})).toBe("");
    expect(whereOf(undefined)).toBe("");
  });

  test("virtualPath의 /library/를 떼고, 없으면 그대로", () => {
    expect(pathOf("/library/수학/수학Ⅱ 교과서 2단원.pdf")).toBe("수학/수학Ⅱ 교과서 2단원.pdf");
    expect(pathOf("수학/a.md")).toBe("수학/a.md");
  });

  test("결과 하나를 { number, path, where, content }로, 첫 줄의 files/… > 제목 표시는 뺌", () => {
    const hit = toHit({
      number: 1,
      source: "C:\\x\\workspace\\library\\수학\\수학Ⅱ 교과서 2단원.pdf",
      metadata: { virtualPath: "/library/수학/수학Ⅱ 교과서 2단원.pdf", lineNumber: 165, lineEnd: 183, pageStart: 7, pageEnd: 7, section: "예제 4" },
      content: "files/library/수학/수학Ⅱ 교과서 2단원.pdf.md > Ⅱ. 미분법 > 예제 4\n5. 곱의 미분법\n\n두 함수를 곱한 함수",
    });
    expect(hit).toEqual({
      number: 1,
      path: "수학/수학Ⅱ 교과서 2단원.pdf",
      where: "7쪽",
      content: "5. 곱의 미분법\n\n두 함수를 곱한 함수",
    });
  });

  test("제목 표시가 없는 내용은 그대로", () => {
    const hit = toHit({ number: 3, metadata: { virtualPath: "/library/수학/수업 메모.txt", lineNumber: 1, lineEnd: 16 }, content: "곱의 미분법 배움." });
    expect(hit).toEqual({ number: 3, path: "수학/수업 메모.txt", where: "1~16줄", content: "곱의 미분법 배움." });
  });
});

describe("가짜 검색", () => {
  test("검색어가 든 자료를 번호를 붙여 돌려주고 readText는 그 글", async () => {
    const search = createFakeSearch([
      { path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법\n두 함수의 곱" },
      { path: "수학/메모.txt", content: "오늘은 극한을 배웠다" },
    ]);
    const hits = await search.search("곱의미분법");
    expect(hits).toEqual([{ number: 1, path: "수학/교과서.pdf", where: "7쪽", content: "5. 곱의 미분법\n두 함수의 곱" }]);
    expect(await search.search("삼각함수")).toEqual([]);
    expect(await search.readText("수학/메모.txt")).toBe("오늘은 극한을 배웠다");
    expect(await search.readText("없는.txt")).toBeNull();
    await search.refresh();
    expect(search.refreshes).toBe(1);
    expect(search.queries).toEqual(["곱의미분법", "삼각함수"]);
  });
});
