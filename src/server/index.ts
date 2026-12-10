import { join } from "node:path";
import { createQwen } from "../shared/qwen";
import { loadConfig } from "../shared/config";
import { createAutoRagSearch } from "../shared/search-autorag";
import { createTrace } from "../shared/trace";
import { createApp } from "./app";

const config = loadConfig();
const trace = createTrace(config.workspaceDir);
const qwen = createQwen(config, { trace });
// 색인과 검색 서버는 workspace/library/ 안에만 만듭니다. 학생 폴더에는 아무것도 쓰지 않습니다.
// 색인이 이미 있으면 여기서 검색 서버에 미리 연결해 첫 검색을 기다리지 않게 합니다(pitfalls 1장, #7).
const search = createAutoRagSearch({ libraryDir: join(config.workspaceDir, "library"), trace });
const app = createApp({ config, qwen, search, trace });

Bun.serve({
  // 이 컴퓨터에서만 접속됩니다. 학생 자료와 대화가 오가는 서버라 바깥에 열지 않습니다.
  hostname: "127.0.0.1",
  port: config.port,
  // 검색(15~25초)과 자료 확인(몇 분)이 기본 대기 시간 10초보다 오래 걸려 Bun의 최대값으로 늘립니다.
  idleTimeout: 255,
  fetch: app.fetch,
});

const stop = async () => {
  await search.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

console.log(`kokkok 서버: http://127.0.0.1:${config.port} (QWEN_MODE=${config.qwenMode})`);
