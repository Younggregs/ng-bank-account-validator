import { BankMappingStatus, type ProviderBank, type EnrichedBank } from "./bank-list";
import type { ReadonlyBank } from "./types";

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

export type BankEntry = ReadonlyBank | ProviderBank | EnrichedBank;
export type BankResult<T> = T extends Bank ? ReadonlyBank : T;

// Keep the original row for display and routing. Only consistent verified
// listings can contribute directory metadata.
export function describeBank(entry: BankEntry) {
  if (!entry || typeof entry !== "object") return;
  if (!("providerCode" in entry)) {
    return hasBankFields(entry) ? { bank: entry, listing: undefined } : undefined;
  }
  if (
    !Object.values(PaymentProvider).includes(entry.provider) ||
    !isProviderCode(entry.providerCode) ||
    typeof entry.name !== "string" ||
    !entry.name.trim()
  )
    return;
  const bank =
    "mappingStatus" in entry &&
    entry.mappingStatus === BankMappingStatus.VERIFIED &&
    entry.bank &&
    getProviderBankCode(entry.bank, entry.provider) === entry.providerCode
      ? entry.bank
      : undefined;
  return { bank, listing: entry };
}

export function accountCode(entry: BankEntry, provider: PaymentProvider) {
  const view = describeBank(entry);
  if (!view) return;
  const { bank, listing } = view;
  if (bank) return getProviderBankCode(bank, provider);
  if (
    listing?.provider === provider &&
    (!("mappingStatus" in listing) || listing.mappingStatus === BankMappingStatus.UNMAPPED)
  )
    return listing.providerCode;
}

export function getPossibleNubanBanks(
  accountNumber: string,
  banks: readonly BankEntry[]
): BankEntry[] {
  if (!isAccountNumber(accountNumber) || !Array.isArray(banks)) {
    return [];
  }

  const matches = createChecksumMatcher(accountNumber);
  return banks.filter((entry) => {
    const bank = describeBank(entry)?.bank;
    return (
      !!bank && isNubanCode(bank.nubanCode) && !bank.historicalReason && matches(bank.nubanCode)
    );
  });
}

export function rankBanks(
  banks: readonly BankEntry[],
  weightedBanks: readonly Bank[],
  weightsBySlug: Readonly<Record<string, number>>
): BankEntry[] {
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

  const ranked = [];
  for (const entry of banks) {
    const view = describeBank(entry);
    if (!view) continue;
    ranked.push({
      entry,
      historical: Number(!!view.bank?.historicalReason),
      weight: view.bank ? score(view.bank) : 0,
    });
  }
  return ranked
    .sort((a, b) => a.historical - b.historical || b.weight - a.weight)
    .map((item) => item.entry);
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
