import { Nuban } from "../src";

describe("CBN NUBAN examples", () => {
  it.each([Nuban.banks, Nuban.weightedBanks].map(banks => ({ banks })))(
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
    expect(Nuban.getPossibleNubanBanks("0000014579", [
      bank, { ...bank, nubanCode: "011" }
    ])).toEqual([]);
  });
});
