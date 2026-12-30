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
        server.httpServer?.once("close", () => db.close());
        server.middlewares.use("/api/images", (req, res) => {
          void projectApi(db, req, res);
        });
      },
    },
  ],
});
