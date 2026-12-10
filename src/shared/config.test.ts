import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadConfig } from "./config";

describe("설정", () => {
  test("아무것도 없으면 spec 3.4의 기본값", () => {
    const config = loadConfig({}, "/app");
    expect(config).toEqual({
      qwenMode: "fake",
      qwenApiKey: null,
      qwenBaseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
      tutorModel: "qwen3.8-flash",
      ocrModel: "qwen-vl-ocr",
      audioModel: "qwen3.8-omni-flash",
      studentFolder: resolve("/app", "./samples/학교자료"),
      workspaceDir: resolve("/app", "./workspace"),
      port: 5174,
    });
  });

  test("QWEN_MODE는 real이라고 적었을 때만 real", () => {
    expect(loadConfig({ QWEN_MODE: "real" }, "/app").qwenMode).toBe("real");
    expect(loadConfig({ QWEN_MODE: " REAL " }, "/app").qwenMode).toBe("real");
    expect(loadConfig({ QWEN_MODE: "fake" }, "/app").qwenMode).toBe("fake");
    expect(loadConfig({ QWEN_MODE: "진짜" }, "/app").qwenMode).toBe("fake");
  });

  test("적은 값을 쓰고, 빈 값은 기본값으로", () => {
    const config = loadConfig(
      {
        DASHSCOPE_API_KEY: "test-key",
        QWEN_TUTOR_MODEL: "other-model",
        QWEN_OCR_MODEL: "",
        STUDENT_FOLDER: "./my",
        WORKSPACE_DIR: "/data/ws",
        PORT: "6000",
      },
      "/app",
    );
    expect(config.qwenApiKey).toBe("test-key");
    expect(config.tutorModel).toBe("other-model");
    expect(config.ocrModel).toBe("qwen-vl-ocr");
    expect(config.studentFolder).toBe(resolve("/app", "./my"));
    expect(config.workspaceDir).toBe(resolve("/app", "/data/ws"));
    expect(config.port).toBe(6000);
  });

  test("숫자가 아닌 PORT는 기본값", () => {
    expect(loadConfig({ PORT: "abc" }, "/app").port).toBe(5174);
  });
});
