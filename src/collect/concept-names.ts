import { normalizeConceptName } from "../shared/concept-name";

// 돌아온 개념 이름을 이미 붙인 이름에 맞춥니다(pitfalls 2장 #100).
// 띄어쓰기만 다르면 이미 있는 이름으로 바꾸고, 겹치면 하나만 남깁니다.
// 뜻이 같은 다른 표현은 코드로 합치지 않습니다. 잘못 합치는 것보다 갈라지는 편이 덜 나쁘기 때문입니다.

// 개념 이름은 남기기에서 노드 파일 이름이 됩니다. 길이는 파일 이름 한도(252바이트) 안에 넉넉히 들도록 잡았습니다.
const MAX_NAME_CHARS = 50;
// Windows 장치 이름은 확장자가 붙어도 파일로 쓸 수 없습니다.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

// 띄어쓰기를 모두 뺀 비교 열쇠
function keyOf(name: string): string {
  return name.replace(/\s+/g, "");
}

// 이름 하나가 틀려도 응답 전체를 버리지 않도록, 쓸 수 없는 이름만 골라 버립니다(#54).
export function isUsableConceptName(name: string): boolean {
  const clean = normalizeConceptName(name);
  if (!clean) return false;
  if ([...clean].length > MAX_NAME_CHARS) return false;
  if (RESERVED.test(clean)) return false;
  // 제어 문자(NUL 바이트 등)는 파일 이름에도 화면에도 쓸 수 없습니다.
  return !/[\u0000-\u001f\u007f]/.test(clean);
}

export function alignConcepts(names: string[], known: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const name of known) {
    const clean = normalizeConceptName(name);
    if (clean && !byKey.has(keyOf(clean))) byKey.set(keyOf(clean), clean);
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (!isUsableConceptName(name)) continue;
    const clean = normalizeConceptName(name);
    const key = keyOf(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(byKey.get(key) ?? clean);
  }
  return result;
}
