# AutoRAG Lite 실측

AutoRAG Lite를 실제로 돌려 확인한 내용입니다. AutoRAG의 사용법은 기억에 기대지 말고 이 문서와 설치된 패키지의 README, 실제 응답으로 확인합니다. 새로 확인한 것이 있으면 여기에 덧붙입니다.

- 확인한 날: 2026-11-25
- 환경: Windows 11, Bun 1.4.5, Node.js 26, `@autorag/librarian` 2.14.2, `@modelcontextprotocol/sdk` 1.32.2
- 자료: `samples/학교자료`의 교과서 PDF(10장)와 수업 메모(txt)

## 순서

```
1. 사본 두기      samples/학교자료/수학/*.pdf, *.txt  →  workspace/library/수학/
2. 설정 만들기    autorag lite init --search-paths <library> --workspace <library> --memory-path <library>/.autorag/memory.json
3. 색인           autorag lite refresh --method parsed,minsync
4. 검색 서버 연결  node node_modules/@autorag/librarian/dist/mcp/index.js  (stdio, MCP 클라이언트로 연결)
5. 도구 확인      tools/list
6. 검색           autorag.search { query, topK }
```

2~6번은 환경 변수 `AUTORAG_CONFIG=<library>/.autorag/config.json`과 `AUTORAG_HOME=<library>/.autorag`를 준 상태로 실행합니다. `AUTORAG_HOME`을 주지 않으면 집 폴더의 `~/.autorag`를 씁니다.

## 색인이 만드는 것

```
workspace/library/.autorag/
  config.json                     설정 (검색할 폴더, 작업 폴더)
  parsed/files/<해시>.md          문서에서 뽑은 글자 (마크다운)
  parsed/pages/<해시>.json        PDF의 장마다 마크다운의 몇 번째 줄인지
  minsync/                        키워드 검색 색인
  bin/minsync.exe                 검색 엔진 (약 225MB)
  everything/                     Windows 파일 이름 검색 도구
```

