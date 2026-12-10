# 공통 형식과 인터페이스

세 모듈(모으기, 배우기, 남기기)과 서브에이전트가 동시에 만들어도 서로 맞물리도록 먼저 정해 둔 형식입니다. T1에서 `src/shared/`에 이 표대로 옮기고, 그 뒤에는 다른 작업에 섞어 바꾸지 않습니다. 바꿔야 하면 그것만 담은 커밋을 먼저 남기고 영향받는 모듈을 함께 고칩니다.

출처의 절 번호는 `docs/spec.md`입니다.

## 1. 파일 위치 (`src/shared/`)

| 파일 | 담는 것 | 만드는 작업 |
|---|---|---|
| `types.ts` | 아래 2~4절의 형식 (manifest, 세션, 튜터 응답)과 8절의 `SearchHit`·`TutorHit` (Qwen 입력에 쓰여 T1에 둠) | T1 |
| `config.ts` | 5절의 설정 객체와 `loadConfig(env)` | T1 |
| `trace.ts` | 6절의 처리 기록 | T1 |
| `qwen.ts` | 7절의 Qwen 인터페이스와 `createQwen(config)` | T1 |
| `qwen-fake.ts` | 가짜 Qwen. 하는 일은 `docs/architecture.md`의 "Qwen 연결" 표 | T1 |
| `qwen-real.ts` | 진짜 Qwen (7절) | T1 뼈대, 메서드는 T4에서 메인 세션이 넣음 |
| `search.ts` | 8절의 검색 인터페이스와 `toHit`, `whereOf`, `pathOf` | T2 |
| `search-autorag.ts`, `search-fake.ts` | AutoRAG Lite 구현, 테스트용 가짜 | T2 |
| `answer-key.ts` | 해설 자료 가리기 (spec 5.4, `docs/modules/tutor.md`) | T2 |
| `explanation.ts` | 4단계 설명 길이 기준: 40자, 공백은 세지 않음 | T1 |
| `tutor-prompt.ts` | 진짜 튜터가 보낼 메시지 조립과 응답 형식 검사 | T4-tutor |

## 2. `workspace/manifest.json` (4.3)

`Manifest`

| 필드 | 형식 | 뜻 |
|---|---|---|
| `folder` | 문자열 | 학생 폴더의 절대 경로 |
| `updatedAt` | 문자열 | 한국 시간 ISO (`2026-11-25T10:15:00+09:00`) |
| `files` | `ManifestFile[]` | |

`ManifestFile`

| 필드 | 형식 | 뜻 |
|---|---|---|
| `id` | 문자열 | `path`에서 만든 고정 식별자 (`f_` + 해시 앞 6자리) |
| `path` | 문자열 | 학생 폴더 기준 상대 경로. 구분자는 언제나 `/` |
| `kind` | `"document" \| "image" \| "audio" \| "unsupported"` | 확장자로 정함 (4.2) |
| `status` | `"ready" \| "processing" \| "skipped" \| "failed"` | 준비됨, 읽는 중, 아직 읽지 못함, 읽다가 실패 |
| `reason` | 문자열 또는 null | `skipped`, `failed`일 때 학생에게 보일 문장 |
| `hash` | 문자열 | `"sha256:…"`. 같으면 다시 읽지 않음 |
| `libraryPath` | 문자열 또는 null | workspace 기준. 예: `library/수학/a.pdf`, `library/수학/b.png.md` |
| `tool` | 문자열 또는 null | 처리한 도구. `copy` 또는 OCR 모델 이름 |
| `processedAt` | 문자열 또는 null | |
| `concepts` | 문자열[] | 자료에서 배울 수 있는 개념 이름 |

## 3. `workspace/sessions/<id>.json` (5.5)

세션 id는 `s_YYYYMMDD_NNN`(한국 날짜, 그날의 순번 세 자리)입니다.

`Session`

| 필드 | 형식 | 뜻 |
|---|---|---|
| `id` | 문자열 | |
| `topic` | 문자열 | 학생이 시작할 때 적은 한 줄 |
| `startedAt` | 문자열 | |
| `finishedAt` | 문자열 또는 null | 5단계를 통과한 때 |
| `step` | 숫자 | 1~5는 진행 중인 활동, 6은 완료. 1씩만 늘고 줄지 않음 |
| `record` | `SessionRecord` | 활동마다 채워지는 기록 칸 |
| `board` | `BoardItem[]` | 칠판에 띄울 근거 자료. 해설 자료는 넣지 않음 |
| `turns` | `Turn[]` | 대화 |

