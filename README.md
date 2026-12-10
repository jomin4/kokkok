<div align="center">

<img src="docs/images/brand/pen-write.png" alt="kokkok 펜 캐릭터" height="150">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/brand/kokkok-wordmark-white.png">
  <img src="docs/images/brand/kokkok-wordmark.png" alt="kokkok" height="52">
</picture>

### 흩어진 학습 자료를 모아, 답 없이 끝까지 생각하게 하고, 내 지식으로 쌓아 주는 AI 튜터

<sub>막힐 때 답을 주는 대신, 펜이 노트를 콕콕 두드리듯 다음 한 단계만 묻습니다.</sub>

![Qwen](https://img.shields.io/badge/Qwen-API-615CED) ![AutoRAG](https://img.shields.io/badge/AutoRAG-Lite-2A9D99) ![TypeScript](https://img.shields.io/badge/TypeScript-Bun%20%2B%20React-3178C6) ![tests](https://img.shields.io/badge/tests-422%20passed-1F7A77)

<a href="https://youtu.be/uFv709cj9og"><img src="docs/images/demo-video.jpg" alt="kokkok 시연 영상 보기 (YouTube, 2분 13초)" width="900"></a>

<img src="docs/images/learn-flow.gif" alt="학습 세션 시연: 공부할 내용을 적으면 튜터가 질문하고, 가운데 칠판에 근거 자료가 뜨고, 마치면 지식 그래프에 기록된다" width="900">

**[시연 영상 (YouTube)](https://youtu.be/uFv709cj9og)** · [시작하기](#더-보기) · [시스템 구조](#5-시스템-구조)

</div>

<br>

## 목차

1. [소개](#1-소개)
2. [문제 정의](#2-문제-정의)
3. [해결 방법](#3-해결-방법)
4. [주요 기능](#4-주요-기능)
5. [시스템 구조](#5-시스템-구조)
6. [답을 주지 않게 만드는 방법](#6-답을-주지-않게-만드는-방법)
7. [개발 방식](#7-개발-방식)
8. [팀](#8-팀)
9. [한계와 향후 계획](#9-한계와-향후-계획)

기술 스택, 시작하기, 폴더 구조는 [맨 아래](#더-보기)에 접어 두었습니다.

<br>

## 1. 소개

<div align="center">

<img src="docs/images/00-hero.png" alt="kokkok 펜 캐릭터가 노트를 콕콕 두드리자 흩어진 자료가 지식 그래프로 정리된다">

<sub>펜이 콕콕 짚으면, 흩어진 자료가 내 지식으로 정리됩니다.</sub>

</div>

kokkok은 학생이 학교와 학원에서 받은 자료를 한 폴더에 모으면, 그 자료를 근거로 Qwen 튜터와 정해진 학습 과정을 밟게 하는 데스크톱 학습 앱입니다. 튜터는 최종 답을 주지 않고 다음 한 단계만 묻습니다. 학생이 자기 말로 설명한 내용은 지식 그래프의 노드로 쌓입니다.

이름 kokkok은 "콕콕"에서 왔습니다. 펜 캐릭터가 학생의 노트를 콕콕 두드리며 스스로 생각할 곳을 짚어 줍니다.

| 모으기 | 배우기 | 남기기 |
|---|---|---|
| 흩어진 자료를 한 폴더에서 읽고 개념을 붙입니다 | 답 없이 다섯 단계를 끝까지 밟습니다 | 내가 쓴 설명이 지식 그래프에 쌓입니다 |

<br>

## 2. 문제 정의

<div align="center">

<img src="docs/images/01-problem.png" alt="교과서, 학원 교재, 필기 사진, 해설지가 여기저기 흩어져 있고, 학생이 AI에게 답부터 묻는 모습">

<sub>흩어진 자료, 답부터 묻는 습관, 남지 않는 공부.</sub>

</div>

| 문제 | 실제 상황 |
|---|---|
| **자료가 흩어져 있습니다** | 학교 프린트, 학원 교재, 필기 사진, 해설지가 가방과 사진첩, 메신저에 흩어져 있습니다. 공부를 시작하기 전에 무엇을 볼지 찾는 데부터 지칩니다. |
| **AI를 쓰면 답부터 묻게 됩니다** | 막히면 "답만 알려 주세요"라고 묻게 됩니다. 의지의 문제가 아니라 자연스러운 심리입니다. 답과 풀이를 받으면 그 순간은 풀리지만, 비슷한 문제를 다시 만나면 또 막힙니다. AI의 풀이가 우리 반 교과서와 같은 방식인지도 알 수 없습니다. |
| **공부한 것이 남지 않습니다** | 문제를 풀고 나면 무엇을 이해했고 무엇이 남았는지 기록이 없습니다. 쌓이는 것은 정리되지 않은 자료뿐입니다. |

<br>

## 3. 해결 방법

<div align="center">

<img src="docs/images/02-solution.png" alt="펜 캐릭터의 안내로 흩어진 자료가 한 폴더로 모이고, 학생이 질문을 따라 스스로 생각하고, 정리된 지식 그래프로 남는 흐름">

<sub>모으고, 답 없이 생각하고, 내 지식으로 남깁니다.</sub>

</div>

| 문제 | kokkok의 해결 | 모듈 |
|---|---|---|
| 자료가 흩어져 있음 | 폴더 하나를 연결하면 PDF, 사진, 메모를 읽고 자료마다 배울 수 있는 개념을 붙여 검색할 수 있게 색인합니다. 학생 폴더의 원본은 고치지 않습니다. | 모으기 |
| 답부터 묻게 됨 | 튜터가 최종 답과 전체 풀이를 주지 않도록 **코드로 강제**합니다. 학생은 다섯 단계를 건너뛸 수 없고, 튜터는 학생 자료를 근거로 다음 한 단계만 묻습니다. | 배우기 |
| 공부한 것이 남지 않음 | 학습을 마치면 학생이 자기 말로 쓴 설명이 다듬어지지 않은 채 개념 노드로 저장되고, 관련 개념끼리 이어집니다. | 남기기 |

<br>

## 4. 주요 기능

### 4.1 모으기: 흩어진 자료를 한곳에

<img src="docs/images/collect.gif" alt="시작 화면에서 폴더를 연결하면 사진과 PDF를 읽고, 자료에서 찾은 개념이 나온다" width="900">

- PDF, 학습지·필기 사진, 메모를 읽습니다. 사진은 Qwen OCR이 글로 바꿉니다.
- Qwen이 자료마다 배울 수 있는 개념 이름을 붙이고, 이미 붙인 이름과 맞춰 같은 개념을 한 이름으로 모읍니다.
- AutoRAG가 자료를 색인해 튜터가 근거를 찾을 수 있게 합니다.
- 해설·정답 자료는 "튜터만 봄"으로 표시해 화면에 띄우지 않습니다.

### 4.2 배우기: 답 없이 끝까지 생각하는 다섯 단계

<img src="docs/images/board.gif" alt="가운데 칠판에 근거 자료가 뜨고 오른쪽에서 튜터와 대화하며 설명해 보기로 넘어간다" width="900">

| 목표 잡기 | 먼저 해 보기 | 자료 읽기 | 설명해 보기 | 돌아보기 |
|:---:|:---:|:---:|:---:|:---:|
| 무엇을, 어디까지 아는지 | 자료를 보기 전에 아는 만큼 | 내 자료의 해당 부분을 함께 | 튜터에게 내 말로 | 알게 된 것과 남은 의문 |

- 학습 세션 화면은 가운데 칠판(근거 자료)과 오른쪽 튜터 대화로 나뉩니다.
- 튜터는 펜 캐릭터의 얼굴로 말을 겁니다. 단계는 서버만 바꾸고, 화면에서 건너뛸 수 없습니다.
- 튜터 응답에 근거 번호("자료 1")가 붙고, 누르면 칠판이 그 자료로 바뀝니다. 자료는 3단계 "자료 읽기"부터 칠판에 올라옵니다.
- 자료에 근거가 없는 응답에는 "자료 근거 없음" 표시가 붙습니다.

### 4.3 남기기: 내 지식이 쌓이는 그래프

<img src="docs/images/graph.gif" alt="학습을 마치면 지식 그래프에 개념 노드가 생기고, 노드를 누르면 내가 쓴 설명이 그대로 보인다" width="900">

- 학습을 마치면 개념 노드가 생기고, Qwen이 그래프의 기존 개념과 이름을 맞추고 이어질 개념을 고릅니다.
- 노드에는 학생이 쓴 설명이 요약하거나 다듬지 않은 그대로 남습니다.
- 스스로 설명한 개념, 도움을 받은 개념, 자료로만 있는 개념을 점의 모양으로 구분합니다.

### 4.4 튜터가 지키는 약속

<table>
<tr>
<td width="50%" valign="top">

**답을 달라고 해도 답을 주지 않습니다**

<img src="docs/images/refusal.png" alt="학생이 정답과 풀이를 달라고 하자 튜터가 답 대신 다음 한 단계를 묻는다">

</td>
<td width="50%" valign="top">

**근거가 없으면 "자료 근거 없음"을 붙입니다**

<img src="docs/images/no-evidence.png" alt="자료에서 근거를 찾지 못한 튜터 응답에 주황색 자료 근거 없음 표시가 붙어 있다">

</td>
</tr>
<tr>
<td width="50%" valign="top">

**해설 자료는 튜터만 보고 화면에 띄우지 않습니다**

<img src="docs/images/answer-key-hidden.png" alt="수집함에서 해설 PDF가 해설 · 튜터만 봄으로 표시되고 내용이 보이지 않는다">

</td>
<td width="50%" valign="top">

**학생이 쓴 설명은 그대로 저장합니다**

<img src="docs/images/student-words.png" alt="지식 그래프의 노드 기록에 내 설명 · 내가 쓴 그대로가 학생 문장 그대로 남아 있다">

</td>
</tr>
</table>

<br>

## 5. 시스템 구조

<div align="center">

<img src="docs/images/03-architecture.png" alt="모으기, 배우기, 남기기 세 모듈이 서로 직접 잇지 않고 workspace 파일로만 연결되고, 각 모듈에서 Qwen과 AutoRAG가 쓰이는 곳">

<sub>세 모듈은 서로 부르지 않고 workspace 파일로만 이어집니다.</sub>

</div>

- **한 방향 흐름.** 모으기, 배우기, 남기기는 서로를 import하지 않고 `workspace/`의 파일로만 이어집니다.
- **원본 보존.** 학생 폴더에는 어떤 파일도 쓰지 않습니다. 앱이 만드는 것은 모두 `workspace/` 아래에 둡니다.
- **처리 기록.** Qwen·AutoRAG 호출과 파일 쓰기는 `workspace/trace/<날짜>.jsonl`에 한 줄씩 남고, 화면의 "처리 과정 보기"에서 확인할 수 있습니다.

### Qwen과 AutoRAG 사용처

| 모듈 | 하는 일 | 모델·도구 |
|---|---|---|
| 모으기 | 학습지·필기 사진을 글로 읽기 | Qwen OCR (`qwen-vl-ocr`) |
| 모으기 | 자료마다 개념 이름 붙이기 (이미 붙인 이름과 맞춤) | Qwen (`qwen3.8-flash`) |
| 모으기 · 배우기 | 자료 색인과 근거 검색 (키워드 + 희소 벡터) | AutoRAG Lite (`@autorag/librarian`) |
| 배우기 | 다섯 단계 튜터 대화 (JSON 응답) | Qwen (`qwen3.8-flash`) |
| 배우기 | 응답에 최종 답이나 전체 풀이가 있는지 판정 | Qwen (`qwen3.8-flash`) |
| 남기기 | 개념 이름을 그래프와 맞추고 이어질 개념 고르기 | Qwen (`qwen3.8-flash`) |

모델 이름은 코드에 적지 않고 `.env`로 바꿉니다. 실제 요청·응답 예시는 [`docs/modules/`](docs/modules)와 [`docs/autorag.md`](docs/autorag.md)에 있습니다.

### 저장 파일

| 위치 | 내용 | 쓰는 모듈 → 읽는 모듈 |
|---|---|---|
| `workspace/library/`, `manifest.json` | 읽은 자료, 붙인 개념, 해설 표시 | 모으기 → 배우기, 남기기 |
| `workspace/sessions/*.json` | 학습 세션과 학생이 쓴 설명 | 배우기 → 남기기 |
| `workspace/vault/개념/*.md` | 개념 노드 (마크다운) | 남기기 → 화면 |
| `workspace/trace/*.jsonl` | 바깥 호출과 파일 쓰기 기록 | 모든 모듈 → 화면 |

<br>

## 6. 답을 주지 않게 만드는 방법

<div align="center">

<img src="docs/images/04-rule-check.png" alt="펜 캐릭터가 튜터 응답을 들고 규칙 여섯 개의 관문과 Qwen 답 판정을 통과해야 학생 화면에 가고, 걸리면 이유를 붙여 다시 만든다">

<sub>모든 응답은 코드 검사를 통과해야 학생에게 갑니다.</sub>

</div>

지시문만으로는 규칙이 다 지켜지지 않았습니다. 사전 실험에서 질문이 두 개인 응답, 학생이 조르자 공식을 보여 준 응답이 나왔습니다. 그래서 모든 튜터 응답을 화면에 보내기 전에 코드로 검사합니다.

| 규칙 | 검사 방법 |
|---|---|
| 1. 최종 답과 전체 풀이를 주지 않는다 | 해설의 정답 문자열 검사 + Qwen 답 판정 |
| 2. 짧게, 한 번에 한 단계만 | 응답 길이 제한 |
| 3. 한 턴은 질문 하나로 끝난다 | 질문 개수 검사, 질문 칸 밖의 물음표 검사 |
| 4. 다섯 단계를 건너뛰지 않는다 | 단계는 서버만 바꿈 |
| 5. 근거가 없으면 표시한다 | 근거 번호가 실제 검색 결과와 맞지 않거나, 튜터가 자료에 없다고 말하면 "자료 근거 없음" |
| 6. 해설 자료는 화면에 띄우지 않는다 | 해설 자료는 화면 응답에서 제외 |

검사에 걸리면 걸린 이유를 붙여 다시 생성합니다(최대 2번). 그래도 걸리면 정해 둔 안전한 질문으로 대신합니다. 판단이 애매하면 막는 쪽을 고릅니다.

### 검증

- 테스트 422개를 가짜 Qwen과 가짜 검색으로 돌려 모두 통과했습니다. 실제 API를 부르는 테스트는 없습니다.
- 진짜 Qwen과 AutoRAG로 두 자료 묶음을 넣고, 자료 읽기부터 다섯 단계 학습과 지식 그래프 기록까지 처음부터 끝까지 실행했습니다. 하나는 저장소의 수학 시험용 자료(`samples/학교자료/수학`)이고, 하나는 같은 형식으로 새로 만든 물리 자료입니다. 두 묶음 모두 학습을 마치고 개념 노드가 생겼습니다. 물리 자료는 화면에서 끝까지 진행해, 학생이 쓴 설명이 노드에 글자 그대로 남은 것을 확인했습니다.
- 같은 실행에서 해설 자료는 수집함에 "해설 · 튜터만 봄"으로만 보였고, 자료에 없는 것을 물은 응답에는 "자료 근거 없음"이 붙었습니다.
- 이 README의 GIF와 화면 사진은 `scripts/demo/record.ts`로 녹화한 화면입니다. 튜터 응답은 시연용 가짜 Qwen의 고정 문장이고, 답 거절 사진만 진짜 Qwen으로 돌린 학습 기록을 띄운 화면입니다.

진짜 Qwen 실행에서 찾아 고친 문제입니다.

| 문제 | 고치기 전 | 고친 뒤 |
|---|---|---|
| 3단계 "자료 읽기"에 머묾 | 학생이 고친 생각을 말해도 튜터가 질문만 이어 가서 4단계로 넘어가지 못했고, 지식 그래프에 노드가 생기지 않았습니다 | 3단계에서 학생이 자기 말로 두 번 답하면 고친 생각으로 받고 넘어갑니다. 다시 돌린 두 자료 묶음 모두 다섯 단계를 마치고 노드가 생겼습니다 |
| 한 턴에 질문 둘 | 질문 칸이 아닌 튜터의 말에도 물음표가 들어간 응답이 다섯 번 나왔습니다 | 튜터의 말에 들어간 물음표도 규칙 3 검사에 걸려 다시 만듭니다 |
| 자료에 없는 질문 | 튜터가 "자료에는 없어요"라고 말하면서도 근거 있음으로 표시됐습니다 | 자료에 없다고 말한 응답에는 "자료 근거 없음"이 붙습니다 |
| 같은 말 되풀이 | 바로 앞 턴과 글자까지 같은 응답이 나왔습니다 | 바로 앞 튜터 턴과 같으면 다시 만듭니다 |

<br>

## 7. 개발 방식

팀원들이 대회 전에 기획, 설계, Claude Code 하네스를 함께 준비하고, 대회 당일에는 그 준비물로 Claude Code가 서비스 코드를 바로 구현했습니다.

<div align="center">

<img src="docs/images/05-build-process.png" alt="팀이 대회 전에 기획, 설계 문서, 하네스를 준비하고, 대회 당일 Claude Code가 그 문서로 세 모듈을 나눠 구현하고 작업마다 커밋해 kokkok이 완성된 과정">

<sub>팀이 준비한 문서와 하네스로, 당일 Claude Code가 만들었습니다.</sub>

</div>

### 대회 전: 팀이 함께 준비한 것

주최 측에 확인한 범위 안에서, 코드 없이 아래만 준비했습니다.

| 준비한 것 | 위치 |
|---|---|
| 기획·구현 명세, 구조 설계, 공통 형식 | `docs/spec.md`, `docs/architecture.md`, `docs/contracts.md`, `docs/modules/` |
| 화면 와이어프레임, 디자인 값, 화면 문장, 펜 캐릭터 | `docs/wireframes.md`, `docs/screens/`, `docs/ui-copy.md`, `docs/images/brand/` |
| 튜터 지시문 초안, README 설명 그림(ChatGPT 생성)과 프롬프트 | `src/tutor/prompts/`(초안은 `docs/prompts/`에서 옮김), `docs/images/0*.png`, `docs/image-prompts.md` |
| AutoRAG Lite 실측, 사전 검증에서 겪은 함정, 동작 확인 목록 | `docs/autorag.md`, `docs/pitfalls.md`, `docs/test-checklist.md` |
| 시험용 자료 | `samples/` |
| 대회 당일에 사람이 볼 준비물 안내와 시간표 | `START-HERE.md` |
| Claude Code 하네스: 에이전트 규칙, 작업 명령, 권한 설정 | `AGENTS.md`, `.claude/` |

### 대회 당일: Claude Code로 구현

[`docs/build-plan.md`](docs/build-plan.md)의 작업 T0~T9를 `/task T3`처럼 하나씩 맡겼습니다. 작업마다 순서는 같습니다.

| 1 | 2 | 3 | 4 | 5 | 6 |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 문서 읽기 | 테스트 먼저 | 구현 | `bun run check` | 자기 검토 | 커밋·push |

- 세 모듈은 서로를 부르지 않으므로 서브에이전트 셋에게 동시에 맡겼습니다(T4, T6). 공통 파일과 커밋은 메인 세션만 다뤘습니다.
- 작업 하나가 `main`의 커밋 하나이고, `bun run check`가 통과할 때만 커밋했습니다.

**시간표** (12월 10일, 커밋 시각 기준. 대회 개발 시간은 13:20~18:00)

| 시각 | 작업 | 한 일 | 커밋 |
|:---:|---|---|:---:|
| 12:25 | T0 저장소 | 대회 전에 준비한 기획·설계 문서, 시험용 자료, 에이전트 규칙을 첫 커밋으로 올림 ([`86af5c9`](https://github.com/jomin4/kokkok/commit/86af5c941a2a110ee17ca90c778f4c9a200388e5)) | 1 |
| 12:42 | T1 공통 기반 | 공통 형식, 설정, 처리 기록, 가짜 Qwen과 진짜 Qwen의 뼈대. 당일 첫 코드 커밋 ([`3991c0f`](https://github.com/jomin4/kokkok/commit/3991c0f09e75a06876a8770ab1044605dcd9605e)) | 1 |
| 13:39 | T2 검색과 해설 가리기 | AutoRAG Lite 검색과 색인 점검 도구, 해설 자료를 화면과 기록에서 가리기 | 2 |
| 13:48 | T3 서버와 화면의 틀 | Hono 서버, React 화면의 틀과 사이드바 | 1 |
| 14:01 | T4 세 모듈 (서브에이전트 셋) | 모으기: 폴더 읽기, 사진 글자 읽기, 색인, 개념 붙이기<br>배우기: 다섯 활동 흐름, 규칙 검사, 세션<br>남기기: 개념 노드, 목차, 일지<br>진짜 Qwen의 다섯 기능 연결 | 5 |
| 14:11 | T5 서버 API와 흐름 | 서버 API 전체, 화면 없이 한 번에 도는 `bun run flow` | 1 |
| 14:16 | T6 화면 (서브에이전트 셋) | 설정(수집함)과 시작 단계, 가운데 칠판이 있는 학습 세션, 지식 그래프, 화면 주소 연결 | 4 |
| 14:36~15:27 | T6 화면 다듬기 | 시작 단계의 자료 출처를 AutoRAG 지원 도구의 예시 연결로 바꿈<br>지식 그래프를 자료별 상자 보드, 겹쳐 보기, 확대·축소 캔버스로 바꿈 | 7 |
| 16:19 | T7 진짜로 끝까지 | 진짜 Qwen과 AutoRAG로 두 자료 묶음을 끝까지 돌려 찾은 문제를 고침(3단계에 머묾, 규칙 검사 빈틈) | 1 |
| 17:22~17:57 | T9 제출물 | README 채우기, 데모 영상 녹화 스크립트, GIF와 화면 사진, 시연 영상 링크 | 6 |
| 18:24~ | 마무리 | README 다듬기(팀 소개, 영상 링크, 검증 절, 이 시간표), 공개 저장소 정리(라이선스, 폴더 구조) | 6 |

| 작업 | 당일 커밋 (첫 준비물 커밋 제외) | 테스트 |
|:---:|:---:|:---:|
| T0~T9 | 34개 | 422개 통과 |

<br>

## 8. 팀

<div align="center">
<table>
<tr>
<td align="center" width="33%" valign="top">
<img src="docs/images/team/lee-seungyun.png" alt="이승윤" width="120"><br>
<b>이승윤</b><br>
<sub>maxx-0213</sub><br><br>
<b>배우기 · 튜터</b><br>
<sub>Qwen 연동, 튜터 대화, 규칙 검사, 답 판정, 개념 맞추기</sub>
</td>
<td align="center" width="33%" valign="top">
<img src="docs/images/team/jo-minseok.png" alt="조민석" width="120"><br>
<b>조민석</b><br>
<sub>jomin4</sub><br><br>
<b>모으기</b><br>
<sub>자료 수집, OCR, 개념 붙이기, AutoRAG 색인</sub>
</td>
<td align="center" width="33%" valign="top">
<img src="docs/images/team/jo-sanghyuk.png" alt="조상혁" width="120"><br>
<b>조상혁</b><br>
<sub>sang-mil</sub><br><br>
<b>화면 UI</b><br>
<sub>와이어프레임, 디자인, 화면 구현</sub>
</td>
</tr>
</table>
</div>

<br>

## 9. 한계와 향후 계획

- 정답을 다른 말로 풀어 쓴 응답은 Qwen 판정에 기대므로, 판정이 놓치는 경우가 있을 수 있습니다.
- 수업 녹음과 영상은 아직 읽지 못합니다.
- 튜터는 근거를 찾을 때 개념 이름 하나로만 검색합니다. 그래서 학생이 물은 문제와 딱 맞는 자료(특히 해설)가 검색 결과 위쪽에 오르지 않을 때가 있습니다.
- 2단계 "먼저 해 보기"에서 학생이 답을 조르면, 다시 묻는 말에 힌트가 섞일 때가 있습니다.
- 같은 개념이 다른 이름(예: "관성 법칙"과 "뉴턴 운동 제1법칙")으로 따로 노드가 될 때가 있습니다.
- 4단계 "설명해 보기"에서 주제와 먼 말도 설명 칸에 먼저 기록되고, 뒤에 한 설명으로 바뀝니다.
- 향후 계획
  - **수집처 늘리기.** 지금은 내 컴퓨터 폴더만 실제로 연결되고, 시작 화면의 카카오톡, 디스코드 같은 출처는 예시 연결입니다. AutoRAG가 지원하는 도구를 실제 수집처로 이어, 흩어진 자료를 더 많은 곳에서 모읍니다.
  - **Qwen 튜터 지시문 다듬기.** 위의 한계(2단계 힌트, 검색어, 같은 개념의 다른 이름)를 줄이도록 단계별 지시문과 규칙 검사를 더 다듬습니다.

<br>

---

## 더 보기

<details>
<summary><b>기술 스택</b></summary>

| 영역 | 사용 기술 |
|---|---|
| 언어, 런타임 | TypeScript, Bun |
| 서버 | Hono |
| 화면 | React, Vite |
| AI | Qwen API (`openai` 패키지, DashScope 호환 주소) |
| 검색 | AutoRAG Lite (`@autorag/librarian`, MCP) |
| 저장 | 파일 (JSON, 마크다운). 데이터베이스 없음 |
| 테스트 | `bun test` (가짜 Qwen, 가짜 검색) |
| 개발 | Claude Code (`AGENTS.md`, `.claude/commands/`) |

</details>

<details>
<summary><b>시작하기</b> (준비물, 실행, 명령)</summary>

**준비물**

| 항목 | 내용 |
|---|---|
| Bun 1.2 이상 | 서버, 테스트, 스크립트 |
| Node.js 24 이상 | AutoRAG 검색 서버 |
| 검색 엔진 MinSync | AutoRAG가 첫 색인 때 릴리스를 내려받습니다(127MB). PATH에 `cargo`가 있으면 먼저 빌드를 시도하는데, `protoc`가 없으면 실패하니 그때는 PATH에서 `cargo`를 빼고 실행하세요 ([`docs/autorag.md`](docs/autorag.md)) |
| Qwen API 키 | `.env`의 `DASHSCOPE_API_KEY`. 없으면 `QWEN_MODE=fake`로 가짜 튜터가 동작합니다 |

**실행**

```
bun install
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
bun run dev               # http://localhost:5173
```

시험용 자료는 `samples/학교자료/`에 있습니다. 시작 화면에서 이 폴더를 연결하면 됩니다.

| 명령 | 하는 일 |
|---|---|
| `bun run dev` | 로컬 서버(5174)와 화면(5173)을 함께 띄웁니다 |
| `bun run check` | 타입 검사와 테스트. 실제 API는 부르지 않습니다 |
| `bun run flow` | 화면 없이 모으기 → 배우기 → 남기기를 한 번 실행합니다 |

> 진짜 Qwen을 쓰면 사진, 자료 본문, 대화 내용이 Qwen API로 전송됩니다. 이름이나 학번이 적힌 자료는 가리고 넣으세요.

</details>

<details>
<summary><b>폴더 구조</b></summary>

```
kokkok/
├── src/
│   ├── collect/    모으기: 폴더 읽기, 종류별 처리, 색인 요청
│   ├── tutor/      배우기: 상태 흐름, 세션, 규칙 검사 (prompts/에 튜터 지시문)
│   ├── graph/      남기기: 노드, 목차, 일지
│   ├── shared/     Qwen과 검색의 인터페이스, 처리 기록, 공통 형식, 가짜 Qwen
│   ├── server/     세 모듈을 부르는 API (Hono)
│   └── web/        화면 (React)
├── scripts/
│   ├── dev.ts           서버와 화면을 함께 띄움 (bun run dev)
│   ├── run-flow.ts      화면 없이 모으기 → 배우기 → 남기기 (bun run flow)
│   ├── demo/record.ts   시연 화면 녹화 (Playwright + Edge)
│   └── tools/           Qwen·AutoRAG 연결 점검 도구
├── docs/
│   ├── spec.md          기획과 구현 명세
│   ├── architecture.md  코드 구조, 공통 인터페이스, API
│   ├── contracts.md     세 모듈이 함께 쓰는 형식
│   ├── modules/         모듈별 동작과 실제 요청·응답 예시
│   ├── autorag.md       AutoRAG Lite 사용법과 실측
│   ├── build-plan.md    당일 작업 순서 (T0~T9)
│   ├── pitfalls.md, test-checklist.md  사전 검증에서 겪은 함정, 동작 확인 목록
│   ├── wireframes.md, ui-copy.md, screens/  화면 틀, 문장, 화면 사진
│   ├── image-prompts.md README 그림 프롬프트
│   └── images/          README 그림, GIF, 화면 사진, brand/(펜 캐릭터·글자 로고), team/
├── samples/        직접 만든 시험용 자료
├── .github/        CI (push마다 bun run check)
├── AGENTS.md       코딩 에이전트 규칙 (CLAUDE.md가 불러옴)
├── START-HERE.md   대회 전 준비물 안내 (기록)
└── .claude/        Claude Code 작업 명령과 권한 설정
```

</details>

<br>

<div align="center">

<img src="docs/images/brand/pen-upright.png" alt="" height="72">

<sub>kokkok · 송양빌더스 · Build with Qwen: AutoRAG Hackathon 2026, 자유 아이디어 트랙 · <a href="LICENSE">MIT 라이선스</a></sub>

</div>
