import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { ANSWER_HIDDEN_NOTICE, hideAnswerParagraphs, isAnswerKey, isAnswerKeyPath } from "../shared/answer-key";
import type { Config } from "../shared/config";
import type { Qwen } from "../shared/qwen";
import { UnsupportedOcrImageError } from "../shared/qwen-errors";
import type { Search } from "../shared/search";
import { createTrace, koreaIso, traced, type Trace, type TraceInput } from "../shared/trace";
import type { Manifest, ManifestFile } from "../shared/types";
import { alignConcepts } from "./concept-names";
import { fileKind, unreadableReason } from "./kind";
import { plainOcrText } from "./ocr-text";

// 모으기(docs/modules/collect.md). 학생 폴더는 읽기만 하고, 만드는 것은 모두 workspace/ 아래에 둡니다.
// 흐름: 파일마다 해시 → 종류별 처리 → 사라진 사본 지우기 → manifest.json → 색인 → 개념 붙이기 → 결과 저장

// ── 학생에게 보일 문장 ──

export const FOLDER_NOT_FOUND = "폴더를 찾지 못했어요";
export const FOLDER_OVERLAPS_WORKSPACE = "앱의 작업 폴더와 겹치는 폴더는 연결할 수 없어요";
export const BROKEN_MANIFEST = "자료 목록 파일이 깨졌어요. 새 자료 확인을 눌러 다시 확인해 주세요.";
export const INDEX_FAILED = "자료를 찾아볼 수 있게 정리하지 못했어요. 잠시 뒤에 다시 확인해 주세요.";

export const REASONS = {
  sourceUnreadable: "원본 파일을 읽지 못했어요. 파일이 이동했거나 열 수 없는 상태인지 확인해 주세요.",
  copyFailed: "문서를 수집함에 복사하지 못했어요. 작업 폴더에 쓸 수 있는지 확인해 주세요.",
  ocrFailed: "사진을 읽다가 실패했어요. 사진이 흐리거나 지원하지 않는 형식일 수 있어요.",
  ocrSaveFailed: "사진에서 읽은 글을 수집함에 저장하지 못했어요. 작업 폴더에 쓸 수 있는지 확인해 주세요.",
  textUnreadable: "수집함에서 이 자료의 글을 읽지 못했어요. 자료 확인을 다시 시도해 주세요.",
} as const;

// 같은 내용으로 태깅이 이만큼 실패하면 내용이 바뀔 때까지 다시 부르지 않습니다(#54). 자료 확인마다 같은 호출이 끝없이 나가는 것을 막습니다.
export const MAX_TAG_ATTEMPTS = 3;

// ── 위치 ──

export function manifestPath(workspaceDir: string): string {
  return join(workspaceDir, "manifest.json");
}

export function libraryDir(workspaceDir: string): string {
  return join(workspaceDir, "library");
}

// 태깅 결과(개념 0개 포함)와 실패 횟수. manifest.json에는 칸이 없어 모으기만 읽는 파일에 따로 둡니다(#9, #54).
function tagRecordPath(workspaceDir: string): string {
  return join(workspaceDir, "collect-tags.json");
}

function settingsPath(workspaceDir: string): string {
  return join(workspaceDir, "settings.json");
}

// ── 진행 상황 ──

// 서버가 이 값에 running을 더해 GET /api/library/progress로 돌려줍니다.
export interface CollectProgress {
  phase: "reading" | "indexing" | "tagging";
  // 지금 다루는 파일(학생 폴더 기준 경로). 색인 중에는 null
  current: string | null;
  done: number;
  total: number;
}

export interface CollectDeps {
  workspaceDir: string;
  qwen: Qwen;
  search: Search;
  // 없으면 workspace/trace/에 씁니다.
  trace?: Trace;
  now?: () => Date;
  onProgress?: (progress: CollectProgress) => void;
  // 사진 사본의 tool에 적을 OCR 모델 이름. 진짜 모드에서는 config.ocrModel, 없으면 qwen.model(가짜면 "fake")
  ocrTool?: string;
}

// ── 작은 도움 함수 ──

export function fileId(path: string): string {
  return `f_${createHash("sha256").update(path).digest("hex").slice(0, 6)}`;
}

