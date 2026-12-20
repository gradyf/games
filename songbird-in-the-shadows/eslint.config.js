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
        "window",
        "document",
        "localStorage",
        "navigator",
        "performance",
        "Date",
        "globalThis",
        "self",
        "sessionStorage",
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
