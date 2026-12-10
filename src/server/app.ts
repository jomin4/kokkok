import { Hono } from "hono";
import type { Config } from "../shared/config";

// 세 모듈(collect, tutor, graph)을 차례로 부르는 유일한 곳입니다(docs/architecture.md "API").
// T3에서는 경로만 두고 501을 돌려줍니다. T5에서 모든 경로를 채웁니다.

export interface AppDeps {
  config: Config;
}

const NOT_YET = { error: "아직 준비 중인 기능이에요" };

export function createApp(_deps: AppDeps): Hono {
  const app = new Hono();

  const routes: [method: "get" | "post", path: string][] = [
    ["get", "/api/library"],
    ["get", "/api/library/progress"],
    ["get", "/api/folders"],
    ["post", "/api/library/refresh"],
    ["post", "/api/library/folder"],
    ["get", "/api/library/files/:id"],
    ["get", "/api/sessions"],
    ["post", "/api/sessions"],
    ["get", "/api/sessions/:id"],
    ["post", "/api/sessions/:id/turns"],
    ["get", "/api/graph"],
    ["get", "/api/graph/nodes/:name"],
    ["get", "/api/trace"],
  ];
  for (const [method, path] of routes) app[method](path, (c) => c.json(NOT_YET, 501));

  return app;
}
