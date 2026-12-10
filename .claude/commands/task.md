---
description: docs/build-plan.md의 작업 하나를 main에서 끝내고 커밋·push
argument-hint: <작업 번호, 예: T3>
---

작업 $ARGUMENTS 를 진행합니다. 브랜치를 만들지 않고 `main`에서 일합니다.

1. `docs/build-plan.md`에서 "$ARGUMENTS" 절을 찾아 읽습니다. 만들 파일, 지킬 것, 테스트, 완료 기준을 그대로 할 일로 삼습니다. 절을 찾지 못하면 멈추고 묻습니다.
2. 그 절이 가리키는 문서를 읽습니다: `docs/spec.md`의 해당 장, `docs/architecture.md`, `docs/contracts.md`, 해당 모듈의 `docs/modules/*.md`, `docs/pitfalls.md`의 해당 장, `docs/test-checklist.md`의 해당 묶음. 화면 작업이면 `docs/wireframes.md`, `docs/ui-copy.md`, `docs/screens/`의 사진도 봅니다.
3. `git status`로 작업 트리가 깨끗한지 봅니다. 앞 작업의 커밋하지 않은 변경이 있으면 멈추고 알립니다.
4. 할 일 목록을 짧게 세웁니다. 완료 기준 하나하나가 확인 항목이 됩니다.
5. 절에 "나눠 맡기기"가 있으면 그대로 서브에이전트를 띄웁니다. 각 서브에이전트에게 맡을 폴더, 읽을 문서, 완료 기준, 그리고 "그 폴더 밖과 `src/shared/`의 공통 파일은 고치지 말 것, 커밋하지 말 것, 공통 파일에 필요한 변경은 보고할 것"을 줍니다. 결과가 오면 메인 세션이 공통 파일(`qwen-real.ts` 등)을 고치고 합칩니다.
6. 테스트를 먼저 씁니다. `docs/test-checklist.md`의 해당 묶음 항목을 테스트로 옮기고, 실패하는 것을 확인한 뒤 구현합니다. Qwen과 AutoRAG는 가짜 구현이나 가짜 `chat`으로만 테스트합니다.
7. 구현합니다. 파일 이름과 함수 이름은 문서 그대로 씁니다.
8. `bun run check`를 통과시킵니다. 화면 작업이면 `bun run dev`로 띄워 브라우저에서 확인하고 `docs/screens/`의 사진과 견줍니다.
9. 문서와 달라진 동작이 있으면 `docs/architecture.md`나 `docs/modules/`를 고칩니다.
10. 변경 전체를 스스로 검토합니다: 완료 기준, 네 원칙과 튜터 규칙, 해당 함정 항목, API 키가 들어가지 않았는지(`git diff`에 키 모양 문자열이 없는지). 고칠 것이 있으면 고치고 다시 검사합니다.
11. 커밋합니다. 제목 `<종류>(<영역>): <한국어 요약>`, 본문 첫 줄 `작업: $ARGUMENTS`. 작업이 크면 의미 단위로 두세 개로 나눠도 됩니다. 커밋마다 `bun run check`가 통과하는 상태여야 합니다.
12. `git push origin main`. 실패하면 강제로 밀지 말고 이유를 알립니다.
13. 완료 기준별로 한 일과 확인한 방법, 걸린 시간, 다음 작업 번호를 짧게 알립니다. 계획 시간보다 크게 늦었으면 `docs/build-plan.md`의 "줄이는 순서"에서 무엇을 뺄지 제안합니다.
