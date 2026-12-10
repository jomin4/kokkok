# 시작하기 (사람용)

이 폴더는 Build with Qwen: AutoRAG Hackathon 2026 당일에 압축을 풀고 Claude Code를 붙여 kokkok을 처음부터 만들기 위한 준비물입니다. 서비스 코드는 들어 있지 않습니다. 주최 측이 허락한 기획·설계 문서, 와이어프레임, 시험용 자료, Claude Code 설정만 있습니다.

## 들어 있는 것

| 위치 | 내용 |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Claude Code(메인 세션과 서브에이전트)가 따르는 규칙. `main` 하나, 작업마다 커밋·push |
| `.claude/settings.json` | 자주 쓰는 명령의 허용(`git push origin main` 포함)과 막을 명령(강제 push, `reset --hard`, `rebase`, `.env` 읽기) |
| `.claude/commands/` | `/task <작업 번호>`(문서 읽기 → 서브에이전트 나눠 맡기기 → 테스트 먼저 → 구현 → 커밋·push), `/verify-flow`(T7), `/qa`(T8), `/fill-readme`(T9-1), `/demo-video`(T9-2·T9-4) |
| `docs/build-plan.md` | 당일 시간표, 작업 번호 T0~T9, 완료 기준, 나눠 맡기기, 줄이는 순서 |
| `docs/spec.md` | 기획과 명세 (프로토타입에서 바뀐 곳은 "키트 정리") |
| `docs/architecture.md`, `docs/contracts.md` | 폴더·파일·함수 이름, 공통 형식, API |
| `docs/modules/` | 모듈별 동작과 실제 Qwen·AutoRAG 요청·응답 예시 |
| `docs/pitfalls.md` | 프로토타입에서 이미 겪은 함정 43개 |
| `docs/test-checklist.md` | 테스트로 옮길 동작 329개 |
| `docs/wireframes.md`, `docs/screens/`, `docs/ui-copy.md` | 화면 사진, 틀, 문장 |
| `docs/prompts/` | 튜터 지시문 초안 (T1에서 `src/tutor/prompts/`로 옮김) |
| `docs/images/` | README 설명 그림 여섯 장(ChatGPT로 미리 만듦, 이미 README에 들어 있음)과 `brand/` 펜 캐릭터·글자 로고. GIF와 화면 사진은 당일에 찍어 여기 넣음 |
| `design/assets/` | 글자 로고, 펜 캐릭터 그림 (T3에서 `src/web/assets/`로 옮김) |
| `samples/` | 직접 만든 시험용 자료 |
| `README.md` | 제출용 README 틀. `[채울 곳]`을 4단계에 채움 |
| `package.json`, `bun.lock`, `tsconfig.json`, `.env.example`, `.gitignore`, `.github/workflows/ci.yml` | 실행 환경과 CI(main에 push할 때 `bun run check`) |

## 대회 당일

개발과 영상 녹화는 모두 이 노트북에서 합니다. 저장소 이름은 `kokkok`(개인 공개 저장소)입니다.

| 시각 | 할 일 |
|---|---|
| 12:10~13:20 | 자리 잡기, 압축을 빈 폴더에 풀기, `bun install`, `.env` 만들기(`Copy-Item .env.example .env`). API 키를 받으면 `.env`에 넣고 `QWEN_MODE=fake`로 둠 |
| 13:20 | GitHub에 개인 공개 저장소 `kokkok`을 만들고(`gh repo create kokkok --public`), 압축을 푼 폴더에서 `claude`를 띄워 `/task T0` |
| 13:30~ | `/task T1` → `T2` → `T3` → `T4` → `T5` → `T6`. 작업이 끝날 때마다 결과를 훑고 다음 번호를 줌 |
| 15:20 | 중간 점검 5분: 늦었으면 "줄이는 순서"대로 뺌 |
| 16:20 | `/task T7` (`/verify-flow real`). 여기까지가 기능 구현. |
| 16:45 | `/qa`: 내가 QA처럼 앱을 써 보며 화면을 지적하고, 세션이 하나씩 고쳐 커밋 |
| 17:15 | `/fill-readme`: README 마무리(영상 링크 자리만 남김) |
| 17:25 | `/demo-video`: 세션이 장면, 입력 문장, 자막, 길이를 먼저 묻고, 답하면 이 노트북의 Edge로 녹화해 `demo-out/`에 영상 파일 |
| 17:40 | 내가 YouTube Studio에 일부 공개로 올리고 링크를 세션에 줌 |
| 17:47 | 세션이 README에 링크를 넣고 마지막 push |
| 17:50 | 제출: 저장소 링크와 영상 링크. CI 초록 확인 |

기다리는 동안 할 일: 영상에서 보여 줄 장면 후보 메모(`/demo-video`가 물을 때 답할 것). 발표는 README를 띄워 놓고 합니다.

## 지킬 것

- 대회 전에 짠 코드를 가져오거나 붙여 넣지 않습니다. 원래 저장소(hint-tutor)는 대회 중에 열지 않습니다.
- API 키는 `.env`에만 둡니다. 공개 저장소라 커밋, README, 화면 사진, 데모 영상에 나오지 않게 합니다.
