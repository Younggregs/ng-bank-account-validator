import {
  BankMappingStatus as Status,
  BankRetrievalMode,
  generateCheckDigit,
  Nuban,
  PaymentProvider as P,
} from "../src";

const live = { provider: P.FLUTTERWAVE, providerCode: "00Ab", name: "New Bank" };
const unknown = { ...live, mappingStatus: Status.UNMAPPED } as const;
const serial = "000001457";
const account = serial + generateCheckDigit(serial, "950211");
afterEach(() => jest.restoreAllMocks());

test("hybrid rows retain identity through search, ranking, checksum and provider conversion", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        status: "success",
        data: [
          { id: 1, name: "New Bank", code: "00Ab" },
          { id: 2, name: "Kuda", code: "090267" },
        ],
      })
    )
    .mockRejectedValue(new Error("offline"));
  const client = new Nuban("dummy", P.FLUTTERWAVE);
  const result = await client.getBanks();
  if (!result.status || result.mode !== BankRetrievalMode.HYBRID) throw Error("missing snapshot");
  const banks = result.data;
  const [other, kuda] = banks;
  expect(kuda.mappingStatus).toBe(Status.VERIFIED);
  for (const term of ["Kuda", "Kuda MFB", "Kuda Microfinance Bank", "090267"])
    expect(Nuban.searchBanks(term, { banks })[0]).toBe(kuda);
  expect(Nuban.searchBanks("50211", { banks, provider: P.FLUTTERWAVE })).toEqual([]);
  expect(Nuban.searchBanks("", { banks, provider: P.PAYSTACK })).toEqual([]);
  expect(Nuban.searchBanks("", { banks, hasNubanCode: false })).toEqual([other]);
  expect(Nuban.searchBanks("", { banks, hasNubanCode: true })).toEqual([kuda]);
  expect(Nuban.rankBanks(banks, { kuda_microfinance_bank: 10 })[0]).toBe(kuda);
  expect(Nuban.rankBanks(banks)).toEqual(banks);
  expect(Nuban.getPossibleNubanBanks(account, banks)).toEqual([kuda]);
  await new Nuban("dummy", P.PAYSTACK).validateAccount(account, kuda);
  expect(String(fetch.mock.calls[1][0])).toContain("bank_code=50211");
  await client.validateAccount(account, kuda);
  expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toMatchObject({
    account_bank: "090267",
  });
});

test.each([live, unknown])("manual selection stays provider scoped %#", async (row) => {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("offline"));
  expect(
    Nuban.searchBanks("00ab", { banks: [row, row], provider: P.FLUTTERWAVE, limit: 1 })
  ).toEqual([row]);
  expect(Nuban.getPossibleNubanBanks(account, [row])).toEqual([]);
  await expect(new Nuban("dummy", P.PAYSTACK).validateAccount(account, row)).resolves.toMatchObject(
    { errorCode: "BANK_CODE_UNAVAILABLE" }
  );
  expect(fetch).not.toHaveBeenCalled();
  await new Nuban("dummy", P.FLUTTERWAVE).validateAccount(account, row);
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ account_bank: "00Ab" });
});

test("conflicting, ambiguous and inconsistent listings never route", async () => {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("offline"));
  for (const row of [
    { ...live, mappingStatus: Status.CONFLICT },
    { ...live, mappingStatus: Status.AMBIGUOUS },
    { ...live, mappingStatus: Status.VERIFIED, bank: Nuban.banks[0] },
  ] as const) {
    await expect(
      new Nuban("dummy", P.FLUTTERWAVE).validateAccount(account, row)
    ).resolves.toMatchObject({ errorCode: "BANK_CODE_UNAVAILABLE" });
  }
  expect(fetch).not.toHaveBeenCalled();
});
