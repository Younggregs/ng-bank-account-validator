import {
  BankRetrievalMode as Mode,
  type GetBanksOptions,
  type BankListResponse,
  type BankListWarning,
} from "./bank-list";
import { NIGERIAN_BANKS } from "./constants/banks";
import { failure, ValidationErrorCode } from "./errors";
import { isOptions, type HttpClient } from "./http";
import { providers } from "./providers";
import { reconcileBanks } from "./reconcile-banks";
import { PaymentProvider } from "./types";

function validOptions(options: GetBanksOptions): boolean {
  if (!isOptions(options)) return false;
  const { mode = Mode.HYBRID } = options;
  if (!Object.values<string>(Mode).includes(mode)) return false;
  if (mode === Mode.OFFLINE && ("timeoutMs" in options || "signal" in options)) return false;
  return (
    !("forceRefresh" in options) ||
    options.forceRefresh === undefined ||
    (mode === Mode.HYBRID && typeof options.forceRefresh === "boolean")
  );
}

export async function retrieveBanks(
  http: HttpClient,
  provider: PaymentProvider,
  options: GetBanksOptions
): Promise<BankListResponse> {
  if (!validOptions(options)) {
    return failure(ValidationErrorCode.INVALID_REQUEST_OPTIONS, "Invalid bank list options");
  }
  if (!Object.values(PaymentProvider).includes(provider))
    return failure(ValidationErrorCode.UNSUPPORTED_PROVIDER, "Unsupported payment provider");
  const common = { status: true, provider, message: "Banks retrieved" } as const;
  const warnings: BankListWarning[] = [];
  if (options.mode === Mode.OFFLINE) {
    return Object.freeze({
      ...common,
      mode: Mode.OFFLINE as const,
      data: NIGERIAN_BANKS,
      metadata: Object.freeze({
        source: "bundled" as const,
        syncedAt: null,
        isStale: false,
        total: NIGERIAN_BANKS.length,
        warnings: Object.freeze(warnings),
      }),
    });
  }
  const rows = await providers[provider].listBanks(http, options);
  const snapshot = {
    source: "provider",
    syncedAt: new Date().toISOString(),
    isStale: false,
    total: rows.length,
  } as const;
  if (options.mode === Mode.LIVE) {
    return Object.freeze({
      ...common,
      mode: Mode.LIVE as const,
      data: rows,
      metadata: Object.freeze({ ...snapshot, warnings: Object.freeze(warnings) }),
    });
  }
  const { data, mappingCounts } = reconcileBanks(rows);
  if (mappingCounts.CONFLICT || mappingCounts.AMBIGUOUS) {
    warnings.push(
      Object.freeze({
        code: "MAPPING_CONFLICT",
        message: "Conflicting or ambiguous listings have no SDK metadata",
      })
    );
  }
  return Object.freeze({
    ...common,
    mode: Mode.HYBRID as const,
    data,
    metadata: Object.freeze({ ...snapshot, mappingCounts, warnings: Object.freeze(warnings) }),
  });
}
