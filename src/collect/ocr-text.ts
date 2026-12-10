// OCR 글 정리(pitfalls 2장 #99). 진짜 qwen-vl-ocr은 인쇄 학습지 전체를 LaTeX 틀로 감싸 돌려줄 때가 있습니다.
// - 글 전체를 \begin{array}{l} … \\ … \end{array} 하나로 감쌈 → 줄바꿈이 \\로 남아 미리보기·칠판·검색 조각이 한 덩어리가 됨
// - ```latex 울타리 안에 \section*, \textbf, \begin{enumerate} \item 으로 감쌈
// 이 틀만 벗기고 수식($…$, $$…$$, 한글이 없는 array)과 글자는 고치지 않습니다.
// 처리 기록에는 Qwen이 돌려준 그대로를 남기므로, 이 함수는 수집함에 저장하는 글에만 씁니다.

const HANGUL = /[가-힣ㄱ-ㆎ]/;
// 수식을 잠시 맡겨 둘 때 쓰는 표시. OCR 글에 나오지 않는 문자로 감쌉니다.
const MATH_MARK = "\u0000";
const NESTED_MARK = "\u0001";

// 수식 영역($$…$$, $…$)을 표시로 바꿔 두고, 정리가 끝나면 되돌립니다.
function protectMath(text: string): { text: string; parts: string[] } {
  const parts: string[] = [];
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "$") {
      const fence = text.startsWith("$$", i) ? "$$" : "$";
      const end = findClosingDollar(text, i + fence.length, fence);
      if (end >= 0) {
        parts.push(text.slice(i, end + fence.length));
        out += `${MATH_MARK}${parts.length - 1}${MATH_MARK}`;
        i = end + fence.length;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return { text: out, parts };
}

function findClosingDollar(text: string, from: number, fence: string): number {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === "\\") {
      i += 1;
      continue;
    }
    if (text.startsWith(fence, i)) return i;
  }
  return -1;
}

function restore(text: string, parts: string[], mark: string): string {
  return text.replace(new RegExp(`${mark}(\\d+)${mark}`, "g"), (_, n: string) => parts[Number(n)] ?? "");
}

// from은 여는 { 바로 뒤. 짝이 맞는 } 위치를 돌려줍니다. 없으면 -1
function closingBrace(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// prefix는 여는 {까지 포함한 전역 정규식입니다. 짝이 맞는 묶음 하나를 render 결과로 바꿉니다.
function replaceBraced(text: string, prefix: RegExp, render: (inner: string) => string): { text: string; changed: boolean } {
  let out = "";
  let last = 0;
  let changed = false;
  prefix.lastIndex = 0;
  for (let m = prefix.exec(text); m; m = prefix.exec(text)) {
    const open = m.index + m[0].length;
    const close = closingBrace(text, open);
    if (close < 0) break;
    out += text.slice(last, m.index) + render(text.slice(open, close));
    last = close + 1;
    prefix.lastIndex = last;
    changed = true;
  }
  return { text: out + text.slice(last), changed };
}

const BEGIN_ARRAY = "\\begin{array}";
const END_ARRAY = "\\end{array}";

// start 위치의 \begin{array}와 짝이 맞는 \end{array}의 끝 위치
function arrayEnd(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text.startsWith(BEGIN_ARRAY, i)) {
      depth += 1;
      i += BEGIN_ARRAY.length - 1;
    } else if (text.startsWith(END_ARRAY, i)) {
      depth -= 1;
      if (depth === 0) return i + END_ARRAY.length;
      i += END_ARRAY.length - 1;
    }
  }
  return -1;
}

// 바깥 array의 안쪽을 \\마다 나눕니다. 안에 든 array(맡겨 둔 표시)는 나누지 않습니다.
function splitRows(inner: string): string[] {
  return inner.split(/\\\\(?:\[[^\]]*\])?/);
}