- 학생 폴더에는 쓰지 않습니다.
- 예외로 Jikji가 `%LOCALAPPDATA%\jikji\`에 작은 색인(약 0.4MB)을 만듭니다.
- 첫 색인 때 검색 엔진 MinSync와 `jikji-cli`를 `cargo install`로 빌드합니다. Rust가 필요하고 10분쯤 걸립니다. `bin`을 지우면 다시 빌드합니다.

장과 줄의 대응은 따로 저장됩니다(`parsed/pages/…json`).

```json
{ "page": 7, "lineStart": 165, "lineEnd": 183 }
```

### 저장소 폴더를 옮겼을 때 (#45)

`lite init`은 `config.json`에 절대 경로를 적습니다. 같은 절대 경로가 `parsed/stage/snapshot.json`, `.minsync-autorag-staging.json`, `everything/Everything.ini`에도 남습니다. 그래서 저장소 폴더를 옮기면 검색 서버가 옛 경로를 찾다가 끝납니다.

```
고치기 전 검색 실패: McpError: MCP error -32000: Connection closed
(검색 서버의 stderr) Error: AutoRAG search root does not exist: <옮기기 전 경로>\workspace\library
```

`refresh()`는 색인을 갱신하기 전에 `config.json`의 `workspacePath`, `searchPaths`를 지금 `library/` 경로와 견줍니다. 다르거나 `config.json`이 깨져 있으면 아래 순서로 처음부터 만듭니다.

1. 열어 둔 검색 서버 연결을 닫습니다. 다음 검색 때 새 설정으로 다시 연결합니다.
2. `.autorag/`에서 `bin/`, `minsync-cargo/`, `.crates.toml`, `.crates2.json`만 남기고 지웁니다. 검색 엔진을 다시 빌드하지 않기 위해서입니다. `config.json`은 맨 마지막에 지웁니다.
3. `lite init`, `lite refresh`.

AutoRAG가 띄워 둔 Everything(`everything.exe`)은 앱을 꺼도 남아 있습니다. 그래서 2번에서 `everything/`을 지우지 못할 수 있습니다(실제로 `EPERM`이 났습니다). 우리 검색은 `parsed`와 `minsync` 색인만 쓰므로, `everything/`만은 남겨 두고 처리 기록의 `notRemoved`에 적습니다.

그 밖의 것(`parsed/`, `minsync/` 등)을 지우지 못하면(검색 중이던 `minsync.exe`, 백신 등) 옛 경로가 이어지므로 `config.json`을 남기고 오류로 멈춥니다(#77). 오류에는 지우지 못한 이름만 적습니다. `config.json`이 남아 있으므로 다음 "새 자료 확인" 때 정리를 다시 합니다.

2026-12-08에 샘플 자료 5개의 색인을 다른 폴더로 옮기고 옛 폴더를 지운 뒤 확인했습니다.

| 순서 | 결과 |
|---|---|
| 새로 고침 전 검색 | 실패 (`Connection closed`) |
| "새 자료 확인" (`refresh()`) | 77초, `reinit: true`, 5개 색인 |
| 다시 검색 | 3건, 본문 읽기 됨 |

처리 기록(`action: "index"`)의 `output`에는 다시 만든 경우에만 `reinit: true`와 `notRemoved`(지우지 못한 이름들)가 붙습니다. 그때의 `counts`는 `{"scanned":5,"written":5,"deleted":0,"skipped":0}`였습니다.

폴더를 옮긴 뒤에는 설정에서 "새 자료 확인"을 한 번 눌러야 검색이 됩니다.

### 새 작업 폴더에서 검색이 0건일 때 (#97)

AutoRAG는 minsync를 `init --format json --embedder <id>`로만 만들고, 검색은 `--mode hybrid`로 합니다. hybrid에는 SPLADE(학습된 희소 검색) 인코더가 있어야 합니다. 그런데 minsync 0.7.10의 `init`은 `--sparse`를 주지 않으면 `auto`로 컴퓨터 사양을 보고 정합니다. RAM이 16GiB보다 적거나 CPU 코어가 적으면 SPLADE를 끄고 BM25만 켭니다. RAM 16GB 노트북은 15.2GB로 잡혀 여기에 걸립니다.

```
# 이 컴퓨터(16코어, 15.2GB)에서 minsync init이 만든 .minsync/config.toml
[embedder]
id = "native:Qwen/Qwen3-Embedding-0.6B"   # AutoRAG가 --embedder로 넘긴 값
[sparse]
id = "none"                               # auto가 끈 것
[bm25]
enabled = true
```

이렇게 만들어진 색인에서는 검색이 오류 없이 `ok: true`, 결과 0개로 돌아옵니다. 실패는 `unsearched`와 진단에만 보입니다.

```json
{
  "ok": true,
  "results": [],
  "unsearched": [{ "surface": "minsync", "methods": ["hybrid"], "reason": "MinSyncQueryError: Error: config error: sparse search needs a sparse encoder, but none is configured (`sparse.id = \"none\"`); use `--mode bm25` or `--mode vector-bm25`, or configure `[sparse]`" }],
  "diagnostics": [{ "code": "retrieval-method-failed", "severity": "warning", "message": "Retrieval method \"hybrid\" failed and was skipped; …" }]
}
```

`config.toml`만 고쳐서는 안 됩니다. `lite index rebuild`나 폴더를 옮긴 뒤의 다시 만들기가 minsync `init`을 다시 부르면 `auto`가 또 끕니다.

그래서 `refresh()`는 `lite refresh`가 끝난 뒤 minsync 설정을 읽어, `[sparse] id`가 `none`이면 다음을 합니다. 켜져 있으면 아무것도 하지 않습니다.

1. 열어 둔 검색 서버 연결을 닫습니다. 옛 색인 파일을 쥐고 있으면 Windows에서 지우지 못하기 때문입니다. 다음 검색 때 다시 연결합니다.
2. `.autorag/minsync`에서 `minsync init --force --format json --embedder <설정의 embedder id> --sparse native:nlpai-lab/KURE-Sparse-nano`. `--force`가 옛 색인을 비웁니다. dense 임베더는 AutoRAG가 정한 그대로 둡니다(바꾸면 AutoRAG가 init을 다시 합니다). minsync는 `.autorag/bin/`에 있는 것을 쓰고, 없으면 PATH에서 찾습니다.
3. `lite refresh --method minsync`로 모든 파일을 SPLADE와 함께 다시 색인합니다.

처리 기록(`action: "index"`)의 `output`에 `sparseEnabled`와 다시 색인한 결과 `sparseReindex`가 붙습니다. 이 과정이 실패해도 자료 확인은 멈추지 않고, 대신 `sparseError`에 이유를 적습니다. 이때 검색은 고치기 전처럼 0건입니다.

```json
{"scope":"collect","action":"index","target":"library","model":"autorag-lite","output":{"counts":{"scanned":10,"written":0,"deleted":0,"skipped":0},"diagnostics":[],"sparseEnabled":"native:nlpai-lab/KURE-Sparse-nano"},"ms":90840,"ok":true}
{"scope":"tutor","action":"search","target":"등차수열의 합 공식","model":"autorag-lite","input":{"query":"등차수열의 합 공식","topK":3},"output":{"count":3,"hits":["수학/수학Ⅰ 교과서 3단원 수열.pdf · 2~3쪽","수학/수학Ⅰ 교과서 3단원 수열.pdf · 1~2쪽","수학/등차수열 학습지 1.png.md · 1~7줄"]},"ms":9842,"ok":true}
```

검색 결과에 `unsearched`가 있으면 처리 기록의 `output.failed`에 `"minsync:hybrid"`처럼 적고, 그 결과는 기억하지 않습니다. 고치기 전에는 빈 결과를 기억해서 그 세션 내내 다시 검색하지 않았습니다.

2026-12-09에 자료 10개(PDF 4, 사진 OCR 2, md·txt 4)로 확인했습니다. `sparse.id = "none"`인 색인에서 "등차수열의 합 공식"은 0건이었고, 고친 뒤 새로 고침(101초, 다시 색인 포함)을 한 번 하자 3건이 나왔습니다.

### 첫 색인에서 MinSync 설치가 실패할 때 (2026-12-10, 대회 당일)

`@autorag/librarian` 2.14.2는 `.autorag/bin/minsync.exe`가 없으면 아래 순서로 설치합니다(`dist/cli/index.js`의 `ensureMinSyncBinary`).

1. PATH에 `cargo`가 있으면 `cargo install minsync --version 0.7.6 --locked --root .autorag/minsync-cargo`. **제한 시간이 10분**(`MINSYNC_CARGO_INSTALL_TIMEOUT_MS`)입니다.
2. 실패하면 GitHub 릴리스(`NomaDamas/MinSync`)를 내려받아 sha256을 확인하고 PATH의 `tar`로 풉니다.

이 노트북(16코어, 15.2GB)에서는 두 단계가 모두 실패했습니다.

```
error: MinSync is required but installing the `minsync` binary failed: tar: Cannot connect to C: resolve failed
. Install it manually with `cargo install minsync`.
```

- 1번: 빌드가 10분을 넘겨 끊겼습니다(13:04 시작, 13:17 실패).
- 2번: Git Bash에서 실행해 PATH의 첫 `tar`가 Git의 GNU tar였습니다. GNU tar는 `C:\…`를 원격 호스트 `C`로 읽습니다. Windows의 `C:\Windows\System32\tar.exe`(bsdtar)는 문제없습니다. 그래서 `search-autorag.ts`는 AutoRAG 명령과 검색 서버를 띄울 때 Windows에서 System32를 PATH 맨 앞에 둡니다.

같은 `cargo install`을 제한 없이 다시 돌려도 실패했습니다. MinSync가 쓰는 `lance-encoding`의 빌드에 `protoc`(Protocol Buffers 컴파일러)가 필요한데 이 노트북에는 없습니다.

```
Error: Custom { kind: NotFound, error: "Could not find `protoc`. ..." }
error: failed to compile `minsync v0.7.6`
```

된 방법: PATH에서 `cargo`를 빼고 색인을 갱신해 1번을 건너뛰고 2번(릴리스)으로 설치했습니다. 받은 것은 `minsync-v0.7.10-x86_64-pc-windows-msvc.zip`(127.5MB, sha256은 패키지가 확인)이고, 프로토타입 실측과 같은 0.7.10입니다.

```
# Git Bash
PATH=$(echo "$PATH" | tr ':' '\n' | grep -vi cargo | paste -sd:) bun scripts/tools/search-check.ts "곱의 미분법"
```

결과(문서 3개: 교과서 PDF, 해설 PDF, 수업 메모):

| 항목 | 값 |
|---|---|
| 색인 갱신(내려받기, 색인, SPLADE 다시 색인 포함) | 391초 |
| SPLADE | 처음에 `none`으로 만들어져 `refresh()`가 `native:nlpai-lab/KURE-Sparse-nano`로 켬(#97이 이 노트북에서도 남) |
| 검색 서버 연결 | 11.5초 |
| "곱의 미분법" 검색 (topK 5) | 25.2초, 5건. 1위 교과서 7쪽, 4위 해설 PDF 1쪽(튜터만 봄) |
| 진단 | `jikji-unavailable`(Jikji 실행 파일 없음, 우리는 쓰지 않음), `HIDDEN_TEXT_FILTERED` |

`workspace/`를 지우고 처음부터 확인할 때(T7)는 `workspace/library/.autorag/bin/`과 `minsync-cargo/`를 따로 옮겨 두었다가 되돌립니다. 지우면 이 빌드를 다시 해야 합니다.

## 도구

`tools/list`가 돌려주는 도구는 11개이고, 이 앱이 쓰는 것은 세 개입니다.

| 도구 | 하는 일 |
|---|---|
| `autorag.status` | 색인이 최신인지, 어떤 구성 요소가 준비됐는지 |
| `autorag.search` | 내용 검색 |
| `autorag.refresh` | 색인 갱신. `{ methods: ["parsed", "minsync"] }` |

`autorag.search`의 인자입니다. `query`만 필수입니다.

| 인자 | 형식 | 내용 |
|---|---|---|
| `query` | 문자열 | 검색어 |
| `topK` | 1~100 | 돌려받을 결과 수 |
| `scope` | 문자열 | 하위 경로로 좁히기 |
| `methods` | 문자열 배열 | 검색 방식 고르기 |
| `strict` | 참/거짓 | 색인이 오래됐으면 답하지 않고 실패 |

## 연결할 수 있는 출처

kokkok은 폴더 하나만 씁니다. 시작 단계의 "예시 연결" 카드는 아래에서 AutoRAG가 실제로 지원하는 것만 골랐습니다. 설치된 `@autorag/librarian` 2.14.2의 `skills/autorag-setup/SKILL.md`, `dist/datasource/skills/`, 공식 문서 `docs/datasources/overview.md`·`docs/indexing/cloud-folders.md`에서 확인했습니다.

| 분류 | 출처 | 잇는 방법 |
|---|---|---|
| 클라우드 드라이브 | Google 드라이브, OneDrive, iCloud Drive, Dropbox | 전용 연결이 아니라 각 앱의 동기화 폴더를 검색 폴더로 더함. Google 문서·스프레드시트·슬라이드는 바로가기 파일만 있어 내용을 못 읽음 |
| 메신저 | 카카오톡(`kakao`) | `lazykatok`의 대화 기록. macOS 전용 |
| 메신저 | Slack, Discord, 텔레그램, WhatsApp, Lark | `slacrawl`, `discrawl`, `telecrawl`, `wacrawl`, `lark-cli` |
| 메일 | Gmail, IMAP, `.eml`/`.mbox` | `mailcrawl`(따로 설치) |
| 노트 | Notion, Obsidian | `notcrawl` / 볼트 경로 |
| 그 밖 | GitHub 이슈·PR, Gist, RSS, 브라우저 기록(Hister), 코딩 에이전트 대화(`wombat`) | API 토큰 또는 전용 도구 |

폴더에서 읽는 형식은 PDF, HWP/HWPX, DOCX, PPTX, XLS/XLSX, CSV, EML, MD, TXT이고, PNG/JPG와 스캔 PDF는 OCR을 켜야 읽습니다. MCP `tools/list`가 돌려주는 도구는 `autorag.search`, `autorag.search.files`, `autorag.evidence`, `autorag.convert`, `autorag.convert.formats`, `autorag.duplicates`, `autorag.datasources.list`, `autorag.datasources.get`, `autorag.status`, `autorag.refresh`, `autorag.report`입니다.

## 검색: 보낸 것과 돌아온 것

```json
{ "query": "곱의 미분법에서 항이 두 개인 이유", "topK": 3 }
```

돌아온 것(`structuredContent`, 내용은 줄였습니다):

```json
{
  "ok": true,
  "stale": false,
  "results": [
    {
      "number": 1,
      "source": "C:\\…\\workspace\\library\\수학\\수학Ⅱ 교과서 2단원.pdf",
      "method": "minsync-hybrid",
      "score": 1,
      "metadata": {
        "virtualPath": "/library/수학/수학Ⅱ 교과서 2단원.pdf",
        "lineNumber": 165,
        "lineEnd": 183,
        "pageStart": 7,
        "pageEnd": 7,
        "section": "예제 4"
      },
      "content": "files/library/수학/수학Ⅱ 교과서 2단원.pdf.md > Ⅱ. 미분법 > 예제 4\n5. 곱의 미분법\n\n두 함수를 곱한 함수 y = f(x)g(x)는 …"
    },
    { "number": 2, "metadata": { "pageStart": 8, "pageEnd": 9, "section": "생각해 보기" }, "content": "… 왜 항이 두 개일까 …" },
    { "number": 3, "source": "…\\수학\\수업 메모.txt", "score": 0, "metadata": { "lineNumber": 1, "lineEnd": 16 }, "content": "… 곱의 미분법 배움. 교과서 58쪽. …" }
  ],
  "unsearched": [],
  "diagnostics": [
    { "code": "embedding-unavailable", "severity": "warning", "message": "… semantic search is unavailable (keyword search still works) …" }
  ]
}
```

## 알게 된 것

| 항목 | 결과 |
|---|---|
| 파일 경로 | `source`는 절대 경로, `metadata.virtualPath`는 `/library/…`로 시작합니다. `/library/`를 떼면 `manifest.json`의 `libraryPath`와 맞습니다. |
| 쪽 번호 | `pageStart`, `pageEnd`가 옵니다. **PDF의 몇 번째 장인지**이고 종이에 인쇄된 쪽 번호가 아닙니다. 인쇄 쪽 번호 58쪽이 7로 옵니다. |
| 글자 파일(txt, md) | 쪽 번호 없이 줄 번호(`lineNumber`, `lineEnd`)만 옵니다. |
| 수식 | 지수가 평평해집니다(`x²` → `x2`). 분수와 극한은 여러 줄로 흩어집니다. 정답 문자열을 비교할 때는 공백, `^`, 위첨자 숫자, 빼기 기호(`−`와 `-`)를 같은 모양으로 맞춘 뒤에 합니다. |
| 제목 인식 | 고르지 않습니다. `metadata.section`은 쓰지 않습니다. |
| 한글 경로, Windows | 문제없습니다. |
| 모델 없이 검색 | 됩니다. 임베딩 모델이 없으면 키워드 검색만 동작하고 `embedding-unavailable` 경고가 붙습니다. 임베딩 모델은 집 폴더에 내려받아야 해서 쓰지 않습니다. |
| 걸리는 시간 | 서버 연결 7~19초, 검색 한 번 8~10초, 색인은 파일 2개에 약 12초(첫 실행은 빌드 시간이 더해짐) |

## 검색 지연 실측

2026-12-03에 Windows 11, Bun 1.4.5, Node.js 24.16.0, `@autorag/librarian` 2.14.2에서 이미 색인된 샘플 자료 5개를 사용했습니다. Everything은 껐고, 밀집 임베딩 백엔드가 없는 상태였습니다. MCP 직접 호출은 경과 시간을 쟀고, 앱의 검색 어댑터는 처리 기록의 `search-connect` 및 `search` 항목에서 `ms`를 확인했습니다.

먼저 MCP 연결 시간과 도구 호출 시간을 따로 쟀습니다. 연결 세 번은 13.82~21.76초였습니다. 연결 후에도 도구 호출이 길어서 같은 MCP 연결에서 네 질문을 기본 요청과 `methods: ["hybrid"]`를 넣은 요청으로 각각 실행했습니다. 질문별로 두 요청의 실행 순서를 번갈아 바꿨습니다.

| 검색어 | 기본 요청 | MinSync만 지정 |
|---|---:|---:|
| 곱의 미분법 | 20.90초 | 16.14초 |
| 평균변화율을 어떻게 구하나요? | 17.65초 | 20.07초 |
| 미분계수의 정의 | 15.79초 | 17.08초 |
| 직사각형 넓이로 설명하는 곱의 미분법에서 항이 두 개인 이유 | 18.24초 | 18.13초 |
| 평균 | 18.15초 | 17.85초 |

네 질문 모두 상위 3개 자료 경로와 쪽 번호, 순서가 같았습니다. MinSync를 지정했을 때 두 질문은 더 느렸고 평균 차이는 약 0.29초였습니다. 이 측정에서는 특정 검색 방식 지정의 속도 이득이 일관되지 않았습니다.

앱의 검색 어댑터로 같은 색인에 “곱의 미분법”을 한 번씩 처음 검색했습니다. 개선 후에는 어댑터가 시작한 백그라운드 연결이 끝난 뒤 검색을 요청했습니다.

| 측정 | 개선 전 | 개선 후 |
|---|---:|---:|
| 첫 검색 요청부터 결과까지 (처리 기록) | 33,039ms | 19,766ms |
| 앱 시작 때 진행한 백그라운드 연결 | — | 14,610ms |
| 검색 어댑터를 만드는 호출 자체 | 1ms | 93ms |
| 같은 검색어와 결과 수로 다시 요청한 시간 (처리 기록) | 0ms | 0ms |

이 첫 검색에서 기다리는 시간은 13.27초 줄었습니다. 연결이 진행 중에 검색하면 남은 연결 시간도 기다립니다. 색인이 준비되기 전에는 첫 검색에서 연결을 시도합니다.

## 직접 해 보기

```
bun scripts/tools/search-check.ts "곱의 미분법"
bun scripts/tools/autorag-call.ts tools
bun scripts/tools/autorag-call.ts call autorag.search '{"query":"곱의 미분법","topK":3}'
```

두 도구는 당일 T2에서 만듭니다. `search-check.ts`는 우리 코드(`Search` 인터페이스)를 거쳐 색인과 검색을 하고, `autorag-call.ts`는 AutoRAG의 원래 응답을 그대로 보여 줍니다. 뒤의 것은 색인이 만들어져 있어야 합니다.
