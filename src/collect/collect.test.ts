import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { isAnswerKeyPath } from "../shared/answer-key";
import type { OcrImage, Qwen } from "../shared/qwen";
import { UnsupportedOcrImageError } from "../shared/qwen-errors";
import { createFakeQwen } from "../shared/qwen-fake";
import type { Search } from "../shared/search";
import type { TraceInput } from "../shared/trace";
import type { Manifest, ManifestFile } from "../shared/types";
import {
  browseFolder,
  collectFolder,
  connectedFolder,
  fileId,
  folderChosen,
  readManifest,
  readMaterialText,
  setFolder,
  type CollectProgress,
} from "./collect";

// ── 준비 ──

const NOW = () => new Date("2026-11-25T01:12:00Z");
const SAMPLE = join(import.meta.dir, "..", "..", "samples", "학교자료");
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "kokkok-collect-"));
  temps.push(dir);
  return dir;
}

interface Env {
  folder: string;
  workspace: string;
  traces: TraceInput[];
}

function makeEnv(files: Record<string, string | Uint8Array> = {}): Env {
  const root = makeRoot();
  const folder = join(root, "학생");
  const workspace = join(root, "workspace");
  mkdirSync(folder, { recursive: true });
  for (const [path, content] of Object.entries(files)) writeStudent(folder, path, content);
  return { folder, workspace, traces: [] };
}

function writeStudent(folder: string, path: string, content: string | Uint8Array): void {
  const full = join(folder, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

// 가짜 검색: 색인이 뽑아 둔 글(texts)을 돌려주고, 색인 요청 때의 library 상태를 받아 둡니다.
interface TestSearch extends Search {
  refreshCount: number;
  readTextCalls: string[];
  texts: Record<string, string>;
}

function makeSearch(texts: Record<string, string> = {}, onRefresh?: () => void): TestSearch {
  const search: TestSearch = {
    refreshCount: 0,
    readTextCalls: [],
    texts,
    async refresh() {
      search.refreshCount += 1;
      onRefresh?.();
    },
    async search() {
      return [];
    },
    async readText(path: string) {
      search.readTextCalls.push(path);
      return search.texts[path] ?? null;
    },
    async close() {},
  };
  return search;
}

interface SpyQwen extends Qwen {
  ocrCalls: string[];
  tagCalls: { text: string; known: string[] }[];
}

function spyQwen(overrides: Partial<Pick<Qwen, "ocr" | "tagConcepts">> & { model?: string } = {}): SpyQwen {
  const base = createFakeQwen();
  const spy: SpyQwen = {
    ...base,
    model: overrides.model ?? base.model,
    ocrCalls: [],
    tagCalls: [],
    async ocr(image: OcrImage) {
      spy.ocrCalls.push(image.path);
      return (overrides.ocr ?? base.ocr)(image);
    },
    async tagConcepts(text: string, known: string[] = []) {
      spy.tagCalls.push({ text, known: [...known] });
      return (overrides.tagConcepts ?? base.tagConcepts)(text, known);
    },
  };
  return spy;
}

function run(env: Env, qwen: Qwen, search: Search, extra: { onProgress?: (p: CollectProgress) => void; ocrTool?: string } = {}) {
  return collectFolder(env.folder, {
    workspaceDir: env.workspace,
    qwen,
    search,
    trace: (entry) => env.traces.push(entry),
    now: NOW,
    ...extra,
  });
}

function find(manifest: Manifest, path: string): ManifestFile {
  const file = manifest.files.find((f) => f.path === path);
  if (!file) throw new Error(`목록에 없음: ${path}`);
  return file;
}

// 학생 폴더의 (경로, 해시) 목록
function snapshot(folder: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(`${relative(folder, full).replaceAll("\\", "/")} ${createHash("sha256").update(readFileSync(full)).digest("hex")}`);
    }
  };
  walk(folder);
  return out.sort();
}

function lib(env: Env, path: string): string {
  return join(env.workspace, "library", path);
}

// ── 원본 보호 (spec 2.2, 9.3. 테스트 먼저) ──

