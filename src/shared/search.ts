import type { SearchHit } from "./types";

// 검색 인터페이스(contracts 8절). 뒤에는 AutoRAG Lite(search-autorag.ts)가 있고, 테스트는 search-fake.ts를 씁니다.
// 모으기와 튜터는 AutoRAG를 직접 부르지 않고 이 인터페이스만 압니다.

export type { SearchHit, TutorHit } from "./types";

export interface Search {
  // 색인 갱신. 설정이 없으면 lite init 뒤 lite refresh
  refresh(): Promise<void>;
  search(query: string, topK?: number): Promise<SearchHit[]>;
  // 색인이 뽑아 둔 글자. path는 library/ 기준 상대 경로. 없으면 null
  readText(path: string): Promise<string | null>;
  close(): Promise<void>;
}

export const DEFAULT_TOP_K = 3;

// AutoRAG autorag.search 결과 하나의 모양(docs/autorag.md). 쓰는 칸만 적습니다. metadata.section은 고르지 않아 쓰지 않습니다.
export interface AutoRagMetadata {
  virtualPath?: string;
  pageStart?: number;
  pageEnd?: number;
  lineNumber?: number;
  lineEnd?: number;
  [key: string]: unknown;
}

export interface AutoRagResult {
  number?: number;
  source?: string;
  content?: string;
  metadata?: AutoRagMetadata;
  [key: string]: unknown;
}

function range(start: number, end: number | undefined, unit: string): string {
  return end !== undefined && end !== start ? `${start}~${end}${unit}` : `${start}${unit}`;
}

// PDF의 pageStart는 종이에 인쇄된 쪽이 아니라 몇 번째 장인지입니다(spec 3.2). 위치 표기는 우리 코드가 만듭니다.
export function whereOf(metadata: AutoRagMetadata | undefined): string {
  if (!metadata) return "";
  if (typeof metadata.pageStart === "number") return range(metadata.pageStart, metadata.pageEnd, "쪽");
  if (typeof metadata.lineNumber === "number") return range(metadata.lineNumber, metadata.lineEnd, "줄");
  return "";
}

// "/library/수학/a.pdf" → "수학/a.pdf". manifest.json의 libraryPath에서 "library/"를 뗀 것과 같습니다.
export function pathOf(virtualPath: string): string {
  return virtualPath.startsWith("/library/") ? virtualPath.slice("/library/".length) : virtualPath;
}

// content 첫 줄의 "files/… > 제목" 표시는 색인 내부 경로라 뗍니다.
function cleanContent(content: string): string {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.startsWith("files/")) lines.shift();
  return lines.join("\n");
}

export function toHit(result: AutoRagResult, fallbackNumber = 0): SearchHit {
  const virtualPath = result.metadata?.virtualPath ?? result.source ?? "";
  return {
    number: typeof result.number === "number" ? result.number : fallbackNumber,
    path: pathOf(virtualPath),
    where: whereOf(result.metadata),
    content: cleanContent(result.content ?? ""),
  };
}
