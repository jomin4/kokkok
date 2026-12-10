// 4단계 "설명해 보기"의 길이 기준(spec 5.2). 단계 조건(steps.ts), 튜터 입력, 가짜 튜터가 이 한 곳을 함께 씁니다.
// 기준이 여러 곳에 흩어지면 모델이 센 길이와 코드가 센 길이가 어긋나 맞는 설명도 넘기지 못했습니다(pitfalls 3장, #53).

export const MIN_EXPLANATION_CHARS = 40;

// 띄어쓰기, 줄바꿈, 탭은 세지 않고 코드 포인트 단위로 셉니다("x²′"은 3자).
export function explanationLength(text: string): number {
  return [...text.replace(/\s/gu, "")].length;
}

export function isLongEnough(text: string): boolean {
  return explanationLength(text) >= MIN_EXPLANATION_CHARS;
}