describe("원본 보호", () => {
  test("처리와 색인을 여러 번 돌려도 학생 폴더의 파일 목록과 해시가 그대로", async () => {
    const root = makeRoot();
    const folder = join(root, "학교자료");
    cpSync(SAMPLE, folder, { recursive: true });
    const env: Env = { folder, workspace: join(root, "workspace"), traces: [] };
    const before = snapshot(folder);

    const search = makeSearch({ "수학/수학Ⅱ 교과서 2단원.pdf": "곱의 미분법과 도함수" });
    await run(env, spyQwen(), search);
    await run(env, spyQwen(), search);
    // 바뀐 파일이 없어도, 사본이 사라져도 다시 돌림
    rmSync(join(env.workspace, "library"), { recursive: true, force: true });
    await run(env, spyQwen(), search);

    expect(snapshot(folder)).toEqual(before);
    expect(existsSync(join(folder, ".autorag"))).toBe(false);
    expect(existsSync(join(folder, "manifest.json"))).toBe(false);
  });

  test("작업 폴더와 겹치는 폴더는 읽지 않음", async () => {
    const env = makeEnv({ "a.txt": "글" });
    const inside = { ...env, folder: join(env.workspace, "library") };
    mkdirSync(inside.folder, { recursive: true });
    await expect(run(inside, spyQwen(), makeSearch())).rejects.toThrow("앱의 작업 폴더와 겹치는 폴더는 연결할 수 없어요");
    const outer = { ...env, folder: dirname(env.workspace) };
    await expect(run(outer, spyQwen(), makeSearch())).rejects.toThrow("앱의 작업 폴더와 겹치는 폴더는 연결할 수 없어요");
    expect(existsSync(join(env.workspace, "manifest.json"))).toBe(false);
  });
});

// ── 샘플 폴더 (T4-collect 완료 기준) ──

describe("샘플 폴더", () => {
  test("PDF 2개 준비됨, 사진 2개 글로, 메모 준비됨, 영상 아직 읽지 못함, 해설 PDF는 해설", async () => {
    const root = makeRoot();
    const folder = join(root, "학교자료");
    cpSync(SAMPLE, folder, { recursive: true });
    const env: Env = { folder, workspace: join(root, "workspace"), traces: [] };
    const before = snapshot(folder);
    const qwen = spyQwen();
    const search = makeSearch({ "수학/수학Ⅱ 교과서 2단원.pdf": "5. 곱의 미분법\n도함수를 이용해 곱의 미분법을 익힙니다." });

    const manifest = await run(env, qwen, search);

    expect(manifest.files).toHaveLength(6);
    const textbook = find(manifest, "수학/수학Ⅱ 교과서 2단원.pdf");
    expect(textbook).toMatchObject({ kind: "document", status: "ready", tool: "copy", libraryPath: "library/수학/수학Ⅱ 교과서 2단원.pdf" });
    expect(textbook.concepts).toEqual(["도함수", "곱의 미분법"]);

    const answer = find(manifest, "수학/미분법 프린트 1 해설.pdf");
    expect(answer).toMatchObject({ kind: "document", status: "ready", tool: "copy", concepts: [] });
    expect(isAnswerKeyPath(answer.path)).toBe(true);

    for (const path of ["수학/미분법 프린트 1.png", "수학/미분법 프린트 2.png"]) {
      const photo = find(manifest, path);
      expect(photo).toMatchObject({ kind: "image", status: "ready", tool: "fake", libraryPath: `library/${path}.md` });
      expect(readFileSync(lib(env, `${path}.md`), "utf8")).toContain("# 미분법 프린트");
    }
    expect(find(manifest, "수학/미분법 프린트 1.png").concepts).toContain("곱의 미분법");

    expect(find(manifest, "수학/수업 메모.txt")).toMatchObject({ kind: "document", status: "ready" });
    expect(find(manifest, "수학/수업 메모.txt").concepts.length).toBeGreaterThan(0);

    const video = find(manifest, "수학/기출 풀이 영상.mp4");
    expect(video).toMatchObject({ kind: "unsupported", status: "skipped", libraryPath: null, concepts: [] });
    expect(video.reason).toStartWith("영상은 아직 읽지 못해요.");

    // 해설은 파일 이름으로 알 수 있으니 글을 읽지도, 태깅하지도 않음
    expect(search.readTextCalls).not.toContain("수학/미분법 프린트 1 해설.pdf");
    expect(qwen.tagCalls).toHaveLength(4);
    expect(snapshot(folder)).toEqual(before);
  });
});

// ── 종류별 처리 ──

