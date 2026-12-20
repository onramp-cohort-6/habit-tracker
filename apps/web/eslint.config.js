import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...nextJsConfig,
  {
    files: ["**/*.tsx"],
    // TypeScript checks props, including inferred calendar render callbacks.
    rules: { "react/prop-types": "off" },
  },
];
