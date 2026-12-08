import { FlatCompat } from "@eslint/eslintrc";
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
export default [...compat.extends("next/core-web-vitals", "next/typescript"), { ignores: [".next/**", ".pgdata/**"] },
  // concise `a && b()` / `(e.preventDefault(), x)` handlers are intentional
  { rules: { "@typescript-eslint/no-unused-expressions": "off" } }];
