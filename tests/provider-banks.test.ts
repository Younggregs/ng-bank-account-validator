import { Bank, BankProperty, Nuban, PaymentProvider, ValidationErrorCode } from "../src";

const { PAYSTACK, FLUTTERWAVE } = PaymentProvider;
const account = "0123456789";
const kuda = Nuban.getBank("kuda_microfinance_bank", BankProperty.SLUG)!;

afterEach(() => jest.restoreAllMocks());

it.each([
  ["kuda_microfinance_bank", "50211", "090267"],
  ["opay", "999992", "100004"],
  ["palmpay", "999991", "100033"],
  ["globus_bank", "00103", "103"],
  ["vt_networks", "C08", "100012"],
  ["npf_microfinance_bank", "50629", "070001"],
  ["access_bank", "044", "044"],
])("selects provider-specific codes for %s", async (slug, paystack, flutterwave) => {
  const bank = Nuban.getBank(slug, BankProperty.SLUG)!;
  const request = jest
    .spyOn(global, "fetch")
    .mockImplementation(async () => new Response(null, { status: 400 }));
  await new Nuban("key", PAYSTACK).validateAccount(account, bank);
  await new Nuban("key", FLUTTERWAVE).validateAccount(account, bank);
  expect(request).toHaveBeenCalledTimes(2);
  expect(new URL(String(request.mock.calls[0][0])).searchParams.get("bank_code")).toBe(paystack);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body)).account_bank).toBe(flutterwave);
});

it.each([PAYSTACK, FLUTTERWAVE])(
  "returns only mapped non-historical records for %s",
  (provider) => {
    const banks = Nuban.getProviderBanks(provider);
    const codes = banks.map((bank) => Nuban.getProviderBankCode(bank, provider));
    expect(banks).toContain(kuda);
    expect(banks.every((bank) => !bank.historicalReason)).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
    for (const bank of Nuban.weightedBanks.filter((b) => !b.historicalReason)) {
      expect(Nuban.getProviderBankCode(bank, provider)).toMatch(/^[a-z0-9]+$/i);
    }
  }
);

it("distinguishes absent mappings from explicit exclusions without guessing", async () => {
  const client = new Nuban("key", FLUTTERWAVE);
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  const unknown = { ...kuda, providerCodes: { PAYSTACK: "50211" }, oldCode: "011" };
  const excluded = { ...kuda, providerCodes: { FLUTTERWAVE: null } };
  expect(Nuban.getProviderBankCode(unknown, FLUTTERWAVE)).toBeUndefined();
  expect(Nuban.getProviderBankCode(excluded, FLUTTERWAVE)).toBeNull();
  expect((await client.validateAccount(account, unknown)).errorCode).toBe(
    ValidationErrorCode.BANK_CODE_UNAVAILABLE
  );
  expect((await client.validateAccount(account, excluded)).errorCode).toBe(
    ValidationErrorCode.BANK_NOT_SUPPORTED
  );
  expect(Nuban.getProviderBanks(FLUTTERWAVE, [excluded, unknown, kuda])).toEqual([kuda]);
  expect(request).not.toHaveBeenCalled();
});

it("rejects malformed entries and ambiguous codes", () => {
  expect(Nuban.getProviderBanks(PAYSTACK, null as unknown as Bank[])).toEqual([]);
  expect(
    Nuban.getProviderBanks(PAYSTACK, [null, {}, { ...kuda, historicalReason: "merged" }] as Bank[])
  ).toEqual([]);
  expect(Nuban.getProviderBankCode(kuda, "other" as PaymentProvider)).toBeUndefined();
  expect(
    Nuban.getProviderBankCode({ ...kuda, providerCodes: { PAYSTACK: "0&1" } }, PAYSTACK)
  ).toBeUndefined();
  expect(
    Nuban.getProviderBanks(FLUTTERWAVE).some((b) => b.providerCodes?.FLUTTERWAVE === "090567")
  ).toBe(false);
  expect(Nuban.getProviderBanks(PAYSTACK).some((b) => b.providerCodes?.PAYSTACK === "50739")).toBe(
    false
  );
});

it.each(["50211", "000029", "MFB50094"])("passes raw code %s unchanged", async (code) => {
  const request = jest.spyOn(global, "fetch").mockResolvedValueOnce(
    Response.json({
      status: "success",
      message: "OK",
      data: { account_number: account, account_name: "Example" },
    })
  );
  const client = new Nuban("key", FLUTTERWAVE);
  const result = await client.validateAccount(account, code);
  expect(result.status).toBe(true);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body)).account_bank).toBe(code);
});
