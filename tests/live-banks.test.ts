import { PaymentProvider, ValidationErrorCode } from "../src";
import { HttpClient } from "../src/http";
import { providers } from "../src/providers";

const paystack = providers[PaymentProvider.PAYSTACK];
const flutterwave = providers[PaymentProvider.FLUTTERWAVE];
const row = { id: 1, name: "  Example   Bank ", code: " 00Ab " };
const ng = {
  ...row,
  active: true,
  is_deleted: false,
  country: "Nigeria",
  currency: "NGN",
  type: "nuban",
};
const page = (data: unknown[], next: unknown = null) => ({ status: true, data, meta: { next } });
const invalid = { code: ValidationErrorCode.INVALID_RESPONSE };
const client = new HttpClient("dummy", {});

function respond(...responses: unknown[]) {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("Unexpected request"));
  for (const response of responses) fetch.mockResolvedValueOnce(Response.json(response));
  return fetch;
}

afterEach(() => jest.restoreAllMocks());

test("Paystack follows opaque cursors, filters scope, and preserves explicit false flags", async () => {
  const first = { ...ng, pay_with_bank: false, pay_with_bank_transfer: true };
  const cursor = "bank+/=&next=other";
  const fetch = respond(
    page(
      [
        first,
        { ...ng, active: false },
        { ...ng, is_deleted: true },
        { ...ng, country: "Ghana" },
        { ...ng, currency: "USD" },
        { ...ng, type: "mobile_money" },
      ],
      cursor
    ),
    page([first, { ...ng, id: "002", name: "Other", pay_with_bank: null }])
  );
  const banks = await paystack.listBanks(client, { timeoutMs: 5000 });
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [i, [url, init]] of fetch.mock.calls.entries()) {
    const target = new URL(String(url));
    expect(target.origin + target.pathname).toBe("https://api.paystack.co/bank");
    expect(Object.fromEntries(target.searchParams)).toEqual({
      country: "nigeria",
      currency: "NGN",
      type: "nuban",
      perPage: "100",
      use_cursor: "true",
      ...(i && { next: cursor }),
    });
    expect(init).toMatchObject({ method: "GET", headers: { Authorization: "Bearer dummy" } });
  }
  expect(banks).toEqual([
    {
      provider: "PAYSTACK",
      providerId: 1,
      providerType: "nuban",
      name: "Example Bank",
      providerCode: "00Ab",
      capabilities: { pay_with_bank: false, pay_with_bank_transfer: true },
    },
    {
      provider: "PAYSTACK",
      providerId: "002",
      providerType: "nuban",
      name: "Other",
      providerCode: "00Ab",
    },
  ]);
  expect(Object.isFrozen(banks)).toBe(true);
  expect(Object.isFrozen(banks[0])).toBe(true);
  expect(Object.isFrozen(banks[0].capabilities)).toBe(true);
});

test("Flutterwave keeps conflicting codes and names and drops only identical listings", async () => {
  const fetch = respond({
    status: "success",
    data: [
      row,
      { ...row, name: "Example Bank" },
      { ...row, id: 2, name: "Mobile", provider_type: "MOBILE_MONEY" },
      { name: "Example Bank", code: "090267" },
    ],
  });
  expect(await flutterwave.listBanks(client)).toEqual([
    { provider: "FLUTTERWAVE", providerId: 1, name: "Example Bank", providerCode: "00Ab" },
    {
      provider: "FLUTTERWAVE",
      providerId: 2,
      name: "Mobile",
      providerCode: "00Ab",
      providerType: "MOBILE_MONEY",
    },
    { provider: "FLUTTERWAVE", name: "Example Bank", providerCode: "090267" },
  ]);
  expect(fetch).toHaveBeenCalledWith(
    "https://api.flutterwave.com/v3/banks/NG?include_provider_type=1",
    expect.objectContaining({ method: "GET" })
  );
});

test.each([
  null,
  {},
  { status: "success", data: [ng] },
  { status: true, data: [ng] },
  { status: true, data: [ng], meta: {} },
  page([]),
  page([ng], 42),
  page([ng], " "),
  page(Array(101).fill(ng)),
  page([{ ...ng, active: false }]),
  ...[
    { active: 1 },
    { is_deleted: "false" },
    { country: null },
    { currency: "" },
    { type: null },
    { pay_with_bank: 1 },
  ].map((patch) => page([{ ...ng, ...patch }])),
])("rejects invalid or incomplete Paystack page %#", async (response) => {
  respond(response);
  await expect(paystack.listBanks(client)).rejects.toMatchObject(invalid);
});

test.each([
  null,
  { ...row, code: 11 },
  { ...row, code: "X-1" },
  { ...row, name: " " },
  { ...row, id: -1 },
  { ...row, id: " " },
  { ...row, provider_type: 1 },
])("rejects malformed Flutterwave row %#", async (bad) => {
  respond({ status: "success", data: [row, bad] });
  await expect(flutterwave.listBanks(client)).rejects.toMatchObject(invalid);
});

test("rejects repeated cursors without returning a partial directory", async () => {
  const fetch = respond(page([ng], "a"), page([ng], "b"), page([ng], "a"));
  await expect(paystack.listBanks(client)).rejects.toMatchObject(invalid);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("bounds pagination even when every cursor differs", async () => {
  const fetch = respond(...Array.from({ length: 100 }, (_, i) => page([ng], String(i))));
  await expect(paystack.listBanks(client)).rejects.toMatchObject(invalid);
  expect(fetch).toHaveBeenCalledTimes(100);
});

test("propagates a later HTTP failure", async () => {
  respond(page([ng], "a")).mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(paystack.listBanks(client)).rejects.toMatchObject({ code: "RATE_LIMITED" });
});

test("cancels before fetching the next page", async () => {
  const controller = new AbortController();
  const fetch = jest.spyOn(global, "fetch").mockResolvedValueOnce({
    ok: true,
    json: async () => {
      controller.abort();
      return page([ng], "a");
    },
  } as Response);
  await expect(paystack.listBanks(client, { signal: controller.signal })).rejects.toMatchObject({
    code: "REQUEST_CANCELLED",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("preserves provider failures and rejects invalid options before network access", async () => {
  const fetch = respond({ status: false }, { status: "error" });
  for (const adapter of [paystack, flutterwave]) {
    await expect(adapter.listBanks(client, { timeoutMs: 0 })).rejects.toMatchObject({
      code: "INVALID_TIMEOUT",
    });
    await expect(adapter.listBanks(client)).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
  }
  expect(fetch).toHaveBeenCalledTimes(2);
});
