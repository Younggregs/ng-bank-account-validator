module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["./tests", "./src"],
  collectCoverageFrom: ["src/**/*.ts"],
  coverageThreshold: {
    global: { branches: 95, functions: 95, lines: 95, statements: 95 },
  },
  moduleNameMapper: {
    "^@/(.*)$": "./$1",
  },
};