`SessionRecord`. 학생이 쓴 글은 다듬지 않고 그대로 들어갑니다.

| 필드 | 형식 | 채우는 단계 | 채우는 쪽 |
|---|---|---|---|
| `concept` | 문자열 또는 null | 1 | 튜터 capture |
| `priorLevel` | 문자열 또는 null | 1 | 튜터 capture |
| `firstThought` | 문자열 또는 null | 2 | 튜터 capture |
| `misconception` | 문자열 또는 null | 2 | 튜터 capture |
| `evidence` | `Evidence[]` | 3 | 코드만 |
| `revisedThought` | 문자열 또는 null | 3 | 튜터 capture |
| `explanation` | 문자열 또는 null | 4 | 튜터 capture |
| `explainedAlone` | 참거짓 또는 null | 4 | 코드만 |
| `summary` | 문자열 또는 null | 5 | 튜터 capture |
| `openQuestion` | 문자열 또는 null | 5 | 튜터 capture |

- `RecordField`는 `SessionRecord`의 열쇠에서 `evidence`, `explainedAlone`을 뺀 것입니다. 튜터는 이 칸만 채울 수 있습니다.
- `Evidence`: `{ fileId, path, where }`
- `BoardItem`: `{ number, path, where, content }`. `number`는 검색 결과 번호입니다.
- `Turn`은 둘 중 하나입니다.
  - `TutorTurn`: `{ n, step, role: "tutor", say, question, grounded, evidenceIds: number[], retries }`
  - `StudentTurn`: `{ n, step, role: "student", text }`

## 4. 튜터 응답 `TutorReply` (5.3)

Qwen이 JSON 객체로 돌려주고, 코드가 모양을 검사합니다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `say` | 문자열 | 학생에게 하는 말. 질문을 넣지 않음 |
| `question` | 문자열 | 이번 턴의 질문 하나 |
| `grounded` | 참거짓 | 수집함 자료에 근거하면 true |
| `evidenceIds` | 숫자[] | 근거로 쓴 검색 결과 번호 |
| `stepDone` | 참거짓 | 지금 활동을 마쳐도 된다는 제안. 넘길지는 코드가 정함 |
| `capture` | `{ field: RecordField, value: 문자열 또는 null }` | 학생의 직전 답에서 뽑은 값 |

## 5. 설정 `Config` (3.4)