describe("종류별 처리", () => {
  test("문서는 library/<경로>로 내용 그대로 복사", async () => {
    const env = makeEnv({ "수학/메모.txt": "곱의 미분법 메모" });
    const manifest = await run(env, spyQwen(), makeSearch());
    const memo = find(manifest, "수학/메모.txt");
    expect(memo).toMatchObject({ kind: "document", status: "ready", tool: "copy", reason: null, libraryPath: "library/수학/메모.txt" });
    expect(memo.hash).toStartWith("sha256:");
    expect(memo.processedAt).toBe("2026-11-25T10:12:00+09:00");
    expect(readFileSync(lib(env, "수학/메모.txt"), "utf8")).toBe("곱의 미분법 메모");
    expect(env.traces.some((t) => t.action === "copy" && t.target === "수학/메모.txt" && t.ok)).toBe(true);
  });

  test("사진은 OCR 결과를 머리말과 함께 library/<경로>.md로 저장", async () => {
    const env = makeEnv({ "수학/미분법 프린트 1.png": PNG });
    const manifest = await run(env, spyQwen(), makeSearch());
    const photo = find(manifest, "수학/미분법 프린트 1.png");
    expect(photo).toMatchObject({ kind: "image", status: "ready", tool: "fake", libraryPath: "library/수학/미분법 프린트 1.png.md" });
    const saved = readFileSync(lib(env, "수학/미분법 프린트 1.png.md"), "utf8");
    expect(saved).toStartWith(
      "---\nsource: 수학/미분법 프린트 1.png\nkind: image\ntool: fake\nprocessedAt: 2026-11-25T10:12:00+09:00\n---\n# 미분법 프린트 1",
    );
    expect(saved).toContain("$y = (x^2 + 1)(2x - 3)$");
    expect(saved).toEndWith("\n");
    const ocr = env.traces.find((t) => t.action === "ocr");
    expect(ocr).toMatchObject({ scope: "collect", target: "수학/미분법 프린트 1.png", model: "fake", ok: true, input: { imageBytes: PNG.length } });
    expect(env.traces.some((t) => t.action === "write" && t.target === "library/수학/미분법 프린트 1.png.md")).toBe(true);
  });

  test("OCR 결과가 array로 감싸져 와도 줄마다 저장하고 줄바꿈으로 끝남", async () => {
    const env = makeEnv({ "a.png": PNG });
    const raw = "\\begin{array}{l} \\text { 핵심 정리 } \\\\ a_{n}=a+(n-1) d \\end{array}";
    const qwen = spyQwen({ ocr: async () => raw });
    await run(env, qwen, makeSearch());
    const saved = readFileSync(lib(env, "a.png.md"), "utf8");
    expect(saved.split("---\n")[2]).toBe("핵심 정리\na_{n}=a+(n-1) d\n");
    // 처리 기록에는 Qwen이 돌려준 그대로
    expect(JSON.stringify(env.traces.find((t) => t.action === "ocr")?.output)).toContain("begin{array}");
  });

  test("읽지 못한 사진은 failed와 이유를 남기고 나머지를 계속 처리", async () => {
    const env = makeEnv({ "a 모르는 사진.png": PNG, "b.txt": "도함수" });
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(find(manifest, "a 모르는 사진.png")).toMatchObject({
      status: "failed",
      libraryPath: null,
      reason: "사진을 읽다가 실패했어요. 사진이 흐리거나 지원하지 않는 형식일 수 있어요.",
    });
    expect(find(manifest, "b.txt")).toMatchObject({ status: "ready", concepts: ["도함수"] });
  });

  test("손글씨로 판별된 사진은 skipped, 다음 확인 때 다시 부르지 않음", async () => {
    const env = makeEnv({ "필기.jpg": PNG });
    const qwen = spyQwen({
      ocr: async () => {
        throw new UnsupportedOcrImageError("손글씨 자료는 아직 읽지 못해요.");
      },
    });
    const first = await run(env, qwen, makeSearch());
    expect(find(first, "필기.jpg")).toMatchObject({
      kind: "image",
      status: "skipped",
      reason: "손글씨 자료는 아직 읽지 못해요.",
      libraryPath: null,
      concepts: [],
    });
    await run(env, qwen, makeSearch());
    expect(qwen.ocrCalls).toHaveLength(1);
    expect(qwen.tagCalls).toHaveLength(0);
  });

  test("음성과 영상은 skipped와 이유", async () => {
    const env = makeEnv({ "듣기.mp3": "x", "영상.mp4": "x", "압축.zip": "x" });
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(find(manifest, "듣기.mp3")).toMatchObject({ kind: "audio", status: "skipped", reason: "음성은 아직 읽지 못해요.", libraryPath: null });
    expect(find(manifest, "영상.mp4")).toMatchObject({ kind: "unsupported", status: "skipped" });
    expect(find(manifest, "영상.mp4").reason).toStartWith("영상은 아직 읽지 못해요.");
    expect(find(manifest, "압축.zip").reason).toBe("이 종류의 파일은 아직 읽지 못해요.");
    expect(find(manifest, "듣기.mp3").hash).toStartWith("sha256:");
  });

  test("숨김 파일은 읽지 않음", async () => {
    const env = makeEnv({ ".DS_Store": "x", ".숨김/a.txt": "x", "b.txt": "x" });
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(manifest.files.map((f) => f.path)).toEqual(["b.txt"]);
  });
});

