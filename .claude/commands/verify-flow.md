---
description: 샘플 자료로 모으기 → 배우기 → 남기기를 처음부터 끝까지 확인
argument-hint: [fake|real]
---

샘플 자료로 앱 전체 흐름을 확인합니다. 모드: $ARGUMENTS (비어 있으면 `.env`의 `QWEN_MODE` 그대로).

1. `bun run check`가 통과하는지 봅니다.
2. `workspace/`를 지워도 되는지 사람에게 묻고, 허락하면 지웁니다.
3. `bun run flow`를 돌려 `workspace/manifest.json`, `workspace/sessions/`, `workspace/vault/개념/`, `workspace/trace/`가 생기는지 확인합니다.
4. `bun run dev`로 화면을 띄워 브라우저에서 확인합니다: 시작 단계에서 `samples/학교자료` 연결 → 학습 하나를 다섯 단계 끝까지 → 지식 그래프에 노드.
5. 시연 장면을 하나씩 확인합니다.
   - 답을 달라고 조르면 답 대신 다음 한 단계만 묻는다.
   - 자료에 없는 것을 물으면 "자료 근거 없음" 표시가 붙는다.
   - 해설 PDF는 화면(수집함, 칠판)에 내용이 나오지 않는다.
   - 학생이 쓴 설명이 그래프 노드에 한 글자도 바뀌지 않고 남는다.
   - 학생 폴더(`samples/학교자료`)의 파일이 그대로다.
6. `docs/pitfalls.md`의 항목 중 화면에서 확인할 수 있는 것을 훑습니다.
7. 결과를 표로 알립니다: 항목, 통과 여부, 실패면 증상과 고칠 곳(파일). 고치지는 않고, 고칠지 묻습니다.