function hashOf(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// traced의 동기판. 파일 쓰기와 지우기를 처리 기록에 남깁니다.
function tracedSync<T>(
  trace: Trace,
  base: Omit<TraceInput, "ms" | "ok" | "output">,
  fn: () => T,
  summarize?: (result: T) => unknown,
): T {
  const started = performance.now();
  try {
    const result = fn();
    const entry: TraceInput = { ...base, ms: Math.round(performance.now() - started), ok: true };
    if (summarize) entry.output = summarize(result);
    trace(entry);
    return result;
  } catch (error) {
    trace({ ...base, output: { error: errorText(error) }, ms: Math.round(performance.now() - started), ok: false });
    throw error;
  }
}

function comparable(path: string): string {
  const full = resolve(path);
  return process.platform === "win32" ? full.toLowerCase() : full;
}

function isInside(child: string, parent: string): boolean {
  const rel = relative(comparable(parent), comparable(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

// 작업 폴더를 품거나 그 안에 있는 폴더는 학생 폴더로 쓰지 않습니다. 앱이 만든 사본을 다시 읽거나 학생 폴더에 쓰게 되기 때문입니다.
export function overlapsWorkspace(folder: string, workspaceDir: string): boolean {
  return isInside(folder, workspaceDir) || isInside(workspaceDir, folder);
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isHidden(name: string): boolean {
  return name.startsWith(".");
}

// 학생 폴더의 파일을 경로 순서로. 숨김 파일과 바로 가기(링크)는 건너뜁니다.
function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (isHidden(entry.name) || entry.isSymbolicLink()) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), rel);
      else if (entry.isFile()) out.push(rel);
    }
  };
  walk(root, "");
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function writeAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, content, "utf8");
  renameSync(temp, path);
}

// ── manifest.json ──

function isManifest(data: unknown): data is Manifest {
  if (!data || typeof data !== "object") return false;
  const value = data as Partial<Manifest>;
  return (
    typeof value.folder === "string" &&
    Array.isArray(value.files) &&
    value.files.every((f) => f && typeof f === "object" && typeof f.path === "string" && typeof f.id === "string")
  );
}

// 없으면 null. 깨졌으면 학생에게 보일 문장으로 오류를 냅니다(pitfalls 4장 #18 #59).
export function readManifest(workspaceDir: string): Manifest | null {
  const file = manifestPath(workspaceDir);
  if (!existsSync(file)) return null;
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(BROKEN_MANIFEST);
  }
  if (!isManifest(data)) throw new Error(BROKEN_MANIFEST);
  return data;
}

function writeManifest(workspaceDir: string, manifest: Manifest, trace: Trace): void {
  tracedSync(
    trace,
    { scope: "collect", action: "write", target: "manifest.json" },
    () => writeAtomic(manifestPath(workspaceDir), JSON.stringify(manifest, null, 2) + "\n"),
    () => ({ files: manifest.files.length }),
  );
}

// ── 태깅 기록 ──

interface TagRecord {
  hash: string;
  tool: string | null;
  ok: boolean;
  failures: number;
  concepts: string[];
}

type TagRecords = Record<string, TagRecord>;

// 깨졌으면 빈 기록으로 봅니다. 최악이어도 태깅을 한 번 더 부를 뿐입니다.
function readTagRecords(workspaceDir: string): TagRecords {
  try {
    const data = JSON.parse(readFileSync(tagRecordPath(workspaceDir), "utf8")) as unknown;
    return data && typeof data === "object" && !Array.isArray(data) ? (data as TagRecords) : {};
  } catch {
    return {};
  }
}

function writeTagRecords(workspaceDir: string, records: TagRecords, trace: Trace): void {
  try {
    tracedSync(trace, { scope: "collect", action: "write", target: "collect-tags.json" }, () =>
      writeAtomic(tagRecordPath(workspaceDir), JSON.stringify(records, null, 2) + "\n"),
    );
  } catch {
    // 기록을 못 남겨도 자료 목록은 이미 저장했습니다. 다음 확인 때 태깅을 다시 부를 뿐입니다.
  }
}

// ── 사본 ──

// library/ 밖의 경로는 지우지 않습니다. 원본 보호를 위해 지우는 곳을 사본으로만 제한합니다.
function removeCopy(workspaceDir: string, libraryPath: string, trace: Trace): void {
  const full = join(workspaceDir, libraryPath);
  if (!isInside(full, libraryDir(workspaceDir)) || comparable(full) === comparable(libraryDir(workspaceDir))) return;
  if (!existsSync(full)) return;
  try {
    tracedSync(trace, { scope: "collect", action: "remove", target: libraryPath }, () => rmSync(full));
  } catch {
    // 지우지 못한 사본은 다음 확인 때 다시 지웁니다.
  }
}

