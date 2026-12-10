import { describe, expect, test } from "bun:test";
import { fileKind, unreadableReason } from "./kind";

// spec 4.2, 9.3 종류별 분기. 확장자마다 맞는 kind가 나오고, 모르는 확장자는 unsupported입니다.

describe("종류 가리기", () => {
  test("문서 확장자는 document (폴더가 붙은 경로 포함)", () => {
    for (const path of ["a.pdf", "a.hwp", "a.hwpx", "a.docx", "a.pptx", "a.md", "a.txt", "수학/수학Ⅱ 교과서 2단원.pdf", "과학/1학기/노트.md"]) {
      expect(fileKind(path), path).toBe("document");
    }
  });

  test("사진 확장자는 image", () => {
    for (const path of ["a.jpg", "a.jpeg", "a.png", "a.webp", "수학/미분법 프린트 1.png"]) {
      expect(fileKind(path), path).toBe("image");
    }
  });

  test("음성 확장자는 audio", () => {
    for (const path of ["a.mp3", "a.m4a", "a.wav", "영어/듣기.mp3"]) {
      expect(fileKind(path), path).toBe("audio");
    }
  });

  test("그 밖은 unsupported (영상, 압축, 확장자 없음, 마지막 확장자가 다른 것)", () => {
    for (const path of ["a.mp4", "a.zip", "README", "수학/a.pdf.bak", "수학/기출 풀이 영상.mp4", "폴더.이름/파일"]) {
      expect(fileKind(path), path).toBe("unsupported");
    }
  });

  test("확장자의 대소문자는 가리지 않음", () => {
    expect(fileKind("a.HWP")).toBe("document");
    expect(fileKind("a.PNG")).toBe("image");
    expect(fileKind("a.Jpeg")).toBe("image");
    expect(fileKind("a.WAV")).toBe("audio");
    expect(fileKind("a.MP4")).toBe("unsupported");
  });
});

describe("읽지 못하는 이유", () => {
  test("영상의 이유", () => {
    expect(unreadableReason("수학/기출 풀이 영상.mp4")).toBe(
      "영상은 아직 읽지 못해요. 풀이 화면을 사진으로 찍어 폴더에 넣으면 읽을 수 있어요.",
    );
    expect(unreadableReason("a.MOV")).toBe("영상은 아직 읽지 못해요. 풀이 화면을 사진으로 찍어 폴더에 넣으면 읽을 수 있어요.");
  });

  test("음성의 이유", () => {
    expect(unreadableReason("영어/듣기.mp3")).toBe("음성은 아직 읽지 못해요.");
  });

  test("그 밖의 이유", () => {
    expect(unreadableReason("a.zip")).toBe("이 종류의 파일은 아직 읽지 못해요.");
    expect(unreadableReason("README")).toBe("이 종류의 파일은 아직 읽지 못해요.");
  });

  test("읽을 수 있는 종류는 이유가 없음", () => {
    expect(unreadableReason("a.pdf")).toBeNull();
    expect(unreadableReason("a.png")).toBeNull();
  });
});
