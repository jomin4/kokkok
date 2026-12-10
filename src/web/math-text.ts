// 자료와 튜터 말의 수식 기호를 화면에서만 바꿔 보여 줍니다(docs/modules/web.md "근거 자료와 칠판").
// 저장된 글은 그대로 두고, 그릴 때만 바꿉니다. 학생이 쓴 글에는 쓰지 않습니다(다듬지 않고 그대로 보임).

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ",
};

const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", n: "ₙ", i: "ᵢ",
};

// 흔한 LaTeX 명령. 모르는 명령은 그대로 둡니다.
const SYMBOLS: Record<string, string> = {
  cdot: "·", times: "×", div: "÷", pm: "±", mp: "∓",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈",
  infty: "∞", to: "→", rightarrow: "→", Rightarrow: "⇒", leftarrow: "←", iff: "⇔",
  lim: "lim", sin: "sin", cos: "cos", tan: "tan", log: "log", ln: "ln",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", theta: "θ", lambda: "λ",
  mu: "μ", pi: "π", sigma: "σ", Sigma: "Σ", sum: "Σ", omega: "ω",
  cdots: "⋯", ldots: "…", dots: "…", prime: "′", circ: "∘", degree: "°",
  quad: " ", qquad: " ",
};

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;
// 여는 중괄호와 닫는 중괄호(\{ \})를 처리하는 동안 잠시 바꿔 둘 글자
const OPEN = "\u0001";
const CLOSE = "\u0002";

function mapAll(text: string, table: Record<string, string>): string | null {
  let out = "";
  for (const ch of text) {
    const mapped = table[ch];
    if (mapped === undefined) return null;
    out += mapped;
  }
  return out;
}

function superscript(content: string): string {
  if (/^′+$/.test(content)) return content;
  return mapAll(content, SUP) ?? `^(${content})`;
}

function subscript(content: string): string {
  return mapAll(content, SUB) ?? `_(${content})`;
}

// '는 앞이 영문자·숫자·닫는 괄호·프라임일 때만 미분 기호로 봅니다. 한글 문장의 따옴표는 그대로 둡니다.
function primes(text: string): string {
  let out = "";
  let quoteOpen = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch !== "'") {
      out += ch;
      continue;
    }
    const prev = out.slice(-1);
    const next = text[i + 1] ?? "";
    const primeLike = /[A-Za-z0-9)\]}′]/.test(prev);
    // 'f(x)'를 처럼 따옴표로 감싼 식의 닫는 따옴표는 그대로 둡니다.
    if (primeLike && !(quoteOpen && !/[('′A-Za-z0-9]/.test(next))) {
      out += "′";
    } else {
      quoteOpen = !quoteOpen;
      out += ch;
    }
  }
  return out;
}

export function mathText(input: string): string {
  let s = input.replace(/\$/g, "");
  s = s.replace(/\\\{/g, OPEN).replace(/\\\}/g, CLOSE);
  s = s.replace(/\\(left|right)(?![A-Za-z])/g, "");
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, "$1");
  s = s.replace(/\\([A-Za-z]+)/g, (whole, name: string) => SYMBOLS[name] ?? whole);
  s = s.replace(/\\[,;!:]/g, " ").replace(/\\\\/g, " ");
  // 안쪽부터 풀리도록 바뀌는 것이 없을 때까지 되풀이합니다.
  for (let i = 0; i < 6; i++) {
    const before = s;
    s = s.replace(/\^\{([^{}]*)\}/g, (_, c: string) => superscript(c));
    s = s.replace(/_\{([^{}]*)\}/g, (_, c: string) => subscript(c));
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
    if (s === before) break;
  }
  s = s.replace(/\^([0-9]+|[A-Za-z+\-])/g, (_, c: string) => superscript(c));
  s = s.replace(/(?<=[A-Za-z])_([0-9]+)/g, (_, c: string) => subscript(c));
  s = s.replace(new RegExp(OPEN, "g"), "{").replace(new RegExp(CLOSE, "g"), "}");
  return primes(s);
}

// 수식만 있는 줄: 한글이 없고, 영문자나 숫자와 함께 수식 기호가 있는 줄
export function isFormulaLine(line: string): boolean {
  const t = line.trim();
  if (!t || HANGUL.test(t)) return false;
  if (!/[A-Za-z0-9]/.test(t)) return false;
  return /[=^\\$′'+×·÷≤≥≠<>√]/.test(t);
}

// 사진을 읽은 글의 머리말(--- source: … ---)을 뗍니다. 저장된 글은 바꾸지 않고 화면에서만 뺍니다.
export function stripSourceHeader(text: string): string {
  let s = text.replace(/\r\n/g, "\n");
  // 한 줄로 붙은 머리말
  s = s.replace(/^\s*---[ \t]*source:[^\n]*?---[ \t]*\n?/, "");
  // 여러 줄 머리말(앞의 ---가 잘린 조각도 뗌)
  const lines = s.split("\n");
  let start = 0;
  while (start < lines.length && lines[start]!.trim() === "") start++;
  let i = start;
  if (lines[i]?.trim() === "---") i++;
  const fieldsFrom = i;
  while (i < lines.length && /^\s*(source|kind|tool|processedAt)\s*:/.test(lines[i]!)) i++;
  if (i > fieldsFrom && lines[i]?.trim() === "---") return lines.slice(i + 1).join("\n");
  return s;
}

// 마크다운의 제목 표시(#)와 굵게 표시(**)를 뗍니다.
export function plainLine(line: string): string {
  return line.replace(/^\s*#{1,6}\s+/, "").replace(/\*\*/g, "").trim();
}
