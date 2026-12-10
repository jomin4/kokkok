// 화면 곳곳에서 쓰는 작은 표시: 다섯 칸 막대, 이해 수준 점, 선 아이콘.
import type { Level } from "../api";

// 다섯 칸 막대. 진행 중은 파랑, 마친 학습(step 6)은 청록으로 다섯 칸을 모두 채웁니다.
export function StepBar({ step }: { step: number }) {
  const done = step >= 6;
  const filled = done ? 5 : Math.max(0, Math.min(5, step));
  return (
    <span className={done ? "step-bar done" : "step-bar"} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= filled ? "on" : ""} />
      ))}
    </span>
  );
}

// "3/5" 또는 "완료"
export function stepLabel(step: number): string {
  return step >= 6 ? "완료" : `${Math.max(1, step)}/5`;
}

const LEVEL_CLASS: Record<Level, string> = {
  "스스로 설명함": "self",
  "도움받아 이해함": "helped",
  "자료만 있음": "material",
};

// 수준 점은 그래프와 개념 칩에서 같은 모양입니다.
export function LevelDot({ level }: { level: Level }) {
  return <span className={`level-dot ${LEVEL_CLASS[level]}`} title={level} aria-hidden="true" />;
}

type IconName = "edit" | "graph" | "settings" | "chevron-left" | "chevron-right" | "menu" | "send" | "folder";

const PATHS: Record<IconName, string> = {
  edit: "M4 20h4l10-10-4-4L4 16v4zM14 6l4 4M13 4h7v7",
  graph: "M6 12a2 2 0 1 0 0 .01M18 6a2 2 0 1 0 0 .01M18 18a2 2 0 1 0 0 .01M8 11l8-4M8 13l8 4",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1",
  "chevron-left": "M15 6l-6 6 6 6",
  "chevron-right": "M9 6l6 6-6 6",
  menu: "M4 7h16M4 12h16M4 17h16",
  send: "M12 19V5M6 11l6-6 6 6",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
