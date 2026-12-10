// 칠판을 이루는 작은 부분: 자료 단추 줄, 경로 표시, 마커 받침대와 펜 캐릭터.
import { PenMascot } from "./PenMascot";

// 사진·음성을 읽은 사본(".png.md")은 원래 파일 이름으로 보여 줍니다.
export function displayPath(path: string): string {
  return path.replace(/\.(png|jpe?g|webp|mp3|m4a|wav)\.md$/i, ".$1");
}

export function PathChip({ path, where }: { path: string; where: string }) {
  return (
    <span className="path-chip">
      {displayPath(path)}
      {where ? ` · ${where}` : ""}
    </span>
  );
}

// 칠판 위쪽: 자료가 여럿이면 "자료 1, 자료 2" 단추로 바꾸고, 튜터가 지금 가리키는 자료면 오른쪽에 표시합니다.
export function BoardTabs({
  count,
  shown,
  pointed,
  onShow,
}: {
  count: number;
  shown: number;
  pointed: boolean;
  onShow: (display: number) => void;
}) {
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  return (
    <div className="board-top">
      {count > 1 ? (
        <div className="board-tabs" role="group" aria-label="칠판에 띄울 자료">
          {numbers.map((d) => (
            <button
              key={d}
              type="button"
              className={d === shown ? "board-tab current" : "board-tab"}
              aria-pressed={d === shown}
              onClick={() => onShow(d)}
            >
              자료 {d}
            </button>
          ))}
        </div>
      ) : (
        <span className="board-label">자료 {shown}</span>
      )}
      {pointed && <span className="board-pointed">튜터가 지금 가리키는 자료</span>}
    </div>
  );
}

// 칠판 아래 마커 받침대(파랑·청록·주황)와 그 위에 선 펜 캐릭터.
// tapKey가 바뀔 때마다 펜을 새로 그려 콕콕 두드림을 한 번 다시 보여 줍니다(움직임 줄이기면 styles.css가 멈춤).
export function MarkerTray({ tapKey }: { tapKey: number }) {
  return (
    <div className="board-tray" aria-hidden="true">
      <span className="marker marker-blue" />
      <span className="marker marker-teal" />
      <span className="marker marker-orange" />
      <span className="tray-pen">
        <PenMascot key={tapKey} pose="write" size={96} tapping={tapKey > 0} />
      </span>
    </div>
  );
}
