import { requestFailure } from "../src/errors";
import { Nuban, PaymentProvider, ValidationErrorCode as Code } from "../src";

afterEach(() => jest.restoreAllMocks());

describe.each(Object.values(PaymentProvider))("%s errors", (provider) => {
  const client = new Nuban("test", provider);
  const account = () => client.validateAccount("0123456789", "057");
  const card = () => client.resolveCardBin("123456");

  it.each([
    [400, Code.PROVIDER_ERROR],
    [401, Code.AUTHENTICATION_FAILED],
    [403, Code.PERMISSION_DENIED],
    [404, Code.PROVIDER_ERROR],
    [408, Code.REQUEST_TIMEOUT],
    [429, Code.RATE_LIMITED],
    [503, Code.PROVIDER_UNAVAILABLE],
    [504, Code.REQUEST_TIMEOUT],
  ] as const)("maps HTTP %i for both methods", async (status, errorCode) => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status }));
    for (const lookup of [account, card]) {
      expect(await lookup()).toEqual({
        status: false,
        message: expect.stringContaining(String(status)),
        errorCode,
      });
    }
  });

  it("distinguishes malformed payloads from network failures", async () => {
    const request = jest.spyOn(global, "fetch");
    for (const lookup of [account, card]) {
      for (const body of ["bad JSON", "{}"]) {
        request.mockResolvedValueOnce(new Response(body));
        expect((await lookup()).errorCode).toBe(Code.INVALID_RESPONSE);
      }
      request.mockRejectedValueOnce(new TypeError("sensitive details"));
      const result = await lookup();
      expect(result.errorCode).toBe(Code.NETWORK_ERROR);
      expect(result.message).not.toContain("sensitive details");
    }
  });

  it("reports input errors before contacting the provider", async () => {
    const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
    expect((await client.validateAccount("", "057")).errorCode).toBe(Code.INVALID_ACCOUNT_NUMBER);
    expect((await client.validateAccount("0123456789", "")).errorCode).toBe(Code.INVALID_BANK_CODE);
    expect((await client.resolveCardBin("123")).errorCode).toBe(Code.INVALID_CARD_BIN);
    expect(request).not.toHaveBeenCalled();
  });
});

it("guards both endpoints against unsupported providers at runtime", async () => {
  const request = jest.spyOn(global, "fetch").mockRejectedValue(new Error());
  const client = new Nuban("test", "other" as PaymentProvider);
  expect((await client.validateAccount("0123456789", "057")).errorCode).toBe(
    Code.UNSUPPORTED_PROVIDER
  );
  expect((await client.resolveCardBin("123456")).errorCode).toBe(Code.UNSUPPORTED_PROVIDER);
  expect(request).not.toHaveBeenCalled();
});

it("keeps unexpected exception details out of the public response", () => {
  expect(requestFailure(new Error("sensitive details"), "Lookup failed")).toEqual({
    status: false,
    message: "Lookup failed",
    errorCode: Code.UNKNOWN_ERROR,
  });
});
