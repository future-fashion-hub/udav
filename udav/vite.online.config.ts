import { defineConfig, mergeConfig } from "vite";
import mobile from "./vite.config";

const target = process.env.UDAV_API_PROXY_TARGET || "http://127.0.0.1:8080";
export default defineConfig(mergeConfig(mobile, {
  server: {
    proxy: { "/v1": { target, changeOrigin: true, ws: true } },
  },
}));
