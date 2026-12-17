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
    // Os roteiros da simulação de um dia de clínica: fora do git (tem
    // credenciais), rascunho que não é código do app.
    ".sim/**",
    // Os scripts avulsos da rede de demonstração (rodam pelo tsx, com
    // @ts-nocheck): fora do typecheck e do lint do app, como os da simulação.
    "scripts/rede-de-demonstracao*",
  ]),
]);

export default eslintConfig;
