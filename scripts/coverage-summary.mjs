import { readFileSync } from "node:fs";
import jestConfig from "../jest.config.cjs";

const { total } = JSON.parse(readFileSync("coverage/coverage-summary.json", "utf8"));
const thresholds = jestConfig.coverageThreshold.global;

console.log(`### Test coverage on Node.js ${process.version}\n`);
console.log("| Metric | Covered | Coverage | Required | Result |");
console.log("| --- | ---: | ---: | ---: | --- |");
for (const [metric, required] of Object.entries(thresholds)) {
  const { covered, total: count, pct } = total[metric];
  const result = pct >= required ? "Pass" : "Below threshold";
  console.log(`| ${metric} | ${covered}/${count} | ${pct}% | ${required}% | ${result} |`);
}