// 한글이 든 array 하나를 줄 글로 바꿉니다.
function textArrayToLines(block: string): string {
  let body = block.slice(BEGIN_ARRAY.length, block.length - END_ARRAY.length);
  // 열 설정 {l} 떼기
  const spec = body.match(/^\s*\{[^}]*\}/);
  if (spec) body = body.slice(spec[0].length);
  // 안에 든 수식 array는 한 줄로 맡겨 둡니다.
  const nested: string[] = [];
  let protectedBody = "";
  for (let i = 0; i < body.length; ) {
    if (body.startsWith(BEGIN_ARRAY, i)) {
      const end = arrayEnd(body, i);
      if (end > 0) {
        nested.push(body.slice(i, end).replace(/\s*\n\s*/g, " "));
        protectedBody += `${NESTED_MARK}${nested.length - 1}${NESTED_MARK}`;
        i = end;
        continue;
      }
    }
    protectedBody += body[i];
    i += 1;
  }
  const lines = splitRows(protectedBody)
    .map((row) => replaceBraced(row, /\\text\s*\{/g, (inner) => inner.trim()).text)
    .map((row) => row.replace(/\s+/g, " ").trim())
    .filter((row) => row.length > 0)
    .map((row) => restore(row, nested, NESTED_MARK));
  return lines.join("\n");
}

// 한글이 든 바깥 array만 바꿉니다. 수식은 이미 맡겨 두었으므로 여기 남은 array는 글 사이에 있는 것입니다.
function unwrapTextArrays(text: string): { text: string; changed: boolean } {
  let out = "";
  let changed = false;
  let lastWasArray = false;
  let i = 0;
  while (i < text.length) {
    const start = text.indexOf(BEGIN_ARRAY, i);
    if (start < 0) break;
    const end = arrayEnd(text, start);
    if (end < 0) break;
    const block = text.slice(start, end);
    const between = text.slice(i, start);
    if (!HANGUL.test(block)) {
      out += between + block;
      lastWasArray = false;
    } else {
      // 글 array가 이어서 둘이면 빈 줄로 나눕니다.
      out += lastWasArray && between.trim() === "" ? "\n\n" : between;
      out += textArrayToLines(block);
      lastWasArray = true;
      changed = true;
    }
    i = end;
  }
  return { text: out + text.slice(i), changed };
}

// \section* 같은 문서 명령을 마크다운으로 바꿉니다.
function documentToMarkdown(text: string): { text: string; changed: boolean } {
  let changed = false;
  const apply = (prefix: RegExp, render: (inner: string) => string) => {
    const result = replaceBraced(text, prefix, render);
    text = result.text;
    changed ||= result.changed;
  };
  apply(/\\section\*?\s*\{/g, (inner) => `# ${inner.trim()}`);
  apply(/\\subsection\*?\s*\{/g, (inner) => `## ${inner.trim()}`);
  apply(/\\subsubsection\*?\s*\{/g, (inner) => `### ${inner.trim()}`);
  apply(/\\(?:textbf|textit|emph)\s*\{/g, (inner) => inner);

  const before = text;
  text = text
    .replace(/^[ \t]*\\(?:begin|end)\{(?:enumerate|itemize)\}(?:\[[^\]]*\])?[ \t]*(?:\r?\n|$)/gm, "")
    .replace(/\\(?:begin|end)\{(?:enumerate|itemize)\}(?:\[[^\]]*\])?/g, "")
    // 한 줄에 \item이 여럿이면 줄을 나눕니다.
    .replace(/(\S)[ \t]*\\item\b/g, "$1\n\\item")
    .replace(/^[ \t]*\\item\b[ \t]*/gm, "- ")
    .replace(/\\textasciitilde(?:\{\}|[ \t]+)?/g, "~");
  changed ||= text !== before;
  return { text, changed };
}

export function plainOcrText(raw: string): string {
  let text = raw;
  let changed = false;

  // 글 전체를 감싼 ``` 울타리
  const fence = text.match(/^\s*```[A-Za-z]*[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/);
  if (fence) {
    text = fence[1] ?? "";
    changed = true;
  }

  const math = protectMath(text);
  const arrays = unwrapTextArrays(math.text);
  const doc = documentToMarkdown(arrays.text);
  if (!changed && !arrays.changed && !doc.changed) return raw;

  const cleaned = doc.text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return restore(cleaned, math.parts, MATH_MARK);
}
