import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// 처리 기록(spec 8장). 바깥 호출(Qwen, AutoRAG)과 파일 쓰기를 workspace/trace/<한국 날짜>.jsonl에 한 줄씩 남깁니다.
// API 키, 사진 원본, 해설 자료의 내용은 넣지 않습니다. 처리 기록은 화면에서도 보이기 때문입니다.

export type TraceScope = "collect" | "tutor" | "graph";

export interface TraceEntry {
  at: string;
  scope: TraceScope;
  action: string;
  target: string;
  model?: string;
  input?: unknown;
  output?: unknown;
  ms: number;
  ok: boolean;
}

export type TraceInput = Omit<TraceEntry, "at">;
export type Trace = (entry: TraceInput) => void;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 한국 시간 ISO 문자열. 예: 2026-11-25T01:12:03Z → "2026-11-25T10:12:03+09:00"
export function koreaIso(date: Date): string {
  return new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 19) + "+09:00";
}

// 한국 날짜. 예: 2026-11-24T16:00Z → "2026-11-25"
export function koreaDate(date: Date): string {
  return koreaIso(date).slice(0, 10);
}

function traceDir(workspaceDir: string): string {
  return join(workspaceDir, "trace");
}

// 한 줄을 덧붙이는 함수를 돌려줍니다. now를 바꿔 넣어 테스트합니다.
export function createTrace(workspaceDir: string, now: () => Date = () => new Date()): Trace {
  return (entry) => {
    const date = now();
    const line: TraceEntry = { at: koreaIso(date), ...entry };
    mkdirSync(traceDir(workspaceDir), { recursive: true });
    appendFileSync(join(traceDir(workspaceDir), `${koreaDate(date)}.jsonl`), JSON.stringify(line) + "\n", "utf8");
  };
}

// 바깥 호출을 감싸 걸린 시간을 적습니다. 실패하면 ok: false와 오류 문장을 적고 같은 오류를 다시 던집니다.
export async function traced<T>(
  trace: Trace,
  base: Omit<TraceInput, "ms" | "ok" | "output">,
  fn: () => Promise<T>,
  summarize?: (result: T) => unknown,
): Promise<T> {
  const started = performance.now();
  try {
    const result = await fn();
    const entry: TraceInput = { ...base, ms: Math.round(performance.now() - started), ok: true };
    if (summarize) entry.output = summarize(result);
    trace(entry);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    trace({ ...base, output: { error: message }, ms: Math.round(performance.now() - started), ok: false });
    throw error;
  }
}

// 최근 것부터 읽습니다. 깨진 줄은 건너뜁니다.
export function readTrace(workspaceDir: string, scope?: TraceScope, limit = 100): TraceEntry[] {
  const dir = traceDir(workspaceDir);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort()
    .reverse();
  const result: TraceEntry[] = [];
  for (const file of files) {
    const lines = readFileSync(join(dir, file), "utf8").split(/\r?\n/).filter(Boolean).reverse();
    for (const line of lines) {
      let entry: TraceEntry;
      try {
        entry = JSON.parse(line) as TraceEntry;
      } catch {
        continue;
      }
      if (scope && entry.scope !== scope) continue;
      result.push(entry);
      if (result.length >= limit) return result;
    }
  }
  return result;
}
