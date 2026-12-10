// 자료 글을 읽기 좋게 그립니다: 사진 머리말과 ** 는 화면에서만 빼고, 수식만 있는 줄은 수식 글꼴로 따로 둡니다.
// 16px · 줄 간격 1.8 · 한 줄 68자(session.css의 .read-text).
import type { ReactNode } from "react";
import { isFormulaLine, mathText, stripSourceHeader } from "../math-text";

type Block =
  | { kind: "heading"; text: string }
  | { kind: "math"; lines: string[] }
  | { kind: "para"; lines: string[] };

function toBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  const push = (kind: "math" | "para", line: string) => {
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind) last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  };
  let breakNext = true;
  for (const raw of stripSourceHeader(content).split("\n")) {
    const line = raw.replace(/\*\*/g, "").trim();
    if (!line) {
      breakNext = true;
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", text: heading[1]! });
      breakNext = true;
      continue;
    }
    const kind = isFormulaLine(line) ? "math" : "para";
    // 빈 줄을 만나면 새 문단으로 나눕니다. 수식 줄은 이어진 것끼리 한 상자에 둡니다.
    if (breakNext && kind === "para") blocks.push({ kind, lines: [line] });
    else push(kind, line);
    breakNext = false;
  }
  return blocks;
}

// 문장 안의 $…$ 는 수식 글꼴로 보여 줍니다.
function Inline({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const pattern = /\$\$?([^$]+)\$\$?/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(mathText(text.slice(last, match.index)));
    parts.push(
      <span key={match.index} className="math-inline">
        {mathText(match[1]!)}
      </span>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(mathText(text.slice(last)));
  return <>{parts}</>;
}

export function ReadText({ content }: { content: string }) {
  const blocks = toBlocks(content);
  return (
    <div className="read-text">
      {blocks.map((block, i) => {
        if (block.kind === "heading") {
          return (
            <p key={i} className="read-heading">
              <Inline text={block.text} />
            </p>
          );
        }
        if (block.kind === "math") {
          return (
            <div key={i} className="read-math">
              {block.lines.map((line, j) => (
                <span key={j} className="read-math-line">
                  {mathText(line)}
                </span>
              ))}
            </div>
          );
        }
        return (
          <p key={i} className="read-para">
            {block.lines.map((line, j) => (
              <span key={j} className="read-line">
                <Inline text={line} />
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
