# 구조

만들 코드의 구조입니다. 대회 전에 프로토타입으로 끝까지 돌려 보고 확정한 설계라, 파일 이름과 함수 이름까지 이대로 만듭니다. 무엇을 만들지는 `docs/spec.md`가 기준이고, 이 문서는 어떻게 나눌지를 정합니다. 모듈 안쪽은 `docs/modules/`, 공통 형식은 `docs/contracts.md`에 있습니다.

이 폴더의 문서에서 "지금", "지금 코드"는 대회 전 프로토타입을 가리킵니다. 당일에 만들 코드가 그 동작에 닿아야 합니다.

## 한 장으로 보기

```
학생 폴더 (읽기만)
   │
   ▼
모으기 src/collect ──► workspace/manifest.json, workspace/library/ (+ 색인)
                              │ 파일로만 이어짐
                              ▼
배우기 src/tutor ────► workspace/sessions/<id>.json
                              │ 파일로만 이어짐
                              ▼
남기기 src/graph ────► workspace/vault/ (개념 노드, 목차, 일지)

src/server  세 모듈을 부르는 유일한 곳 (API)
src/shared  Qwen과 검색의 인터페이스, 처리 기록, 파일 형식
src/web     화면. 서버의 API만 부름
```

지키는 의존 방향:

- `collect`, `tutor`, `graph`는 서로를 import하지 않고 `shared`만 씁니다. 다른 모듈의 결과가 필요하면 `workspace/`의 파일을 읽습니다.
- 세 모듈을 차례로 부르는 일은 `src/server/app.ts`만 합니다.
- `web`은 다른 폴더에서 형식(`import type`)만 가져옵니다.

## 폴더

| 위치 | 내용 | 문서 |
|---|---|---|
| `src/collect/` | 모으기: 폴더 읽기, 종류별 처리, 색인 요청 | `docs/modules/collect.md` |
| `src/tutor/` | 배우기: 세션, 상태 흐름, 규칙 검사 | `docs/modules/tutor.md` |
| `src/graph/` | 남기기: 노드, 목차, 일지 | `docs/modules/graph.md` |
| `src/web/` | 화면 (React) | `docs/modules/web.md` |
| `src/server/` | API | 이 문서 |
| `src/shared/` | 공통 | 이 문서 |
| `scripts/` | 실행(`dev.ts`, `run-flow.ts`), 점검 도구(`tools/`) | `README.md`, `docs/build-plan.md` |
| `workspace/` | 앱이 만드는 모든 것. git에 올리지 않음 | `docs/spec.md` 3.3 |

## 공통 (`src/shared/`)

| 파일 | 하는 일 |
|---|---|
| `config.ts` | `.env`를 읽어 설정 객체로 만듭니다. `QWEN_MODE`가 `real`이 아니면 `fake`입니다. |
| `types.ts` | `manifest.json`, 세션 파일, 튜터 응답의 형식. 세 모듈이 파일로 이어지는 약속입니다. |
| `trace.ts` | 처리 기록 쓰기와 읽기 |
| `qwen.ts`, `qwen-fake.ts`, `qwen-real.ts` | Qwen 인터페이스, 가짜 구현, 진짜 구현 |
| `tutor-prompt.ts` | 진짜 튜터가 보낼 메시지 만들기(`src/tutor/prompts/`의 지시문 + 이번 턴의 재료), 돌아온 JSON의 형식 검사 |
| `search.ts`, `search-autorag.ts`, `search-fake.ts` | 검색 인터페이스, AutoRAG Lite 구현, 테스트용 가짜 |
| `answer-key.ts` | 해설 자료인지 가리기(`isAnswerKey`, `isAnswerKeyPath`), 해설로 보이는 문단 가리기(`hideAnswerParagraphs`). 기준은 화면(`"screen"`, 기본)과 기록(`"records"`) 두 가지 |

`types.ts`와 `workspace/`의 파일 형식은 세 모듈이 파일로 이어지는 약속입니다(`docs/contracts.md`). 바꾸면 세 모듈을 함께 고쳐야 하므로, 바꿀 때는 그것만 담은 커밋을 먼저 남깁니다.

### Qwen 연결

Qwen이 맡는 일은 `Qwen` 인터페이스의 다섯 가지뿐입니다. 앱의 나머지는 이 인터페이스만 압니다.

