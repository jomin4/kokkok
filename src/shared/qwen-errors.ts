// 읽지 않기로 한 사진(손글씨, 인쇄 여부를 확인하지 못한 사진)에 던집니다(contracts 7절).
// 모으기는 이 오류를 받으면 그 사진을 failed가 아니라 skipped로 두고 문장을 reason에 적습니다.
export class UnsupportedOcrImageError extends Error {
  constructor(message: "손글씨 자료는 아직 읽지 못해요." | "인쇄된 글자를 확인하지 못했어요.") {
    super(message);
    this.name = "UnsupportedOcrImageError";
  }
}
