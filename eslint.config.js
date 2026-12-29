import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "convex/_generated"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  // Burn-down ratchet (issue #129): files cleaned of explicit `any` and
  // unused variables keep the rules on as errors. Add a file here when its
  // last warning is fixed; remove its entry only by fixing it again.
  {
    files: [
      "convex/authz.ts",
      "convex/subscription.ts",
      "convex/llm.ts",
      "convex/rag.ts",
      "convex/stats.ts",
      "convex/mcp.ts",
      "convex/quizScheduler.ts",
      "convex/seedIslamic.ts",
      "convex/periodTracker.ts",
      "convex/webPush.ts",
      "convex/sse.ts",
      "convex/seedDuas.ts",
      "convex/users.ts",
      "convex/whatsapp.ts",
      "convex/hadithVerifications.ts",
    ],
    rules: {
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  }
);