| 필드 | `.env` | 기본값 |
|---|---|---|
| `qwenMode` | `QWEN_MODE` | `real`이라고 적지 않으면 `fake` |
| `qwenApiKey` | `DASHSCOPE_API_KEY` | 없음. `real`일 때 없으면 서버가 켜지지 않음 |
| `qwenBaseUrl` | `QWEN_BASE_URL` | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` |
| `tutorModel` | `QWEN_TUTOR_MODEL` | `qwen3.8-flash` |
| `ocrModel` | `QWEN_OCR_MODEL` | `qwen-vl-ocr` |
| `audioModel` | `QWEN_AUDIO_MODEL` | `qwen3.8-omni-flash` |
| `studentFolder` | `STUDENT_FOLDER` | `./samples/학교자료`를 절대 경로로 |
| `workspaceDir` | `WORKSPACE_DIR` | `./workspace`를 절대 경로로 |
| `port` | `PORT` | `5174` |

`loadConfig`는 환경 변수 객체를 인자로 받아 테스트에서 바꿔 넣을 수 있게 합니다. 모델 이름을 코드의 다른 곳에 적지 않습니다.

## 6. 처리 기록 (8장)

- 한 줄: `{ at, scope, action, target, model?, input?, output?, ms, ok }`. `scope`는 `collect`, `tutor`, `graph` 중 하나.
- `at`은 한국 시간(`+09:00`). 파일은 `workspace/trace/<한국 날짜>.jsonl`.
- `createTrace(workspaceDir, now?)`는 한 줄을 덧붙이는 함수를 돌려줍니다. `now`를 바꿔 넣어 테스트합니다.
- `traced(trace, base, fn, summarize?)`: 바깥 호출을 감싸 걸린 시간을 `ms`에 적고, 실패하면 `ok: false`와 `output: { error }`를 적은 뒤 오류를 그대로 다시 던집니다.
- `readTrace(workspaceDir, scope?, limit = 100)`: 최근 것부터 읽습니다.
- API 키, 사진 원본, 해설 자료의 내용은 넣지 않습니다. 사진은 바이트 수만 적습니다.

## 7. Qwen 인터페이스 `Qwen`

| 메서드 | 입력 | 출력 | 쓰는 곳 | 진짜 구현을 만드는 작업 |
|---|---|---|---|---|
| `model` (읽기 전용) | | 처리 기록에 남길 이름. 가짜는 `fake` | | |
| `tutorReply(input)` | `TutorInput` | `TutorReply` | 배우기 | T4-tutor |
| `revealsAnswer(input)` | `AnswerCheckInput` | 참거짓. 최종 답이나 전체 풀이를 담았으면 true | 배우기 (규칙 1의 ②) | T4-tutor |
| `ocr(image)` | `{ path, bytes }` | 마크다운 글 | 모으기 | T4-collect |
| `tagConcepts(text, known?)` | 자료 글, 이미 붙인 개념 이름들 | 개념 이름[] | 모으기 | T4-collect |
| `matchConcept(concept, indexMarkdown)` | 개념 이름, `vault/index.md` 전체 | `{ name, related }` (related 최대 3개) | 남기기 | T4-graph |

`TutorInput`

| 필드 | 뜻 |
|---|---|
| `step` | 지금 활동 1~5 |
| `topic` | 학생이 시작할 때 적은 한 줄 |
| `record` | 지금까지 채워진 기록 칸 |
| `recentTurns` | 최근 대화 |
| `hits` | 검색 결과 `TutorHit[]`. 2·3·4단계에서만. `tutorOnly`인 것은 해설 자료 |
| `studentText` | 학생의 직전 답. null이면 그 단계를 여는 턴 |
| `retryReasons` (선택) | 규칙 검사에 걸려 다시 만들게 할 때 걸린 이유들 |

`AnswerCheckInput`: `{ step, topic, studentText, reply: { say, question }, hits }`. 4단계에서 학생이 스스로 한 설명을 되짚는 것, 학생이 이미 말한 내용은 답을 준 것으로 보지 않습니다.

진짜 구현의 공통점:

- `openai` 패키지에 `baseURL`만 `QWEN_BASE_URL`로 바꿔 씁니다. 모든 호출은 `openaiChat(config)`가 만드는 `chat` 함수 하나로 나갑니다. 테스트는 가짜 `chat`을 넘겨 실제 API를 부르지 않습니다.
- JSON이 필요한 호출은 `response_format: { type: "json_object" }`. JSON Schema 모드는 쓰지 않습니다.
- 보내고 받는 실제 모양은 `docs/modules/tutor.md`(튜터, 답 판정), `docs/modules/collect.md`(OCR, 개념 붙이기), `docs/modules/graph.md`(이름 맞추기)에 있습니다.
- 손글씨처럼 읽지 않기로 한 사진은 `UnsupportedOcrImageError`를 던집니다. 문장은 "손글씨 자료는 아직 읽지 못해요." 또는 "인쇄된 글자를 확인하지 못했어요."입니다.

## 8. 검색 인터페이스 `Search`

| 메서드 | 하는 일 |
|---|---|
| `refresh()` | 색인 갱신. 설정이 없으면 `autorag lite init` 뒤 `autorag lite refresh --method parsed,minsync` |
| `search(query, topK?)` | `SearchHit[]`. MCP 연결 하나를 계속 씀 |
| `readText(path)` | 색인이 뽑아 둔 글자. 없으면 null |
| `close()` | 연결 닫기 |

- `SearchHit`: `{ number, path, where, content }`. `path`는 `library/` 기준 상대 경로, `where`는 PDF면 "7쪽"(장 번호), 그 밖은 "1~16줄".
- `TutorHit`: `SearchHit`에 `tutorOnly`(해설 자료면 true)를 더한 것. 화면에는 띄우지 않습니다.
- `toHit(result)`: AutoRAG 결과를 `SearchHit`로. `content` 첫 줄의 `files/… > 제목` 표시를 뗍니다. 바꾸는 표는 `docs/architecture.md`의 "검색 연결".

## 9. 서버 API

경로, 요청, 응답, 오류 문장은 `docs/architecture.md`의 "API"와 `docs/spec.md` 7.2에 있습니다. 화면은 이 API만 부릅니다.
