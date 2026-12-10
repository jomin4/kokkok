// 펜 캐릭터. 시작 화면, 세션 대화의 튜터 얼굴, 칠판 받침대, 빈 화면 안내에서 씁니다.
import penTilt from "../assets/pen-tilt.png";
import penUpright from "../assets/pen-upright.png";
import penWrite from "../assets/pen-write.png";

const IMAGES = { tilt: penTilt, upright: penUpright, write: penWrite } as const;

export type PenPose = keyof typeof IMAGES;

export function PenMascot({
  pose = "upright",
  size = 40,
  tapping = false,
  label,
}: {
  pose?: PenPose;
  size?: number;
  // 칠판이 바뀔 때 한 번 콕콕 두드립니다. 움직임 줄이기 설정이면 styles.css가 멈춥니다.
  tapping?: boolean;
  // 장식이면 비워 둡니다(화면 낭독기가 읽지 않음).
  label?: string;
}) {
  return (
    <img
      className={tapping ? "pen tapping" : "pen"}
      src={IMAGES[pose]}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
    />
  );
}
