// 주소의 # 뒷부분으로 화면을 고릅니다. 라우터 라이브러리는 쓰지 않습니다(docs/modules/web.md).
export type Route =
  | { name: "start" }
  | { name: "learn" }
  | { name: "session"; id: string }
  | { name: "graph"; node: string | null }
  | { name: "settings" };

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  const [path = "", query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  switch (parts[0]) {
    case "start":
      return { name: "start" };
    case "session":
      return parts[1] ? { name: "session", id: decodeURIComponent(parts[1]) } : { name: "learn" };
    case "graph":
      return { name: "graph", node: params.get("node") };
    // 예전 주소 #/library는 설정으로 보냅니다.
    case "settings":
    case "library":
      return { name: "settings" };
    default:
      return { name: "learn" };
  }
}
