# 당일 구현 계획

대회 개발 시간(13:20~18:00, 4시간 40분)에 Claude Code 세션 하나로 앱을 처음부터 만드는 순서입니다. 기획과 설계는 대회 전에 팀 세 사람이 함께 준비했습니다. 무엇을 만들지는 `docs/spec.md`, 어떻게 나눌지는 `docs/architecture.md`, 공통 형식은 `docs/contracts.md`가 기준입니다. 이 문서는 언제, 어떤 순서로 만드는지만 정합니다.

- 저장소: 개인 공개 저장소, `main` 브랜치 하나. 작업마다 커밋하고 바로 push합니다.
- 세션: 메인 세션 하나가 순서대로 진행합니다. 서로 다른 폴더의 일은 "나눠 맡기기"에 적힌 대로 서브에이전트에 동시에 맡겨 시간을 줄입니다. 공통 파일과 커밋은 메인 세션만 합니다.
- 사람: 작업 번호를 주고(`/task T3`), 끝날 때마다 결과를 훑습니다. T8에서는 QA 담당처럼 앱을 직접 써 보며 화면을 지적하고, T9에서는 Claude가 만든 데모 영상을 YouTube에 올립니다.

## 시간표

| 시각 | 작업 | 끝났을 때 확인할 것 |
|---|---|---|
| 12:10~13:20 | 준비: 압축 풀기, `bun install`, `.env`. API 키를 받으면 `.env`에 넣고 `QWEN_MODE=fake`로 둠 | `bun install`이 끝남 |
| 13:20~13:30 | **T0 저장소** | 공개 저장소에 준비물 첫 커밋이 올라감 |
| 13:30~13:50 | **T1 공통 기반** | `bun run check` 통과. `bun scripts/tools/qwen-check.ts`가 진짜 키로 OK |
| 13:50~14:10 | **T2 검색과 해설 가리기** | 샘플 자료 검색 결과 1건 이상 |
| 14:10~14:20 | **T3 서버와 화면의 틀** | `bun run dev`로 사이드바와 빈 화면 다섯 개 |
| 14:20~15:20 | **T4 세 모듈** (서브에이전트 셋 동시) | 각 모듈의 테스트 통과, 가짜 Qwen으로 모듈 단독 동작 |
| 15:20 | **중간 점검 (5분)** | 늦었으면 "줄이는 순서"대로 범위를 줄임 |
| 15:20~15:40 | **T5 서버 API와 흐름** | `bun run flow`가 노드 파일 하나를 만듦 |
| 15:40~16:20 | **T6 화면** (서브에이전트 셋 동시) | 화면에서 자료 연결 → 다섯 단계 → 그래프 노드 |
| 16:20~16:45 | **T7 진짜로 끝까지** | `QWEN_MODE=real`로 시연 대본이 통과. 여기서 기능 구현을 마침 |
| 16:45~17:15 | **T8 QA와 화면 다듬기** (사람이 써 보며 지적) | 지적한 것이 하나씩 고쳐져 커밋됨 |
| 17:15~17:25 | **T9-1 README** | `[채울 곳]` 가운데 영상 링크만 남음 |
| 17:25~17:40 | **T9-2 데모 영상 만들기** (먼저 어떻게 만들지 물음) | 2~3분 영상 파일 하나 |
| 17:40~17:47 | **T9-3 YouTube 올리기** (사람) | 일부 공개 링크 |
| 17:47~17:50 | **T9-4 링크 넣고 마무리** | README에 링크, 마지막 push |
| 17:50~18:00 | 제출 | 저장소 공개 상태, README, 영상 링크, CI 초록 |

시간이 밀려도 16:45에는 기능 구현을 멈추고 T8로, 17:15에는 무조건 T9로 넘어갑니다. 끝까지 도는 흐름 하나가 기능 여러 개보다 중요합니다(spec 1장).

## T0 저장소 (13:20~13:30)

- GitHub에 개인 공개 저장소 `kokkok`을 만들고(`gh repo create kokkok --public`), 이 폴더에서 `git init -b main`, 준비물 전체를 첫 커밋으로 올립니다. 제목 `docs: 대회 전 준비한 기획·설계 문서와 에이전트 설정`.
- `git push -u origin main`.
- 첫 커밋에는 코드가 없어 CI의 `bun run check`가 실패로 보입니다. T1이 push되면 정상이 됩니다.
- 완료 기준: 저장소 페이지에 `README.md`와 `docs/`가 보임. `.env`가 올라가지 않음(`git status`로 확인)

