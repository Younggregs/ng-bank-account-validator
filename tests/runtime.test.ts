import { Bank, BankProperty, Nuban, PaymentProvider, RequestOptions } from "../src";

const provider = PaymentProvider.PAYSTACK;
const client = new Nuban("test", provider);
const account = "0000014579";

afterEach(() => jest.restoreAllMocks());

it.each(["", " ", " key", "key\n", "key\r\nheader", 123, null, {}])(
  "rejects invalid credentials %#",
  (key) => {
    expect(() => new Nuban(key as string, provider)).toThrow(TypeError);
  }
);

it.each([null, 10, "5000", [], new Date()])("rejects invalid client options %#", (value) => {
  expect(() => new Nuban("test", provider, value as RequestOptions)).toThrow(TypeError);
});

it.each([
  null,
  10,
  [],
  new Date(),
  { signal: null },
  { signal: { aborted: true } },
  { signal: new AbortController() },
])("rejects invalid request options %# locally", async (value) => {
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  const options = value as RequestOptions;
  const failure = { status: false, errorCode: "INVALID_REQUEST_OPTIONS" };
  expect(await client.validateAccount(account, "011", options)).toMatchObject(failure);
  expect(await client.resolveCardBin("123456", options)).toMatchObject(failure);
  expect(request).not.toHaveBeenCalled();
});

it("does not coerce identifiers from JavaScript callers", async () => {
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  const array = [account] as unknown as string;
  expect((await client.validateAccount(array, "011")).errorCode).toBe("INVALID_ACCOUNT_NUMBER");
  expect((await client.validateAccount(account, 123 as unknown as string)).errorCode).toBe(
    "INVALID_BANK_CODE"
  );
  expect((await client.resolveCardBin(123456 as unknown as string)).errorCode).toBe(
    "INVALID_CARD_BIN"
  );
  expect(Nuban.getPossibleNubanBanks(array)).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

it("ignores invalid custom records without losing valid matches", () => {
  const bank = { id: 1, slug: "example", name: "Example", code: "000016", nubanCode: "000011" };
  const list = [
    null,
    undefined,
    { nubanCode: "000011" },
    { ...bank, id: NaN },
    { ...bank, name: " " },
    { ...bank, code: 16 },
    { ...bank, slug: "" },
    bank,
  ];
  expect(Nuban.getPossibleNubanBanks(account, list as Bank[])).toEqual([bank]);
  expect(Nuban.getPossibleNubanBanks(account, null as unknown as Bank[])).toEqual([]);
});

it.each(["toString", "__proto__", "constructor", "unknown"])(
  "returns undefined for unsupported property %s",
  (property) => expect(Nuban.getBank("000016", property as BankProperty)).toBeUndefined()
);
