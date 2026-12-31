import { createChecksumMatcher, isAccountNumber, isNubanCode } from "./checksum";
import { BankProperty, PaymentProvider, type Bank } from "./types";

export function isProviderCode(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9]+$/.test(value);
}

export function hasBankFields(bank: Bank): boolean {
  return (
    bank !== null &&
    typeof bank === "object" &&
    Number.isSafeInteger(bank.id) &&
    typeof bank.name === "string" &&
    bank.name.trim() !== "" &&
    typeof bank.slug === "string" &&
    bank.slug.trim() !== "" &&
    typeof bank.code === "string" &&
    bank.code.trim() !== ""
  );
}

export function getPossibleNubanBanks(accountNumber: string, banks: readonly Bank[]): Bank[] {
  if (!isAccountNumber(accountNumber) || !Array.isArray(banks)) {
    return [];
  }

  const matches = createChecksumMatcher(accountNumber);
  return banks.filter(
    (bank) =>
      isNubanCode(bank?.nubanCode) &&
      !bank.historicalReason &&
      hasBankFields(bank) &&
      matches(bank.nubanCode)
  );
}

export function rankBanks(
  banks: readonly Bank[],
  weightedBanks: readonly Bank[],
  weightsBySlug: Readonly<Record<string, number>>
): Bank[] {
  if (!Array.isArray(banks)) return [];

  const defaults = new Map(weightedBanks.map((bank) => [bank.slug, bank.weight]));
  const score = (bank: Bank): number => {
    const override =
      weightsBySlug && Object.prototype.hasOwnProperty.call(weightsBySlug, bank.slug)
        ? weightsBySlug[bank.slug]
        : undefined;
    for (const weight of [override, bank.weight, defaults.get(bank.slug)]) {
      if (typeof weight === "number" && Number.isFinite(weight) && weight >= 0) {
        return weight;
      }
    }
    return 0;
  };

  return banks
    .filter(hasBankFields)
    .map((bank) => ({ bank, weight: score(bank) }))
    .sort(
      (a, b) =>
        Number(!!a.bank.historicalReason) - Number(!!b.bank.historicalReason) || b.weight - a.weight
    )
    .map((entry) => entry.bank);
}

export function getProviderBankCode(
  bank: Bank,
  provider: PaymentProvider
): string | null | undefined {
  if (!hasBankFields(bank) || !Object.values(PaymentProvider).includes(provider)) {
    return undefined;
  }
  const code = bank.providerCodes?.[provider];
  return code === null || isProviderCode(code) ? code : undefined;
}

export function getProviderBanks(provider: PaymentProvider, banks: readonly Bank[]): Bank[] {
  if (!Array.isArray(banks)) return [];
  return banks.filter(
    (bank) => isProviderCode(getProviderBankCode(bank, provider)) && !bank.historicalReason
  );
}

export function getBank(
  value: string,
  property: BankProperty,
  banks: readonly Bank[],
  weightedBanks: readonly Bank[]
): Bank | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  switch (property) {
    case BankProperty.SLUG:
      return banks.find((bank) => bank.slug === value);
    case BankProperty.CODE:
      return banks.find((bank) => bank.code === value);
    case BankProperty.OLD_CODE:
      return weightedBanks.find((bank) => bank.oldCode === value);
    default:
      return undefined;
  }
}
