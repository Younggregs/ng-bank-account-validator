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

// Exercise the installed JavaScript entry points without provider credentials.
let requests = 0;
globalThis.fetch = async (url, options) => {
  requests++;
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.Authorization, "Bearer package-test-secret");
  return Response.json({ status: "success", data: [{ id: 22, name: "Kuda", code: "090267" }] });
};
for (const sdk of [cjs, esm]) {
  const client = new sdk.Nuban("package-test-secret", sdk.PaymentProvider.FLUTTERWAVE);
  assert.ok(!JSON.stringify(client).includes("package-test-secret"));
  const offline = await client.getBanks({ mode: "offline" });
  assert.equal(offline.data, sdk.Nuban.banks);
  const live = await client.getBanks({ mode: "live" });
  assert.equal(live.data[0].providerCode, "090267");
  const hybrid = await client.getBanks();
  assert.equal(hybrid.metadata.source, "provider");
  const [row] = sdk.Nuban.searchBanks("Kuda MFB", { banks: hybrid.data });
  assert.equal(row.mappingStatus, sdk.BankMappingStatus.VERIFIED);
  assert.equal(row.bank.providerCodes.PAYSTACK, "50211");
  assert.equal((await client.getBanks()).metadata.source, "cache");
}
assert.equal(requests, 4);
