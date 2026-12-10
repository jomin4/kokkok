// 검색 확인: 학생 폴더의 문서를 workspace/library/에 복사하고(원본은 읽기만), 색인을 갱신한 뒤 검색 결과의 경로와 위치를 찍습니다.
// 우리 코드(Search 인터페이스)를 거칩니다. AutoRAG의 원래 응답은 autorag-call.ts로 봅니다.
// 실행: bun scripts/tools/search-check.ts "곱의 미분법" [--skip-refresh]
// 사진과 음성은 OCR이 필요해서 복사하지 않습니다(모으기에서 처리).
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { loadConfig } from "../../src/shared/config";
import { createAutoRagSearch } from "../../src/shared/search-autorag";
import { createTrace } from "../../src/shared/trace";

const DOCUMENT_EXTENSIONS = new Set([".pdf", ".hwp", ".hwpx", ".docx", ".pptx", ".md", ".txt"]);

const args = process.argv.slice(2);
const skipRefresh = args.includes("--skip-refresh");
const query = args.find((a) => !a.startsWith("--")) ?? "곱의 미분법";

const config = loadConfig();
const libraryDir = join(config.workspaceDir, "library");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

if (!skipRefresh) {
  let copied = 0;
  for (const file of walk(config.studentFolder)) {
    if (!DOCUMENT_EXTENSIONS.has(extname(file).toLowerCase())) continue;
    const target = join(libraryDir, relative(config.studentFolder, file));
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
    copied += 1;
  }
  console.log(`복사한 문서: ${copied}개 → ${libraryDir}`);
}

const search = createAutoRagSearch({ libraryDir, trace: createTrace(config.workspaceDir) });
try {
  if (!skipRefresh) {
    const started = performance.now();
    await search.refresh();
    console.log(`색인 갱신: ${Math.round(performance.now() - started)}ms`);
  }
  const started = performance.now();
  const hits = await search.search(query, 5);
  console.log(`검색 "${query}": ${hits.length}건, ${Math.round(performance.now() - started)}ms`);
  for (const hit of hits) {
    console.log(`  [${hit.number}] ${hit.path} · ${hit.where}  ${hit.content.replace(/\s+/g, " ").slice(0, 60)}`);
  }
  if (hits.length === 0) {
    console.log("0건입니다. 처리 기록의 index 줄에서 sparseEnabled나 sparseError를 확인하세요(docs/autorag.md #97).");
  }
} finally {
  await search.close();
}
