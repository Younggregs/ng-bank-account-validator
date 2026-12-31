module.exports = {
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.tests.json" }],
  },
  testEnvironment: "node",
  roots: ["./tests", "./src"],
  collectCoverageFrom: ["src/**/*.ts"],
  coverageReporters: ["text", "lcov", "json", "json-summary", "clover"],
  coverageThreshold: {
    global: { branches: 95, functions: 95, lines: 95, statements: 95 },
  },
};
