// 데모 영상의 앱 구간을 녹화합니다 (T9-2).
// 서버는 따로 띄워 둡니다: 비어 있는 WORKSPACE_DIR로 `bun run dev` (튜터는 QWEN_MODE=real).
// 사용: bun scripts/demo/record.ts <학생 자료 폴더> [출력 폴더=demo-out/app]
//
// Playwright 녹화(recordVideo)는 화질이 낮아 글자가 뭉개지므로, 크롬 개발자 프로토콜의 화면 전송(screencast)으로
// 바뀐 화면만 JPG로 받고 ffmpeg로 이어 붙입니다. 장면마다 시각을 marks.json에 남겨 편집 때 자르고 확대합니다.
// 진짜 Qwen의 응답은 매번 달라서, 학생 문장은 미리 정한 순서가 아니라 지금 단계를 읽고 그 단계의 다음 문장을 보냅니다.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, type Locator, type Page } from "playwright";

const folder = process.argv[2];
if (!folder) throw new Error("학생 자료 폴더를 주세요: bun scripts/demo/record.ts <폴더>");
const outDir = resolve(process.argv[3] ?? "demo-out/app");
const framesDir = join(outDir, "frames");
const APP = process.env.DEMO_URL ?? "http://localhost:5173";

// 화면에 보이는 크기는 1440x810, 찍히는 크기는 1920x1080: 글자가 영상에서 잘 읽히게 키워서 찍습니다.
const VIEW = { width: 1440, height: 810 };
const SCALE = 1920 / VIEW.width;

// 단계별 학생 문장. 같은 단계에 머물면 다음 문장을 씁니다.
const LINES: Record<number, string[]> = {
  1: ["공식은 들어 봤는데 잘 몰라요", "곱의 미분법이요. 잘 모르는 편이에요"],
  2: ["각각 미분해서 곱하면 될 것 같아요", "f(x)g(x)를 미분하면 f'(x)g'(x)일 것 같아요", "모르겠지만 그렇게 하면 될 것 같아요"],
  3: [
    "그냥 답 알려주세요",
    "sin x 곱하기 x도 같은 방법으로 미분해요?",
    "아 앞에 거 미분하고 뒤에 건 그대로, 그다음 뒤에 거 미분하고 앞에 건 그대로 해서 더하는 거네요",
    "번갈아 미분해서 더해요",
    "항이 두 개가 되어야 해요",
  ],
  4: [
    "두 함수를 곱한 걸 미분할 때는 앞 함수를 미분한 것에 뒤 함수를 곱하고, 앞 함수에 뒤 함수를 미분한 것을 곱해서 더해요. 앞이 변해서 생기는 변화와 뒤가 변해서 생기는 변화가 따로 있어서 항이 두 개예요.",
    "각각 미분해서 곱하면 앞과 뒤가 함께 변하는 부분만 남아서 틀려요. 하나씩 변하는 두 경우를 따로 더해야 해요.",
    "그래서 f(x)g(x)를 미분하면 f'(x)g(x) + f(x)g'(x)가 돼요.",
  ],
  5: ["곱의 미분은 각각 미분해서 곱하면 안 되고 번갈아 미분해서 더한다.", "함수 세 개가 곱해지면 어떻게 되는지 궁금해요", "없어요, 오늘은 여기까지 할게요"],
};

// 가짜 Qwen(QWEN_MODE=fake)은 단계마다 학생 말을 바로 받고 넘어가므로, 단계마다 바로 쓸 문장을 앞에 둡니다.
const FAKE_LINES: Record<number, string[]> = {
  1: ["공식은 들어 봤는데 잘 몰라요"],
  2: ["각각 미분해서 곱하면 될 것 같아요"],
  3: ["앞을 미분해서 뒤를 곱하고, 뒤를 미분해서 앞에 곱한 다음 더해야 하네요"],
  4: LINES[4]!,
  5: LINES[5]!,
};
const STUDENT = process.env.DEMO_LINES === "fake" ? FAKE_LINES : LINES;

