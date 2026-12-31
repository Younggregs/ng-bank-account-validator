// Run after npm run build. Read a saved Interswitch directory sample offline.
const { readFileSync } = require("node:fs");
const { Nuban } = require("../dist");

const source = readFileSync(process.argv[2], "utf8");
const sample = source.match(/```json\s*([\s\S]*?)```/);
const institutions = JSON.parse(sample ? sample[1] : source);
if (!Array.isArray(institutions) || !institutions.some((row) => row.nipCode)) {
  throw new Error("Expected an Interswitch receiving institutions array");
}

function normalize(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const counts = {};
for (const bank of Nuban.banks) {
  const rows = institutions.filter((row) => row.nipCode === bank.code);
  let result = "missing";
  if (rows.length > 1) result = "ambiguous";
  else if (rows.length === 1) {
    result = normalize(bank.name) === normalize(rows[0].name) ? "sameNameAndCode" : "reviewName";
  }
  counts[result] = (counts[result] || 0) + 1;
  console.log(
    JSON.stringify({
      code: bank.code,
      slug: bank.slug,
      result,
      names: rows.map((row) => row.name),
      historicalReason: bank.historicalReason,
      nubanCode: bank.nubanCode,
    })
  );
}
console.error(counts);
