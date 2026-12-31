import { Bank, BankSearchOptions, Nuban, PaymentProvider } from "../src";

const { PAYSTACK, FLUTTERWAVE } = PaymentProvider;
const slugs = (query: string, options?: BankSearchOptions) =>
  Nuban.searchBanks(query, options).map((bank) => bank.slug);

it.each([
  ["  GT-Bank ", "guarantee_trust_bank"],
  ["guaranty trust", "guarantee_trust_bank"],
  ["first_city_monument", "first_city_monument_bank"],
  ["uba", "united_bank_for_africa"],
  ["FCMB", "first_city_monument_bank"],
  ["Kuda MFB", "kuda_microfinance_bank"],
  ["000014", "access_bank"],
  ["c08", "vt_networks"],
])("prioritizes the expected match for %s before limiting", (query, slug) => {
  expect(slugs(query, { limit: 1 })).toEqual([slug]);
});

it("searches exact provider codes and preserves leading zeros", () => {
  expect(slugs("00103", { provider: PAYSTACK })).toEqual(["globus_bank"]);
  expect(slugs("103", { provider: PAYSTACK })).not.toContain("globus_bank");
  expect(slugs("103", { provider: FLUTTERWAVE })).toContain("globus_bank");
  expect(slugs("090267", { provider: PAYSTACK })).toEqual([]);
  expect(slugs("090267", { provider: FLUTTERWAVE })).toEqual(["kuda_microfinance_bank"]);
  expect(slugs("5021")).not.toContain("kuda_microfinance_bank");
});

it("combines a supplied list, provider and prefix filters without changing order", () => {
  const banks = Object.freeze(Nuban.getPossibleNubanBanks("0000014579").reverse());
  expect(Nuban.searchBanks("  ", { banks, provider: PAYSTACK, hasNubanCode: true })).toEqual(banks);
  expect(Nuban.searchBanks("", { banks, hasNubanCode: false })).toEqual([]);
  expect(Nuban.searchBanks("", { provider: FLUTTERWAVE })).toEqual(
    Nuban.getProviderBanks(FLUTTERWAVE)
  );
});

it("excludes historical records unless requested", () => {
  expect(slugs("heritage")).not.toContain("heritage_bank");
  expect(slugs("heritage", { includeHistorical: true })).toContain("heritage_bank");
  expect(Nuban.searchBanks()).toEqual(Nuban.banks.filter((bank) => !bank.historicalReason));
});

it("supports custom aliases, legacy codes and stable partial matches", () => {
  const first = { id: 1, name: "Example One", slug: "one", code: "000001", oldCode: "901" };
  const second = {
    ...first,
    id: 2,
    slug: "two",
    name: "Example Two",
    oldCode: "902",
    aliases: ["Example", "Example Bank"],
  };
  const banks = [null, first, second] as Bank[];
  expect(Nuban.searchBanks("example", { banks })).toEqual([second, first]);
  expect(Nuban.searchBanks("exam", { banks })).toEqual([first, second]);
  expect(Nuban.searchBanks("901", { banks })).toEqual([first]);
});

it.each([
  null,
  [],
  { limit: 0 },
  { limit: 1.5 },
  { provider: "other" },
  { banks: null },
  { hasNubanCode: "no" },
  { includeHistorical: "false" },
])("returns no results for invalid options %#", (options) =>
  expect(Nuban.searchBanks("", options as BankSearchOptions)).toEqual([])
);

it("does not treat punctuation or malformed queries as a request for all banks", () => {
  expect(Nuban.searchBanks("...")).toEqual([]);
  expect(Nuban.searchBanks(null as unknown as string)).toEqual([]);
});
