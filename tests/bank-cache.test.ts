import { Nuban, PaymentProvider, type NubanOptions } from "../src";

const make = (options: NubanOptions = {}) =>
  new Nuban("dummy", PaymentProvider.FLUTTERWAVE, options);
const row = { name: "Kuda", code: "090267" };
const response = (...codes: string[]) =>
  Response.json({
    status: "success",
    data: codes.length ? codes.map((code) => ({ code, name: "Bank " + code })) : [row],
  });
function deferred() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("default TTL, live bypass, forced refresh, isolation and explicit invalidation", async () => {
  const fetch = jest.spyOn(global, "fetch").mockImplementation(async () => response());
  const client = make();
  const first = await client.getBanks();
  if (!first.status) throw new Error();
  jest.advanceTimersByTime(86400000 - 1);
  const hit = await client.getBanks();
  if (!hit.status) throw new Error();
  expect(hit.metadata).toMatchObject({
    source: "cache",
    syncedAt: first.metadata.syncedAt,
    isStale: false,
  });
  expect(hit.data).toBe(first.data);
  expect(Object.isFrozen(hit.metadata)).toBe(true);
  await client.getBanks({ mode: "live" });
  await client.getBanks({ mode: "offline" });
  expect(fetch).toHaveBeenCalledTimes(2);
  jest.advanceTimersByTime(1);
  expect(await client.getBanks()).toMatchObject({ metadata: { source: "provider" } });
  await client.getBanks({ forceRefresh: true });
  await make().getBanks();
  client.clearBankCache();
  await client.getBanks();
  expect(fetch).toHaveBeenCalledTimes(6);
});

test("disabled cache never saves a snapshot", async () => {
  const fetch = jest.spyOn(global, "fetch").mockImplementation(async () => response());
  const client = make({ bankCache: false });
  await client.getBanks();
  await client.getBanks();
  expect(fetch).toHaveBeenCalledTimes(2);
});

test.each([
  null,
  true,
  [],
  { ttlMs: -1 },
  { ttlMs: 4, maxAgeMs: 3 },
  { maxAgeMs: NaN },
  { ttlMs: 1.5 },
])("invalid policy %#", (bankCache) => {
  expect(() => make({ bankCache } as NubanOptions)).toThrow();
});

test("stale fallback reports the reason and never extends the maximum age", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ status: "success", data: [] }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(response());
  const client = make({ bankCache: { ttlMs: 10, maxAgeMs: 20 } });
  await client.getBanks();
  jest.advanceTimersByTime(10);
  expect(await client.getBanks()).toMatchObject({
    metadata: {
      source: "cache",
      isStale: true,
      warnings: [{ code: "STALE_CACHE", errorCode: "RATE_LIMITED" }],
    },
  });
  jest.advanceTimersByTime(10);
  expect(await client.getBanks()).toMatchObject({
    metadata: { source: "cache", isStale: true, warnings: [{ errorCode: "INVALID_RESPONSE" }] },
  });
  jest.advanceTimersByTime(1);
  const fallback = await client.getBanks();
  expect(fallback).toMatchObject({
    metadata: {
      source: "bundled",
      isStale: true,
      syncedAt: null,
      total: 455,
      warnings: [{ code: "BUNDLED_FALLBACK", errorCode: "NETWORK_ERROR" }],
    },
  });
  expect(await client.getBanks()).toMatchObject({ metadata: { source: "provider" } });
  expect(fetch).toHaveBeenCalledTimes(5);
});

test("cold fallback includes only mapped banks while live errors stay failures", async () => {
  jest.spyOn(global, "fetch").mockImplementation(async () => new Response(null, { status: 503 }));
  const client = new Nuban("dummy", PaymentProvider.PAYSTACK);
  expect(await client.getBanks()).toMatchObject({
    metadata: { source: "bundled", total: 184, isStale: true },
  });
  expect(await client.getBanks({ mode: "live" })).toMatchObject({
    status: false,
    errorCode: "PROVIDER_UNAVAILABLE",
  });
});

test("does not mask invalid options, cancellation or credential errors", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  const client = make();
  await client.getBanks();
  expect(await client.getBanks({ timeoutMs: 0 })).toMatchObject({ errorCode: "INVALID_TIMEOUT" });
  expect(await client.getBanks({ signal: AbortSignal.abort() })).toMatchObject({
    errorCode: "REQUEST_CANCELLED",
  });
  expect(await client.getBanks({ forceRefresh: true })).toMatchObject({
    errorCode: "AUTHENTICATION_FAILED",
  });
  expect(await client.getBanks({ forceRefresh: true })).toMatchObject({
    errorCode: "PERMISSION_DENIED",
  });
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("requires confirmation of the same large drop regardless of order", async () => {
  jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(response("1", "2", "3", "4"))
    .mockResolvedValueOnce(response("1"))
    .mockResolvedValueOnce(response("1", "2"))
    .mockResolvedValueOnce(response("2", "1"));
  const client = make();
  await client.getBanks();
  expect(await client.getBanks({ forceRefresh: true })).toMatchObject({
    metadata: { total: 4, isStale: true, warnings: [{ code: "INCOMPLETE_SNAPSHOT" }] },
  });
  expect(await client.getBanks()).toMatchObject({ metadata: { total: 4 } });
  expect(await client.getBanks()).toMatchObject({ metadata: { source: "provider", total: 2 } });
  expect(await client.getBanks()).toMatchObject({ metadata: { source: "cache", total: 2 } });
});

test("shared refresh survives one caller cancelling", async () => {
  const pending = deferred();
  const fetch = jest.spyOn(global, "fetch").mockReturnValueOnce(pending.promise);
  const client = make();
  const controller = new AbortController();
  const a = client.getBanks({ signal: controller.signal });
  const b = client.getBanks({ forceRefresh: true });
  controller.abort();
  expect(await a).toMatchObject({ errorCode: "REQUEST_CANCELLED" });
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
  pending.resolve(response());
  expect(await b).toMatchObject({ status: true });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("last cancellation stops transport and permits a new request", async () => {
  const pending = deferred();
  const fetch = jest
    .spyOn(global, "fetch")
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(response());
  const client = make();
  const controller = new AbortController();
  const result = client.getBanks({ signal: controller.signal });
  controller.abort();
  const retry = client.getBanks();
  expect(await result).toMatchObject({ errorCode: "REQUEST_CANCELLED" });
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  pending.resolve(response("1"));
  expect(await retry).toMatchObject({ metadata: { source: "provider" } });
});

test.each([true, false])(
  "superseded responses never overwrite newer snapshots (clear=%s)",
  async (clear) => {
    const pending = deferred();
    const fetch = jest
      .spyOn(global, "fetch")
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(response("2"));
    const client = make();
    const old = client.getBanks();
    if (clear) client.clearBankCache();
    await client.getBanks(clear ? {} : { timeoutMs: 200 });
    pending.resolve(response("1"));
    await old;
    expect(await client.getBanks()).toMatchObject({ data: [{ providerCode: "2" }] });
    expect(fetch).toHaveBeenCalledTimes(2);
  }
);
