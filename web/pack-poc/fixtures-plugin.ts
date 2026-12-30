import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED_DIR = resolve(HERE, ".generated");

const MIME_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const ID_RE = /^[a-z][a-z0-9-]{0,63}$/;
const REVISION_RE = /^[a-f0-9]{12}$/;

function send(
  res: import("node:http").ServerResponse,
  status: number,
  body: Buffer | string,
  contentType: string,
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(body);
}

function safeFile(packId: string, revision: string, relativePath: string): string | null {
  if (!ID_RE.test(packId) || !REVISION_RE.test(revision)) return null;
  if (!relativePath || relativePath.startsWith("/") || relativePath.includes("\\")) return null;
  const snapshotDir = resolve(GENERATED_DIR, "snapshots", packId, revision);
  const target = resolve(snapshotDir, relativePath);
  const rel = relative(snapshotDir, target);
  if (rel.startsWith("..") || rel === "" || rel.split(/[\\/]/).some((part) => part === "..")) {
    return null;
  }
  return existsSync(target) ? target : null;
}

/** 仅开发服务器使用的 P0 夹具端点；生产面板构建不加载该插件。 */
export function pocFixturesPlugin(): Plugin {
  return {
    name: "sc-remote-poc-fixtures",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? "/";
        const url = new URL(raw, "http://127.0.0.1");
        if (url.pathname === "/poc-fixtures/index.json") {
          const target = resolve(GENERATED_DIR, "index.json");
          if (!existsSync(target)) {
            send(res, 404, "", "text/plain; charset=utf-8");
            return;
          }
          send(res, 200, readFileSync(target), "application/json; charset=utf-8");
          return;
        }
        const manifestMatch = /^\/api\/ui-packs\/([^/]+)\/([^/]+)\/manifest$/.exec(url.pathname);
        if (manifestMatch) {
          const target = safeFile(
            decodeURIComponent(manifestMatch[1] ?? ""),
            decodeURIComponent(manifestMatch[2] ?? ""),
            "manifest.json",
          );
          if (target === null) {
            send(res, 404, "", "text/plain; charset=utf-8");
            return;
          }
          send(res, 200, readFileSync(target), "application/json; charset=utf-8");
          return;
        }
        const assetMatch = /^\/api\/ui-packs\/([^/]+)\/([^/]+)\/assets\/(.+)$/.exec(url.pathname);
        if (assetMatch) {
          const assetPath = decodeURIComponent(assetMatch[3] ?? "");
          const target = safeFile(
            decodeURIComponent(assetMatch[1] ?? ""),
            decodeURIComponent(assetMatch[2] ?? ""),
            assetPath,
          );
          if (target === null) {
            send(res, 404, "", "text/plain; charset=utf-8");
            return;
          }
          const ext = target.slice(target.lastIndexOf("."));
          send(
            res,
            200,
            readFileSync(target),
            MIME_TYPES[ext] ?? "application/octet-stream",
          );
          return;
        }
        next();
      });
    },
  };
}
