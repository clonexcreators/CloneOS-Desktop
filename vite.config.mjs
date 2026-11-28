import { defineConfig } from "vite";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(
  process.env.CLONEX_RUNTIME_DIR || "../CloneX_Runtime",
);
const alias = {
  "@clonex-runtime/runtime-core/browser": path.join(
    root,
    "packages/runtime-core/dist/browser/index.js",
  ),
};
for (const name of ["runtime-client", "runtime-core", "runtime-three"]) {
  const entry = path.join(root, "packages", name, "dist", "index.js");
  if (!fs.existsSync(entry))
    throw new Error(
      "Build the V2 Runtime workspace packages first, then set CLONEX_RUNTIME_DIR to its root.",
    );
  alias["@clonex-runtime/" + name] = entry;
}
export default defineConfig({
  resolve: { alias, dedupe: ["three"] },
  server: { port: 1420, strictPort: true },
  clearScreen: false,
  build: { target: "es2022", sourcemap: false },
});
