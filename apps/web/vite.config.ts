import { library } from "../../packages/storage/src/library.ts";
import { defineConfig } from "vite";
import { projectApi } from "../api/src/projects/http.ts";
import { openProject } from "../../packages/storage/src/project.ts";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    cors: false,
    headers: { "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin" },
    fs: {
      allow: [
        ".",
        "../../packages/workspace",
        "../../packages/pixels",
        "../../node_modules",
      ],
    },
  },
  plugins: [
    {
      name: "local-project",
      configureServer(server) {
        const db = openProject();
        const catalog = library(db);
        server.httpServer?.once("close", catalog.close);
        server.middlewares.use("/api/images", (req, res) => {
          const match = req.url?.match(/^\/p\/([a-f0-9-]{36})\//);
          if (!match) return void projectApi(db, req, res, catalog);
          req.url = req.url!.slice(match[0].length - 1);
          try {
            void projectApi(catalog.get(match[1]), req, res);
          } catch {
            res.writeHead(404);
            res.end();
          }
        });
      },
    },
  ],
});
