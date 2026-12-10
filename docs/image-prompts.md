# README 그림: ChatGPT 이미지 프롬프트

README의 대표 그림과 설명 그림(문제 정의, 해결 방법, 시스템 구조, 규칙 검사, 개발 방식)은 ChatGPT로 만듭니다. 모든 그림에 kokkok의 펜 캐릭터가 튜터로 나옵니다. 시연 GIF와 화면 사진은 여기 넣지 않습니다. 그것들은 당일 앱 화면을 찍어 만듭니다.

## 언제, 누가

그림 여섯 장은 대회 전(12월 9일)에 만들어 `docs/images/`에 넣었고 README에 들어 있습니다. 아래 표는 당일 다시 만들어야 할 때의 순서입니다.

| 시각 | 누가 | 할 일 |
|---|---|---|
| T7 시작할 때 (16:20) | 세션 | 이 문서의 프롬프트가 지금 만든 앱과 맞는지 봅니다. "줄이는 순서"로 뺀 기능이 그림에 있으면 그 문장을 고치고, 고친 프롬프트를 알려 줍니다 |
| T7 동안 (16:20~16:45) | 사람 | 세션이 `/verify-flow real`을 도는 동안 ChatGPT에 프롬프트를 하나씩 넣어 그림을 만들고, 아래 파일 이름으로 `docs/images/`에 저장합니다 |
| T9-1 (`/fill-readme`) | 세션 | 저장된 그림을 하나씩 열어 아래 "검수 표"로 보고, 판정 표를 보여 줍니다. 쓸지는 사람이 정합니다. 쓰기로 한 그림을 README에 넣습니다 |

그림이 늦거나 마음에 들지 않으면 README의 그 자리는 글만 둡니다. 그림 때문에 제출을 늦추지 않습니다.

## 파일 이름과 README 자리

README 맨 위에는 펜 캐릭터(`docs/images/brand/pen-write.png`)와 글자 로고가 이미 있습니다. 아래 그림들은 그 캐릭터가 README의 각 절에서 이야기를 이어 가도록 만든 것입니다. 01만 예외로, 캐릭터가 등장하기 전의 문제 상황이라 펜이 나오지 않습니다.

| 파일 | README 자리 | 펜 캐릭터의 역할 | 그림 아래 한국어 한 줄 |
|---|---|---|---|
| `docs/images/00-hero.png` | 1. 소개 | 노트를 콕콕 두드려 흩어진 자료를 지식 그래프로 정리 (이름 "콕콕"의 뜻) | 펜이 콕콕 짚으면, 흩어진 자료가 내 지식으로 정리됩니다. |
| `docs/images/01-problem.png` | 2. 문제 정의 | 나오지 않음 | 흩어진 자료, 답부터 묻는 습관, 남지 않는 공부. |
| `docs/images/02-solution.png` | 3. 해결 방법 | 모으기 → 배우기 → 남기기 내내 학생을 안내 | 모으고, 답 없이 생각하고, 내 지식으로 남깁니다. |
| `docs/images/03-architecture.png` | 5. 시스템 구조 | 배우기 모듈 옆의 튜터 (작게) | 세 모듈은 서로 부르지 않고 workspace 파일로만 이어집니다. |
| `docs/images/04-rule-check.png` | 6. 답을 주지 않게 만드는 방법 | 튜터 응답을 들고 관문 여섯 개와 답 판정을 통과 | 모든 응답은 코드 검사를 통과해야 학생에게 갑니다. |
| `docs/images/05-build-process.png` | 7. 개발 방식 | 완성된 앱 창에서 튀어나옴 | 팀이 준비한 문서와 하네스로, 당일 Claude Code가 만들었습니다. |
| `docs/images/06-contest-day.png` | 7. 개발 방식 · 대회 당일 | 커밋 사다리 꼭대기에서 완성을 콕콕 | 작업 하나가 커밋 하나, 검사를 통과할 때만 쌓았습니다. |

"그림 아래 한국어 한 줄"은 `/fill-readme`가 그림을 넣을 때 `<sub>`로 붙입니다.

## 공통 스타일 문단

ChatGPT에 프롬프트를 넣을 때 **펜 캐릭터 그림을 함께 첨부합니다**: `docs/images/brand/pen-write.png`(저장소에서는 `src/web/assets/pen-write.png`). 첨부가 없으면 캐릭터 모양이 그림마다 달라집니다.

스타일과 캐릭터 설명은 프롬프트마다 그대로 들어 있습니다. 하나씩 붙여 넣어도 같은 느낌이 나오게 하려는 것입니다. 캐릭터가 입체 장난감 느낌이라 그림도 납작한 벡터 대신 부드러운 입체로 맞췄습니다.

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.
```

| 색 | 뜻 |
|---|---|
| 펜의 노랑, 코발트 파랑 | kokkok과 튜터 (파랑은 Qwen, 지금 단계도 뜻함) |
| 청록 `#2A9D99` | 학생 자료, 근거, AutoRAG, 마친 학습 |
| 주황 `#DD5B00` | 주의, 코드 검사, 문제 |

