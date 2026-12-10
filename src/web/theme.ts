// 디자인 값(docs/modules/web.md "디자인 값"). styles.css 맨 위의 변수와 같아야 합니다. 색을 새로 만들지 않습니다.
// 청록은 자료와 근거, 파랑은 튜터와 현재 위치와 눌러서 할 일, 주황은 주의. 빨강은 쓰지 않습니다.
export const color = {
  page: "#FFFFFF",
  card: "#FFFFFF",
  sidebar: "#F7F7F5",
  active: "#EBEAE7",
  soft: "#F6F5F4",
  hover: "#EFEEEC",
  board: "#E9E7E2",
  ink: "#000000",
  ink2: "#31302E",
  sub: "#615D59",
  faint: "#A39E98",
  line: "#E6E6E6",
  blue: "#0075DE",
  blueDark: "#005BAB",
  blueLine: "#E8F3FC",
  teal: "#2A9D99",
  tealSoft: "#E6F5F4",
  tealLine: "#9FD5D2",
  tealInk: "#1F7A77",
  orangeSoft: "#FDF0E6",
  orangeInk: "#B24800",
  orangeLine: "#DD5B00",
} as const;

export const radius = { control: 8, card: 12, bubble: 16, pill: 999 } as const;

export const layout = { sidebar: 248, sidebarCollapsed: 64, minTarget: 44 } as const;

export const STEP_NAMES = ["목표 잡기", "먼저 해 보기", "자료 읽기", "설명해 보기", "돌아보기"] as const;

// 다섯 활동 설명(docs/ui-copy.md)
export const STEP_DESCRIPTIONS = [
  "무엇을 공부할지, 어디까지 아는지 말합니다.",
  "자료를 보기 전에 아는 만큼 풀어 봅니다.",
  "내 자료의 해당 부분을 함께 읽습니다.",
  "튜터에게 내 말로 설명합니다.",
  "알게 된 것과 남은 의문을 적습니다.",
] as const;
