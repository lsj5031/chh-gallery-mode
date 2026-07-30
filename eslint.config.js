const eslintConfigPrettier = require("eslint-config-prettier");

module.exports = [
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        // Browser globals
        window: "readonly",
        document: "readonly",
        console: "readonly",
        location: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        Image: "readonly",
        URL: "readonly",
        Set: "readonly",
        Object: "readonly",
        Array: "readonly",
        JSON: "readonly",
        Math: "readonly",
        Date: "readonly",
        RegExp: "readonly",
        Error: "readonly",
        Promise: "readonly",
        parseInt: "readonly",
        isNaN: "readonly",
        Buffer: "readonly",
        fetch: "readonly",
        DOMParser: "readonly",
        IntersectionObserver: "readonly",
        MutationObserver: "readonly",
        requestAnimationFrame: "readonly",
        cancelAnimationFrame: "readonly",
      },
    },
    rules: {
      // Possible errors
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "no-constant-condition": "warn",
      "no-debugger": "warn",
      "no-dupe-keys": "error",
      "no-duplicate-case": "error",
      "no-empty": "warn",
      "no-extra-semi": "error",
      "no-unreachable": "warn",
      "no-unsafe-negation": "error",

      // Best practices
      "eqeqeq": ["error", "always"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-self-assign": "error",
      "no-self-compare": "error",
      "no-throw-literal": "error",
      "no-useless-escape": "off",
      "no-fallthrough": "warn",
      "no-redeclare": "error",

      // Variables
      "no-shadow": "off",
      "no-use-before-define": "off",

      // Style (handled by Prettier, but these are logic checks)
      "no-var": "error",
      "prefer-const": ["warn", { destructuring: "all" }],
      "prefer-template": "off",
    },
  },
  eslintConfigPrettier,
];
