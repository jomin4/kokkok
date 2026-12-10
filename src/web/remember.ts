// 아직 보내지 않은 글을 브라우저에 잠시 기억합니다. 다른 화면에 다녀오거나 보내기가 실패해도 쓰던 글이 남습니다.
// 서버에 보내는 것은 학생이 "보내기"를 눌렀을 때뿐이고, 여기 기억한 글은 이 브라우저에만 있습니다.
const PREFIX = "kokkok.draft.";

export function loadDraft(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

export function saveDraft(key: string, text: string): void {
  try {
    if (text) localStorage.setItem(PREFIX + key, text);
    else localStorage.removeItem(PREFIX + key);
  } catch {
    // 브라우저가 저장을 막아도 입력은 동작합니다.
  }
}

export function clearDraft(key: string): void {
  saveDraft(key, "");
}