function stripFrontMatter(text: string): string {
  const match = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
  return match ? text.slice(match[0].length) : text;
}

function isPlainTextPath(path: string): boolean {
  return /\.(md|txt)$/i.test(path);
}

// 자료 하나에서 앱이 읽은 글. 사진은 머리말을 뺀 본문, 문서는 색인이 뽑아 둔 글입니다.
// 색인에 글이 없는 .md·.txt는 사본을 그대로 읽습니다. 준비되지 않은 자료나 읽지 못하면 null
export async function readMaterialText(
  workspaceDir: string,
  search: Search,
  file: ManifestFile,
  trace?: Trace,
): Promise<string | null> {
  if (file.status !== "ready" || !file.libraryPath) return null;
  const full = join(workspaceDir, file.libraryPath);
  if (file.kind === "image") {
    try {
      return stripFrontMatter(readFileSync(full, "utf8"));
    } catch {
      return null;
    }
  }
  const path = file.libraryPath.replace(/^library\//, "");
  let text: string | null = null;
  try {
    const read = () => search.readText(path);
    text = trace
      ? await traced(trace, { scope: "collect", action: "read-text", target: path }, read, (r) => ({ chars: r === null ? null : [...r].length }))
      : await read();
  } catch {
    text = null;
  }
  if (text === null && isPlainTextPath(path)) {
    try {
      text = readFileSync(full, "utf8");
    } catch {
      text = null;
    }
  }
  return text;
}

// 태깅에 보낼 글. 기록 기준("records")으로 해설로 보이는 문단을 뺍니다(spec 5.4, #51 #101).
function textForTagging(path: string, text: string): string {
  if (!isAnswerKey(path, text, "records")) return text;
  return hideAnswerParagraphs(text, "records")
    .split("\n\n")
    .filter((paragraph) => paragraph !== ANSWER_HIDDEN_NOTICE)
    .join("\n\n");
}

// ── 파일 하나 읽기 ──

interface ReadContext {
  root: string;
  workspaceDir: string;
  qwen: Qwen;
  ocrTool: string;
  trace: Trace;
  now: () => Date;
}

function failed(base: Pick<ManifestFile, "id" | "path" | "kind">, hash: string, reason: string): ManifestFile {
  return { ...base, status: "failed", reason, hash, libraryPath: null, tool: null, processedAt: null, concepts: [] };
}

function readSource(ctx: ReadContext, path: string): Uint8Array | null {
  try {
    return readFileSync(join(ctx.root, path));
  } catch {
    return null;
  }
}

// 사본이 준비돼 있고 내용과 도구가 같으면 다시 읽지 않습니다. 사진 한 장마다 API 호출이 일어나기 때문입니다.
function reusable(ctx: ReadContext, prev: ManifestFile | undefined, hash: string, libraryPath: string, tool: string): boolean {
  return (
    prev !== undefined &&
    prev.hash === hash &&
    prev.status === "ready" &&
    prev.tool === tool &&
    prev.libraryPath === libraryPath &&
    existsSync(join(ctx.workspaceDir, libraryPath))
  );
}

async function readOne(ctx: ReadContext, path: string, prev: ManifestFile | undefined): Promise<ManifestFile> {
  const base = { id: fileId(path), path, kind: fileKind(path) };
  const bytes = readSource(ctx, path);
  if (!bytes) {
    // 해시를 못 구하면 이전 해시를 쓰고, 처음 보는 파일이면 빈 문자열입니다.
    if (prev?.libraryPath) removeCopy(ctx.workspaceDir, prev.libraryPath, ctx.trace);
    return failed(base, prev?.hash ?? "", REASONS.sourceUnreadable);
  }
  const hash = hashOf(bytes);

  const skipReason = unreadableReason(path);
  if (skipReason) {
    return { ...base, status: "skipped", reason: skipReason, hash, libraryPath: null, tool: null, processedAt: null, concepts: [] };
  }

  if (base.kind === "document") {
    const libraryPath = `library/${path}`;
    if (reusable(ctx, prev, hash, libraryPath, "copy")) return { ...prev!, ...base, concepts: [] };
    try {
      tracedSync(
        ctx.trace,
        { scope: "collect", action: "copy", target: path },
        () => {
          const target = join(ctx.workspaceDir, libraryPath);
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, bytes);
        },
        () => ({ bytes: bytes.length }),
      );
    } catch {
      if (prev?.libraryPath) removeCopy(ctx.workspaceDir, prev.libraryPath, ctx.trace);
      return failed(base, hash, REASONS.copyFailed);
    }
    return { ...base, status: "ready", reason: null, hash, libraryPath, tool: "copy", processedAt: koreaIso(ctx.now()), concepts: [] };
  }

  // 사진
  const libraryPath = `library/${path}.md`;
  if (reusable(ctx, prev, hash, libraryPath, ctx.ocrTool)) return { ...prev!, ...base, concepts: [] };
  // 손글씨로 판별해 건너뛴 사진은 판별 모델이 같으면 다시 부르지 않습니다.
  if (prev && prev.hash === hash && prev.status === "skipped" && prev.tool === ctx.qwen.model) return { ...prev, ...base, concepts: [] };

  type OcrResult = { text: string } | { skipped: string };
  let result: OcrResult;
  try {
    result = await traced<OcrResult>(
      ctx.trace,
      { scope: "collect", action: "ocr", target: path, model: ctx.ocrTool, input: { imageBytes: bytes.length } },
      async () => {
        try {
          return { text: await ctx.qwen.ocr({ path, bytes }) };
        } catch (error) {
          if (error instanceof UnsupportedOcrImageError) return { skipped: error.message };
          throw error;
        }
      },
      // 처리 기록은 화면에서도 보입니다. 해설로 보이는 글이면(기록 기준) 글자 수만 남깁니다(#51).
      (r) => {
        if ("skipped" in r) return { skipped: r.skipped };
        const chars = [...r.text].length;
        return isAnswerKey(path, r.text, "records") ? { chars } : { chars, text: r.text.slice(0, 200) };
      },
    );
  } catch {
    if (prev?.libraryPath) removeCopy(ctx.workspaceDir, prev.libraryPath, ctx.trace);
    return failed(base, hash, REASONS.ocrFailed);
  }

  if ("skipped" in result) {
    if (prev?.libraryPath) removeCopy(ctx.workspaceDir, prev.libraryPath, ctx.trace);
    return {
      ...base,
      status: "skipped",
      reason: result.skipped,
      hash,
      libraryPath: null,
      tool: ctx.qwen.model,
      processedAt: koreaIso(ctx.now()),
      concepts: [],
    };
  }

  const processedAt = koreaIso(ctx.now());
  // 저장하는 글만 LaTeX 틀을 벗깁니다(#99). 처리 기록에는 받은 그대로 남겼습니다.
  const body = plainOcrText(result.text).trim();
  const content = `---\nsource: ${path}\nkind: image\ntool: ${ctx.ocrTool}\nprocessedAt: ${processedAt}\n---\n${body}\n`;
  try {
    tracedSync(
      ctx.trace,
      { scope: "collect", action: "write", target: libraryPath },
      () => writeAtomic(join(ctx.workspaceDir, libraryPath), content),
      () => ({ chars: [...content].length }),
    );
  } catch {
    if (prev?.libraryPath) removeCopy(ctx.workspaceDir, prev.libraryPath, ctx.trace);
    return failed(base, hash, REASONS.ocrSaveFailed);
  }
  return { ...base, status: "ready", reason: null, hash, libraryPath, tool: ctx.ocrTool, processedAt, concepts: [] };
}

