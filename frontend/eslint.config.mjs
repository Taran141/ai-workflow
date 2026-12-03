// @ts-check
import tseslint from "typescript-eslint";
import angular from "angular-eslint";

export default tseslint.config(
  { ignores: ["dist/", ".angular/", "node_modules/", "coverage/"] },
  {
    files: ["**/*.ts"],
    extends: [...tseslint.configs.recommended, ...angular.configs.tsRecommended],
    // Lint the inline component templates too.
    processor: angular.processInlineTemplates,
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@angular-eslint/directive-selector": ["error", { type: "attribute", prefix: "app", style: "camelCase" }],
      "@angular-eslint/component-selector": ["error", { type: "element", prefix: "app", style: "kebab-case" }]
    }
  },
  {
    files: ["**/*.html"],
    extends: [...angular.configs.templateRecommended]
  }
);