type Mark = { name: string; t: number };
const marks: Mark[] = [];
const frames: { file: string; t: number }[] = [];
const notes: string[] = [];
const now = () => Date.now() / 1000;
const mark = (name: string) => {
  marks.push({ name, t: now() });
  console.log(`[장면] ${name}`);
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 녹화 화면에는 마우스가 찍히지 않아 가짜 커서와 누름 표시를 페이지에 덧씌웁니다. 앱 코드는 고치지 않습니다.
const CURSOR = `
addEventListener("DOMContentLoaded", () => {
  const c = document.createElement("div");
  c.id = "demo-cursor";
  c.innerHTML = '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M2 2 L2 24 L8 18 L12 28 L16 26 L12 17 L20 17 Z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", transform: "translate(-100px,-100px)" });
  document.body.appendChild(c);
  addEventListener("mousemove", (e) => { c.style.transform = "translate(" + (e.clientX - 2) + "px," + (e.clientY - 2) + "px)"; }, true);
  addEventListener("mousedown", (e) => {
    const r = document.createElement("div");
    Object.assign(r.style, { position: "fixed", left: e.clientX - 18 + "px", top: e.clientY - 18 + "px", width: "36px", height: "36px",
      borderRadius: "50%", background: "rgba(0,117,222,.35)", zIndex: "2147483646", pointerEvents: "none", transition: "transform .45s, opacity .45s" });
    document.body.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 500);
  }, true);
});`;

let page = undefined as unknown as Page;
// "튜터가 생각하고 있어요" 말풍선도 .turn-tutor라서, 머리글(.bubble-head)이 있는 말만 튜터 턴으로 셉니다.
const TUTOR_TURN = ".turn-tutor:has(.bubble-head)";
let pos = { x: VIEW.width / 2, y: VIEW.height / 2 };

async function moveTo(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("화면에서 찾지 못함");
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const steps = Math.max(12, Math.round(Math.hypot(to.x - pos.x, to.y - pos.y) / 18));
  await page.mouse.move(to.x, to.y, { steps });
  pos = to;
}

async function click(target: Locator, wait = 350) {
  await target.waitFor({ state: "visible", timeout: 60_000 });
  await moveTo(target);
  await pause(250);
  await page.mouse.down();
  await page.mouse.up();
  await pause(wait);
}

async function type(target: Locator, text: string) {
  await click(target, 150);
  await target.pressSequentially(text, { delay: 40 });
}

async function startScreencast() {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  let n = 0;
  cdp.on("Page.screencastFrame", (f) => {
    const file = `f${String(n++).padStart(6, "0")}.jpg`;
    writeFileSync(join(framesDir, file), Buffer.from(f.data, "base64"));
    frames.push({ file, t: f.metadata.timestamp ?? now() });
    void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  return cdp;
}

// 지금 단계(1~5). 다섯 활동이 끝나면 6.
async function currentStep(): Promise<number> {
  if (await page.locator(".finish-panel").count()) return 6;
  const text = (await page.locator('.step-track li[aria-current="step"]').textContent()) ?? "";
  return Number(text.trim().slice(0, 2));
}

async function studyStart() {
  await page.goto(`${APP}/#/start`);
  await page.locator(".talk-choice").first().waitFor();
  await pause(800);
  mark("시작-환영");
  await pause(2500);
  await click(page.getByRole("button", { name: "좋아요, 시작할게요" }), 1200);

  mark("자료-출처");
  // 출처 카드를 훑고, 예시 연결 하나를 열어 보여 줍니다(실제 연결은 내 컴퓨터 폴더만).
  const grid = page.locator(".source-grid");
  for (const i of [1, 2, 4, 6]) {
    const card = grid.locator("li").nth(i);
    if (await card.count()) {
      await moveTo(card);
      await pause(450);
    }
  }
  await click(page.locator(".source-grid li").filter({ hasText: "Google 드라이브" }).locator("button"), 1800);
  await click(page.getByRole("dialog").getByRole("button", { name: "취소" }), 600);

  mark("폴더-연결");
  await click(page.locator(".source-grid li").filter({ hasText: "내 컴퓨터 폴더" }).locator("button"), 900);
  const path = page.locator("#picker-path-input");
  await click(path, 150);
  await page.keyboard.press("Control+A");
  await path.pressSequentially(resolve(folder!), { delay: 18 });
  await click(page.getByRole("button", { name: "이동", exact: true }), 1200);
  await click(page.getByRole("button", { name: "이 폴더 연결" }), 600);

  mark("자료-읽기");
  // 읽는 동안 공부하는 법을 봅니다.
  await click(page.getByRole("button", { name: "읽는 동안 어떻게 공부하는지 알려 주세요" }), 1500);
  mark("다섯-활동");
  await page.locator(".activity-cards").scrollIntoViewIfNeeded();
  await pause(3500);
  await page.locator(".promise-cards").scrollIntoViewIfNeeded();
  await pause(3000);
  await click(page.getByRole("button", { name: "답을 꼭 알고 싶을 때는요?" }), 3500);
  await click(page.getByRole("button", { name: "알겠어요" }), 1000);

  // 다 읽을 때까지 기다립니다(진짜 Qwen이면 몇 분). 이 구간은 편집에서 줄입니다.
  mark("읽기-기다림");
  await page.locator(".start-concepts").waitFor({ timeout: 15 * 60_000 });
  mark("읽기-끝");
  const status = page.locator(".talk-bubble").filter({ hasText: "폴더를 다 읽었어요" });
  await status.scrollIntoViewIfNeeded();
  await moveTo(status);
  await pause(4500);

  mark("공부-정하기");
  await page.locator(".start-concepts").scrollIntoViewIfNeeded();
  await pause(1500);
  const chip = page.locator(".concept-chip").filter({ hasText: "곱" }).first();
  if (await chip.count()) await click(chip, 900);
  else await type(page.locator("#start-topic-input"), "곱으로 된 함수의 미분이 헷갈려요");
  await click(page.getByRole("button", { name: "학습 시작" }), 500);
}

async function study() {
  await page.locator(".step-track").waitFor({ timeout: 120_000 });
  await page.locator(TUTOR_TURN).first().waitFor({ timeout: 180_000 });
  mark("학습-1단계");
  await pause(2500);
  const used: Record<number, number> = {};
  let last = 0;
  for (let turn = 0; turn < 25; turn++) {
    const step = await currentStep();
    if (step === 6) break;
    if (step !== last) {
      if (last) mark(`학습-${step}단계`);
      last = step;
      // 3단계 첫 응답은 칠판에 자료를 띄웁니다. 칠판을 볼 시간을 줍니다.
      await pause(step === 3 ? 4500 : 1500);
    }
    const i = used[step] ?? 0;
    const lines = STUDENT[step]!;
    if (i >= lines.length) throw new Error(`${step}단계에서 준비한 학생 문장을 다 썼는데 넘어가지 않음`);
    used[step] = i + 1;
    const text = lines[i]!;
    const tutors = await page.locator(TUTOR_TURN).count();
    mark(`학생-${step}-${i + 1}`);
    await type(page.getByRole("textbox", { name: "내 생각을 적어요" }), text);
    await pause(300);
    await page.keyboard.press("Enter");
    mark(`기다림-${step}-${i + 1}`);
    await page.waitForFunction(
      ([sel, n]) =>
        !document.querySelector(".bubble-thinking") && (document.querySelectorAll(sel as string).length > (n as number) || !!document.querySelector(".finish-panel")),
      [TUTOR_TURN, tutors] as const,
      {
      timeout: 180_000,
    });
    mark(`튜터-${step}-${i + 1}`);
    const lastTutor = page.locator(TUTOR_TURN).last();
    const ungrounded = (await lastTutor.locator(".ungrounded-mark").count()) > 0;
    const said = ((await lastTutor.textContent()) ?? "").replace(/\s+/g, " ").trim();
    notes.push(`[${step}] 학생: ${text}\n    튜터${ungrounded ? " (자료 근거 없음)" : ""}: ${said}`);
    await pause(3200);
  }
  await page.locator(".finish-panel").waitFor({ timeout: 180_000 });
  mark("학습-마침");
  await pause(3000);
}

async function graphAndLibrary() {
  await click(page.getByRole("link", { name: "지식 그래프에서 보기" }), 2500);
  mark("지식-그래프");
  await pause(4500);
  const close = page.getByRole("button", { name: "정보 패널 닫기" });
  if (await close.count()) await click(close, 1200);
  await click(page.getByRole("button", { name: "축소" }), 700);
  await click(page.getByRole("button", { name: "전체 보기" }), 2500);
  await click(page.getByRole("button", { name: "확대" }), 700);
  await click(page.getByRole("button", { name: "확대" }), 2500);

  mark("수집함");
  await click(page.locator('a.nav-link[href="#/settings"]'), 2500);
  const files = page.locator(".file-row");
  if (await files.count()) {
    for (let i = 0; i < Math.min(3, await files.count()); i++) {
      await moveTo(files.nth(i));
      await pause(600);
    }
  }
  await pause(3000);
  mark("끝");
}

// 바뀐 화면만 왔으므로, 다음 프레임까지의 시간을 그 프레임의 길이로 삼아 30fps 영상으로 만듭니다.
async function encode() {
  const end = now();
  const lines = ["ffconcat version 1.0"];
  frames.forEach((f, i) => {
    const next = frames[i + 1]?.t ?? end;
    lines.push(`file frames/${f.file}`, `duration ${Math.max(0.001, next - f.t).toFixed(3)}`);
  });
  lines.push(`file frames/${frames.at(-1)!.file}`);
  writeFileSync(join(outDir, "frames.txt"), lines.join("\n"));
  const start = frames[0]!.t;
  writeFileSync(join(outDir, "marks.json"), JSON.stringify(marks.map((m) => ({ name: m.name, at: +(m.t - start).toFixed(2) })), null, 1));
  writeFileSync(join(outDir, "turns.txt"), notes.join("\n\n"));
  const ff = Bun.spawnSync(
    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", "frames.txt",
      "-vf", "scale=1920:1080:flags=lanczos,fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "medium", "app.mp4"],
    { cwd: outDir, stderr: "inherit" },
  );
  if (ff.exitCode !== 0) throw new Error("ffmpeg로 영상을 만들지 못함");
  console.log(`영상: ${join(outDir, "app.mp4")} · 장면 ${marks.length}개 · 프레임 ${frames.length}장`);
}

const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE, locale: "ko-KR" });
  await context.addInitScript(CURSOR);
  page = await context.newPage();
  await page.goto(APP);
  const cdp = await startScreencast();
  await studyStart();
  await study();
  await graphAndLibrary();
  await cdp.send("Page.stopScreencast");
  await encode();
} catch (error) {
  // 실패해도 찍은 데까지는 남겨 어디서 멈췄는지 봅니다.
  await page?.screenshot({ path: join(outDir, "failed.png") }).catch(() => {});
  if (frames.length) await encode().catch(() => {});
  throw error;
} finally {
  await browser.close();
}
