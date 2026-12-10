// 시작 단계에서 튜터가 하는 말과 학생 쪽 단추. 모두 docs/ui-copy.md의 고정 문장이고 Qwen을 부르지 않습니다.
import type { Choice } from "./start-flow";

export const WELCOME = [
  "안녕하세요. 저는 답을 바로 알려 주지 않는 튜터예요.",
  "대신 내가 스스로 답에 닿도록 한 단계씩 물어볼게요. 학교와 학원에서 받은 내 자료를 근거로요.",
] as const;

export const BEGIN = "좋아요, 시작할게요";

export const ASK_SOURCE = "먼저 공부할 자료가 어디 있는지 알려 줄래요? 정리되어 있지 않아도 괜찮아요.";

export type SourceIcon =
  | "folder"
  | "google-drive"
  | "onedrive"
  | "icloud"
  | "kakaotalk"
  | "gmail"
  | "notion"
  | "obsidian"
  | "discord";

// 시연용 예시 연결: 누르면 이 화면 안에서만 연결된 것처럼 보이고, 서버에는 아무것도 보내지 않습니다.
// 튜터가 찾아보는 자료는 내 컴퓨터 폴더뿐입니다(docs/spec.md 10장).
export interface DemoConnection {
  // 연결한 곳 (예: "나와의 채팅")
  where: string;
  // 찾은 자료 수를 나타내는 말
  found: string;
  items: string[];
}

export interface Source {
  name: string;
  description: string;
  // 실제로 자료를 읽는 것은 내 컴퓨터 폴더 하나입니다.
  available: boolean;
  icon: SourceIcon;
  // AutoRAG가 이 출처를 잇는 방법(docs/autorag.md "연결할 수 있는 출처")
  via?: string;
  demo?: DemoConnection;
}

// 출처는 AutoRAG(@autorag/librarian 2.14)가 실제로 지원하는 것만 둡니다.
export const SOURCES: Source[] = [
  { name: "내 컴퓨터 폴더", description: "학교·학원 자료를 모아 둔 폴더 하나", available: true, icon: "folder" },
  {
    name: "Google 드라이브",
    description: "동기화된 드라이브 폴더",
    available: false,
    icon: "google-drive",
    via: "동기화 폴더",
    demo: { where: "내 드라이브/수학", found: "파일 3개", items: ["수학Ⅱ 단원평가 대비.pdf", "미분 개념 정리.docx", "3월 모의고사 해설.pdf"] },
  },
  {
    name: "OneDrive",
    description: "학교 계정 OneDrive",
    available: false,
    icon: "onedrive",
    via: "동기화 폴더",
    demo: { where: "문서/학원 자료", found: "파일 2개", items: ["미분 심화 문제.hwp", "주간 테스트 2회.pdf"] },
  },
  {
    name: "iCloud Drive",
    description: "아이패드 필기 내보내기",
    available: false,
    icon: "icloud",
    via: "동기화 폴더",
    demo: { where: "필기 내보내기", found: "필기 2개", items: ["미분법 필기 11월.pdf", "함수의 극한 정리.pdf"] },
  },
  {
    name: "카카오톡",
    description: "나에게 보낸 사진과 파일",
    available: false,
    icon: "kakaotalk",
    via: "대화 기록",
    demo: { where: "나와의 채팅", found: "사진 2장, 파일 1개", items: ["칠판 사진 11월 18일.jpg", "프린트 3번 문제.jpg", "학원 숙제 안내.pdf"] },
  },
  {
    name: "Gmail",
    description: "선생님이 보낸 메일과 첨부",
    available: false,
    icon: "gmail",
    via: "메일",
    demo: { where: "받은편지함", found: "메일 2통, 첨부 2개", items: ["[수학] 주간 테스트 범위.pdf", "보충 수업 자료.pdf"] },
  },
  {
    name: "Notion",
    description: "정리해 둔 노트",
    available: false,
    icon: "notion",
    via: "페이지",
    demo: { where: "수학 오답노트", found: "페이지 4개", items: ["곱의 미분법 오답", "극한 계산 실수 모음", "도함수 정의 정리", "11월 시험 회고"] },
  },
  {
    name: "Obsidian",
    description: "내 노트 볼트",
    available: false,
    icon: "obsidian",
    via: "노트 볼트",
    demo: { where: "공부 볼트", found: "노트 3개", items: ["미분계수.md", "평균변화율과 순간변화율.md", "공식 모음.md"] },
  },
  {
    name: "Discord",
    description: "스터디 서버의 공유 자료",
    available: false,
    icon: "discord",
    via: "대화 기록",
    demo: { where: "수학 스터디 · #자료방", found: "파일 2개", items: ["친구가 올린 요약본.pdf", "기출 모음 링크 정리.txt"] },
  },
];