// ── 폴더 전체 ──

function samePath(a: string, b: string): boolean {
  return comparable(a) === comparable(b);
}

function addKnown(known: string[], names: string[]): void {
  const keys = new Set(known.map((n) => n.replace(/\s+/g, "")));
  for (const name of names) {
    const key = name.replace(/\s+/g, "");
    if (!keys.has(key)) {
      keys.add(key);
      known.push(name);
    }
  }
}

// 학생 폴더를 읽어 workspace/library/와 workspace/manifest.json을 만들고 색인을 요청합니다.
// 자료 하나의 실패는 그 자료에만 failed와 이유를 남기고 나머지는 끝까지 처리합니다(#8).
// 폴더가 없거나 작업 폴더와 겹치면 오류를 내고 manifest.json을 쓰지 않습니다.
export async function collectFolder(folder: string, deps: CollectDeps): Promise<Manifest> {
  const { workspaceDir, qwen, search } = deps;
  const now = deps.now ?? (() => new Date());
  const trace = deps.trace ?? createTrace(workspaceDir, now);
  const progress = deps.onProgress ?? (() => {});
  const root = resolve(folder);

  if (!isDirectory(root)) throw new Error(FOLDER_NOT_FOUND);
  if (overlapsWorkspace(root, workspaceDir)) throw new Error(FOLDER_OVERLAPS_WORKSPACE);

  let previous: Manifest | null = null;
  try {
    previous = readManifest(workspaceDir);
  } catch {
    // 깨진 목록은 버리고 처음부터 다시 읽습니다.
    previous = null;
  }
  // 폴더를 바꿨으면 이전 자료는 다시 쓰지 않습니다. 이전 사본은 아래에서 지웁니다.
  const prevByPath = new Map<string, ManifestFile>();
  if (previous && samePath(previous.folder, root)) for (const f of previous.files) prevByPath.set(f.path, f);

  const ctx: ReadContext = { root, workspaceDir, qwen, ocrTool: deps.ocrTool ?? qwen.model, trace, now };
  const paths = listFiles(root);
  const total = paths.length;
  const files: ManifestFile[] = [];
  for (const [i, path] of paths.entries()) {
    progress({ phase: "reading", current: path, done: i, total });
    files.push(await readOne(ctx, path, prevByPath.get(path)));
  }

  // 사라진 자료(또는 이전 폴더)의 사본을 library에서 지웁니다.
  const expected = new Set(files.map((f) => f.libraryPath).filter((p): p is string => p !== null));
  for (const old of previous?.files ?? []) {
    if (typeof old.libraryPath === "string" && !expected.has(old.libraryPath)) removeCopy(workspaceDir, old.libraryPath, trace);
  }

  // 태깅할 자료를 고르고, 다시 태깅하지 않는 자료는 이전 개념을 그대로 둡니다.
  const records = readTagRecords(workspaceDir);
  const toTag = new Set<string>();
  for (const file of files) {
    if (file.status !== "ready" || isAnswerKeyPath(file.path)) continue;
    const record = records[file.path];
    const same = record !== undefined && record.hash === file.hash && record.tool === file.tool;
    if (same && record.ok) file.concepts = [...record.concepts];
    else if (same && record.failures >= MAX_TAG_ATTEMPTS) file.concepts = [];
    else toTag.add(file.path);
  }

  const manifest: Manifest = { folder: root, updatedAt: koreaIso(now()), files };
  writeManifest(workspaceDir, manifest, trace);

  progress({ phase: "indexing", current: null, done: total, total });
  try {
    await traced(trace, { scope: "collect", action: "index", target: "library" }, () => search.refresh());
  } catch (error) {
    throw new Error(INDEX_FAILED, { cause: error });
  }

  // 개념은 색인 뒤에 붙입니다. PDF의 글자는 색인이 끝나야 읽을 수 있기 때문입니다.
  // 다른 자료에 이미 붙인 이름을 함께 보내 같은 개념이면 그 이름을 쓰게 합니다(#100).
  const known: string[] = [];
  for (const file of files) if (!toTag.has(file.path)) addKnown(known, file.concepts);

  let removedAfterIndex = false;
  for (const [i, file] of files.entries()) {
    progress({ phase: "tagging", current: file.path, done: i, total });
    if (!toTag.has(file.path)) continue;

    const text = await readMaterialText(workspaceDir, search, file, trace);
    if (text === null) {
      // 색인에서 글을 읽지 못한 자료는 검색에서도 빼야 하므로 사본을 지우고 색인을 한 번 더 갱신합니다.
      if (file.libraryPath) removeCopy(workspaceDir, file.libraryPath, trace);
      Object.assign(file, { status: "failed", reason: REASONS.textUnreadable, libraryPath: null, concepts: [] });
      delete records[file.path];
      removedAfterIndex = true;
      continue;
    }

    const body = textForTagging(file.path, text);
    if (body.trim() === "") {
      file.concepts = [];
      records[file.path] = { hash: file.hash, tool: file.tool, ok: true, failures: 0, concepts: [] };
      continue;
    }

    const previousRecord = records[file.path];
    const sameContent = previousRecord !== undefined && previousRecord.hash === file.hash && previousRecord.tool === file.tool;
    try {
      const names = await traced(
        trace,
        { scope: "collect", action: "tag-concepts", target: file.path, model: qwen.model, input: { chars: [...body].length, known: known.length } },
        () => qwen.tagConcepts(body, [...known]),
        (r) => ({ concepts: r }),
      );
      file.concepts = alignConcepts(names, known);
      addKnown(known, file.concepts);
      // 개념이 0개여도 성공으로 적어, 바뀌지 않은 자료는 다시 부르지 않습니다(#9).
      records[file.path] = { hash: file.hash, tool: file.tool, ok: true, failures: 0, concepts: file.concepts };
    } catch {
      file.concepts = [];
      const failures = (sameContent && !previousRecord.ok ? previousRecord.failures : 0) + 1;
      records[file.path] = { hash: file.hash, tool: file.tool, ok: false, failures, concepts: [] };
    }
  }

  writeManifest(workspaceDir, manifest, trace);
  writeTagRecords(workspaceDir, records, trace);
  if (removedAfterIndex) {
    try {
      await traced(trace, { scope: "collect", action: "index", target: "library" }, () => search.refresh());
    } catch {
      // 목록은 이미 맞게 저장했습니다. 지운 사본은 다음 색인에서 빠집니다.
    }
  }
  return manifest;
}