## T1 공통 기반 (13:30~13:50)

- 만들 것: `src/shared/types.ts`, `config.ts`, `trace.ts`, `explanation.ts`, `qwen.ts`, `qwen-fake.ts`, `qwen-errors.ts`, `qwen-real.ts`의 뼈대
- `qwen-real.ts` 뼈대: `openaiChat(config)`와 연결 확인 `checkConnection()`만 동작하고, 다섯 메서드는 "T4에서 연결합니다" 오류를 냅니다.
- 옮길 것: `docs/prompts/*.md` → `src/tutor/prompts/`, `samples/fake-ocr/*.md` → `src/shared/fake-data/ocr/` (가짜 OCR이 읽는 곳)
- 도구: `scripts/tools/qwen-check.ts` (연결 확인 문장 한 번, `docs/architecture.md`의 "Qwen 연결")
- 테스트: 처리 기록, 설정 기본값, 가짜 Qwen, 설명 길이 (`docs/test-checklist.md`의 해당 묶음)
- 완료 기준: `bun run check` 통과, `contracts.md`의 형식 이름과 필드가 그대로 있음. 키가 있으면 `qwen-check`가 응답을 받음

## T2 검색과 해설 가리기 (13:50~14:10)

- 만들 것: `src/shared/search.ts`, `search-fake.ts`, `search-autorag.ts`, `answer-key.ts`
- 지킬 것: `docs/pitfalls.md` 1장 전부(SPLADE 다시 만들기, `unsearched` 처리, 경로가 바뀐 색인, 미리 연결, 환경 변수)
- 도구: `scripts/tools/search-check.ts` (샘플 자료로 색인 후 "곱의 미분법" 검색, 결과 경로와 위치를 찍음), `scripts/tools/autorag-call.ts` (AutoRAG 원래 응답 보기)
- 첫 색인은 AutoRAG가 검색 엔진(MinSync, `jikji-cli`)을 `cargo install`로 빌드하느라 10분쯤 걸립니다. T2를 시작하자마자 시험용 자료 사본으로 첫 색인을 백그라운드로 돌려 두고, 그동안 가짜 검색으로 코드와 테스트를 씁니다. 빌드가 T2 안에 끝나지 않으면 T3로 넘어가고, 끝난 뒤 `search-check`로 확인합니다.
- 테스트: AutoRAG 결과 바꾸기, AutoRAG 검색, 해설 가리기 묶음
- 완료 기준: 샘플 자료로 검색 결과가 1건 이상(0건이면 SPLADE 확인), `bun run check` 통과

## T3 서버와 화면의 틀 (14:10~14:20)

- 만들 것: `src/server/index.ts`, `src/server/app.ts`(경로만 있고 501), `scripts/dev.ts`, `vite.config.ts`, `src/web/index.html`, `main.tsx`, `App.tsx`(`#` 주소로 화면 고르기), `api.ts`, `theme.ts`, `styles.css`, `components/Layout.tsx`(사이드바), `components/PenMascot.tsx`, `components/Marks.tsx`
- 옮길 것: `design/assets/*` → `src/web/assets/`
- 지킬 것: Vite 프록시는 `/api/`만(끝의 `/`), 서버는 `127.0.0.1`에서만, Bun 응답 대기 255초, 디자인 값은 `docs/modules/web.md`의 표 그대로, 아이콘 링크(`docs/pitfalls.md` 6장)
- 완료 기준: `bun run dev`로 사이드바(새 학습, 지식 그래프, 최근, 설정)와 빈 화면이 `#/learn`, `#/session/x`, `#/graph`, `#/settings`, `#/start`로 뜸. `docs/screens/01-learn.png`와 틀이 같음

## T4 세 모듈 (14:20~15:20)

세 모듈은 서로 import하지 않으므로 동시에 만들 수 있습니다. 다른 모듈의 결과가 필요하면 테스트에서 `workspace/`의 파일을 직접 만들어 씁니다.

**나눠 맡기기**: 서브에이전트 셋을 동시에 띄웁니다. 각자 자기 폴더만 고치고, `src/shared/`의 공통 파일(`types.ts`, `qwen.ts`, `qwen-real.ts`)은 고치지 않으며, 커밋하지 않습니다. 진짜 Qwen 메서드는 "보낼 요청과 거르는 규칙"을 보고서로 돌려주게 하고, 메인 세션이 `qwen-real.ts`에 차례로 넣습니다. 셋이 끝나면 메인 세션이 `bun run check`를 돌리고 모듈별로 커밋 세 개를 남깁니다.

