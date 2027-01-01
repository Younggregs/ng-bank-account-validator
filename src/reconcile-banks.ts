import { buildBankIndex } from "./bank-index";
import { BankMappingStatus as Status, type ProviderBank, type EnrichedBank } from "./bank-list";
import { NIGERIAN_BANKS, WEIGHTED_NIGERIAN_BANKS } from "./constants/banks";
import { normalizeInstitution, reviewedSlug } from "./provider-names";
import type { ReadonlyBank } from "./types";

function createDirectory() {
  const weights = new Map(WEIGHTED_NIGERIAN_BANKS.map((bank) => [bank.slug, bank.weight]));
  const banks = NIGERIAN_BANKS.map((bank) =>
    weights.has(bank.slug) ? Object.freeze({ ...bank, weight: weights.get(bank.slug) }) : bank
  );
  const institutions = new Map<string, ReadonlyBank[]>();
  for (const bank of banks) {
    const key = normalizeInstitution(bank.name);
    const matches = institutions.get(key) ?? [];
    matches.push(bank);
    institutions.set(key, matches);
  }
  return { ...buildBankIndex(banks), institutions };
}

let directory: ReturnType<typeof createDirectory> | undefined;

function match(row: ProviderBank): EnrichedBank {
  const index = (directory ??= createDirectory());
  const { provider, providerCode, name } = row;
  const coded = index.byProviderCode(provider, providerCode);
  const slug = reviewedSlug(provider, name);
  const named = new Set([
    ...index.byName(name),
    ...(slug ? index.bySlug(slug) : []),
    ...(index.institutions.get(normalizeInstitution(name)) ?? []),
  ]);
  if (named.size > 1 || coded.length > 1) return { ...row, mappingStatus: Status.AMBIGUOUS };
  const [bank] = named;
  if (bank && !bank.historicalReason && bank === coded[0]) {
    return { ...row, mappingStatus: Status.VERIFIED, bank };
  }
  // Neither an unrecognized rename nor a new code can establish identity.
  const conflict =
    coded.length > 0 || bank?.historicalReason || bank?.providerCodes?.[provider] !== undefined;
  return { ...row, mappingStatus: conflict ? Status.CONFLICT : Status.UNMAPPED };
}

/** Reconcile one complete provider snapshot. Never join provider IDs to SDK IDs. */
export function reconcileBanks(rows: readonly ProviderBank[]) {
  const counts = { VERIFIED: 0, UNMAPPED: 0, AMBIGUOUS: 0, CONFLICT: 0 };
  const codes = new Set<string>();
  const ids = new Set<string>();
  const repeatedCodes = new Set<string>();
  const repeatedIds = new Set<string>();
  for (const row of rows) {
    if (codes.has(row.providerCode)) repeatedCodes.add(row.providerCode);
    codes.add(row.providerCode);
    if (row.providerId !== undefined) {
      const id = String(row.providerId);
      if (ids.has(id)) repeatedIds.add(id);
      ids.add(id);
    }
  }
  const data = rows.map((row): EnrichedBank => {
    const ambiguous =
      repeatedCodes.has(row.providerCode) ||
      (row.providerId !== undefined && repeatedIds.has(String(row.providerId)));
    const entry: EnrichedBank = ambiguous
      ? { ...row, mappingStatus: Status.AMBIGUOUS }
      : match(row);
    counts[entry.mappingStatus]++;
    return Object.freeze(entry);
  });
  return { data: Object.freeze(data), mappingCounts: Object.freeze(counts) };
}
