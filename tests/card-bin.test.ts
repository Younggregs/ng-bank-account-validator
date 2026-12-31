import { Nuban, PaymentProvider } from "../src";

const bin = "123456";
const sample = {
  bin,
  issuing_country: "UNITED KINGDOM GB",
  card_type: "VISA",
  issuer_info: "NATIONAL WESTMINSTER BANK PLC DEBITCLASSIC",
};

function resolve(body: unknown, provider = PaymentProvider.FLUTTERWAVE) {
  jest.spyOn(global, "fetch").mockResolvedValueOnce({
    ok: true,
    json: async () => body,
  } as Response);
  return new Nuban("test", provider).resolveCardBin(bin);
}

afterEach(() => jest.restoreAllMocks());

it("parses the Flutterwave v3 example", async () => {
  const result = await resolve({ status: "success", message: "completed", data: sample });
  expect(result).toEqual({
    status: true,
    message: "completed",
    data: {
      bin,
      country_code: "GB",
      country_name: "UNITED KINGDOM",
      brand: "VISA",
      card_type: "DEBIT",
      bank: "NATIONAL WESTMINSTER BANK PLC",
    },
  });
});

it.each([
  ["credit", " masterCard   Example Bank ", "MASTERCARD", "CREDIT", "Example Bank"],
  ["verve", "Example Bank CREDIT GOLD", "VERVE", "CREDIT", "Example Bank"],
  ["visa", "Credit Union", "VISA", "UNKNOWN", "Credit Union"],
  ["other", "Example Bank", "UNKNOWN", "UNKNOWN", "Example Bank"],
])("normalizes %s and %s", async (card_type, issuer_info, brand, type, bank) => {
  const data = { bin, issuing_country: " South   Africa za ", card_type, issuer_info };
  const result = await resolve({ status: "success", message: "OK", data });
  expect(result.data).toEqual({
    bin,
    country_name: "South Africa",
    country_code: "ZA",
    brand,
    card_type: type,
    bank,
  });
});

it.each([
  null,
  { ...sample, bin: "123457" },
  { ...sample, issuer_info: null },
  { ...sample, issuing_country: "Nigeria" },
  { ...sample, card_type: "" },
  { ...sample, issuing_country: "Nigeria 12" },
  { ...sample, issuer_info: "DEBITCLASSIC" },
])("rejects malformed Flutterwave data %#", async (data) => {
  const result = await resolve({ status: "success", message: "OK", data });
  expect(result.status).toBe(false);
  expect(result.data).toBeUndefined();
});

it.each([
  [PaymentProvider.FLUTTERWAVE, "error"],
  [PaymentProvider.PAYSTACK, false],
] as const)("preserves %s failures without reading issuer fields", async (provider, status) => {
  const result = await resolve({ status, message: "Unavailable", data: null }, provider);
  expect(result).toEqual({ status: false, errorCode: "PROVIDER_ERROR", message: "Unavailable" });
});

it("normalizes Paystack and retains linked bank IDs", async () => {
  const data = {
    bin,
    brand: "Mastercard",
    card_type: "debit",
    linked_bank_id: 9,
    country_code: "NG",
    country_name: "Nigeria",
    bank: "Example Bank",
  };
  const result = await resolve({ status: true, message: "OK", data }, PaymentProvider.PAYSTACK);
  expect(result.data).toEqual({ ...data, brand: "MASTERCARD", card_type: "DEBIT" });
});

it("rejects full card numbers before making a request", async () => {
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  const client = new Nuban("test", PaymentProvider.FLUTTERWAVE);
  expect((await client.resolveCardBin("1234567890123456")).status).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it("rejects a Paystack card without a brand", async () => {
  const data = {
    bin,
    country_name: "Nigeria",
    country_code: "NG",
    bank: "Example",
    card_type: "DEBIT",
  };
  const result = await resolve({ status: true, message: "OK", data }, PaymentProvider.PAYSTACK);
  expect(result).toMatchObject({ status: false, errorCode: "INVALID_RESPONSE" });
});

it.each([
  [PaymentProvider.PAYSTACK, "success"],
  [PaymentProvider.FLUTTERWAVE, true],
] as const)("rejects the other provider's BIN success status for %s", async (provider, status) => {
  const data = {
    ...sample,
    country_name: "Nigeria",
    country_code: "NG",
    bank: "Example",
    brand: "VISA",
  };
  const result = await resolve({ status, message: "OK", data }, provider);
  expect(result).toMatchObject({ status: false, errorCode: "INVALID_RESPONSE" });
});