| 메서드 | 쓰는 곳 | 가짜(`QWEN_MODE=fake`)가 하는 일 |
|---|---|---|
| `tutorReply(input)` | 배우기 | 단계마다 정해 둔 말과 질문을 돌려주고, 학생의 답을 그 단계의 기록 칸에 그대로 옮긴 뒤 넘어가자고 제안합니다 |
| `revealsAnswer(input)` | 배우기 (규칙 1의 판정, spec 5.4 ②) | 늘 `false`. 가짜 튜터는 규칙을 어기지 않는 고정 문장만 냅니다 |
| `ocr(image)` | 모으기 | `src/shared/fake-data/ocr/<사진 이름>.md`가 있으면 그 내용, 없으면 실패 |
| `tagConcepts(text)` | 모으기 | 글에 시험용 자료의 개념 이름 다섯 개가 나오면 그 이름들 |
| `matchConcept(concept, index)` | 남기기 | 목차에 띄어쓰기만 다른 이름이 있으면 그 이름. 이어진 개념은 배우는 순서에서 이웃한 것 |

- `tutorReply`의 입력 `TutorInput`에는 선택 칸 `retryReasons`가 있습니다. 규칙 검사에 걸린 응답을 다시 만들게 할 때 걸린 이유를 담습니다(`docs/spec.md` 5.4). 처음 부를 때는 비워 둡니다.
- 가짜가 대신하는 곳은 Qwen 호출뿐입니다. 상태 흐름, 규칙 검사, 파일 쓰기, 색인과 검색은 진짜 코드입니다.
- 가짜로는 튜터 응답의 품질을 확인할 수 없습니다. 흐름과 검사 코드만 확인됩니다.
- 가짜를 똑똑하게 만들지 않습니다. 단계를 넘길지, 이해 수준이 무엇인지는 가짜가 아니라 `steps.ts`와 `node.ts`가 정합니다.
- 처리 기록의 `model`에는 `fake`가 적힙니다.
- `QWEN_MODE=real`일 때 `createQwen`은 `qwen-real.ts`를 사용합니다. `DASHSCOPE_API_KEY`가 있어야 서버가 시작됩니다. `openai` 패키지는 `QWEN_BASE_URL`로 접속합니다. 튜터 대화와 개념 붙이기는 `QWEN_TUTOR_MODEL`로, 사진은 `QWEN_OCR_MODEL`로 읽습니다. [수집함 검증 결과](modules/collect.md)
- 진짜 `matchConcept`는 목차를 읽은 Qwen에게 이름 맞추기와 이어진 개념 고르기를 시키고, 돌아온 답을 코드가 목차로 다시 걸러 냅니다. 보내고 받는 것은 `docs/modules/graph.md`의 "진짜 matchConcept 호출"에 있습니다.
- 진짜 `revealsAnswer`는 `src/tutor/prompts/answer-check.md`를 지시문으로 `QWEN_TUTOR_MODEL`에 `{"revealsAnswer": true|false}`를 받습니다. 보내고 받는 것은 `docs/modules/tutor.md`의 "답 판정 호출"에 있습니다.
- 모든 호출은 `openaiChat`이 만드는 `chat` 함수 하나로 나갑니다. 테스트는 가짜 `chat`을 넘기거나 `fetch`를 대신해 실제 API를 부르지 않습니다.
- 진짜 `tutorReply`가 보내고 받는 것은 `docs/modules/tutor.md`의 "진짜 튜터 호출"에 있습니다.
- `bun scripts/tools/qwen-check.ts`는 설정된 모델로 연결 확인 문장을 한 번 보냅니다. 응답 본문은 명령을 실행한 로컬 콘솔에 표시합니다. 처리 기록의 `qwen-check` 항목(scope `tutor`)에는 응답 모델과 글자 수를 남깁니다. `QWEN_MODE`와 관계없이 `.env`의 키로 부르므로, 키를 받은 직후 `fake`인 채로 연결만 확인할 수 있습니다. 호출이 실패하면 외부 응답 본문 대신 HTTP 상태 또는 연결 오류를 기록합니다.
- 싱가포르 워크스페이스에서 연결을 확인한 예입니다. 요청은 `POST /compatible-mode/v1/chat/completions`에 보냈습니다. [Model Studio 요청 형식](https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope)

