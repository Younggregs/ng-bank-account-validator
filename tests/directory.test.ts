import { BankProperty, Nuban } from "../src";

describe("bank directory", () => {
  it("has unique identifiers and normalized names", () => {
    for (const key of ["id", "slug", "code"] as const) {
      const values = Nuban.banks.map((bank) => bank[key]);
      expect(new Set(values).size).toBe(values.length);
    }
    for (const bank of Nuban.banks) {
      expect(bank.code).toMatch(/^\d{6}$/);
      expect(bank.name).toBe(bank.name.trim().replace(/\s+/g, " "));
      if (bank.nubanCode) expect(bank.nubanCode).toMatch(/^(000\d{3}|9\d{5})$/);
    }
  });

  it("keeps weighted identifiers and historical flags consistent", () => {
    for (const bank of Nuban.weightedBanks) {
      const entry = Nuban.getBank(bank.slug, BankProperty.SLUG);
      expect(entry?.code).toBe(bank.code);
      expect(entry?.nubanCode).toBe(bank.nubanCode);
      expect(entry?.historicalReason).toBe(bank.historicalReason);
    }
  });

  it("keeps weighted metadata separate and legacy lookups stable", () => {
    for (const bank of Nuban.banks) {
      expect(bank).not.toHaveProperty("weighted");
      expect(bank).not.toHaveProperty("oldCode");
      expect(bank).not.toHaveProperty("weight");
    }
    const ids = Nuban.weightedBanks.map((bank) => bank.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const bank of Nuban.weightedBanks) {
      expect(bank.oldCode).toMatch(/^\d{3}$/);
      expect(Nuban.getBank(bank.oldCode!, BankProperty.OLD_CODE)).toBe(bank);
      expect(bank).not.toBe(Nuban.getBank(bank.slug, BankProperty.SLUG));
    }
  });

  it.each([
    ["050", 4, "ECOBANK NIGERIA", "ECOBANK"],
    ["100", 25, "SUNTRUST", "SUNTRUST BANK"],
  ] as const)("preserves the weighted display name for %s", (code, id, name, fullName) => {
    const bank = Nuban.getBank(code, BankProperty.OLD_CODE)!;
    expect(bank).toMatchObject({ id, name });
    expect(Nuban.getBank(bank.slug, BankProperty.SLUG)?.name).toBe(fullName);
  });

  it.each([
    ["090267", "950211", "0000000002"],
    ["000026", "000302", "0000000005"],
  ])("matches the checksum prefix for %s", (code, nubanCode, account) => {
    expect(Nuban.getPossibleNubanBanks(account)).toContainEqual(
      expect.objectContaining({ code, nubanCode })
    );
  });

  it("retains historical identifiers but excludes them from suggestions", () => {
    expect(Nuban.getBank("063", BankProperty.OLD_CODE)).toMatchObject({
      code: "000005",
      historicalReason: "merged",
    });
    expect(Nuban.getBank("000020", BankProperty.CODE)?.historicalReason).toBe("revoked");
    for (const banks of [Nuban.banks, Nuban.weightedBanks]) {
      const historical = banks.filter((bank) => bank.historicalReason);
      for (let digit = 0; digit < 10; digit++) {
        expect(Nuban.getPossibleNubanBanks("000000000" + digit, historical)).toEqual([]);
      }
    }
  });
});
