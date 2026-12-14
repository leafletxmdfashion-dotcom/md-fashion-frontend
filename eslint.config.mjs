import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    // Other local build folders (NEXT_DIST_DIR): build output, never source.
    ".next-*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored Oxlint plugin; linted by its own upstream, not by this project.
    "tools/**",
  ]),
]);

export default eslintConfig;
