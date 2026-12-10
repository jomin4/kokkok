// 가운데 칠판(#93, #115). 서버가 준 근거 자료(session.board)만 띄웁니다. 해설 자료는 서버가 넣지 않으므로 나오지 않고,
// 학생이 쓴 답은 칠판에 올리지 않습니다.
import { forwardRef } from "react";
import type { BoardItem } from "../../shared/types";
import { BoardTabs, MarkerTray, PathChip } from "./BoardParts";
import { ReadText } from "./ReadText";

export const Whiteboard = forwardRef<
  HTMLElement,
  {
    topic: string;
    step: number;
    board: BoardItem[];
    // 칠판에 뜬 자료의 화면 번호(1부터)
    shown: number | null;
    // 마지막 튜터 말이 든 자료의 화면 번호들
    pointed: number[];
    onShow: (display: number) => void;
    tapKey: number;
  }
>(function Whiteboard({ topic, step, board, shown, pointed, onShow, tapKey }, ref) {
  const item = shown !== null ? board[shown - 1] : undefined;
  return (
    <section className="board-wrap" ref={ref} aria-label="칠판">
      <div className="board">
        {item && shown !== null ? (
          <div className="board-scroll">
            <BoardTabs count={board.length} shown={shown} pointed={pointed.includes(shown)} onShow={onShow} />
            <PathChip path={item.path} where={item.where} />
            <ReadText content={item.content} />
            <p className="board-foot">튜터가 근거로 든 부분이에요. 원본 파일은 바꾸지 않아요.</p>
          </div>
        ) : (
          <div className="board-scroll board-empty-wrap">
            <span className="board-label">칠판</span>
            <div className="board-empty">
              <p className="board-empty-topic">{topic}</p>
              {/* 1~2단계는 주제만 보입니다. 자료를 읽는 3단계부터 근거가 없을 때만 안내를 붙입니다. */}
              {step >= 3 && (
                <p className="board-empty-text">
                  내 자료에서 이 내용의 근거를 찾지 못했어요. 튜터가 스스로 판단한 말에는 '자료 근거 없음'이 붙어요.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
      <MarkerTray tapKey={tapKey} />
    </section>
  );
});