// ── 폴더 고르기 ──

export interface FolderBrowse {
  path: string;
  parent: string | null;
  folders: { name: string; path: string }[];
  // 하위 폴더까지 포함한 문서와 사진의 수. 영상과 음성은 세지 않습니다.
  readable: number;
}

// 큰 폴더(예: 사용자 폴더 전체)를 고르는 창에서 멈추지 않도록 세는 항목 수를 제한합니다.
const MAX_BROWSE_ENTRIES = 5000;

function countReadable(dir: string): number {
  let count = 0;
  let visited = 0;
  const stack = [dir];
  while (stack.length > 0 && visited < MAX_BROWSE_ENTRIES) {
    const current = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      visited += 1;
      if (isHidden(entry.name) || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(join(current, entry.name));
      else if (entry.isFile()) {
        const kind = fileKind(entry.name);
        if (kind === "document" || kind === "image") count += 1;
      }
    }
  }
  return count;
}

// 폴더 고르기 창이 쓰는 하위 폴더 목록. 읽기만 합니다. 없는 폴더나 파일이면 null
export function browseFolder(path: string): FolderBrowse | null {
  const full = resolve(path);
  if (!isDirectory(full)) return null;
  let entries;
  try {
    entries = readdirSync(full, { withFileTypes: true });
  } catch {
    return null;
  }
  const folders = entries
    .filter((e) => e.isDirectory() && !isHidden(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "ko"))
    .map((name) => ({ name, path: join(full, name) }));
  const parent = dirname(full);
  return { path: full, parent: parent === full ? null : parent, folders, readable: countReadable(full) };
}

