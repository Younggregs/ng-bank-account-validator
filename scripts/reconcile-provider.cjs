// Read a saved Nigerian list-banks response. Never send credentials or edit source.
const { readFileSync } = require("node:fs");
const { Nuban, PaymentProvider } = require("../dist");
const [, , provider, path] = process.argv;
if (!Object.values(PaymentProvider).includes(provider) || !path) {
  throw new Error("Usage: node scripts/reconcile-provider.cjs PAYSTACK|FLUTTERWAVE file.json");
}
const input = JSON.parse(readFileSync(path, "utf8"));
const data = Array.isArray(input) ? input : input.data;
const paystack = provider === PaymentProvider.PAYSTACK;
if (
  !Array.isArray(data) ||
  (!Array.isArray(input) && input.status !== (paystack ? true : "success"))
) {
  throw new Error("Expected a successful Nigerian bank directory response");
}

const { reviewedSlug, normalizeInstitution: normalize } = require("../dist/provider-names");

const rows = data.filter(
  (row) =>
    !paystack ||
    row.currency === undefined ||
    (row.active && row.country === "Nigeria" && row.currency === "NGN" && row.type === "nuban")
);
const candidates = rows.map(({ code, name }) => {
  if (typeof code === "string") code = code.trim();
  if (typeof name !== "string" || typeof code !== "string" || !/^[a-z0-9]+$/i.test(code)) {
    throw new Error("Invalid directory record");
  }
  const alias = reviewedSlug(provider, name);
  const hits = Nuban.banks.filter((bank) =>
    alias ? bank.slug === alias : normalize(bank.name) === normalize(name)
  );
  const bank = hits.length === 1 ? hits[0] : undefined;
  return { code, name, bank };
});

// Collapse identical listings. Never infer a mapping from a code alone.
const unique = candidates.filter(
  ({ code, name, bank }, index) =>
    candidates.findIndex(
      (row) => row.code === code && (bank ? row.bank === bank : row.name === name)
    ) === index
);
const matches = {};
const review = [];
for (const { code, name, bank } of unique) {
  let reason;
  if (!bank) reason = "unknown name";
  else if (bank.historicalReason || bank.slug === "nip_virtual_bank")
    reason = "historical or virtual";
  else if (unique.some((row) => row.code === code && row.bank !== bank)) reason = "shared code";
  // If multiple listed codes match the name, prefer a listed directory ID.
  else if (bank.code !== code && unique.some((row) => row.bank === bank && row.code !== code)) {
    reason = "multiple codes";
  }
  if (reason) review.push({ code, name, reason });
  else matches[bank.slug] = code;
}
const changes = Nuban.banks
  .filter((bank) => bank.providerCodes?.[provider] !== matches[bank.slug])
  .map((bank) => ({
    slug: bank.slug,
    existing: bank.providerCodes?.[provider],
    proposed: matches[bank.slug],
  }));
console.log(JSON.stringify({ provider, matches, review, changes }, null, 2));
