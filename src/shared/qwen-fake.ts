import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { isLongEnough } from "./explanation";
import type { AnswerCheckInput, ConceptMatch, OcrImage, Qwen, TutorInput } from "./qwen";
import type { RecordField, TutorReply } from "./types";

// 가짜 Qwen(QWEN_MODE=fake). 키 없이 흐름과 검사 코드를 확인하려고 둡니다.
// 똑똑하게 만들지 않습니다. 단계를 넘길지, 이해 수준이 무엇인지는 steps.ts와 node.ts가 정합니다.
// 가짜 튜터는 규칙(짧게, 질문 하나, 답 주지 않기)을 어기지 않는 고정 문장만 냅니다.

// 시험용 자료의 개념을 배우는 순서대로 적었습니다. matchConcept의 이웃 개념도 이 순서로 정합니다.
export const FAKE_CONCEPTS = ["함수의 극한", "미분계수", "도함수", "합과 차의 미분", "곱의 미분법"] as const;

const OCR_DIR = join(import.meta.dir, "fake-data", "ocr");

function squash(text: string): string {
  return text.replace(/\s/gu, "");
}

function findKnown(text: string): string | null {
  const flat = squash(text);
  return FAKE_CONCEPTS.find((name) => flat.includes(squash(name))) ?? null;
}

function reply(
  say: string,
  question: string,
  field: RecordField,
  value: string | null,
  stepDone: boolean,
  evidenceIds: number[] = [],
): TutorReply {
  return { say, question, grounded: evidenceIds.length > 0, evidenceIds, stepDone, capture: { field, value } };
}

function tutorReply(input: TutorInput): TutorReply {
  const text = input.studentText;
  switch (input.step) {
    case 1:
      if (text === null) {
        return reply(
          "오늘 공부할 내용을 정했어요.",
          "이 개념을 지금 어디까지 알고 있나요?",
          "concept",
          findKnown(input.topic) ?? input.topic,
          false,
        );
      }
      return reply("좋아요, 지금 아는 정도를 적어 둘게요.", "다음으로 넘어갈까요?", "priorLevel", text, true);
    case 2:
      if (text === null) {
        return reply(
          "자료를 보기 전에 먼저 생각해 봐요.",
          "이 개념에 대해 아는 만큼 말하거나 풀어 볼래요?",
          "firstThought",
          null,
          false,
        );
      }
      return reply("처음 생각을 적어 둘게요.", "이제 자료를 같이 볼까요?", "firstThought", text, true);
    case 3: {
      // 해설 자료(tutorOnly)는 근거로 들지 않습니다. 화면 칠판에 올라가면 안 되기 때문입니다(규칙 6).
      const hit = input.hits.find((h) => !h.tutorOnly);
      if (text === null) {
        if (!hit) {
          return reply(
            "수집함에서 관련 자료를 찾지 못했어요.",
            "처음 생각을 다시 살펴보면 어디가 걸리나요?",
            "revisedThought",
            null,
            false,
          );
        }
        return reply(
          `${hit.path} ${hit.where}을 칠판에 펼쳐 두었어요.`,
          "자료와 처음 생각을 견주면 무엇이 다른가요?",
          "revisedThought",
          null,
          false,
          [hit.number],
        );
      }
      return reply(
        "고친 생각을 적어 둘게요.",
        "이제 설명해 보기로 넘어갈까요?",
        "revisedThought",
        text,
        true,
        hit ? [hit.number] : [],
      );
    }
    case 4:
      if (text === null) {
        return reply("이번에는 제가 모르는 척 들어 볼게요.", "이 개념을 자기 말로 설명해 줄래요?", "explanation", null, false);
      }
      if (!isLongEnough(text)) {
        return reply("조금 더 자세히 들어 보고 싶어요.", "왜 그런지까지 넣어서 다시 설명해 줄래요?", "explanation", text, false);
      }
      return reply("설명을 잘 들었어요.", "이제 돌아보기로 넘어갈까요?", "explanation", text, true);
    default:
      if (text === null) {
        return reply("마지막으로 돌아볼게요.", "오늘 알게 된 것을 한 줄로 적어 볼래요?", "summary", null, false);
      }
      if (!input.record.summary) {
        return reply("정리를 적어 둘게요.", "아직 헷갈리는 점이 있나요?", "summary", text, false);
      }
      return reply("남은 의문을 적어 둘게요.", "오늘 학습을 마칠까요?", "openQuestion", text, true);
  }
}

// 목차의 [[개념]] 링크에서 이름을 뽑습니다.
function indexNames(indexMarkdown: string): string[] {
  return [...indexMarkdown.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]!);
}

function matchConcept(concept: string, indexMarkdown: string): ConceptMatch {
  const names = indexNames(indexMarkdown);
  const inIndex = (name: string) => names.find((n) => squash(n) === squash(name));
  const name = inIndex(concept) ?? concept;
  const order = FAKE_CONCEPTS.findIndex((known) => squash(known) === squash(name));
  if (order < 0) return { name, related: [] };
  const related = [FAKE_CONCEPTS[order - 1], FAKE_CONCEPTS[order + 1]]
    .filter((n): n is (typeof FAKE_CONCEPTS)[number] => n !== undefined)
    .map((n) => inIndex(n))
    .filter((n): n is string => n !== undefined);
  return { name, related };
}

export function createFakeQwen(): Qwen {
  return {
    model: "fake",
    tutorReply: async (input: TutorInput) => tutorReply(input),
    revealsAnswer: async (_input: AnswerCheckInput) => false,
    ocr: async (image: OcrImage) => {
      // 미리 써 둔 글은 src/shared/fake-data/ocr/<사진 이름>.md에 있습니다.
      const file = join(OCR_DIR, `${basename(image.path)}.md`);
      if (!existsSync(file)) throw new Error("가짜 OCR은 이 사진을 읽지 못해요");
      return readFileSync(file, "utf8");
    },
    tagConcepts: async (text: string, _known?: string[]) => {
      const flat = squash(text);
      return FAKE_CONCEPTS.filter((name) => flat.includes(squash(name)));
    },
    matchConcept: async (concept: string, indexMarkdown: string) => matchConcept(concept, indexMarkdown),
  };
}
