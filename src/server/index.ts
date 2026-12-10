import { loadConfig } from "../shared/config";
import { createApp } from "./app";

const config = loadConfig();
const app = createApp({ config });

Bun.serve({
  // 이 컴퓨터에서만 접속됩니다. 학생 자료와 대화가 오가는 서버라 바깥에 열지 않습니다.
  hostname: "127.0.0.1",
  port: config.port,
  // 검색(15~21초)과 자료 확인(몇 분)이 기본 대기 시간 10초보다 오래 걸려 Bun의 최대값으로 늘립니다.
  idleTimeout: 255,
  fetch: app.fetch,
});

console.log(`kokkok 서버: http://127.0.0.1:${config.port} (QWEN_MODE=${config.qwenMode})`);
