import { Nuban, PaymentProvider } from "../src";

function untilAbort(signal: AbortSignal) {
  return new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Aborted")), { once: true });
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(global, "fetch").mockImplementation((_, init) => untilAbort(init!.signal!));
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe.each(Object.values(PaymentProvider))("%s", (provider) => {
  it("times out an account request after ten seconds by default", async () => {
    const pending = new Nuban("test", provider).validateAccount("0123456789", "057");
    jest.advanceTimersByTime(9999);
    const signal = jest.mocked(fetch).mock.calls[0][1]!.signal!;
    expect(signal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(await pending).toMatchObject({
      status: false,
      errorCode: "REQUEST_TIMEOUT",
      message: expect.stringContaining("timed out after 10000 ms"),
    });
  });

  it("isolates concurrent deadlines and supports per-call overrides", async () => {
    const client = new Nuban("test", provider, { timeoutMs: 50 });
    const first = client.resolveCardBin("123456", { timeoutMs: 10 });
    const second = client.resolveCardBin("123456");
    jest.advanceTimersByTime(10);
    expect((await first).message).toContain("timed out after 10 ms");
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(40);
    expect((await second).message).toContain("timed out after 50 ms");
  });

  it("skips fetch for an already cancelled signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await new Nuban("test", provider).resolveCardBin("123456", {
      signal: controller.signal,
    });
    expect(result.status).toBe(false);
    expect(result.errorCode).toBe("REQUEST_CANCELLED");
    expect(result.message).toContain("Request cancelled");
    expect(fetch).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("cancels in flight and releases listeners and timers", async () => {
    const controller = new AbortController();
    const signal = controller.signal;
    const remove = jest.spyOn(signal, "removeEventListener");
    const pending = new Nuban("test", provider).validateAccount("0123456789", "057", { signal });
    controller.abort("private reason");
    const result = await pending;
    expect(result.status).toBe(false);
    expect(result.errorCode).toBe("REQUEST_CANCELLED");
    expect(result.message).toContain("Request cancelled");
    expect(result.message).not.toContain("private reason");
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(jest.getTimerCount()).toBe(0);
  });

  it("keeps the timeout active while reading JSON", async () => {
    jest.mocked(fetch).mockImplementationOnce(async (_, init) => {
      const response = new Response();
      response.json = () => untilAbort(init!.signal!);
      return response;
    });
    const client = new Nuban("test", provider);
    const pending = client.resolveCardBin("123456", { timeoutMs: 20 });
    await jest.advanceTimersByTimeAsync(20);
    expect((await pending).message).toContain("timed out after 20 ms");
  });

  it("cleans up when the provider responds before the deadline", async () => {
    jest.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 400 } as Response);
    const result = await new Nuban("test", provider).resolveCardBin("123456");
    expect(result.message).toContain("400");
    expect(jest.getTimerCount()).toBe(0);
  });
});

it.each([0, -1, 1.5, NaN, Infinity, 2147483648])("rejects timeout %s", async (timeoutMs) => {
  const provider = PaymentProvider.PAYSTACK;
  expect(() => new Nuban("test", provider, { timeoutMs })).toThrow(RangeError);
  const result = await new Nuban("test", provider).resolveCardBin("123456", { timeoutMs });
  expect(result.status).toBe(false);
  expect(result.errorCode).toBe("INVALID_TIMEOUT");
  expect(result.message).toContain("timeoutMs");
  expect(fetch).not.toHaveBeenCalled();
});
