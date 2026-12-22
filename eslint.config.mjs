import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      ".open-next/**",
      ".wrangler/**",
      "node_modules/**",
      "vendor/**",
      "out/**",
      "ios/**",
      "android/**",
      "next-env.d.ts",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // New in eslint-config-next 16. It flags loading browser-only state after
      // mount, which the game and the analysis page both do on purpose.
      "react-hooks/set-state-in-effect": "off",
    },
  },
];

export default eslintConfig;
