// 세 모듈이 workspace/의 파일로 이어지는 약속입니다(docs/contracts.md 2~4절, 8절).
// 바꾸면 세 모듈을 함께 고쳐야 하므로, 바꿀 때는 그것만 담은 커밋을 먼저 남깁니다.

// ── workspace/manifest.json (spec 4.3) ──

export type FileKind = "document" | "image" | "audio" | "unsupported";
export type FileStatus = "ready" | "processing" | "skipped" | "failed";

export interface ManifestFile {
  id: string;
  path: string;
  kind: FileKind;
  status: FileStatus;
  reason: string | null;
  hash: string;
  libraryPath: string | null;
  tool: string | null;
  processedAt: string | null;
  concepts: string[];
}

export interface Manifest {
  folder: string;
  updatedAt: string;
  files: ManifestFile[];
}

// ── workspace/sessions/<id>.json (spec 5.5) ──

export interface Evidence {
  fileId: string;
  path: string;
  where: string;
}

export interface BoardItem {
  number: number;
  path: string;
  where: string;
  content: string;
}

// 학생이 쓴 글은 다듬지 않고 그대로 들어갑니다.
export interface SessionRecord {
  concept: string | null;
  priorLevel: string | null;
  firstThought: string | null;
  misconception: string | null;
  evidence: Evidence[];
  revisedThought: string | null;
  explanation: string | null;
  explainedAlone: boolean | null;
  summary: string | null;
  openQuestion: string | null;
}

// 튜터가 capture로 채울 수 있는 칸. evidence와 explainedAlone은 코드만 채웁니다.
export type RecordField = Exclude<keyof SessionRecord, "evidence" | "explainedAlone">;

export const RECORD_FIELDS: readonly RecordField[] = [
  "concept",
  "priorLevel",
  "firstThought",
  "misconception",
  "revisedThought",
  "explanation",
  "summary",
  "openQuestion",
];

export function emptyRecord(): SessionRecord {
  return {
    concept: null,
    priorLevel: null,
    firstThought: null,
    misconception: null,
    evidence: [],
    revisedThought: null,
    explanation: null,
    explainedAlone: null,
    summary: null,
    openQuestion: null,
  };
}

export interface TutorTurn {
  n: number;
  step: number;
  role: "tutor";
  say: string;
  question: string;
  grounded: boolean;
  evidenceIds: number[];
  retries: number;
}

export interface StudentTurn {
  n: number;
  step: number;
  role: "student";
  text: string;
}

export type Turn = TutorTurn | StudentTurn;

export interface Session {
  id: string;
  topic: string;
  startedAt: string;
  finishedAt: string | null;
  // 1~5는 진행 중인 활동, 6은 완료. 1씩만 늘고 줄지 않습니다.
  step: number;
  record: SessionRecord;
  board: BoardItem[];
  turns: Turn[];
}

// ── 튜터 응답 (spec 5.3) ──

export interface TutorCapture {
  field: RecordField;
  value: string | null;
}

export interface TutorReply {
  say: string;
  question: string;
  grounded: boolean;
  evidenceIds: number[];
  stepDone: boolean;
  capture: TutorCapture;
}

// ── 검색 결과 (contracts 8절) ──
// Qwen 인터페이스의 입력에 쓰이므로 T1에서 여기에 둡니다. 검색 구현(search.ts)은 T2에서 이 형식을 씁니다.

export interface SearchHit {
  number: number;
  // library/ 기준 상대 경로
  path: string;
  // PDF는 "7쪽"(장 번호), 그 밖은 "1~16줄"
  where: string;
  content: string;
}

// tutorOnly가 true면 해설 자료입니다. 튜터에게만 넣고 화면에는 띄우지 않습니다.
export interface TutorHit extends SearchHit {
  tutorOnly: boolean;
}
