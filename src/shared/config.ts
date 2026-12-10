import { resolve } from "node:path";

// 설정은 .env에서만 옵니다(spec 3.4). 모델 이름의 기본값은 이 파일에만 적습니다.
export interface Config {
  qwenMode: "fake" | "real";
  qwenApiKey: string | null;
  qwenBaseUrl: string;
  tutorModel: string;
  ocrModel: string;
  audioModel: string;
  studentFolder: string;
  workspaceDir: string;
  port: number;
}

type Env = Record<string, string | undefined>;

function read(env: Env, name: string, fallback: string): string {
  const value = env[name]?.trim();
  return value ? value : fallback;
}

// 환경 변수 객체를 인자로 받아 테스트에서 바꿔 넣을 수 있게 합니다. Bun은 .env를 process.env로 읽어 둡니다.
export function loadConfig(env: Env = process.env, cwd: string = process.cwd()): Config {
  const port = Number.parseInt(read(env, "PORT", "5174"), 10);
  return {
    // real이라고 적지 않으면 가짜로 둡니다. 잘못 적어서 API가 불리는 일을 막습니다.
    qwenMode: read(env, "QWEN_MODE", "fake").toLowerCase() === "real" ? "real" : "fake",
    qwenApiKey: env.DASHSCOPE_API_KEY?.trim() || null,
    qwenBaseUrl: read(env, "QWEN_BASE_URL", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"),
    tutorModel: read(env, "QWEN_TUTOR_MODEL", "qwen3.8-flash"),
    ocrModel: read(env, "QWEN_OCR_MODEL", "qwen-vl-ocr"),
    audioModel: read(env, "QWEN_AUDIO_MODEL", "qwen3.8-omni-flash"),
    studentFolder: resolve(cwd, read(env, "STUDENT_FOLDER", "./samples/학교자료")),
    workspaceDir: resolve(cwd, read(env, "WORKSPACE_DIR", "./workspace")),
    port: Number.isFinite(port) && port > 0 ? port : 5174,
  };
}