export const DEMO_BADGE = "예시 연결";
export const DEMO_CONNECTING = "연결 중";
export const DEMO_CONNECTED = "연결됨";
export const DEMO_PANEL_TITLE = "연결한 곳에서 찾은 자료";
export const DEMO_PANEL_NOTE = "시연용 예시예요. 튜터는 내 컴퓨터 폴더의 자료로만 공부해요.";

export function connectLine(folder: string): string {
  return `"${folder}" 폴더를 연결할게요`;
}

export const READING_START = "좋아요. 지금부터 읽을게요. 폴더의 파일은 읽기만 하고 고치지 않아요.";

export const NOTHING_TO_READ =
  "이 폴더에서는 읽을 수 있는 자료를 찾지 못했어요. 다른 폴더를 골라도 되고, 이대로 계속해도 돼요.";

export function doneLine(folder: string, ready: number): string {
  return `"${folder}" 폴더를 다 읽었어요. 준비된 자료 ${ready}개.`;
}

export const CHOICE_LABELS: Record<Choice, string> = {
  howToStudy: "읽는 동안 어떻게 공부하는지 알려 주세요",
  retry: "같은 폴더 다시 읽기",
  pickAnother: "다른 폴더 고르기",
};

export const FIVE_ACTIVITIES = "학습은 다섯 활동을 차례로 밟아요. 건너뛸 수 없어요.";

export const PROMISE_INTRO = "그리고 저는 이 약속을 지켜요.";

export interface TutorPromise {
  title: string;
  body: string;
  tone: "blue" | "orange" | "teal";
}

export const PROMISES: TutorPromise[] = [
  {
    title: "답 대신 질문으로 도와요",
    body: "최종 답과 전체 풀이는 말하지 않아요. 졸라도 다음 한 단계만 물어봐요.",
    tone: "blue",
  },
  {
    title: "자료에 없는 말은 표시해요",
    body: "내 자료에서 근거를 찾지 못한 응답에는 \"자료 근거 없음\"이 붙어요.",
    tone: "orange",
  },
  {
    title: "해설은 튜터만 봐요",
    body: "해설 자료는 튜터가 맞는지 견줄 때만 쓰고, 화면에는 띄우지 않아요.",
    tone: "teal",
  },
  { title: "마친 학습은 그래프로 쌓여요", body: "내가 쓴 설명이 그대로 개념 노드로 남아요.", tone: "teal" },
];

export const UNDERSTOOD = "알겠어요";

export const WANT_ANSWER = "답을 꼭 알고 싶을 때는요?";

export const WANT_ANSWER_REPLY =
  "답을 바로 보면 그 순간은 풀리지만, 비슷한 문제를 다시 만나면 또 막혀요. 대신 막힌 곳 바로 다음 한 단계를 같이 찾을게요. 그래도 막히면 자료의 해당 부분을 짚어 줄게요.";

// 다 읽었으면 읽은 수를, 아직 읽는 중이면 계속 읽고 있다고 말합니다. 실패했으면 앞 문장 없이 묻기만 합니다.
export function readLead(ready: number | null, reading: boolean): string | null {
  if (ready !== null) return `자료 ${ready}개를 읽었어요.`;
  return reading ? "자료는 계속 읽고 있어요." : null;
}

export const ASK_TOPIC = "그럼 오늘은 무엇을 공부할까요?";

export const TOPIC_PLACEHOLDER = "공부할 내용 (예: 곱으로 된 함수의 미분이 헷갈려요)";

export const START_LEARNING = "학습 시작";

export const CONCEPTS_HINT = "내 자료에서 찾은 개념 · 누르면 칸에 들어가요";

export const CONCEPTS_LATER = "자료를 다 읽으면 여기에 배울 수 있는 개념이 나와요";
