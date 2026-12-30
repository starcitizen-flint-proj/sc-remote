import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { checkPackDirectory } from "./validate-pack.mjs";

const packDir = process.argv[2];
const outputPath = process.argv[3];
if (!packDir) {
  console.error("用法：node settings-example.mjs <pack-dir-or-manifest> [out.json]");
  process.exit(2);
}
const resolved = resolve(packDir);
const manifestPath = resolved.endsWith(".json") ? resolved : join(resolved, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (!resolved.endsWith(".json")) {
  const report = checkPackDirectory(resolved);
  if (!report.ok) {
    console.error(report.errors.join("\n"));
    process.exit(1);
  }
}
const values = {};
for (const [key, definition] of Object.entries(manifest.settings ?? {})) {
  if (definition && typeof definition === "object" && "default" in definition) {
    values[key] = definition.default;
  }
}
const text = `${JSON.stringify(values, null, 2)}\n`;
if (outputPath) {
  writeFileSync(resolve(outputPath), text);
} else {
  process.stdout.write(text);
}
