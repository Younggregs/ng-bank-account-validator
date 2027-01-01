import { buildBankIndex } from "../src/bank-index";
import { BankRetrievalMode, BankMappingStatus, Nuban, PaymentProvider as Provider } from "../src";

const index = buildBankIndex(Nuban.banks);

test("retains every directory identity including historical records", () => {
  for (const bank of Nuban.banks) {
    expect(index.bySlug(bank.slug)).toContain(bank);
    expect(index.byCode(bank.code)).toContain(bank);
    expect(index.byName(bank.name)).toContain(bank);
    for (const provider of Object.values(Provider)) {
      const code = bank.providerCodes?.[provider];
      if (code) expect(index.byProviderCode(provider, code)).toContain(bank);
    }
  }
});

test("keeps provider codes exact and independent of directory identifiers", () => {
  const [kuda] = index.bySlug("kuda_microfinance_bank");
  expect(index.byName("Kuda-MFB")).toEqual([kuda]);
  expect(index.byProviderCode(Provider.PAYSTACK, "50211")).toContain(kuda);
  expect(index.byProviderCode(Provider.PAYSTACK, "090267")).not.toContain(kuda);
  expect(index.byProviderCode(Provider.FLUTTERWAVE, "90267")).not.toContain(kuda);
  expect(index.byCode("090267")).toContain(kuda);
});

test("preserves ambiguous mappings and deduplicates equivalent aliases per record", () => {
  const a = {
    ...Nuban.banks[0],
    aliases: ["A.B", "AB", "---"],
    providerCodes: { PAYSTACK: "0Ab", FLUTTERWAVE: null },
  };
  const b = { ...Nuban.banks[1], aliases: ["ab"], providerCodes: { PAYSTACK: "0Ab" } };
  const custom = buildBankIndex([a, b]);
  expect(custom.byName("a b")).toEqual([a, b]);
  expect(custom.byName("---")).toEqual([]);
  expect(custom.byProviderCode(Provider.PAYSTACK, "0Ab")).toEqual([a, b]);
  expect(custom.byProviderCode(Provider.PAYSTACK, "0ab")).toEqual([]);
  expect(custom.byProviderCode(Provider.FLUTTERWAVE, "0Ab")).toEqual([]);
});

test("exposes frozen buckets and retains immutable bundled records", () => {
  expect(Object.isFrozen(index)).toBe(true);
  expect(Object.isFrozen(index.byName("missing"))).toBe(true);
  const matches = index.byCode("000005");
  expect(Object.isFrozen(matches)).toBe(true);
  expect(Object.isFrozen(matches[0])).toBe(true);
  expect(matches[0].historicalReason).toBe("merged");
});

test("publishes stable mode and mapping status values", () => {
  expect(Object.values(BankRetrievalMode)).toEqual(["offline", "live", "hybrid"]);
  expect(Object.values(BankMappingStatus)).toEqual([
    "VERIFIED",
    "UNMAPPED",
    "AMBIGUOUS",
    "CONFLICT",
  ]);
});