### T4-collect 모으기 (서브에이전트 1)

- 만들 것: `src/collect/kind.ts`(종류 가리기), `ocr-text.ts`(OCR 글 정리), `concept-names.ts`(이름 맞추기), `collect.ts`(폴더 읽기, 사본, 해시, manifest, 색인 요청, 진행 상황)
- 진짜 Qwen: `ocr`, `tagConcepts` (`docs/modules/collect.md`)
- 테스트 먼저: 종류별 분기, 원본 보호(spec 9.3). 이어서 폴더 처리, OCR 글 정리, 개념 이름 묶음
- 지킬 것: `docs/pitfalls.md` 2장 전부. 개념 이름 공백 정리는 남기기와 같은 규칙(`docs/pitfalls.md` 4장 첫 항목)
- 완료 기준: 샘플 폴더(`samples/학교자료`)를 읽으면 PDF 2개 준비됨, 사진 2개 글로 바뀜(가짜 OCR), 메모 준비됨, 영상 "아직 읽지 못함", 해설 PDF는 해설로 표시. 학생 폴더의 파일 목록과 해시가 그대로

### T4-tutor 배우기 (서브에이전트 2)

- 만들 것: `src/tutor/steps.ts`(상태 흐름), `rules.ts`(규칙 검사), `session.ts`(세션 만들기와 턴), `src/shared/tutor-prompt.ts`(메시지 조립과 응답 검사. 배우기만 쓰는 파일이라 이 서브에이전트가 만듦)
- 진짜 Qwen: `tutorReply`, `revealsAnswer` (`docs/modules/tutor.md`의 "진짜 튜터 호출", "답 판정 호출")
- 테스트 먼저: 규칙 검사, 상태 흐름(spec 9.3). 이어서 다시 만들기, 세션, 답 판정, 지시문 조립 묶음
- 지킬 것: `docs/pitfalls.md` 3장 전부. 특히 다시 만들기 두 번 뒤 안전한 문장, 5단계 넘기기, 2단계 "모르겠어요", 설명 길이 공백 제외
- 완료 기준: 가짜 Qwen으로 세션 하나가 1단계에서 6(완료)까지 가고, 세션 파일의 기록 칸이 모두 참. 답을 졸라도 규칙 검사가 막음

### T4-graph 남기기 (서브에이전트 3)

- 만들 것: `src/graph/node.ts`(이해 수준, 파일 이름, 노드 글), `vault.ts`(노드·목차·일지 쓰기, 자료만 있음 노드, 그래프 읽기), `record.ts`(세션 하나 기록)
- 진짜 Qwen: `matchConcept` (`docs/modules/graph.md`의 "진짜 matchConcept 호출")
- 테스트 먼저: 노드 쓰기(spec 9.3: 학생 설명이 그대로, 다시 공부하면 이전 기록으로, 수준이 내려가지 않음). 이어서 남기기 묶음
- 지킬 것: `docs/pitfalls.md` 4장 전부
- 완료 기준: 테스트용 세션 파일로 노드가 생기고 `index.md`에 한 줄, 같은 개념을 두 번 기록해도 노드 하나

메인 세션이 합칠 때: 개념 이름 공백 정리 함수가 두 모듈에 따로 생겼으면 `src/shared/`의 한 함수로 모읍니다. 서브에이전트가 보고한 진짜 Qwen 요청을 `qwen-real.ts`에 넣고, 가짜 `chat`으로 요청 모양을 확인하는 테스트를 더합니다.

## T5 서버 API와 흐름 (15:20~15:40)

- `src/server/app.ts`의 모든 경로(`docs/architecture.md`의 "API" 표와 오류 문장)
- 세션당 한 번에 하나만 처리(409), 끝났는데 기록이 실패한 세션은 다시 보내면 기록부터
- `scripts/run-flow.ts`(`bun run flow`): 서버 없이 모으기 → 배우기 → 남기기를 한 번
- 테스트: 서버 API 묶음
- 완료 기준: `bun run flow`가 노드 파일 하나를 만들고 처리 기록이 남음

## T6 화면 (15:40~16:20)

