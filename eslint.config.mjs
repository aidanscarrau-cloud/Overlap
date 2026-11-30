import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: [".next/**", "node_modules/**", "video-worker/**", "public/**", "next-env.d.ts", "supabase/**", "e2e/report/**", "test-results/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // `a && b()` and `x ? a() : b()` as statements are used on purpose for short event handlers.
      "@typescript-eslint/no-unused-expressions": ["warn", { allowShortCircuit: true, allowTernary: true }],
      // Leading underscore = deliberately unused (e.g. dropping a key from an object).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      // Pictures are user uploads, data: URLs and signed links, which next/image can't optimise.
      "@next/next/no-img-element": "off",
    },
  },
];

export default config;
