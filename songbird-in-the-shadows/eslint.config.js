import globals from "globals";
import ts from "typescript-eslint";
export default [
  { ignores: ["dist*/", "test-results/", "playwright-report/"] },
  ...ts.configs.recommended,
  {
    files: ["src/sim/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\./)|\\.\\./",
              message: "Import only local simulation modules.",
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...Object.keys(globals.browser).filter(
          (name) => !(name in globals.builtin),
        ),
        "Date",
        "globalThis",
      ],
      "no-restricted-syntax": [
        "error",
        "ImportExpression",
        "TSImportType",
        'MemberExpression[object.name="Math"][property.name="random"]',
      ],
    },
  },
];