모든 프롬프트 끝에 붙는 문장:

```
Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

라벨은 영어로 씁니다. ChatGPT가 한글을 자주 틀리게 그리기 때문입니다. README에서는 그림 아래에 한국어 한 줄을 붙입니다.

## 프롬프트

### 00-hero.png (선택)

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: the kokkok pen mascot stands tilted on an open notebook in the center, tapping the page with its tip ("kok kok"), small blue tap marks around the tip.
On the left, a messy cloud of school handouts, a workbook, photos of handwritten notes and sticky notes floats in disorder.
As the pen taps, the papers on the right side turn into a tidy, glowing knowledge graph of 7 to 9 connected teal dots rising from the notebook.
Calm, hopeful mood. Wide composition, the mascot is the hero and clearly the largest element.

No text, no letters, no labels, no logos other than the mascot, no emoji. Wide banner 2:1 (1536x768).
```

### 01-problem.png

캐릭터 그림을 첨부하지 않습니다. 펜이 나오기 전의 문제 상황입니다.

```
Soft 3D illustration for a product README, clean toy-like render: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: warm yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Scene: three problem panels side by side, each with a small orange warning badge and a short caption underneath. No mascot or character other than the student appears.
Panel 1 "Scattered materials": school handouts, an academy workbook, a phone full of photos of handwritten notes, and an answer-key booklet scattered across a desk, a bag and a chat window. A small faceless student figure looks at the pile with a question mark.
Panel 2 "Answer first": the same student types "Just give me the answer" into a plain gray generic chatbot window; it instantly returns a huge block with a formula and a stamped "Answer". Next to it, the student's thought bubble is empty.
Panel 3 "Nothing remains": after closing the chat, the desk is still messy and an empty notebook page is labeled "What did I learn?".
Use orange only for warning badges; everything else in soft grays. Keep the three panels the same size.

Labels in English, short, clean sans-serif, perfectly legible. No logos, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

### 02-solution.png

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: a left-to-right transformation in three stages connected by a thin gray path, telling "scattered to organized". The kokkok mascot guides the student through all three stages.
Stage 1, teal, label "Collect": the scattered handouts, workbook pages, note photos and answer key fly into one neat folder with a lock badge "Original untouched". The answer key goes into a small closed drawer labeled "Tutor only". The mascot taps the folder.
Stage 2, blue, label "Think, no answers": a faceless student figure walks across five round stepping stones labeled "Goal", "Try first", "Read", "Explain", "Reflect". The mascot floats beside the student with one short speech bubble containing a single question mark and a small teal tag "Source 1". A small orange shield labeled "No final answer" guards the path.
Stage 3, teal, label "My knowledge": a tidy knowledge graph of 7 to 9 connected dots grows out of a notebook; one dot is highlighted with a note card "In my own words". The mascot looks at it happily.
Make the left side look messy and the right side clean and organized. Keep the three stages evenly spaced.

Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

### 03-architecture.png

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: a clean architecture diagram drawn as three rounded building blocks standing side by side on one long shared base plate. The mascot appears small, standing next to block 2 as the tutor; the diagram is the main subject.
Left of everything: a folder labeled "Student folder" with a lock badge "Read only", a thin arrow into the first block only.
Block 1 "Collect": inside, three small labeled chips: "Qwen OCR" (blue), "Qwen concepts" (blue), "AutoRAG index" (teal).
Block 2 "Learn": chips "AutoRAG search" (teal), "Qwen tutor" (blue), "6 rule checks" (orange).
Block 3 "Keep": chips "Qwen concept match" (blue), "Concept notes" (teal), "Knowledge graph" (teal).
The three blocks do NOT touch each other and have NO arrows between them. Instead each block has a short vertical pipe down into the shared base plate.
The base plate is labeled "workspace/ files" and shows three small file tabs: "library", "sessions", "vault".
A thin dotted line runs along the bottom edge of the base plate labeled "trace log: every call is recorded".
Small legend in a corner: blue dot "Qwen", teal dot "AutoRAG / materials", orange dot "Code check".

Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

### 04-rule-check.png

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: the kokkok mascot carries a speech bubble labeled "Tutor reply" from left to right through a row of six small arched gates, then one larger gate, before reaching a student desk on the far right.
The six small gates are orange with a check badge and a tiny icon each, labeled in order: "No final answer", "Short", "One question", "Server sets step", "Sources checked", "Answer key hidden".
The larger seventh gate is blue, labeled "Qwen answer judge".
At the far right, a simple desk with a screen showing one short bubble with a single question mark, label "Student sees one question".
Below the gates, a curved orange return arrow loops from the gates back to the start, labeled "Blocked: retry with the reason (max 2)". At the end of that loop, a small gray card labeled "Safe fallback question".

Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

### 05-build-process.png

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: a two-part build story on a horizontal timeline.
Left part, labeled "Before the contest: team prep": three small desks side by side (no people, just desk objects), labeled "Collect", "Qwen", "UI". From the desks, documents flow into one shared toolbox labeled "Harness": inside the toolbox are a spec document, wireframe sheets, sample files and a small orange shield labeled "AGENTS.md rules".
A dotted vertical line labeled "13:20 contest day" separates the two parts.
Right part, labeled "Contest day: Claude Code builds": the toolbox opens into one blue rounded terminal window labeled "Claude Code" reading a numbered checklist "T0 ... T9". From the terminal, three thin lines fan out to three smaller teal terminal windows labeled "collect", "tutor", "graph", each inside its own separate folder box, caption "3 subagents in parallel". The lines rejoin, and a column of small commit dots climbs upward like a ladder to "18:00", label "One task = one commit", with a small teal check badge "Tests pass".
At the top of the ladder, the kokkok mascot pops out of a finished app window, tapping happily.

Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

### 06-contest-day.png

README 7절 "대회 당일: Claude Code로 구현"의 글(작업 T0~T9, 작업마다 정해진 순서, 서브에이전트 셋, 작업 하나가 커밋 하나, 당일 시각과 숫자)을 한 장으로 보여 줍니다. 숫자는 README의 개발 방식 표와 같아야 합니다.

```
Soft 3D illustration for a product README, clean toy-like render that matches the attached mascot exactly: smooth matte-glossy plastic look, rounded shapes, gentle soft shadows, plain white background with light warm-gray floor and panels (#F7F7F5), airy layout with generous empty space. Accent colors: the mascot's yellow and cobalt blue, plus teal (#2A9D99) and orange (#DD5B00); text in black. No photorealism, no realistic people (students are simple faceless rounded figures).

Mascot (use the attached image as the exact reference, do not redesign it): kokkok, a yellow hexagonal mechanical pen with a blue cap, a blue clip, a silver tip and two black oval eyes with white highlights, no mouth, no arms. When it taps, two or three small blue tap marks appear near the tip.

Scene: "Contest day" as one clean horizontal timeline, read left to right, in three bands.

Top band, a thin timeline bar with four small markers: "12:25 Prep docs", "12:42 First code", "13:20 Contest starts", "18:00 Submit".

Middle band, left: a blue rounded terminal window labeled "Claude Code (main session)" showing a checklist "T0 ... T9" and one highlighted command chip "/task T3". From it, a loop of five small rounded steps in a circle, each a simple icon with a label: "Read docs", "Tests first", "Build", "bun run check", "Self-review", then an arrow out to "Commit + push". A small orange gate sits on the arrow before "Commit + push", labeled "Only if check passes".
Middle band, center: from the main terminal, three thin lines fan out to three smaller teal terminal windows, each inside its own separate folder box, labeled "collect", "tutor", "graph", caption "3 subagents in parallel". The three folder boxes do not touch each other and have no arrows between them. A small lock icon on the main terminal labeled "Shared files + commits: main session only".

Right band: a ladder of commit dots climbing upward, each dot a small blue circle, caption "One task = one commit". Two teal stat badges beside the ladder: "T0-T9 done" and "422 tests pass". At the top of the ladder, the kokkok mascot taps a finished app window, with blue tap marks.

Labels in English, short, clean sans-serif, perfectly legible. No logos other than the mascot, no brand marks, no emoji. Landscape 3:2 (1536x1024).
```

## 검수 표

T9-1에서 세션이 그림마다 이 표로 보고, "파일 / 판정 / 확인한 것" 표로 보여 줍니다. 고칠 것이 있으면 ChatGPT에 그대로 넣을 영어 한 문장을 줍니다. 쓸지 말지는 사람이 정합니다. "그대로 쓴다"고 하면 다시 고치자고 하지 않습니다.

| 볼 것 | 흔한 실수 |
|---|---|
| 라벨 철자, 깨진 글자 | 비슷한 모양의 엉뚱한 단어가 들어감 |
| 세 모듈 사이에 화살표가 생기지 않았나 (03) | 모듈끼리 화살표로 이어져 "서로 부른다"로 읽힘. 원칙 2와 어긋남 |
| 다섯 단계의 순서와 이름 (02), 왼쪽은 어지럽고 오른쪽은 정리된 대비 (02) | 단계가 넷이나 여섯으로 그려짐 |
| 관문 여섯 개와 판정 관문 하나 (04) | 개수가 틀리거나 라벨이 겹침 |
| 색의 뜻 | Qwen이 청록, 자료가 파랑처럼 뒤바뀜 |
| 펜 캐릭터가 첨부 그림과 같은가 | 입이나 팔이 생김, 색이 바뀜, 연필로 그려짐, 눈이 하나·셋 |
| 01에 펜 캐릭터가 없는가 | 답을 주는 나쁜 챗봇 자리에 펜 캐릭터가 들어감 |
| 로고, 실제 사람, 이모지 | 회사 로고 비슷한 마크가 들어감 |
| 지금 앱과 맞는가 | 당일에 뺀 기능이 그림에 남아 있음 |
| 화면에 API 키나 개인 정보가 없는가 | 생성 그림에는 거의 없지만 한 번 봄 |
