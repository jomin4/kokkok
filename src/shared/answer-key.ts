// 해설 자료 가리기(spec 5.4, 튜터 규칙 6). 판정 기준은 이 파일 한 곳에만 둡니다(pitfalls 1장, #16 #51 #101).
//
// 두 가지 기준이 있습니다.
// - "screen"(화면 기준, 기본): 칠판과 자료 상세처럼 학생이 공부하며 보는 곳. 본문 예제의 "풀이"까지 가리면
//   교과서 연습 문제가 칠판에서 사라졌기 때문에 좁게 봅니다.
// - "records"(기록 기준): 사진 OCR의 처리 기록, 개념 태깅에 보내는 글. 학생이 보지 않는 곳이라 넓게 봅니다.
//   다만 오답노트의 "내 풀이:" 같은 학생 꼬리표는 세지 않습니다. 세면 학생이 쓴 노트가 태깅에서 빠졌습니다.
// 헷갈리면 가리는 쪽으로 정합니다.

export type AnswerKeyMode = "screen" | "records";

export const ANSWER_HIDDEN_NOTICE = "(해설로 보이는 부분은 화면에 띄우지 않아요)";

const PATH_WORDS = /해설|정답|풀이/;
// "정 답"처럼 사이에 빈칸을 넣어도 잡습니다.
const ANSWER_WORD = /정[ \t　]*답/;
const ANSWER_SECTION_PHRASE = /답과[ \t　]*풀이/;
const TITLES = new Set(["정답과해설", "정답및해설", "빠른정답", "정답과풀이", "해설및정답", "답과풀이"]);

// 줄 앞의 글머리, 제목 기호, 표 칸, 번호("1)", "(2)", "１.")를 떼어 꼬리표를 볼 수 있게 합니다.
const LEAD_SYMBOLS = /^[\s　#>|\-•·■□◆◇※▶▷○●]+/;
const NUMBERING = /^(?:\(?[0-9０-９]+[).．。]|[①-⑳])[ \t　]*/;

function stripLead(line: string): string {
  let current = line;
  for (;;) {
    const next = current.replace(LEAD_SYMBOLS, "").replace(NUMBERING, "");
    if (next === current) return current;
    current = next;
  }
}

function lineHasTag(line: string): boolean {
  const head = stripLead(line);
  // "**답:** 6", "**해설** …"
  if (/^\*\*[ \t]*(?:정답|답|해설)[ \t]*[:：]?[ \t]*\*\*/.test(head)) return true;
  const bare = head.replace(/^\*+/, "");
  return (
    /^[[【〔][ \t　]*(?:정답|답|해설)[ \t　]*[\]】〕]/.test(bare) ||
    /^(?:답|해설)[ \t　]*[:：]/.test(bare) ||
    /^해설[ \t　*]*$/.test(bare) ||
    /^모범[ \t　]*답안/.test(bare) ||
    /^(?:answer|solution)[ \t]*[:：]/i.test(bare)
  );
}

// 줄 맨 앞(글머리 뒤)에 학생이 자기 풀이를 적는 꼬리표가 있으면 떼어 냅니다.
function withoutStudentTag(line: string): string {
  const head = line.replace(LEAD_SYMBOLS, "");
  return head.replace(/^(?:처음[ \t　]*떠올린|내|나의)[ \t　]*풀이/, "");
}

function hasMarker(paragraph: string, mode: AnswerKeyMode): boolean {
  if (ANSWER_WORD.test(paragraph) || ANSWER_SECTION_PHRASE.test(paragraph)) return true;
  const lines = paragraph.split("\n");
  if (lines.some(lineHasTag)) return true;
  if (mode === "records") return lines.some((line) => PATH_WORDS.test(withoutStudentTag(line)));
  return false;
}

// "## 정답과 해설"처럼 해설 단원의 제목만 있는 짧은 문단
function isTitleParagraph(paragraph: string): boolean {
  return TITLES.has(paragraph.replace(/[\s　#*[\]【】]/g, ""));
}

function paragraphsOf(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split(/\n(?:[ \t　]*\n)+/);
}

// 경로(폴더 이름 포함)에 "해설", "정답", "풀이"가 있으면 내용과 관계없이 파일 전체가 해설입니다.
export function isAnswerKeyPath(path: string): boolean {
  return PATH_WORDS.test(path);
}

export function isAnswerKey(path: string, content: string, mode: AnswerKeyMode = "screen"): boolean {
  if (isAnswerKeyPath(path)) return true;
  return paragraphsOf(content).some((p) => isTitleParagraph(p) || hasMarker(p, mode));
}

// 빈 줄로 나눈 문단 단위로, 해설로 보이는 문단만 알림으로 바꿉니다.
// 해설 단원의 제목 문단이 나오면 그 뒤는 꼬리표가 없어도 모두 해설이라 알림 하나로 묶습니다.
export function hideAnswerParagraphs(text: string, mode: AnswerKeyMode = "screen"): string {
  const out: string[] = [];
  for (const paragraph of paragraphsOf(text)) {
    if (isTitleParagraph(paragraph)) {
      out.push(ANSWER_HIDDEN_NOTICE);
      break;
    }
    out.push(hasMarker(paragraph, mode) ? ANSWER_HIDDEN_NOTICE : paragraph);
  }
  return out.join("\n\n");
}
