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
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // Advisory perf rule, not a correctness one. Our remaining uses are the
      // documented-acceptable kind: generating a client-only idempotency token
      // after hydration (useId would collide across submits), subscribing to
      // the PWA beforeinstallprompt event, and a mount-time balance animation.
      // Keep it visible as a warning rather than letting it gate CI.
      "react-hooks/set-state-in-effect": "warn",
      // Allow intentionally-discarded destructured vars like `_tripId`.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
]);

export default eslintConfig;
