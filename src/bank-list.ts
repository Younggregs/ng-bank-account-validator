import type { ValidationErrorCode } from "./errors";
import type { RequestOptions } from "./http";
import type { PaymentProvider, ReadonlyBank } from "./types";

export enum BankRetrievalMode {
  OFFLINE = "offline",
  LIVE = "live",
  HYBRID = "hybrid",
}

export enum BankMappingStatus {
  VERIFIED = "VERIFIED",
  UNMAPPED = "UNMAPPED",
  AMBIGUOUS = "AMBIGUOUS",
  CONFLICT = "CONFLICT",
}

/** A provider listing. The provider ID and code belong to this provider only. */
export interface ProviderBank {
  readonly provider: PaymentProvider;
  readonly providerId?: string | number;
  /** Provider classification when supplied, independent of routing capabilities. */
  readonly providerType?: string;
  readonly providerCode: string;
  readonly name: string;
  readonly capabilities?: Readonly<Record<string, boolean>>;
}

/** Only verified identities carry canonical metadata, separate from the live name. */
export type EnrichedBank = ProviderBank &
  (
    | { readonly mappingStatus: BankMappingStatus.VERIFIED; readonly bank: ReadonlyBank }
    | {
        readonly mappingStatus: Exclude<BankMappingStatus, BankMappingStatus.VERIFIED>;
        readonly bank?: never;
      }
  );

export type GetBanksOptions =
  | { mode: "offline" }
  | (RequestOptions & { mode: "live" })
  | (RequestOptions & { mode?: "hybrid"; forceRefresh?: boolean });

export type BankListWarning = Readonly<{
  errorCode?: ValidationErrorCode;
  code: "STALE_CACHE" | "BUNDLED_FALLBACK" | "INCOMPLETE_SNAPSHOT" | "MAPPING_CONFLICT";
  message: string;
}>;

type Snapshot =
  | { readonly source: "bundled"; readonly syncedAt: null }
  | { readonly source: "provider" | "cache"; readonly syncedAt: string };

/** syncedAt is the ISO timestamp of the last complete fetch, never the cache read time. */
export type BankListMetadata = Snapshot & {
  readonly isStale: boolean;
  readonly total: number;
  readonly warnings: readonly BankListWarning[];
};

type ListSuccess = {
  readonly status: true;
  readonly message: string;
  readonly provider: PaymentProvider;
  readonly metadata: BankListMetadata;
};

export type BankListResponse =
  | { readonly status: false; readonly message: string; readonly errorCode: ValidationErrorCode }
  | (ListSuccess &
      (
        | {
            readonly mode: BankRetrievalMode.OFFLINE;
            readonly data: readonly ReadonlyBank[];
            readonly metadata: { readonly source: "bundled" };
          }
        | {
            readonly mode: BankRetrievalMode.LIVE;
            readonly data: readonly ProviderBank[];
            readonly metadata: { readonly source: "provider"; readonly isStale: false };
          }
        | {
            readonly mode: BankRetrievalMode.HYBRID;
            readonly data: readonly EnrichedBank[];
            readonly metadata: {
              readonly mappingCounts: Readonly<Record<BankMappingStatus, number>>;
            };
          }
      ));
