import { Bank, BankProperty, Nuban, PaymentProvider } from "../src";
import { NIGERIAN_BANKS } from "../src/constants/banks";
import { WEIGHTED_NIGERIAN_BANKS } from "../src/constants/weighted-bank";

it.each(["banks", "weightedBanks"] as const)("protects Nuban.%s at runtime", (key) => {
  const list = Nuban[key];
  expect(Object.isFrozen(list)).toBe(true);
  expect(Reflect.set(Nuban, key, [])).toBe(false);
  expect(Reflect.deleteProperty(Nuban, key)).toBe(false);
  expect(Reflect.set(list, "length", 0)).toBe(false);
  for (const bank of list) {
    expect(Object.isFrozen(bank)).toBe(true);
    if (bank.aliases) expect(Object.isFrozen(bank.aliases)).toBe(true);
    if (bank.providerCodes) expect(Object.isFrozen(bank.providerCodes)).toBe(true);
  }
});

it("protects shared data across direct imports, lookup and search", () => {
  expect(Nuban.banks).toBe(NIGERIAN_BANKS);
  expect(Nuban.weightedBanks).toBe(WEIGHTED_NIGERIAN_BANKS);
  const bank = Nuban.getBank("058", BankProperty.OLD_CODE)!;
  const match = Nuban.searchBanks("GTBank")[0];
  expect(Reflect.set(bank, "name", "Changed")).toBe(false);
  expect(Reflect.set(bank.providerCodes!, PaymentProvider.PAYSTACK, "999")).toBe(false);
  expect(Reflect.set(match.aliases!, 0, "Changed")).toBe(false);
  expect(Nuban.getProviderBankCode(match, PaymentProvider.PAYSTACK)).toBe("058");
  expect(Nuban.searchBanks("GTBank")[0]).toBe(match);
});

it("allows local result arrays to be reordered without changing the directory", () => {
  const original = [...Nuban.banks];
  for (const results of [
    Nuban.searchBanks(),
    Nuban.rankBanks(),
    Nuban.getProviderBanks(PaymentProvider.PAYSTACK),
    Nuban.getPossibleNubanBanks("0000014579", Nuban.banks),
  ]) {
    expect(Object.isFrozen(results[0])).toBe(true);
    results.reverse().pop();
  }
  expect(Nuban.banks).toEqual(original);
});

it("leaves custom records and nested values editable", () => {
  const aliases = ["Local"];
  const bank: Bank = {
    id: 1,
    name: "Custom",
    slug: "custom",
    code: "000016",
    aliases,
    providerCodes: { PAYSTACK: "011" },
  };
  const banks = [bank];
  expect(Nuban.searchBanks("Local", { banks })).toEqual(banks);
  Nuban.rankBanks(banks);
  Nuban.getProviderBanks(PaymentProvider.PAYSTACK, banks);
  aliases.push("New");
  bank.name = "Updated";
  bank.providerCodes!.PAYSTACK = "123";
  expect(Nuban.searchBanks("New", { banks })[0].name).toBe("Updated");
  expect(banks.pop()).toBe(bank);
});
