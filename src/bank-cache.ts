import { getProviderBanks } from "./bank-directory";
import {
  BankRetrievalMode,
  type BankListResponse,
  type BankListWarning,
  type ProviderBank,
} from "./bank-list";
import { NIGERIAN_BANKS } from "./constants/banks";
import { RequestError, ValidationErrorCode as Code } from "./errors";
import { cancelled, isOptions, type BankCacheOptions, type RequestOptions } from "./http";
import { reconcileBanks } from "./reconcile-banks";
import type { PaymentProvider } from "./types";

type Hybrid = Extract<BankListResponse, { mode: BankRetrievalMode.HYBRID }>;
type Load = (options: RequestOptions) => Promise<readonly ProviderBank[]>;
type Flight = { controller: AbortController; result: Promise<Hybrid>; callers: number };
const day = 86_400_000;
const recoverable = new Set([
  Code.NETWORK_ERROR,
  Code.REQUEST_TIMEOUT,
  Code.RATE_LIMITED,
  Code.PROVIDER_UNAVAILABLE,
  Code.INVALID_RESPONSE,
]);

function snapshot(
  provider: PaymentProvider,
  rows: readonly ProviderBank[],
  errorCode?: Code
): Hybrid {
  const { data, mappingCounts } = reconcileBanks(rows);
  const warnings: BankListWarning[] = [];
  if (mappingCounts.CONFLICT || mappingCounts.AMBIGUOUS)
    warnings.push(
      Object.freeze({
        code: "MAPPING_CONFLICT",
        message: "Conflicting or ambiguous listings have no SDK metadata",
      })
    );
  if (errorCode)
    warnings.push(
      Object.freeze({
        code: "BUNDLED_FALLBACK",
        errorCode,
        message: "Refresh failed; using bundled provider mappings",
      })
    );
  const source = errorCode
    ? ({ source: "bundled", syncedAt: null } as const)
    : ({ source: "provider", syncedAt: new Date().toISOString() } as const);
  return Object.freeze({
    status: true,
    provider,
    mode: BankRetrievalMode.HYBRID as const,
    message: "Banks retrieved",
    data,
    metadata: Object.freeze({
      ...source,
      isStale: !!errorCode,
      total: data.length,
      mappingCounts,
      warnings: Object.freeze(warnings),
    }),
  });
}

function cached(value: Hybrid, warning?: BankListWarning): Hybrid {
  const warnings = warning
    ? Object.freeze([...value.metadata.warnings, Object.freeze(warning)])
    : value.metadata.warnings;
  return Object.freeze({
    ...value,
    metadata: Object.freeze({
      ...value.metadata,
      source: "cache" as const,
      syncedAt: value.metadata.syncedAt!, // Only provider snapshots are stored.
      isStale: !!warning,
      warnings,
    }),
  });
}

export class BankCache {
  private readonly ttl: number;
  private readonly maxAge: number;
  private readonly flights = new Map<number, Flight>();
  private generation = 0;
  private saved?: { value: Hybrid; time: number };
  private pendingReduction?: string;

  constructor(options: BankCacheOptions | false = {}) {
    if (options !== false && !isOptions(options)) throw new TypeError("Invalid bankCache options");
    const { ttlMs = day, maxAgeMs = 7 * day } =
      options === false ? { ttlMs: 0, maxAgeMs: 0 } : options;
    this.ttl = ttlMs;
    this.maxAge = maxAgeMs;
    if (
      !Number.isSafeInteger(this.ttl) ||
      this.ttl < 0 ||
      !Number.isSafeInteger(this.maxAge) ||
      this.maxAge < this.ttl
    )
      throw new RangeError("Expected safe millisecond durations with 0 <= ttlMs <= maxAgeMs");
  }

  clear(): void {
    this.generation++;
    this.flights.clear();
    this.saved = undefined;
    this.pendingReduction = undefined;
  }

  async get(
    provider: PaymentProvider,
    options: RequestOptions & { timeoutMs: number },
    force: boolean,
    load: Load
  ): Promise<Hybrid> {
    const { timeoutMs, signal } = options;
    if (!force && !this.pendingReduction && this.saved && Date.now() - this.saved.time < this.ttl)
      return cached(this.saved.value);
    let flight = this.flights.get(timeoutMs);
    if (!flight) {
      const controller = new AbortController();
      const generation = ++this.generation;
      const result = this.refresh(
        provider,
        load,
        { timeoutMs, signal: controller.signal },
        generation
      );
      flight = { controller, result, callers: 0 };
      this.flights.set(timeoutMs, flight);
    }
    const current = flight;
    current.callers++;
    // Detach synchronously so an immediate retry cannot join an abandoned fetch.
    let detached = false;
    const detach = () => {
      if (detached) return;
      detached = true;
      if (--current.callers === 0) {
        if (this.flights.get(timeoutMs) === current) this.flights.delete(timeoutMs);
        if (signal?.aborted) current.controller.abort();
      }
    };
    let abort: (() => void) | undefined;
    try {
      if (!signal) return await current.result;
      const cancellation = new Promise<never>((_, reject) => {
        abort = () => {
          detach();
          reject(cancelled());
        };
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      });
      return await Promise.race([current.result, cancellation]);
    } finally {
      detach();
      if (abort) signal?.removeEventListener("abort", abort);
    }
  }

  private async refresh(
    provider: PaymentProvider,
    load: Load,
    options: RequestOptions,
    generation: number
  ): Promise<Hybrid> {
    try {
      const rows = await load(options);
      if (options.signal?.aborted) throw cancelled();
      if (generation !== this.generation || !this.maxAge) return snapshot(provider, rows);
      const now = Date.now();
      if (
        this.saved &&
        now - this.saved.time <= this.maxAge &&
        rows.length * 2 <= this.saved.value.data.length
      ) {
        const signature = JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
        if (this.pendingReduction !== signature) {
          this.pendingReduction = signature;
          return cached(this.saved.value, {
            code: "INCOMPLETE_SNAPSHOT",
            message: "Large directory reduction awaiting confirmation",
          });
        }
      }
      const value = snapshot(provider, rows);
      this.pendingReduction = undefined;
      this.saved = { value, time: now };
      return value;
    } catch (error) {
      if (!(error instanceof RequestError) || !recoverable.has(error.code)) throw error;
      if (this.saved && Date.now() - this.saved.time <= this.maxAge)
        return cached(this.saved.value, {
          code: "STALE_CACHE",
          errorCode: error.code,
          message: "Refresh failed; using previous snapshot",
        });
      const rows = getProviderBanks(provider, NIGERIAN_BANKS).map((bank) => ({
        provider,
        name: bank.name,
        providerCode: bank.providerCodes![provider]!,
      }));
      return snapshot(provider, rows, error.code);
    }
  }
}