**나눠 맡기기**: 서브에이전트 셋을 동시에 띄웁니다. 각자 아래 파일만 만들고, `App.tsx`, `api.ts`, `styles.css`, `theme.ts`, `Layout.tsx`는 고치지 않으며(필요한 변경은 보고), 커밋하지 않습니다. 메인 세션이 공통 파일을 고치고 브라우저로 확인한 뒤 화면별로 커밋합니다.

### T6-settings 설정과 시작 단계 (서브에이전트 1)

- `pages/LibraryPage.tsx`, `components/FolderPicker.tsx`, `progress.ts` (`docs/screens/05-settings.png`)
- `pages/StartPage.tsx`, `start-script.ts`(문장은 `docs/ui-copy.md`), `start-flow.ts`, `start-gate.ts` (`docs/screens/prototype/collect.gif`)
- 완료 기준: 폴더를 고르면 진행 표시가 돌고 파일별 상태와 개념이 나옴. 처리 과정 보기에 처리 기록이 보임

### T6-session 새 학습과 학습 세션 (서브에이전트 2)

- `pages/HomePage.tsx`, `pages/SessionPage.tsx`, `components/ConversationView.tsx`, `Whiteboard.tsx`, `PenMascot.tsx`, `BoardParts.tsx`, `ReadText.tsx`, `math-text.ts`, `remember.ts` (`docs/screens/01-learn.png`, `02-session.png`, `03-session-done.png`, `prototype/board.gif`)
- 완료 기준: 새 학습에서 시작해 다섯 단계를 화면에서 마치고, 가운데 칠판에 근거 자료가 뜨고 근거 번호를 누르면 칠판이 그 자료로 바뀌고, 마치면 "지식 그래프에 기록됨"과 그래프로 가는 단추

### T6-graph 지식 그래프 (서브에이전트 3)

- `graph-layout.ts`, `pages/GraphPage.tsx` (`docs/screens/04-graph.png`, `prototype/graph.gif`)
- 테스트: 화면 로직 묶음의 그래프 배치 항목
- 완료 기준: 수준별 개수, 범례, 실선·점선, 노드를 누르면 오른쪽에 "내 설명 · 내가 쓴 그대로"

## T7 진짜로 끝까지 (16:20~16:45)

- `/verify-flow real`: `.env`를 `QWEN_MODE=real`로, `workspace/`를 지운 뒤 처음부터 시작 단계에서 샘플 폴더 연결 → 학습 하나 끝까지 → 그래프 확인
- 시연 대본: 답을 조름(거절), 근거 없는 질문(주의 표시), 해설 자료(화면에 안 보임), 학생 설명(그대로 저장)
- 바깥 호출을 처음 실제로 부른 곳은 보낸 것과 받은 것을 `docs/modules/`에 적음(키는 적지 않음)
- 고칠 것은 하나씩 `fix(...)` 커밋으로
- 여기까지가 기능 구현입니다. 이 뒤로는 새 기능을 더하지 않고 고치고 다듬기만 합니다.

## T8 QA와 화면 다듬기 (16:45~17:15)

사람이 QA 담당처럼 앱을 처음부터 써 보며 지적하고, 세션이 하나씩 고칩니다. `/qa`로 시작합니다.

- 세션이 `bun run dev`를 띄우고 브라우저 창을 엽니다. 사람은 시작 단계부터 학습 하나, 그래프, 설정까지 직접 눌러 봅니다.
- 사람이 지적하면("세션 화면의 질문 글자가 너무 작아요", "그래프 노드가 겹쳐요") 세션은 한 번에 하나씩:
  1. 어디를 고칠지(파일과 이유)를 한 줄로 말하고
  2. 고친 뒤 브라우저로 확인하고 `bun run check`
  3. `fix(web): …` 커밋, push
  4. 남은 지적 목록을 짧게 보여 줌
- 디자인 값(`docs/modules/web.md`)과 네 원칙을 깨는 지적이면 고치기 전에 그 점을 말하고 묻습니다. 새 기능 요청이면 "제출 뒤로 미룸"에 적고 넘어갑니다.
- 17:15가 되면 남은 지적은 README의 "한계와 다음 계획"으로 넘기고 T9로 갑니다.

## T9 제출물 (17:15~17:50)

순서가 중요합니다. README를 먼저 끝내고, 영상을 만들어 올린 뒤, 링크만 넣고 마칩니다.

### T9-1 README (17:15~17:25)

