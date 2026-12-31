import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";

const require = createRequire(import.meta.url);
const manifest = require("../package.json");
const consumer = mkdtempSync(join(tmpdir(), "nuban-consumer-"));

function npm(args, cwd) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, npm_config_cache: join(consumer, "cache") },
  });
}

// Compare against source files rather than dist so stale build output also fails.
function checkContents(files) {
  const expected = ["LICENSE", "README.md", "package.json"];
  for (const file of readdirSync("src", { recursive: true })) {
    if (!/\.(mts|ts)$/.test(file) || /\.d\.m?ts$/.test(file)) continue;
    const path = "dist/" + file.split(sep).join("/");
    expected.push(path.replace(/ts$/, "js"), path.replace(/\.(m?ts)$/, ".d.$1"));
  }
  assert.deepEqual(
    files.map((file) => file.path).sort(),
    expected.sort(),
    "Unexpected npm package contents"
  );
}

try {
  const output = JSON.parse(
    npm(["pack", "--ignore-scripts", "--json", "--pack-destination", consumer], process.cwd())
  );
  // npm 10/11 return an array, npm 12 keys the output by package name.
  const [packed] = Object.values(output);
  checkContents(packed.files);
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ private: true }));
  npm(
    ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./" + packed.filename],
    consumer
  );

  const installed = require(join(consumer, "node_modules", manifest.name, "package.json"));
  assert.equal(installed.version, manifest.version);
  assert.equal(installed.name, manifest.name);
  copyFileSync("scripts/check-modules.mjs", join(consumer, "check-modules.mjs"));
  execFileSync(process.execPath, ["check-modules.mjs"], { cwd: consumer, stdio: "inherit" });

  // Resolve through the installed package without the repository's compiler settings.
  copyFileSync("tests/types/modules.mts", join(consumer, "modules.mts"));
  copyFileSync("tests/types/commonjs.cts", join(consumer, "commonjs.cts"));
  for (const mode of ["Node16", "NodeNext", "Bundler"]) {
    const module = mode === "Bundler" ? "Preserve" : mode;
    execFileSync(
      process.execPath,
      [
        require.resolve("typescript/bin/tsc"),
        "--strict",
        "--noEmit",
        "--target",
        "ES2022",
        "--module",
        module,
        "--moduleResolution",
        mode,
        "modules.mts",
        "commonjs.cts",
      ],
      { cwd: consumer, stdio: "inherit" }
    );
  }
  console.log(
    `Verified ${packed.filename} (${packed.files.length} files) with CommonJS, ESM and TypeScript.`
  );
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
