import { generateCheckDigit, Nuban, validateChecksum } from "../src";

describe("CBN NUBAN examples", () => {
  it.each([Nuban.banks, Nuban.weightedBanks].map((banks) => ({ banks })))(
    "matches First Bank for institution 011",
    ({ banks }) => {
      expect(Nuban.getPossibleNubanBanks("0000014579", banks)).toContainEqual(
        expect.objectContaining({ code: "000016", nubanCode: "000011" })
      );
    }
  );

  it.each([
    ["0000014579", "000011"],
    ["0000214579", "950547"],
  ])("checks %s using the institution prefix", (account, nubanCode) => {
    const bank = { id: 1, name: "Example", slug: "example", code: "000016", nubanCode };
    expect(Nuban.getPossibleNubanBanks(account, [bank])).toEqual([bank]);
    expect(Nuban.getPossibleNubanBanks(account.slice(0, 9) + "0", [bank])).toEqual([]);
  });

  it("skips missing or malformed prefixes even when the directory code matches", () => {
    const bank = { id: 1, name: "Example", slug: "example", code: "000011" };
    expect(
      Nuban.getPossibleNubanBanks("0000014579", [bank, { ...bank, nubanCode: "011" }])
    ).toEqual([]);
  });
});

describe("offline checksum API", () => {
  it.each([
    ["000001457", "000011", 9],
    ["000021457", "950547", 9],
    ["000000000", "000011", 0],
  ] as const)("computes the check digit for %s with prefix %s", (serial, prefix, digit) => {
    expect(generateCheckDigit(serial, prefix)).toBe(digit);
    expect(Nuban.generateCheckDigit(serial, prefix)).toBe(digit);
    for (let candidate = 0; candidate < 10; candidate++) {
      const account = serial + candidate;
      expect(validateChecksum(account, prefix)).toBe(candidate === digit);
      expect(Nuban.validateChecksum(account, prefix)).toBe(candidate === digit);
    }
  });

  it.each(["", "1457", "0000014579", "00000145x", " 00001457", 123456789, null])(
    "rejects malformed serial %j",
    (value) => {
      expect(() => generateCheckDigit(value as string, "000011")).toThrow(TypeError);
    }
  );

  it.each(["", "011", "50547", "100011", "00001X", "9505470", 950547, null])(
    "rejects malformed prefix %j",
    (value) => {
      expect(() => Nuban.generateCheckDigit("000001457", value as string)).toThrow(TypeError);
      expect(validateChecksum("0000014579", value as string)).toBe(false);
    }
  );

  it.each(["000001457", "00000145790", "000001457x", 1234567890, null])(
    "returns false for malformed account %j",
    (value) => {
      expect(Nuban.validateChecksum(value as string, "000011")).toBe(false);
    }
  );

  it("distinguishes the First Bank directory code from its checksum prefix", () => {
    expect(validateChecksum("0000014579", "000016")).toBe(false);
  });
});

describe("directory checksum matching", () => {
  it.each(["000000000", "123456789", "987654321"])(
    "matches individual checks for every final digit of %s",
    (serial) => {
      const banks = Nuban.banks.filter((bank) => bank.nubanCode && !bank.historicalReason);
      for (let digit = 0; digit < 10; digit++) {
        const account = serial + digit;
        const expected = banks.filter((bank) => validateChecksum(account, bank.nubanCode!));
        expect(Nuban.getPossibleNubanBanks(account, banks)).toEqual(expected);
      }
    }
  );

  it("reads changed custom prefixes on subsequent lookups", () => {
    const bank = { id: 1, name: "Example", slug: "example", code: "000016", nubanCode: "000011" };
    expect(Nuban.getPossibleNubanBanks("0000014579", [bank])).toEqual([bank]);
    bank.nubanCode = "000016";
    expect(Nuban.getPossibleNubanBanks("0000014579", [bank])).toEqual([]);
  });
});
