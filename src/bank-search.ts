import {
  getProviderBankCode,
  describeBank,
  type BankEntry,
  isProviderCode,
} from "./bank-directory";
import { isNubanCode } from "./checksum";
import { type Bank, PaymentProvider } from "./types";

export interface BankSearchOptions<T extends readonly BankEntry[] = readonly Bank[]> {
  /** Supply a shortlist, ranked list, or checksum matches instead of the full directory. */
  banks?: T;
  provider?: PaymentProvider;
  includeHistorical?: boolean;
  hasNubanCode?: boolean;
  limit?: number;
}

export function normalizeBankName(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function matchesCode(bank: Bank, query: string, providerCode?: string): boolean {
  if (providerCode !== undefined) return providerCode.toLowerCase() === query;
  const codes = [bank.code, bank.oldCode, ...Object.values(bank.providerCodes ?? {})];
  return codes.some((code) => isProviderCode(code) && code.toLowerCase() === query);
}

export function searchBanks(
  query: string,
  options: BankSearchOptions<readonly BankEntry[]>,
  directory: readonly Bank[]
): BankEntry[] {
  if (
    typeof query !== "string" ||
    !options ||
    typeof options !== "object" ||
    Array.isArray(options)
  ) {
    return [];
  }

  const { banks = directory, provider, includeHistorical = false, hasNubanCode, limit } = options;
  if (
    !Array.isArray(banks) ||
    typeof includeHistorical !== "boolean" ||
    (hasNubanCode !== undefined && typeof hasNubanCode !== "boolean") ||
    (limit !== undefined && (!Number.isSafeInteger(limit) || limit <= 0)) ||
    (provider !== undefined && !Object.values(PaymentProvider).includes(provider))
  )
    return [];

  const raw = query.trim().toLowerCase();
  const term = normalizeBankName(raw);
  if (raw && !term) return [];

  const exact: BankEntry[] = [];
  const partial: BankEntry[] = [];
  for (const entry of banks) {
    const view = describeBank(entry);
    if (!view) continue;
    const { bank, listing } = view;
    if (bank?.historicalReason && !includeHistorical) continue;
    if (hasNubanCode !== undefined && isNubanCode(bank?.nubanCode) !== hasNubanCode) continue;
    let providerCode: string | undefined;
    if (provider !== undefined) {
      if (listing && listing.provider !== provider) continue;
      const code = listing?.providerCode ?? (bank && getProviderBankCode(bank, provider));
      if (!code) continue;
      providerCode = code;
    }

    if (
      !term ||
      listing?.providerCode.toLowerCase() === raw ||
      (bank && matchesCode(bank, raw, providerCode))
    ) {
      exact.push(entry);
      continue;
    }
    const aliases = Array.isArray(bank?.aliases) ? bank.aliases : [];
    const names = [entry.name, bank?.name, bank?.slug, ...aliases]
      .filter((name) => typeof name === "string")
      .map(normalizeBankName);
    if (names.includes(term)) exact.push(entry);
    else if (names.some((name) => name.includes(term))) partial.push(entry);
  }
  return exact.concat(partial).slice(0, limit);
}