// ── 실패를 자료 하나에 가두기 (pitfalls 2장 #8) ──

describe("자료 하나의 실패", () => {
  test("목록을 읽은 뒤 사라진 원본만 failed, 나머지는 처리하고 색인은 한 번. 다시 생기면 ready", async () => {
    const env = makeEnv({ "a.txt": "도함수", "b.txt": "곱의 미분법" });
    const search = makeSearch();
    const manifest = await run(env, spyQwen(), search, {
      onProgress: (p) => {
        if (p.phase === "reading" && p.current === "a.txt") rmSync(join(env.folder, "a.txt"));
      },
    });
    expect(find(manifest, "a.txt")).toMatchObject({
      status: "failed",
      reason: "원본 파일을 읽지 못했어요. 파일이 이동했거나 열 수 없는 상태인지 확인해 주세요.",
      libraryPath: null,
      hash: "",
    });
    expect(find(manifest, "b.txt")).toMatchObject({ status: "ready", concepts: ["곱의 미분법"] });
    expect(search.refreshCount).toBe(1);
    expect(readManifest(env.workspace)?.files).toHaveLength(2);

    writeStudent(env.folder, "a.txt", "도함수");
    const again = await run(env, spyQwen(), search);
    expect(find(again, "a.txt")).toMatchObject({ status: "ready", concepts: ["도함수"] });
  });

  test("원본을 다시 읽지 못하면 이전 해시를 유지", async () => {
    const env = makeEnv({ "a.txt": "도함수" });
    const first = await run(env, spyQwen(), makeSearch());
    const hash = find(first, "a.txt").hash;
    const second = await run(env, spyQwen(), makeSearch(), {
      onProgress: (p) => {
        if (p.phase === "reading" && p.current === "a.txt") rmSync(join(env.folder, "a.txt"));
      },
    });
    expect(find(second, "a.txt")).toMatchObject({ status: "failed", hash });
  });

  test("문서 사본을 쓸 수 없으면 그 자료만 failed, 다음 자료를 읽고 색인하며 원본은 그대로", async () => {
    const env = makeEnv({ "a.txt": "도함수", "b.txt": "곱의 미분법" });
    const before = snapshot(env.folder);
    // 사본 자리에 폴더를 두어 쓰기를 막습니다.
    mkdirSync(lib(env, "a.txt"), { recursive: true });
    const search = makeSearch();
    const manifest = await run(env, spyQwen(), search);
    expect(find(manifest, "a.txt")).toMatchObject({
      status: "failed",
      reason: "문서를 수집함에 복사하지 못했어요. 작업 폴더에 쓸 수 있는지 확인해 주세요.",
      libraryPath: null,
    });
    expect(find(manifest, "b.txt")).toMatchObject({ status: "ready", concepts: ["곱의 미분법"] });
    expect(search.refreshCount).toBe(1);
    expect(snapshot(env.folder)).toEqual(before);
  });

  test("색인에서 글을 읽지 못한 문서는 failed, 사본을 지우고 색인을 다시 요청, 다른 자료는 개념이 붙음", async () => {
    const env = makeEnv({ "a.pdf": "%PDF", "b.pdf": "%PDF" });
    const copiesAtRefresh: boolean[] = [];
    const search = makeSearch({ "b.pdf": "도함수" }, () => copiesAtRefresh.push(existsSync(lib(env, "a.pdf"))));
    const manifest = await run(env, spyQwen(), search);
    expect(find(manifest, "a.pdf")).toMatchObject({
      status: "failed",
      reason: "수집함에서 이 자료의 글을 읽지 못했어요. 자료 확인을 다시 시도해 주세요.",
      libraryPath: null,
    });
    expect(find(manifest, "b.pdf")).toMatchObject({ status: "ready", concepts: ["도함수"] });
    expect(copiesAtRefresh).toEqual([true, false]);
    expect(existsSync(lib(env, "a.pdf"))).toBe(false);
    expect(readManifest(env.workspace)).toEqual(manifest);
  });

  test("색인 뒤 글 읽기가 오류를 던져도 그 자료만 failed", async () => {
    const env = makeEnv({ "a.pdf": "%PDF", "b.txt": "도함수" });
    const search = makeSearch();
    search.readText = async (path: string) => {
      if (path === "a.pdf") throw new Error("읽기 실패");
      return path === "b.txt" ? "도함수" : null;
    };
    const manifest = await run(env, spyQwen(), search);
    expect(find(manifest, "a.pdf").status).toBe("failed");
    expect(find(manifest, "b.txt").concepts).toEqual(["도함수"]);
  });
});