- `/fill-readme`: README의 `[채울 곳]`을 채움. 숫자(작업 수, 당일 커밋 수, 테스트 수)는 그 시각에 다시 셈
- README 설명 그림(`docs/images/00-hero.png`~`05-build-process.png`)은 대회 전에 만들어 넣어 둠. 당일에 뺀 기능이 그림에 있으면 사람에게 알리고, 다시 만들지는 사람이 정함
- 화면 사진과 GIF를 최종 화면으로 다시 찍어 `docs/images/`에 넣음(영상 녹화 스크립트로 같이 찍어도 됨)
- 영상 링크 자리 하나만 `[채울 곳]`으로 남기고 커밋, push

### T9-2 데모 영상 만들기 (17:25~17:40)

이 단계의 대본과 영상 구성은 미리 정하지 않습니다. 그때의 화면과 결과물에 맞추기 위해서입니다. `/demo-video`로 시작하면 세션이 만들기 전에 먼저 묻습니다.

- 세션이 먼저 물을 것: 보여 줄 장면과 순서, 학생 역할로 입력할 문장, 자막을 넣을지와 문구, 목표 길이, 진짜 Qwen으로 찍을지, 기다리는 구간을 자를지
- 답을 받으면 세션이 녹화 스크립트(`scripts/demo/record.ts`)를 쓰고, 이 노트북의 Edge로 앱을 눌러 가며 녹화합니다. 스크립트는 `src/`를 고치지 않고, 단추 이름과 역할로 화면을 찾습니다.
- 결과: `demo-out/` 아래 영상 파일 하나. 영상 파일은 git에 올리지 않습니다(스크립트는 커밋).
- 세션은 영상 길이와 장면별 시작 시각을 알려 줍니다. 사람은 영상을 한 번 훑어보고 API 키나 개인 정보가 화면에 없는지 확인합니다.
- 17:40까지 영상이 나오지 않으면: 사람이 `Win + Alt + R`(Xbox Game Bar)로 직접 녹화합니다.

### T9-3 YouTube 올리기 (17:40~17:47, 사람)

- 사람이 YouTube Studio에서 직접 올립니다. 세션은 올리지 않습니다.
- 공개 범위 "일부 공개", 제목 `kokkok · 답을 주지 않는 AI 튜터 (Build with Qwen: AutoRAG Hackathon 2026)`. 설명란 문구는 `/demo-video`가 만들어 줍니다(저장소 링크 포함).
- 올린 링크를 세션에 줍니다.

### T9-4 링크 넣고 마무리 (17:47~17:50)

- 세션이 README의 영상 링크 자리를 채우고 남은 `[채울 곳]`이 없는지 확인, `bun run check`, `docs(readme): 데모 영상 링크` 커밋, push.
- 저장소가 공개인지, README 맨 위에 영상 링크가 보이는지, CI가 초록인지 보고 제출합니다.

## 줄이는 순서

15:20 점검에서 늦었으면 아래부터 뺍니다. 위쪽일수록 먼저 뺍니다.

1. 좁은 창과 휴대폰 폭 배치
2. 시작 단계 화면(대신 설정에서 폴더 연결. 시작 단계로 보내는 문지기도 끔)
3. 폴더 고르기 창(대신 경로를 적는 입력 칸)
4. 설정 화면의 처리 과정 보기
5. 사진 OCR의 손글씨 가리기(사진은 모두 읽음)

끝까지 빼지 않는 것: 네 원칙, 튜터 규칙 여섯 가지, 다섯 단계 흐름, 근거 칠판, 지식 그래프, 처리 기록.

## Claude Code에 맡기는 방법

- 작업 하나를 시작할 때: `/task T4`처럼 작업 번호를 줍니다. 명령이 이 문서의 해당 절과 관련 문서를 읽고, 나눠 맡기기가 있으면 서브에이전트를 띄우고, 테스트부터 씁니다.
- 끝날 때: `bun run check` 통과 → 스스로 검토 → 커밋 → `git push origin main`.
- T7 이후는 전용 명령을 씁니다: T7 `/verify-flow real`, T8 `/qa`, T9-1 `/fill-readme`, T9-2·T9-4 `/demo-video`.
- 대화가 길어지면 작업 사이에 컨텍스트를 정리해도 됩니다. 다음 작업은 이 문서와 커밋 기록만 보고 이어갈 수 있게 작업마다 커밋해 둡니다.
