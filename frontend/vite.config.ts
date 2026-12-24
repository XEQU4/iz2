import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";

// The release version has one source: frontend/package.json (pyproject.toml mirrors it).
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

/**
 * Django serves the workspace under /app/, Vite at the root. Links from
 * Django's own pages ("Open workspace", sign-in) must work in both.
 */
const workspaceAddress: Plugin = {
  name: "iz2-workspace-address",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const path = /^\/app(?:[\\/]+(.*))?$/.exec(request.url ?? "");
      if (!path) return next();
      response.writeHead(302, { Location: "/" + (path[1] ?? "") }).end();
    });
  },
};

export default defineConfig(({ command }) => ({
  plugins: [react(), workspaceAddress],
  define: { __APP_VERSION__: JSON.stringify(version) },
  base: command === "build" ? "/static/frontend/" : "/",
  build: {
    outDir: "../static/frontend",
    emptyOutDir: true,
    manifest: "vite-manifest.json",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules") &&
            /react-dom|react-router|\/react\//.test(id)
          )
            return "vendor";
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: {
      // The API reference and the other Django pages need Django's own assets.
      "/static": "http://127.0.0.1:8000",
      "/legacy": "http://127.0.0.1:8000",
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (request, incoming) => {
            if (incoming.headers.origin === "http://127.0.0.1:5173") {
              request.setHeader("Origin", "http://127.0.0.1:8000");
            }
          });
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
}));