function readSettings(workspaceDir: string): { folder?: unknown } | null {
  try {
    const data = JSON.parse(readFileSync(settingsPath(workspaceDir), "utf8")) as unknown;
    return data && typeof data === "object" ? (data as { folder?: unknown }) : null;
  } catch {
    return null;
  }
}

// 학생이 폴더를 직접 고른 적이 있는지. .env의 기본 폴더는 세지 않습니다.
export function folderChosen(workspaceDir: string): boolean {
  const folder = readSettings(workspaceDir)?.folder;
  return typeof folder === "string" && folder.length > 0;
}

// 연결된 폴더: 고른 폴더가 있으면 그것, 없으면 STUDENT_FOLDER
export function connectedFolder(config: Pick<Config, "workspaceDir" | "studentFolder">): string {
  const folder = readSettings(config.workspaceDir)?.folder;
  return typeof folder === "string" && folder.length > 0 ? folder : config.studentFolder;
}

// 고른 폴더를 workspace/settings.json에 적습니다. 폴더가 맞는지(있는지, 작업 폴더와 겹치지 않는지)는 부르는 쪽이 먼저 확인합니다.
export function setFolder(workspaceDir: string, folder: string, trace: Trace = createTrace(workspaceDir)): void {
  const settings = { ...(readSettings(workspaceDir) ?? {}), folder: resolve(folder) };
  tracedSync(trace, { scope: "collect", action: "write", target: "settings.json" }, () =>
    writeAtomic(settingsPath(workspaceDir), JSON.stringify(settings, null, 2) + "\n"),
  );
}
