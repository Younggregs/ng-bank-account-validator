import api, {
  Nuban,
  type AccountValidationResponse,
  type Bank,
  type BankSearchOptions,
  type CardBinResponse,
  type NubanOptions,
  type ReadonlyBank,
  type RequestOptions,
} from "ng-bank-account-validator";
import cjs = require("ng-bank-account-validator");

// Both entry points must resolve to compatible class types, including private fields.
const esmClass: typeof Nuban = cjs.Nuban;
const cjsClass: typeof cjs.Nuban = api.Nuban;
const bank: ReadonlyBank = Nuban.banks[0];
const options: BankSearchOptions = { banks: cjs.Nuban.banks };
const results: readonly cjs.ReadonlyBank[] = Nuban.searchBanks("", options);

const hybrid: api.GetBanksOptions = { mode: cjs.BankRetrievalMode.HYBRID, forceRefresh: true };
const offline: cjs.GetBanksOptions = { mode: api.BankRetrievalMode.OFFLINE };
// @ts-expect-error Live requests always fetch fresh data.
const invalidLive: api.GetBanksOptions = { mode: api.BankRetrievalMode.LIVE, forceRefresh: true };

function inspect(response: api.BankListResponse) {
  if (!response.status) return response.errorCode;
  if (response.mode === api.BankRetrievalMode.OFFLINE) {
    const timestamp: null = response.metadata.syncedAt;
    return response.data[0].code;
  }
  if (response.mode === api.BankRetrievalMode.LIVE) {
    const timestamp: string = response.metadata.syncedAt;
    // @ts-expect-error Raw provider listings do not have verified SDK identity.
    const unavailable = response.data[0].bank;
    return response.data[0].providerCode;
  }
  const entry: cjs.EnrichedBank = response.data[0];
  // @ts-expect-error Consumers cannot modify the snapshot.
  response.data.push(entry);
  if (entry.mappingStatus === api.BankMappingStatus.VERIFIED) {
    return entry.bank.slug;
  }
  // @ts-expect-error Unresolved listings cannot supply canonical metadata.
  return entry.bank.slug;
}

const literalMode: api.GetBanksOptions = { mode: "hybrid" };
const listing: api.ProviderBank = {
  provider: api.PaymentProvider.PAYSTACK,
  name: "Sample",
  providerCode: "001",
};
// @ts-expect-error Ambiguous identities must not inherit a checksum prefix or SDK record.
const conflict: api.EnrichedBank = {
  ...listing,
  mappingStatus: api.BankMappingStatus.AMBIGUOUS,
  bank,
};

const directoryClient = new Nuban("dummy", api.PaymentProvider.PAYSTACK);
const snapshot: Promise<cjs.BankListResponse> = directoryClient.getBanks({ mode: "hybrid" });
directoryClient.getBanks().then(inspect);

const policy: api.BankCacheOptions = { ttlMs: 60000, maxAgeMs: 3600000 };
const cachedClient = new cjs.Nuban("dummy", api.PaymentProvider.FLUTTERWAVE, { bankCache: policy });
cachedClient.clearBankCache();
cachedClient.getBanks({ forceRefresh: true });
