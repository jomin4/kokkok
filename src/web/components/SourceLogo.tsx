// 시작 단계 자료 출처의 도구 표시. 각 도구를 알아볼 수 있게 모양과 색만 단순하게 따라 그린 것이고,
// 공식 로고 파일을 쓰지 않습니다. 화면의 다른 곳과 달리 도구 고유의 색을 씁니다(docs/modules/web.md).
import type { ReactElement } from "react";
import type { SourceIcon } from "../start-script";
import { Icon } from "./Marks";

const SIZE = 20;

export function SourceLogo({ icon }: { icon: SourceIcon }) {
  if (icon === "folder") return <Icon name="folder" size={18} />;
  return (
    <svg width={SIZE} height={SIZE} viewBox="0 0 24 24" aria-hidden="true">
      {MARKS[icon]}
    </svg>
  );
}

const MARKS: Record<Exclude<SourceIcon, "folder">, ReactElement> = {
  // 세 빛깔 삼각형
  "google-drive": (
    <>
      <path d="M8.2 3h7.6l6.2 10.8h-7.6z" fill="#FFC107" />
      <path d="M8.2 3 2 13.8l3.8 6.6L12 9.6z" fill="#0F9D58" />
      <path d="M5.8 20.4h12.4l3.8-6.6H9.6z" fill="#4285F4" />
    </>
  ),
  // 파란 구름 두 겹
  onedrive: (
    <>
      <path d="M9.5 9.2a5.2 5.2 0 0 1 9.4 1.6A3.6 3.6 0 0 1 22 14.4c0 .4 0 .8-.2 1.2L13 12.4z" fill="#0364B8" />
      <path d="M2 16.2a3.8 3.8 0 0 1 4.6-3.7 5 5 0 0 1 9.2-.8l5.9 3.9A3.4 3.4 0 0 1 18.6 18H5.2A3.6 3.6 0 0 1 2 16.2z" fill="#28A8EA" />
    </>
  ),
  // 하늘색 구름 윤곽
  icloud: (
    <path
      d="M7 18h10.5a3.8 3.8 0 0 0 .5-7.6 5.6 5.6 0 0 0-10.7-1.2A4.4 4.4 0 0 0 7 18z"
      fill="none"
      stroke="#3693F3"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  ),
  // 노란 바탕에 갈색 말풍선
  kakaotalk: (
    <>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#FEE500" />
      <path d="M12 6c-4.1 0-7.4 2.6-7.4 5.8 0 2 1.4 3.8 3.4 4.8l-.8 2.9 3.3-2.2c.5.1 1 .1 1.5.1 4.1 0 7.4-2.6 7.4-5.8S16.1 6 12 6z" fill="#3C1E1E" />
    </>
  ),
  // 봉투 위의 M
  gmail: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" fill="#FFFFFF" stroke="#E6E6E6" />
      <path d="M3.5 7.5 12 13.5l8.5-6" fill="none" stroke="#EA4335" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M3.5 7.5V18M20.5 7.5V18" stroke="#4285F4" strokeWidth="2.2" />
    </>
  ),
  // 검은 테 안의 N
  notion: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="#FFFFFF" stroke="#000000" strokeWidth="1.6" />
      <path d="M8 17V7.5l8 9.5V7" fill="none" stroke="#000000" strokeWidth="2" strokeLinejoin="round" />
    </>
  ),
  // 보랏빛 보석
  obsidian: (
    <>
      <path d="M12 2 19 8.5 16.5 21h-9L5 8.5z" fill="#7C3AED" />
      <path d="M12 2 9.5 12l3 9h4l-4-9z" fill="#A78BFA" />
    </>
  ),
  // 보라색 바탕의 둥근 얼굴
  discord: (
    <>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#5865F2" />
      <path d="M7 8.5c3-1.4 7-1.4 10 0 1 2.2 1.4 4.4 1.2 6.8-1.2.9-2.4 1.4-3.6 1.7l-.8-1.3c-1.2.3-2.4.3-3.6 0l-.8 1.3c-1.2-.3-2.4-.8-3.6-1.7-.2-2.4.2-4.6 1.2-6.8z" fill="#FFFFFF" />
      <circle cx="9.8" cy="12.4" r="1.2" fill="#5865F2" />
      <circle cx="14.2" cy="12.4" r="1.2" fill="#5865F2" />
    </>
  ),
};