// ── 목록 파일과 다시 읽기 ──

describe("목록 파일과 다시 읽기", () => {
  test("manifest.json에 folder, updatedAt, 모든 파일이 적히고 색인은 정확히 한 번", async () => {
    const env = makeEnv({ "a.txt": "x", "b.mp4": "x", "c/d.png": PNG });
    const search = makeSearch();
    await run(env, spyQwen(), search);
    const saved = readManifest(env.workspace)!;
    expect(saved.folder).toBe(env.folder);
    expect(saved.updatedAt).toBe("2026-11-25T10:12:00+09:00");
    expect(saved.files.map((f) => f.path)).toEqual(["a.txt", "b.mp4", "c/d.png"]);
    expect(search.refreshCount).toBe(1);
    expect(env.traces.some((t) => t.action === "index" && t.ok)).toBe(true);
  });

  test("id는 경로에서 만들고 같은 경로는 늘 같으며 모양은 f_와 16진수 여섯 자리", () => {
    expect(fileId("수학/a.pdf")).toBe(fileId("수학/a.pdf"));
    expect(fileId("수학/a.pdf")).not.toBe(fileId("수학/b.pdf"));
    expect(fileId("수학/a.pdf")).toMatch(/^f_[0-9a-f]{6}$/);
  });

  test("바뀌지 않은 준비된 파일은 다시 읽지 않고, 실패했던 파일은 다시 시도", async () => {
    const env = makeEnv({ "미분법 프린트 1.png": PNG, "모르는 사진.png": PNG });
    const qwen = spyQwen();
    await run(env, qwen, makeSearch());
    expect(qwen.ocrCalls).toHaveLength(2);
    await run(env, qwen, makeSearch());
    expect(qwen.ocrCalls).toHaveLength(3);
    expect(qwen.ocrCalls[2]).toBe("모르는 사진.png");
  });

  test("내용이 바뀐 파일은 다시 읽어 사본을 바꿈", async () => {
    const env = makeEnv({ "a.txt": "처음" });
    const first = await run(env, spyQwen(), makeSearch());
    writeStudent(env.folder, "a.txt", "바뀐 내용");
    const second = await run(env, spyQwen(), makeSearch());
    expect(readFileSync(lib(env, "a.txt"), "utf8")).toBe("바뀐 내용");
    expect(find(second, "a.txt").hash).not.toBe(find(first, "a.txt").hash);
  });

  test("학생 폴더에서 사라진 파일은 목록과 library에서 빠짐", async () => {
    const env = makeEnv({ "a.txt": "x", "미분법 프린트 1.png": PNG });
    await run(env, spyQwen(), makeSearch());
    rmSync(join(env.folder, "a.txt"));
    rmSync(join(env.folder, "미분법 프린트 1.png"));
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(manifest.files).toEqual([]);
    expect(existsSync(lib(env, "a.txt"))).toBe(false);
    expect(existsSync(lib(env, "미분법 프린트 1.png.md"))).toBe(false);
  });

  test("폴더를 바꾸면 새 폴더의 자료만 남고 이전 폴더의 사본은 빠짐", async () => {
    const env = makeEnv({ "옛/a.txt": "x" });
    await run(env, spyQwen(), makeSearch());
    const other = join(dirname(env.folder), "새 폴더");
    writeStudent(other, "새/b.txt", "y");
    const manifest = await run({ ...env, folder: other }, spyQwen(), makeSearch());
    expect(manifest.folder).toBe(other);
    expect(manifest.files.map((f) => f.path)).toEqual(["새/b.txt"]);
    expect(existsSync(lib(env, "옛/a.txt"))).toBe(false);
    expect(existsSync(join(env.folder, "옛/a.txt"))).toBe(true);
  });

  test("없는 폴더면 '폴더를 찾지 못했어요' 오류이고 manifest.json을 쓰지 않음", async () => {
    const env = makeEnv();
    await expect(run({ ...env, folder: join(env.folder, "없음") }, spyQwen(), makeSearch())).rejects.toThrow("폴더를 찾지 못했어요");
    writeStudent(env.folder, "파일.txt", "x");
    await expect(run({ ...env, folder: join(env.folder, "파일.txt") }, spyQwen(), makeSearch())).rejects.toThrow("폴더를 찾지 못했어요");
    expect(existsSync(join(env.workspace, "manifest.json"))).toBe(false);
  });

  test("깨진 manifest.json은 알리는 문장으로 오류를 내고, 자료 확인은 처음부터 다시 함", async () => {
    const env = makeEnv({ "a.txt": "도함수" });
    mkdirSync(env.workspace, { recursive: true });
    writeFileSync(join(env.workspace, "manifest.json"), "{ 깨진");
    expect(() => readManifest(env.workspace)).toThrow("다시 확인해 주세요");
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(find(manifest, "a.txt").status).toBe("ready");
    expect(readManifest(env.workspace)).toEqual(manifest);
  });

  test("manifest.json이 없으면 null", () => {
    expect(readManifest(makeEnv().workspace)).toBeNull();
  });

  test("가짜 OCR로 만든 사본은 OCR 도구가 바뀌면 다시 읽고 개념도 다시 붙임", async () => {
    const env = makeEnv({ "미분법 프린트 1.png": PNG });
    await run(env, spyQwen(), makeSearch());
    const real = spyQwen({ model: "qwen3.8-flash" });
    const manifest = await run(env, real, makeSearch(), { ocrTool: "qwen-vl-ocr" });
    expect(real.ocrCalls).toHaveLength(1);
    expect(real.tagCalls).toHaveLength(1);
    expect(find(manifest, "미분법 프린트 1.png").tool).toBe("qwen-vl-ocr");
    expect(readFileSync(lib(env, "미분법 프린트 1.png.md"), "utf8")).toContain("tool: qwen-vl-ocr");
  });
});

