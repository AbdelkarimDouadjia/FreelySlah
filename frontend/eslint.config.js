import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import hooks from "eslint-plugin-react-hooks";

export default [
  { ignores: ["dist"] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat["jsx-runtime"],
  hooks.configs["recommended-latest"],
  {
    files: ["**/*.{js,jsx,mjs}"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.browser, ...globals.node } },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    settings: { react: { version: "detect" } },
    rules: {
      "react/jsx-no-target-blank": "off",
      "no-unused-vars": ["error", { varsIgnorePattern: "React", caughtErrors: "none" }],
      "react/prop-types": "off",
    },
  },
];
