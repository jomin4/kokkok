// bun run dev: 로컬 서버(5174, 고치면 다시 시작)와 Vite 화면(5173)을 함께 띄웁니다. 하나가 끝나면 둘 다 끕니다.
const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

// 미리 보기 도구가 화면 주소로 PORT=5173을 넘기면 서버가 Vite 자리를 빼앗습니다. 그때는 .env의 PORT(기본 5174)를 쓰게 합니다.
const serverEnv: Record<string, string | undefined> = { ...process.env };
if (serverEnv.PORT === "5173") delete serverEnv.PORT;

const children = [
  Bun.spawn(["bun", "--watch", "src/server/index.ts"], {
    cwd: root,
    env: serverEnv,
    stdout: "inherit",
    stderr: "inherit",
    stdin: "ignore",
  }),
  Bun.spawn(["bun", "x", "vite"], { cwd: root, stdout: "inherit", stderr: "inherit", stdin: "ignore" }),
];

function stopAll() {
  for (const child of children) child.kill();
}

process.on("SIGINT", () => {
  stopAll();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stopAll();
  process.exit(0);
});

await Promise.race(children.map((child) => child.exited));
stopAll();
