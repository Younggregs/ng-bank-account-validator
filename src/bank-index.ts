import { getProviderBankCode } from "./bank-directory";
import { normalizeBankName } from "./bank-search";
import { PaymentProvider, type ReadonlyBank } from "./types";

const empty: readonly ReadonlyBank[] = Object.freeze([]);

// A match is a candidate only. Preserve collisions and original directory order.
function buckets() {
  const entries = new Map<string, ReadonlyBank[]>();
  return {
    add(key: string, bank: ReadonlyBank) {
      if (!key) return;
      const matches = entries.get(key);
      if (matches) matches.push(bank);
      else entries.set(key, [bank]);
    },
    finish() {
      for (const matches of entries.values()) Object.freeze(matches);
      return (key: string): readonly ReadonlyBank[] => entries.get(key) ?? empty;
    },
  };
}

/** Build from the immutable canonical directory, including historical records. */
export function buildBankIndex(banks: readonly ReadonlyBank[]) {
  const slugs = buckets();
  const codes = buckets();
  const names = buckets();
  const mappings = buckets();
  for (const bank of banks) {
    slugs.add(bank.slug, bank);
    codes.add(bank.code, bank);
    const labels = [bank.name, bank.slug, ...(bank.aliases ?? [])];
    for (const label of new Set(labels.map(normalizeBankName))) names.add(label, bank);
    for (const provider of Object.values(PaymentProvider)) {
      const code = getProviderBankCode(bank, provider);
      if (code) mappings.add(provider + ":" + code, bank);
    }
  }

  const byLabel = names.finish();
  const byMapping = mappings.finish();
  return Object.freeze({
    bySlug: slugs.finish(),
    byCode: codes.finish(),
    byName: (name: string) => byLabel(normalizeBankName(name)),
    byProviderCode: (provider: PaymentProvider, code: string) => byMapping(provider + ":" + code),
  });
}
