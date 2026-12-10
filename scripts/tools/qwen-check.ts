// Qwen 연결 확인: 설정된 튜터 모델로 문장 하나를 보내고 응답을 이 콘솔에 찍습니다.
// QWEN_MODE와 관계없이 .env의 키로 부릅니다. 키를 받은 직후 QWEN_MODE=fake인 채로 연결만 확인하기 위해서입니다.
// 실행: bun scripts/tools/qwen-check.ts
import { loadConfig } from "../../src/shared/config";
import { checkConnection } from "../../src/shared/qwen-real";
import { createTrace } from "../../src/shared/trace";

const config = loadConfig();

if (!config.qwenApiKey) {
  console.error(".env에 DASHSCOPE_API_KEY가 없습니다. 키를 넣은 뒤 다시 실행해 주세요.");
  process.exit(1);
}

console.log(`주소: ${config.qwenBaseUrl}`);
console.log(`모델: ${config.tutorModel}`);

try {
  const result = await checkConnection(config, { trace: createTrace(config.workspaceDir) });
  console.log(`응답 모델: ${result.model}`);
  console.log(`응답: ${result.text}`);
} catch (error) {
  console.error(`연결 실패: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
