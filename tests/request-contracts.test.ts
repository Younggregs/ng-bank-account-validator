import {
  BankProperty,
  CardBrand,
  CardType,
  Nuban,
  PaymentProvider,
  ValidationErrorCode,
} from "../src";

const account = "0123456789";
const headers = { Authorization: "Bearer test", "Content-Type": "application/json" };

afterEach(() => jest.restoreAllMocks());

it("posts a six-digit Flutterwave bank code and preserves leading zeros", async () => {
  const request = jest.spyOn(global, "fetch").mockResolvedValueOnce(
    Response.json({
      status: "success",
      message: "OK",
      data: { account_number: account, account_name: "Example" },
    })
  );
  const client = new Nuban("test", PaymentProvider.FLUTTERWAVE);
  const result = await client.validateAccount(account, "000015");
  expect(result.status).toBe(true);
  expect(result).not.toHaveProperty("errorCode");
  expect(request).toHaveBeenCalledWith(
    "https://api.flutterwave.com/v3/accounts/resolve",
    expect.objectContaining({ method: "POST", headers })
  );
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
    account_number: account,
    account_bank: "000015",
  });
});

it.each(["", "05 7", "057&", "057/"])(
  "rejects malformed Flutterwave bank code %j locally",
  async (code) => {
    const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
    const client = new Nuban("test", PaymentProvider.FLUTTERWAVE);
    expect((await client.validateAccount(account, code)).errorCode).toBe(
      ValidationErrorCode.INVALID_BANK_CODE
    );
    expect(request).not.toHaveBeenCalled();
  }
);

it("sends Paystack account identifiers as GET parameters", async () => {
  const request = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(Response.json({ status: false, message: "Unavailable" }));
  await new Nuban("test", PaymentProvider.PAYSTACK).validateAccount(account, "057");
  expect(request).toHaveBeenCalledWith(
    "https://api.paystack.co/bank/resolve?account_number=0123456789&bank_code=057",
    expect.objectContaining({ method: "GET", headers })
  );
});

it.each([
  [PaymentProvider.PAYSTACK, "https://api.paystack.co/decision/bin/012345"],
  [PaymentProvider.FLUTTERWAVE, "https://api.flutterwave.com/v3/card-bins/012345"],
] as const)("rejects a null BIN response from %s", async (provider, url) => {
  const request = jest.spyOn(global, "fetch").mockResolvedValueOnce(Response.json(null));
  const result = await new Nuban("test", provider).resolveCardBin("012345");
  expect(request).toHaveBeenCalledWith(url, expect.objectContaining({ method: "GET", headers }));
  expect(result).toMatchObject({ status: false, errorCode: ValidationErrorCode.INVALID_RESPONSE });
});

it("exports the card classifications returned by the public API", async () => {
  jest.spyOn(global, "fetch").mockResolvedValueOnce(
    Response.json({
      status: true,
      message: "OK",
      data: {
        bin: "012345",
        brand: "Visa",
        card_type: "credit",
        bank: "Example",
        country_code: "NG",
        country_name: "Nigeria",
      },
    })
  );
  const result = await new Nuban("test", PaymentProvider.PAYSTACK).resolveCardBin("012345");
  expect(result.data).toMatchObject({ brand: CardBrand.VISA, card_type: CardType.CREDIT });
  expect(result).not.toHaveProperty("errorCode");
});

it("rejects a missing provider at construction", () => {
  expect(() => new Nuban("test", undefined as unknown as PaymentProvider)).toThrow(
    "Payment Provider"
  );
});

it.each(["", "  ", null, 16])("ignores invalid directory value %j", (value) => {
  expect(Nuban.getBank(value as string, BankProperty.CODE)).toBeUndefined();
});
