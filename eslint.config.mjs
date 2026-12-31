import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/**", "coverage/**"]),
  {
    files: ["**/*.{js,cjs,mjs,ts,mts,cts}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/*.{ts,mts,cts}"],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ["tests/types/**/*.{ts,mts,cts}"],
    // Compile-only fixtures intentionally declare values to assert their types.
    rules: { "@typescript-eslint/no-unused-vars": "off" },
  },
  {
    files: ["tests/types/modules.mts", "tests/types/commonjs.cts"],
    // These fixtures exercise TypeScript CommonJS imports.
    rules: { "@typescript-eslint/no-require-imports": ["error", { allowAsImport: true }] },
  }
);
