import {
  BankRetrievalMode as Mode,
  Nuban,
  PaymentProvider as Provider,
  type GetBanksOptions,
} from "../src";
import { reconcileBanks } from "../src/reconcile-banks";

let client: Nuban;
beforeEach(() => {
  client = new Nuban("dummy", Provider.FLUTTERWAVE);
});
const kuda = { id: 22, name: "Kuda", code: "090267" };
function respond(data: unknown[]) {
  return jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(Response.json({ status: "success", data }));
}
afterEach(() => jest.restoreAllMocks());

test("offline returns the full bundled snapshot without a request", async () => {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("Unexpected request"));
  const result = await client.getBanks({ mode: "offline" });
  expect(result).toMatchObject({
    status: true,
    mode: "offline",
    metadata: { source: "bundled", syncedAt: null, isStale: false, total: 554, warnings: [] },
  });
  if (result.status) expect(result.data).toBe(Nuban.banks);
  expect(fetch).not.toHaveBeenCalled();
});

test("live skips enrichment and retains the provider identity", async () => {
  respond([kuda]);
  const result = await client.getBanks({ mode: "live" });
  expect(result).toMatchObject({
    mode: Mode.LIVE,
    metadata: { source: "provider", total: 1, isStale: false },
  });
  if (!result.status || result.mode !== Mode.LIVE) throw new Error("Expected live result");
  expect(result.data[0]).not.toHaveProperty("bank");
  expect(result.data[0].providerId).toBe(22);
  expect(new Date(result.metadata.syncedAt).toISOString()).toBe(result.metadata.syncedAt);
});

test("default hybrid enriches only verified records and retains new banks", async () => {
  respond([kuda, { id: 300, name: "New Bank", code: "0Z1" }, { name: "Access Bank", code: "044" }]);
  const result = await client.getBanks();
  if (!result.status || result.mode !== Mode.HYBRID) throw new Error("Expected hybrid result");
  expect(result.metadata).toMatchObject({
    total: 3,
    warnings: [],
    mappingCounts: { VERIFIED: 2, UNMAPPED: 1, CONFLICT: 0, AMBIGUOUS: 0 },
  });
  expect(result.data).toHaveLength(3);
  expect(result.data[0]).toMatchObject({
    name: "Kuda",
    providerCode: "090267",
    mappingStatus: "VERIFIED",
    bank: {
      slug: "kuda_microfinance_bank",
      id: 300,
      nubanCode: "950211",
      providerCodes: { PAYSTACK: "50211" },
    },
  });
  expect(result.data[1]).not.toHaveProperty("bank");
  expect(result.data[1].mappingStatus).toBe("UNMAPPED");
  expect(result.data[2].bank?.weight).toBe(1);
  expect(Nuban.banks.find((b) => b.slug === "access_bank")?.weight).toBeUndefined();
  for (const item of [
    result,
    result.data,
    result.data[0],
    result.metadata,
    result.metadata.mappingCounts,
    result.metadata.warnings,
  ])
    expect(Object.isFrozen(item)).toBe(true);
});

test("conflicts and ambiguous identities never inherit routing metadata", async () => {
  respond([
    { ...kuda, name: "Other institution" },
    { name: "Kuda Bank", code: "999AAA" },
    { name: "ACCESS(DIAMOND) BANK", code: "000005" },
    { name: "Access Bank", code: "044" },
    { name: "Other Bank", code: "044" },
    { name: "A", code: "9991", id: 9 },
    { name: "B", code: "9992", id: "9" },
  ]);
  const result = await client.getBanks({ mode: "hybrid", forceRefresh: true });
  if (!result.status || result.mode !== Mode.HYBRID) throw new Error("Expected hybrid result");
  expect(result.metadata.mappingCounts).toEqual({
    VERIFIED: 0,
    UNMAPPED: 0,
    CONFLICT: 3,
    AMBIGUOUS: 4,
  });
  expect(result.metadata.warnings[0].code).toBe("MAPPING_CONFLICT");
  for (const row of result.data) expect(row).not.toHaveProperty("bank");
});

test("Paystack uses its own code and accepts a reviewed alias", async () => {
  jest.spyOn(global, "fetch").mockResolvedValueOnce(
    Response.json({
      status: true,
      meta: { next: null },
      data: [
        {
          ...kuda,
          name: "Kuda Bank",
          code: "50211",
          country: "Nigeria",
          currency: "NGN",
          active: true,
          type: "nuban",
        },
      ],
    })
  );
  expect(await new Nuban("dummy", Provider.PAYSTACK).getBanks()).toMatchObject({
    data: [{ mappingStatus: "VERIFIED", bank: { slug: "kuda_microfinance_bank" } }],
  });
});

test.each(Object.values(Provider))("round-trips every bundled %s mapping", (provider) => {
  const banks = Nuban.getProviderBanks(provider);
  const result = reconcileBanks(
    banks.map((bank) => ({
      provider,
      providerCode: bank.providerCodes![provider]!,
      name: bank.name,
    }))
  );
  expect(result.data.map((row) => row.bank?.slug)).toEqual(banks.map((bank) => bank.slug));
});

test.each([
  null,
  [],
  42,
  { mode: "auto" },
  { mode: "live", forceRefresh: true },
  { mode: "offline", timeoutMs: 1 },
  { forceRefresh: "true" },
  { signal: {} },
])("rejects invalid options %# without fetching", async (options) => {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("Unexpected request"));
  expect(await client.getBanks(options as GetBanksOptions)).toMatchObject({
    status: false,
    errorCode: "INVALID_REQUEST_OPTIONS",
  });
  expect(fetch).not.toHaveBeenCalled();
});

test("rejects unsupported providers and propagates provider and cancellation errors", async () => {
  const bad = new Nuban("dummy", "other" as Provider);
  expect(await bad.getBanks()).toMatchObject({ status: false, errorCode: "UNSUPPORTED_PROVIDER" });
  const fetch = respond([]);
  expect(await client.getBanks({ signal: AbortSignal.abort() })).toMatchObject({
    status: false,
    errorCode: "REQUEST_CANCELLED",
  });
  expect(await client.getBanks({ mode: "live" })).toMatchObject({
    status: false,
    errorCode: "INVALID_RESPONSE",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});
