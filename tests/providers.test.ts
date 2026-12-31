import { Nuban, PaymentProvider } from "../src";

const account = "0123456789";
const data = { account_number: account, account_name: "Example Name" };

function respond(body: unknown) {
  jest.spyOn(global, "fetch").mockResolvedValueOnce({
    ok: true,
    json: async () => body,
  } as Response);
}

afterEach(() => jest.restoreAllMocks());

describe.each([
  { provider: PaymentProvider.PAYSTACK, success: true, failure: false },
  { provider: PaymentProvider.FLUTTERWAVE, success: "success", failure: "error" },
])("$provider", ({ provider, success, failure }) => {
  const client = new Nuban("test", provider);
  const resolve = () => client.validateAccount(account, "057");

  it("normalizes successful responses", async () => {
    respond({ status: success, message: "Resolved", data });
    expect(await resolve()).toEqual({ status: true, message: "Resolved", data });
  });

  it("returns boolean false on provider failure despite HTTP 200", async () => {
    respond({ status: failure, message: "Failed", data });
    expect(await resolve()).toEqual({
      status: false,
      errorCode: "PROVIDER_ERROR",
      message: "Failed",
    });
  });

  it.each([
    null,
    { status: "pending", message: "Wait", data },
    { status: success, message: 123, data },
    { status: success, message: "OK", data: null },
    { status: success, message: "OK", data: { ...data, account_name: " " } },
    { status: success, message: "OK", data: { ...data, account_number: "1234567890" } },
    { status: success, message: "OK", data: { ...data, bank_code: 57 } },
  ])("rejects malformed or mismatched response %#", async (body) => {
    respond(body);
    expect((await resolve()).status).toBe(false);
  });
});

it.each(["50211", "000123"])("passes Paystack code %s unchanged", async (code) => {
  const client = new Nuban("test", PaymentProvider.PAYSTACK);
  respond({ status: true, message: "OK", data });
  expect((await client.validateAccount(account, code)).status).toBe(true);
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining("&bank_code=" + code),
    expect.anything()
  );
});

it.each(["", " 057", "05&x"])("rejects invalid Paystack code %j locally", async (code) => {
  const client = new Nuban("test", PaymentProvider.PAYSTACK);
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  expect((await client.validateAccount(account, code)).status).toBe(false);
  expect(request).not.toHaveBeenCalled();
});
