import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/web",
  publicDir: "public",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      // 끝의 /까지 적습니다. "/api"로 적으면 화면 코드 /api.ts까지 서버로 넘어가 화면이 뜨지 않습니다(pitfalls 6장).
      "/api/": { target: "http://127.0.0.1:5174", changeOrigin: false },
    },
  },
  build: { outDir: "../../dist", emptyOutDir: true },
});