// ── 개념 붙이기 ──

describe("개념 붙이기", () => {
  test("준비된 자료에 개념이 붙고 건너뛴 자료는 빈 배열. manifest.json에도 같게", async () => {
    const env = makeEnv({ "메모.txt": "도함수와 곱의 미분법을 배웠다", "영상.mp4": "x" });
    const manifest = await run(env, spyQwen(), makeSearch());
    expect(find(manifest, "메모.txt").concepts).toEqual(["도함수", "곱의 미분법"]);
    expect(find(manifest, "영상.mp4").concepts).toEqual([]);
    expect(readManifest(env.workspace)).toEqual(manifest);
  });

  test("PDF 같은 문서의 글자는 색인이 뽑아 둔 것으로 개념을 붙임", async () => {
    const env = makeEnv({ "교과서.pdf": "%PDF-1.7 바이너리" });
    const qwen = spyQwen();
    const manifest = await run(env, qwen, makeSearch({ "교과서.pdf": "미분계수와 도함수" }));
    expect(qwen.tagCalls[0]?.text).toBe("미분계수와 도함수");
    expect(find(manifest, "교과서.pdf").concepts).toEqual(["미분계수", "도함수"]);
  });

  test("앞 자료에 붙인 이름을 함께 보내고(첫 자료는 빈 목록), 돌아온 이름을 맞춤", async () => {
    const env = makeEnv({ "a.txt": "첫째", "b.txt": "둘째" });
    const answers: Record<string, string[]> = { 첫째: ["작용반작용", "관성"], 둘째: ["작용 반작용", "알짜힘"] };
    const qwen = spyQwen({ tagConcepts: async (text) => answers[text] ?? [] });
    const manifest = await run(env, qwen, makeSearch());
    expect(qwen.tagCalls.map((c) => c.known)).toEqual([[], ["작용반작용", "관성"]]);
    expect(find(manifest, "b.txt").concepts).toEqual(["작용반작용", "알짜힘"]);
    const tag = env.traces.find((t) => t.action === "tag-concepts" && t.target === "b.txt");
    expect(tag?.input).toEqual({ chars: 2, known: 2 });
  });

  test("다시 태깅하지 않는 자료의 이름도 겹치지 않게 모아 함께 보냄", async () => {
    const env = makeEnv({ "a.txt": "도함수와 곱의 미분법", "b.txt": "곱의 미분법" });
    await run(env, spyQwen(), makeSearch());
    writeStudent(env.folder, "c.txt", "미분계수");
    const qwen = spyQwen();
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(1);
    expect(qwen.tagCalls[0]?.known).toEqual(["도함수", "곱의 미분법"]);
  });

  test("개념이 0개 나온 자료는 내용이 바뀔 때만 다시 태깅 (#9)", async () => {
    const env = makeEnv({ "a.txt": "개념 없는 글" });
    const qwen = spyQwen();
    await run(env, qwen, makeSearch());
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(1);
    writeStudent(env.folder, "a.txt", "바뀐 글");
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(2);
  });

  test("태깅이 실패한 자료는 ready와 빈 배열, 다음 확인 때 다시 시도. 다른 자료의 빈 결과는 저장", async () => {
    const env = makeEnv({ "a.txt": "실패할 글", "b.txt": "개념 없는 글" });
    let fail = true;
    const qwen = spyQwen({
      tagConcepts: async (text) => {
        if (text === "실패할 글" && fail) throw new Error("시간 초과");
        return text === "실패할 글" ? ["도함수"] : [];
      },
    });
    const first = await run(env, qwen, makeSearch());
    expect(find(first, "a.txt")).toMatchObject({ status: "ready", concepts: [] });
    expect(qwen.tagCalls).toHaveLength(2);
    fail = false;
    const second = await run(env, qwen, makeSearch());
    expect(qwen.tagCalls.map((c) => c.text)).toEqual(["실패할 글", "개념 없는 글", "실패할 글"]);
    expect(find(second, "a.txt").concepts).toEqual(["도함수"]);
  });

  test("같은 내용의 태깅 실패는 정한 횟수까지만 되풀이 (#54)", async () => {
    const env = makeEnv({ "a.txt": "늘 실패하는 글" });
    const qwen = spyQwen({
      tagConcepts: async () => {
        throw new Error("시간 초과");
      },
    });
    for (let i = 0; i < 5; i += 1) await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(3);
    writeStudent(env.folder, "a.txt", "내용이 바뀐 글");
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(4);
  });

  test("틀린 이름 하나 때문에 전체를 버리지 않고, 두 번째 확인에서는 호출하지 않음 (#54)", async () => {
    const env = makeEnv({ "a.txt": "미분" });
    const qwen = spyQwen({ tagConcepts: async () => ["NUL", "미분"] });
    const first = await run(env, qwen, makeSearch());
    expect(find(first, "a.txt").concepts).toEqual(["미분"]);
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls).toHaveLength(1);
  });

  test("PDF 읽기 실패를 다음 확인 때 복구할 때도 이전에 개념 0개였던 자료는 다시 태깅하지 않음", async () => {
    const env = makeEnv({ "a.pdf": "%PDF", "b.txt": "개념 없는 글" });
    const search = makeSearch({});
    const qwen = spyQwen();
    const first = await run(env, qwen, search);
    expect(find(first, "a.pdf").status).toBe("failed");
    expect(qwen.tagCalls.map((c) => c.text)).toEqual(["개념 없는 글"]);
    search.texts["a.pdf"] = "도함수";
    const second = await run(env, qwen, search);
    expect(find(second, "a.pdf")).toMatchObject({ status: "ready", concepts: ["도함수"] });
    expect(qwen.tagCalls.map((c) => c.text)).toEqual(["개념 없는 글", "도함수"]);
  });

  test("파일 이름이 해설이면 태깅하지 않음", async () => {
    const env = makeEnv({ "프린트 해설.txt": "도함수 정답 6" });
    const qwen = spyQwen();
    const manifest = await run(env, qwen, makeSearch());
    expect(find(manifest, "프린트 해설.txt")).toMatchObject({ status: "ready", concepts: [] });
    expect(qwen.tagCalls).toHaveLength(0);
  });

  test("이름이 평범한 정답지 사진의 '풀이:' 문단은 OCR 처리 기록에 남기지 않고 태깅 글에서도 뺌 (#51)", async () => {
    const env = makeEnv({ "프린트 3.png": PNG });
    const ocrText = "# 프린트 3\n\n곱의 미분법 연습\n\n풀이: y' = 6x^2 - 6x + 2 이므로 답은 2";
    const qwen = spyQwen({ ocr: async () => ocrText });
    await run(env, qwen, makeSearch());
    const ocr = env.traces.find((t) => t.action === "ocr");
    expect(ocr?.ok).toBe(true);
    expect(ocr?.output).toEqual({ chars: [...ocrText].length });
    expect(JSON.stringify(env.traces)).not.toContain("6x^2");
    expect(qwen.tagCalls).toHaveLength(1);
    expect(qwen.tagCalls[0]?.text).not.toContain("풀이");
    expect(qwen.tagCalls[0]?.text).toContain("곱의 미분법 연습");
  });

  test("오답노트의 '내 풀이' 꼬리표는 태깅 글에 그대로 남음 (#101)", async () => {
    const note = "# 오답노트\n\n내 풀이: 등차수열의 일반항을 잘못 썼다";
    const env = makeEnv({ "수열 오답노트.md": note });
    const qwen = spyQwen();
    await run(env, qwen, makeSearch());
    expect(qwen.tagCalls[0]?.text).toBe(note);
  });
});

