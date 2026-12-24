import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "prisma/**",
    "public/**", // vendored draw.io static app — not our source
  ]),
  {
    // This UI is a faithful port of a single-file vanilla-JS app: view renderers
    // are intentionally nested render functions, and the Draw.io viewer syncs
    // SVG sizing via effects. Downgrade the newer opinionated hook rules to warn.
    rules: {
      "react-hooks/static-components": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
]);

export default eslintConfig;