```json
{
  "model": "qwen3.8-flash",
  "messages": [{ "role": "user", "content": "연결 확인입니다. OK라고 답해 주세요." }]
}
```

실제 응답의 모델 이름은 `qwen3.8-flash`, 첫 번째 응답의 `message.content`는 `OK`였고, 처리 기록의 경과 시간은 1,521ms였습니다.

### 검색 연결

`Search` 인터페이스 뒤에 AutoRAG Lite가 있습니다. 모으기와 튜터는 AutoRAG를 직접 부르지 않습니다.

기존 색인이 있으면 앱이 켜질 때 MCP 연결을 백그라운드에서 시작합니다. 연결 중에 들어온 검색은 같은 연결을 기다립니다. 연결이 실패하면 처리 기록에 남고 다음 검색에서 다시 연결합니다. [검색 지연 실측](autorag.md#검색-지연-실측)

| 메서드 | AutoRAG 구현이 하는 일 |
|---|---|
| `refresh()` | 설정이 없으면 `autorag lite init`, 이어서 `autorag lite refresh --method parsed,minsync` |
| `search(query, topK)` | MCP 연결을 사용해 `autorag.search`를 부릅니다. 같은 검색어와 결과 수의 결과는 기억해 두고, 색인을 갱신하면 비웁니다 |
| `readText(path)` | 색인이 뽑아 둔 글자를 읽습니다. 파일은 `.autorag/parsed/files/<sha256("/library/" + path)>.md`입니다(AutoRAG의 `parsedOutputPath`와 같은 규칙) |
| `close()` | 검색 서버 연결을 닫습니다 |

- 명령줄(`autorag lite …`)과 검색 서버는 `node`로 설치된 패키지의 `dist/cli/index.js`, `dist/mcp/index.js`를 실행하고, 둘 다 `autoragEnv(libraryDir)`의 `AUTORAG_HOME`, `AUTORAG_CONFIG`를 받습니다. 테스트는 `createAutoRagSearch`의 `connect`, `run`, `remove`를 가짜로 바꿔 끼웁니다.

AutoRAG가 돌려준 결과는 `toHit()`이 우리 형식으로 바꿉니다.

```
AutoRAG의 결과                                      SearchHit
metadata.virtualPath "/library/수학/….pdf"     →   path  "수학/….pdf"
metadata.pageStart 7, pageEnd 7                →   where "7쪽"
metadata.lineNumber 1, lineEnd 16 (쪽 없음)    →   where "1~16줄"
content "files/…md > 제목\n5. 곱의 미분법…"    →   content "5. 곱의 미분법…"
```

AutoRAG의 실제 응답과 걸리는 시간은 `docs/autorag.md`에 있습니다.

### 처리 기록

바깥으로 나가는 호출(Qwen, AutoRAG)과 파일 쓰기는 `workspace/trace/<날짜>.jsonl`에 한 줄씩 남습니다. 형식은 `docs/spec.md` 8장.

```ts
trace({ scope: "collect", action: "copy", target: "수학/a.pdf", ms: 5, ok: true });
```

```json
{"at":"2026-11-25T10:12:03+09:00","scope":"collect","action":"copy","target":"수학/a.pdf","ms":5,"ok":true}
```

- 날짜와 시각은 한국 시간입니다.
- 바깥 호출은 `traced(trace, {...}, fn)`으로 감쌉니다. 걸린 시간을 `ms`에 적고, 실패하면 `ok: false`와 오류를 적은 뒤 오류를 그대로 다시 던집니다.
- API 키, 사진 원본 데이터, 해설 자료의 내용은 기록에 넣지 않습니다. 처리 기록은 화면에서도 보이기 때문입니다.

## API (`src/server/app.ts`)

| 경로 | 부르는 것 |
|---|---|
| `GET /api/library` | 자료 목록(`manifest.json`) 읽기. `chosen`은 학생이 폴더를 직접 고른 적이 있는지(`workspace/settings.json`에 폴더가 있는지)이고, 화면은 `false`면 시작 단계를 보여 줍니다 |
| `GET /api/library/progress` | 자료를 읽는 중인지, 몇 번째 자료인지. 화면이 0.8초마다 물어봅니다 |
| `GET /api/folders?path=` | 폴더 고르기 창이 쓰는 하위 폴더 목록. 읽기만 합니다. `connected`는 학생이 직접 고른 폴더일 때만 `true`입니다(.env의 기본 폴더는 세지 않음) |
| `POST /api/library/refresh` | 모으기 `collectFolder` → 남기기 `syncMaterialNodes` |
| `POST /api/library/folder` | 폴더를 확인해 `workspace/settings.json`에 적고 위와 같은 일 |
| `GET /api/library/files/:id` | 자료 하나에서 앱이 읽은 글자(앞 4000자). 해설 자료는 내용을 돌려주지 않습니다 |
| `GET /api/sessions`, `POST /api/sessions` | 최근 학습 목록, 배우기 `createSession` |
| `GET /api/sessions/:id` | 세션 파일 읽기 |
| `POST /api/sessions/:id/turns` | 배우기 `takeTurn`. 이 턴으로 끝났으면 이어서 남기기 `recordSession` |
| `GET /api/graph`, `GET /api/graph/nodes/:name` | 그래프와 노드 하나 |
| `GET /api/trace?scope=` | 처리 기록 |

- 오류는 `{ "error": "학생에게 보일 문장" }`으로 돌려줍니다: 빈 입력 400, 없는 세션·자료·개념 404, 끝난 세션 409, 같은 세션의 앞 답을 아직 처리하는 중 409("앞의 답을 아직 처리하고 있어요. 잠시 뒤에 다시 보내 주세요."), 깨진 세션 파일 500("학습 기록 파일이 깨져서 열 수 없어요").
- 같은 세션의 답은 서버가 한 번에 하나만 처리합니다(`app.ts`의 `busySessions`). 서버 하나가 켜져 있는 동안만 지키는 잠금이고, 처리가 실패해도 풀립니다. 같은 날 세션을 동시에 두 번 만들어도 서로 다른 번호를 받습니다(`session.ts`가 만드는 중인 번호를 메모리에 적어 두고 피함). `GET /api/sessions`는 깨진 세션 파일을 건너뛰고 나머지를 보여 줍니다.
- 서버는 이 컴퓨터(`127.0.0.1`)에서만 접속됩니다.
- 작업 폴더를 품거나 그 안에 있는 폴더는 학생 폴더로 연결하지 않습니다. 앱이 만든 사본을 다시 자료로 읽거나 학생 폴더에 쓰게 되기 때문입니다.
- 세션은 끝났는데 남기기가 실패한 경우, 그 턴의 응답은 200이고 `node`는 null, 세션의 `recorded`는 false입니다. 그 세션에 다시 보내면 보낸 글은 턴으로 더하지 않고 기록부터 마칩니다. 세션 응답(`GET /api/sessions/:id`, 턴 응답의 `session`)에는 늘 `recorded`가 함께 옵니다.
- 자료를 읽는 중에 다시 새 자료 확인이나 폴더 연결을 보내면 409("자료를 읽고 있어요. 다 읽을 때까지 기다려 주세요.")이고, 화면은 오류 대신 진행 상황을 따라갑니다.
- Bun 서버의 응답 대기 시간을 255초로 늘려 두었습니다. 검색과 자료 확인이 기본값 10초보다 오래 걸립니다.

## 자료 하나가 지나가는 과정

`bun run flow`가 서버 없이 같은 함수들을 차례로 부릅니다. 만들어지는 파일 순서입니다.

| 순서 | 파일 | 만든 모듈 |
|---|---|---|
| 1 | `workspace/library/…` (문서 사본, 사진을 글자로 바꾼 `.md`) | 모으기 |
| 2 | `workspace/manifest.json` | 모으기 |
| 3 | `workspace/library/.autorag/` (색인) | AutoRAG |
| 4 | `workspace/vault/개념/*.md` (자료만 있음), `vault/index.md`, `vault/log.md` | 남기기 |
| 5 | `workspace/sessions/<id>.json` (턴마다 다시 씀) | 배우기 |
| 6 | `workspace/vault/개념/<개념>.md` (자료만 있음 → 공부한 수준) | 남기기 |
| 모든 단계 | `workspace/trace/<날짜>.jsonl` | 공통 |

## 대회 범위에서 하지 않는 것

- 손글씨 판별의 추가 표본 평가, 음성 받아쓰기 (spec 9.1의 5단계)
- 그 밖의 범위 밖 기능은 `docs/spec.md` 10장
