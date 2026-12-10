import type { FileKind } from "../shared/types";

// 종류는 확장자로만 가립니다(spec 4.2, 확정). LLM은 각 처리 도구 안에서만 씁니다.

const DOCUMENT = new Set(["pdf", "hwp", "hwpx", "docx", "pptx", "md", "txt"]);
const IMAGE = new Set(["jpg", "jpeg", "png", "webp"]);
const AUDIO = new Set(["mp3", "m4a", "wav"]);
// 영상은 unsupported지만, 학생이 할 수 있는 일(사진으로 찍기)을 알려 주려고 따로 알아봅니다.
const VIDEO = new Set(["mp4", "mov", "avi", "mkv", "webm", "wmv", "m4v"]);

export const VIDEO_REASON = "영상은 아직 읽지 못해요. 풀이 화면을 사진으로 찍어 폴더에 넣으면 읽을 수 있어요.";
export const AUDIO_REASON = "음성은 아직 읽지 못해요.";
export const UNSUPPORTED_REASON = "이 종류의 파일은 아직 읽지 못해요.";

// 마지막 확장자만 봅니다. "a.pdf.bak"은 bak입니다. 폴더 이름의 점은 보지 않습니다.
function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function fileKind(path: string): FileKind {
  const ext = extensionOf(path);
  if (DOCUMENT.has(ext)) return "document";
  if (IMAGE.has(ext)) return "image";
  if (AUDIO.has(ext)) return "audio";
  return "unsupported";
}

// 처리하지 않고 건너뛰는 종류의 이유. 읽을 수 있는 종류(문서, 사진)는 null입니다.
// 음성 받아쓰기는 spec 9.1의 5단계라 1차 구현에서는 건너뜁니다.
export function unreadableReason(path: string): string | null {
  const kind = fileKind(path);
  if (kind === "audio") return AUDIO_REASON;
  if (kind !== "unsupported") return null;
  return VIDEO.has(extensionOf(path)) ? VIDEO_REASON : UNSUPPORTED_REASON;
}
