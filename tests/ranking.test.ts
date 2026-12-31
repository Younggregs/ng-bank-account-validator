import { Bank, Nuban } from "../src";

function bank(slug: string, weight?: number): Bank {
  return { slug, weight, name: slug, id: 1, code: "000001" };
}

it("prioritizes the shortlist without losing directory entries", () => {
  const ranked = Nuban.rankBanks();
  const shortlist = new Set(Nuban.weightedBanks.map((entry) => entry.slug));
  const priority = Nuban.banks.filter(
    (entry) => shortlist.has(entry.slug) && !entry.historicalReason
  );
  expect(ranked.slice(0, priority.length)).toEqual(priority);
  expect(ranked).toHaveLength(Nuban.banks.length);
  expect(new Set(ranked)).toEqual(new Set(Nuban.banks));
});

it("ranks only checksum matches and preserves the original lookup order", () => {
  const matches = Nuban.getPossibleNubanBanks("0000014579");
  const ranked = Nuban.rankBanks(matches, {
    united_bank_for_africa: 42,
    first_bank_of_nigeria: 17,
    access_bank: 0,
    zenith_bank: 100,
  });
  expect(ranked.map((entry) => entry.code)).toEqual(["000004", "000016", "000014"]);
  expect(matches.map((entry) => entry.code)).toEqual(["000014", "000016", "000004"]);
});

it("supports explicit zero, fractional weights and stable ties on frozen inputs", () => {
  const low = Object.freeze(bank("low", 10));
  const first = Object.freeze(bank("first", 0.5));
  const second = Object.freeze(bank("second", 2));
  const input = Object.freeze([low, first, second]);
  const ranked = Nuban.rankBanks(input, { low: 0, second: 0.5 });
  expect(ranked).toEqual([first, second, low]);
  expect(ranked[0]).toBe(first);
});

it("keeps historical records last even when given the highest override", () => {
  const legacy = { ...bank("legacy"), historicalReason: "merged" as const };
  const current = bank("other");
  expect(Nuban.rankBanks([legacy, current], { legacy: 100 })).toEqual([current, legacy]);
});

it("skips invalid scores and inherited overrides", () => {
  const weights = Object.create({ inherited: 100 });
  Object.assign(weights, { a: NaN, b: Infinity, c: -1, d: "10" });
  const entries = [bank("inherited"), bank("a", 1), bank("b", 2), bank("c", 3), bank("d", 4)];
  expect(Nuban.rankBanks(entries, weights)).toEqual([...entries].reverse());
});

it("uses explicit weights before shortlist defaults", () => {
  const access = bank("access_bank", 0);
  const other = bank("custom", 0.1);
  expect(Nuban.rankBanks([access, other])).toEqual([other, access]);
});

it("handles empty lists and malformed JavaScript inputs", () => {
  expect(Nuban.rankBanks([])).toEqual([]);
  expect(Nuban.rankBanks(null as unknown as Bank[])).toEqual([]);
  expect(Nuban.rankBanks([null, {}] as Bank[])).toEqual([]);
});
