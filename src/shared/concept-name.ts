// 개념 이름의 공백 정리 규칙. 모으기(개념 붙이기)와 남기기(노드 이름)가 이 함수 하나를 씁니다.
// 앞뒤 공백만 지우면 "곱의  미분법"(공백 둘)이 노드 둘로 갈라졌습니다(pitfalls 4장, #75).
export function normalizeConceptName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}
