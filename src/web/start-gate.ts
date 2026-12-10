// 폴더를 고른 적이 없으면 시작 단계로 보냅니다(docs/modules/web.md, pitfalls 6장 #69).
// App.tsx가 처음에 GET /api/library의 chosen을 묻고, 주소가 바뀔 때마다 이 함수로 갈 곳을 정합니다.
import type { Route } from "./route";

// 보낼 주소를 돌려주고, 그대로 두면 null입니다.
// chosen이 null이면 서버에 묻지 못한 것이라 보내지 않습니다. 서버가 꺼졌을 때 쓰던 학생이 시작 단계에 갇히지 않게 합니다.
export function startRedirect(route: Route["name"], chosen: boolean | null): string | null {
  if (chosen === null) return null;
  if (!chosen) return route === "start" ? null : "#/start";
  return route === "start" ? "#/learn" : null;
}