// ── 읽은 글, 진행 상황 ──

describe("읽은 글과 진행 상황", () => {
  test("사진에서 읽은 글자는 머리말을 뺀 본문만 돌려줌", async () => {
    const env = makeEnv({ "수학/미분법 프린트 1.png": PNG });
    const search = makeSearch();
    const manifest = await run(env, spyQwen(), search);
    const text = await readMaterialText(env.workspace, search, find(manifest, "수학/미분법 프린트 1.png"));
    expect(text).toStartWith("# 미분법 프린트 1");
    expect(text).not.toContain("processedAt");
    expect(text).toEndWith("\n");
  });

  test("문서의 글자는 색인에서 읽고, 준비되지 않은 자료는 null", async () => {
    const env = makeEnv({ "a.pdf": "%PDF", "b.mp4": "x" });
    const search = makeSearch({ "a.pdf": "색인이 뽑은 글" });
    const manifest = await run(env, spyQwen(), search);
    expect(await readMaterialText(env.workspace, search, find(manifest, "a.pdf"))).toBe("색인이 뽑은 글");
    expect(await readMaterialText(env.workspace, search, find(manifest, "b.mp4"))).toBeNull();
  });

  test("읽기 → 색인 → 개념 붙이기 순서로 알리고, 파일 다섯 개면 알림은 11번", async () => {
    const env = makeEnv({ "수학/내 필기.jpg": PNG, "수학/메모.txt": "x", "수학/프린트.png": PNG, "수학/영상.mp4": "x", "수학/책.pdf": "x" });
    const seen: string[] = [];
    await run(env, spyQwen(), makeSearch(), { onProgress: (p) => seen.push(`${p.phase} ${p.done}/${p.total} ${p.current ?? ""}`.trim()) });
    expect(seen).toHaveLength(11);
    expect(seen[0]).toBe("reading 0/5 수학/내 필기.jpg");
    expect(seen.slice(0, 5).every((s) => s.startsWith("reading"))).toBe(true);
    expect(seen[5]).toStartWith("indexing");
    expect(seen.slice(6).every((s) => s.startsWith("tagging"))).toBe(true);
  });
});

