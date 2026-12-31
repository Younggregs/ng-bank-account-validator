import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import api, * as esm from "ng-bank-account-validator";

const require = createRequire(import.meta.url);
const cjs = require("ng-bank-account-validator");
assert.match(import.meta.resolve("ng-bank-account-validator"), /\/dist\/index\.mjs$/);
assert.match(
  pathToFileURL(require.resolve("ng-bank-account-validator")).href,
  /\/dist\/index\.js$/
);
assert.equal(api, cjs);
for (const [name, value] of Object.entries(cjs)) {
  assert.equal(esm[name], value, `Inconsistent export: ${name}`);
}
assert.equal(esm.Nuban.banks, cjs.Nuban.banks);
assert.equal(esm.validateChecksum("0000014579", "000011"), true);
assert.equal(
  require("ng-bank-account-validator/dist/constants/banks").NIGERIAN_BANKS,
  esm.Nuban.banks
);
assert.equal(require("ng-bank-account-validator/dist/index.js"), cjs);
