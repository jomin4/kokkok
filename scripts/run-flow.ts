// bun run flow: 서버 없이 모으기 → 배우기 → 남기기를 한 번 돌립니다(docs/architecture.md "자료 하나가 지나가는 과정").
// QWEN_MODE가 fake면 가짜 Qwen, real이면 진짜 Qwen을 씁니다. 검색은 늘 AutoRAG Lite입니다.
import { join } from "node:path";
import { collectFolder, connectedFolder } from "../src/collect/collect";
import { recordSession } from "../src/graph/record";
import { syncMaterialNodes } from "../src/graph/vault";
import { loadConfig } from "../src/shared/config";
import { createQwen } from "../src/shared/qwen";
import { createAutoRagSearch } from "../src/shared/search-autorag";
import { createTrace } from "../src/shared/trace";
import { createSession, takeTurn } from "../src/tutor/session";

const topic = process.argv[2] ?? "곱의 미분법";
// 다섯 활동을 지나가는 학생의 답. 4단계 설명은 길이 기준(공백 빼고 40자)을 넘깁니다.
const answers = [
  "공식은 본 적 있는데 왜 그런지는 몰라요.",
  "각각 미분해서 곱하면 돼요.",
  "항이 두 개가 되어야 해요.",
  "곱의 미분은 한쪽씩 번갈아 미분해서 더해야 해요. 그래서 항이 두 개가 되고, 나머지 쪽은 그대로 곱해 둬요.",
  "곱은 번갈아 미분해서 더한다.",
  "함수 세 개가 곱해질 때의 미분",
];

const config = loadConfig();
const ws = config.workspaceDir;
const trace = createTrace(ws);
const qwen = createQwen(config, { trace });
const search = createAutoRagSearch({ libraryDir: join(ws, "library"), trace });
const started = Date.now();
const elapsed = () => `${((Date.now() - started) / 1000).toFixed(1)}초`;

try {
  const folder = connectedFolder(config);
  console.log(`QWEN_MODE=${config.qwenMode} · 학생 폴더 ${folder}`);

  const manifest = await collectFolder(folder, {
    workspaceDir: ws,
    qwen,
    search,
    trace,
    ocrTool: config.qwenMode === "real" ? config.ocrModel : qwen.model,
    onProgress: (p) => process.stdout.write(`\r모으기 ${p.phase} ${p.done}/${p.total}      `),
  });
  console.log(`\n모으기: 자료 ${manifest.files.length}개, 준비됨 ${manifest.files.filter((f) => f.status === "ready").length}개 (${elapsed()})`);
  const materials = syncMaterialNodes({ workspaceDir: ws, trace });
  console.log(`남기기: 자료만 있음 노드 ${materials.length}개`);

  const tutorDeps = { workspaceDir: ws, qwen, search, trace };
  let session = await createSession(tutorDeps, topic);
  console.log(`배우기: 세션 ${session.id} · ${session.step}단계`);
  for (const text of answers) {
    if (session.step >= 6) break;
    session = await takeTurn(tutorDeps, session.id, text);
    const last = session.turns[session.turns.length - 1];
    console.log(`  → ${session.step}단계 · 튜터: ${last && last.role === "tutor" ? last.question || last.say : ""}`);
  }
  if (session.step < 6) throw new Error(`정해 둔 답으로 끝내지 못했습니다(${session.step}단계에서 멈춤)`);

  const node = await recordSession({ workspaceDir: ws, qwen, trace }, session.id);
  console.log(`남기기: ${node.file} (${elapsed()})`);
  console.log(`처리 기록: ${join(ws, "trace")}`);
} finally {
  await search.close();
}
