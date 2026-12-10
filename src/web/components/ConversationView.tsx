// 학습 세션의 대화: 시간 순서의 말풍선과, 근거 자료를 처음 든 자리의 작은 자료 카드.
// 화면은 서버가 준 세션을 그대로 그립니다. 단계를 바꾸지 않고, 학생의 글은 다듬지 않습니다.
import type { BoardItem, Turn, TutorTurn } from "../../shared/types";
import { mathText, plainLine, stripSourceHeader } from "../math-text";
import { STEP_NAMES } from "../theme";
import { displayPath } from "./BoardParts";
import { PenMascot } from "./PenMascot";

export type Arranged =
  | { kind: "turn"; turn: Turn; cites: number[] }
  | { kind: "material"; item: BoardItem; display: number };

// 튜터 말이 든 자료의 화면 번호(칠판 목록의 순서, 1부터). 근거 없는 말과 칠판에 없는 번호는 들지 않은 것으로 봅니다.
export function citedNumbers(turn: Turn, board: BoardItem[]): number[] {
  if (turn.role !== "tutor" || !turn.grounded) return [];
  const out: number[] = [];
  for (const id of turn.evidenceIds) {
    const index = board.findIndex((b) => b.number === id);
    if (index >= 0 && !out.includes(index + 1)) out.push(index + 1);
  }
  return out;
}

// 자료 카드는 그 자료를 처음 든 튜터 말 바로 앞에 한 번만 둡니다.
// 인용되지 않은 자료는 3단계가 시작되는 자리(없으면 맨 끝)에 둡니다.
export function arrange(turns: Turn[], board: BoardItem[]): Arranged[] {
  const firstCite = new Map<number, number>();
  turns.forEach((turn, i) => {
    for (const d of citedNumbers(turn, board)) if (!firstCite.has(d)) firstCite.set(d, i);
  });
  const uncited = board.map((_, i) => i + 1).filter((d) => !firstCite.has(d));
  const step3 = turns.findIndex((t) => t.step >= 3);
  const uncitedAt = step3 >= 0 ? step3 : turns.length;

  const list: Arranged[] = [];
  const card = (display: number) => list.push({ kind: "material", item: board[display - 1]!, display });
  turns.forEach((turn, i) => {
    if (i === uncitedAt) uncited.forEach(card);
    const cites = citedNumbers(turn, board);
    for (const d of cites) if (firstCite.get(d) === i) card(d);
    list.push({ kind: "turn", turn, cites });
  });
  if (uncitedAt === turns.length) uncited.forEach(card);
  return list;
}

// 칠판에 띄울 자료: 마지막으로 근거를 든 튜터 말이 맨 먼저 든 자료의 화면 번호
export function latestCited(turns: Turn[], board: BoardItem[]): number | null {
  for (let i = turns.length - 1; i >= 0; i--) {
    const cites = citedNumbers(turns[i]!, board);
    if (cites.length > 0) return cites[0]!;
  }
  return null;
}

// 마지막 튜터 말이 든 자료들(칠판의 "튜터가 지금 가리키는 자료")
export function pointedNumbers(turns: Turn[], board: BoardItem[]): number[] {
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i]!.role === "tutor") return citedNumbers(turns[i]!, board);
  }
  return [];
}

// 자료 카드의 앞부분: 사진 머리말과 마크다운 기호를 떼고 앞의 세 줄
export function previewLines(content: string): string[] {
  return stripSourceHeader(content)
    .split("\n")
    .map(plainLine)
    .filter((line) => line !== "")
    .slice(0, 3);
}

// 근거 없음 표시는 검색을 하는 단계(2~4)의 튜터 말에만 붙입니다(spec 5.3).
function showsUngrounded(turn: TutorTurn): boolean {
  return !turn.grounded && turn.step >= 2 && turn.step <= 4;
}

function stepName(step: number): string {
  return STEP_NAMES[Math.min(Math.max(step, 1), 5) - 1]!;
}

function WarningIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 3 2 20h20L12 3z" strokeLinejoin="round" />
      <path d="M12 10v4M12 17v.01" strokeLinecap="round" />
    </svg>
  );
}

function TutorBubble({
  turn,
  cites,
  onShow,
}: {
  turn: TutorTurn;
  cites: number[];
  onShow: (display: number) => void;
}) {
  return (
    <div className="turn turn-tutor">
      <span className="tutor-face">
        <PenMascot pose="tilt" size={26} />
      </span>
      <div className="bubble bubble-tutor">
        <p className="bubble-head">튜터 · {stepName(turn.step)}</p>
        {turn.say && <p className="bubble-say">{mathText(turn.say)}</p>}
        {turn.question && <p className="bubble-question">{mathText(turn.question)}</p>}
        {cites.length > 0 && (
          <div className="evidence-row">
            {cites.map((d) => (
              <button
                key={d}
                type="button"
                className="evidence-chip"
                onClick={() => onShow(d)}
                aria-label={`근거 자료 ${d} 칠판에 띄우기`}
              >
                자료 {d}
              </button>
            ))}
          </div>
        )}
        {showsUngrounded(turn) && (
          <p className="ungrounded-mark">
            <WarningIcon />
            자료 근거 없음 · 튜터가 스스로 판단한 내용입니다
          </p>
        )}
      </div>
    </div>
  );
}

function MaterialCard({
  item,
  display,
  shown,
  onShow,
}: {
  item: BoardItem;
  display: number;
  shown: boolean;
  onShow: (display: number) => void;
}) {
  return (
    <button type="button" className={shown ? "material-card shown" : "material-card"} onClick={() => onShow(display)}>
      <span className="material-card-path">
        자료 {display} · {displayPath(item.path)}
        {item.where ? ` · ${item.where}` : ""}
      </span>
      {previewLines(item.content).map((line, i) => (
        <span key={i} className="material-card-line">
          {mathText(line)}
        </span>
      ))}
      <span className="material-card-foot">{shown ? "칠판에서 보는 중" : "칠판에 띄우기"}</span>
    </button>
  );
}

export function ConversationView({
  turns,
  board,
  shownNumber,
  pending,
  onShow,
}: {
  turns: Turn[];
  board: BoardItem[];
  // 지금 칠판에 뜬 자료의 화면 번호
  shownNumber: number | null;
  // 보내는 중인 학생 글(서버 답을 기다리는 동안 그대로 보여 줌)
  pending: string | null;
  onShow: (display: number) => void;
}) {
  const list = arrange(turns, board);
  return (
    <div className="conversation" aria-live="polite">
      {list.map((a) => {
        if (a.kind === "material") {
          return (
            <MaterialCard
              key={`m${a.item.number}`}
              item={a.item}
              display={a.display}
              shown={shownNumber === a.display}
              onShow={onShow}
            />
          );
        }
        const turn = a.turn;
        if (turn.role === "student") {
          return (
            <div key={`t${turn.n}`} className="turn turn-student">
              <p className="bubble bubble-student">{turn.text}</p>
            </div>
          );
        }
        return <TutorBubble key={`t${turn.n}`} turn={turn} cites={a.cites} onShow={onShow} />;
      })}
      {pending !== null && (
        <>
          <div className="turn turn-student">
            <p className="bubble bubble-student">{pending}</p>
          </div>
          <div className="turn turn-tutor">
            <span className="tutor-face">
              <PenMascot pose="tilt" size={26} />
            </span>
            <p className="bubble bubble-tutor bubble-thinking">튜터가 생각하고 있어요</p>
          </div>
        </>
      )}
    </div>
  );
}