// ── 폴더 고르기 ──

describe("폴더 둘러보기와 연결된 폴더", () => {
  test("path, parent, 이름순 하위 폴더(숨김 제외), 읽을 수 있는 자료 수를 돌려줌", () => {
    const env = makeEnv({ "나/a.pdf": "x", "가/b.png": PNG, "가/깊은/c.txt": "x", "가/영상.mp4": "x", "다/듣기.mp3": "x", ".숨김/d.txt": "x" });
    const result = browseFolder(env.folder)!;
    expect(result.path).toBe(env.folder);
    expect(result.parent).toBe(dirname(env.folder));
    expect(result.folders).toEqual([
      { name: "가", path: join(env.folder, "가") },
      { name: "나", path: join(env.folder, "나") },
      { name: "다", path: join(env.folder, "다") },
    ]);
    expect(result.readable).toBe(3);
  });

  test("없는 폴더나 파일이면 null", () => {
    const env = makeEnv({ "a.txt": "x" });
    expect(browseFolder(join(env.folder, "없음"))).toBeNull();
    expect(browseFolder(join(env.folder, "a.txt"))).toBeNull();
  });

  test("바꾼 적이 없으면 기본값, setFolder 뒤에는 바꾼 값. settings.json이 없거나 깨지면 고른 적 없음", () => {
    const env = makeEnv();
    const config = { workspaceDir: env.workspace, studentFolder: "/기본/폴더" };
    expect(connectedFolder(config)).toBe("/기본/폴더");
    expect(folderChosen(env.workspace)).toBe(false);
    mkdirSync(env.workspace, { recursive: true });
    writeFileSync(join(env.workspace, "settings.json"), "{ 깨진");
    expect(folderChosen(env.workspace)).toBe(false);
    expect(connectedFolder(config)).toBe("/기본/폴더");
    setFolder(env.workspace, env.folder, (entry) => env.traces.push(entry));
    expect(connectedFolder(config)).toBe(env.folder);
    expect(folderChosen(env.workspace)).toBe(true);
    expect(JSON.parse(readFileSync(join(env.workspace, "settings.json"), "utf8"))).toEqual({ folder: env.folder });
    expect(env.traces.some((t) => t.action === "write" && t.target === "settings.json")).toBe(true);
  });
});
