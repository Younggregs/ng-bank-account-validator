import type { BankEntry, BankResult } from "./bank-directory";
import { BankCache } from "./bank-cache";
import { retrieveBanks } from "./retrieve-banks";
import type { BankListResponse, GetBanksOptions } from "./bank-list";
import { searchBanks, type BankSearchOptions } from "./bank-search";
import * as directory from "./bank-directory";
import { generateCheckDigit, isAccountNumber, validateChecksum } from "./checksum";
import { failure, requestFailure, ValidationErrorCode } from "./errors";
import { HttpClient, type NubanOptions, type RequestOptions } from "./http";
import { providers } from "./providers";
import { parseAccount } from "./providers/account";
import { parseCardBin } from "./card-bin";
import { NIGERIAN_BANKS } from "./constants/banks";
import { WEIGHTED_NIGERIAN_BANKS } from "./constants/weighted-bank";
import {
  PaymentProvider,
  type AccountValidationResponse,
  type Bank,
  type ReadonlyBank,
  type BankProperty,
  type CardBinResponse,
} from "./types";

/**
 * Check NUBANs offline or resolve accounts and card BINs through a provider.
 */
export class Nuban {
  private readonly bankCache: BankCache;
  private readonly http: HttpClient;
  private readonly paymentProvider: PaymentProvider;
  static readonly banks = NIGERIAN_BANKS;
  static readonly weightedBanks = WEIGHTED_NIGERIAN_BANKS;

  // TypeScript readonly alone cannot prevent reassignment by JavaScript callers.
  static {
    Object.defineProperties(this, {
      banks: { writable: false, configurable: false },
      weightedBanks: { writable: false, configurable: false },
    });
  }

  /**
   * Create a server-side client for provider lookups.
   * The client retains the secret key. Never log or serialize it.
   * @param apiKey - Provider secret key containing only visible ASCII characters.
   * @param paymentProvider - Paystack or Flutterwave.
   * @param options - Default request timeout in milliseconds (10,000 by default).
   * @throws If credentials are missing or the key or options are malformed.
   * @example
   * ```typescript
   * import { Nuban, PaymentProvider } from "ng-bank-account-validator";
   * export function createClient(apiKey: string) {
   *   return new Nuban(apiKey, PaymentProvider.PAYSTACK);
   * }
   * ```
   */
  constructor(apiKey: string, paymentProvider: PaymentProvider, options: NubanOptions = {}) {
    if (typeof apiKey !== "string" || !/^[!-~]+$/.test(apiKey)) {
      throw new TypeError("API key must contain only visible ASCII characters");
    }
    if (!paymentProvider) {
      throw new Error("API Key and Payment Provider are required");
    }

    this.http = new HttpClient(apiKey, options);
    this.paymentProvider = paymentProvider;
    this.bankCache = new BankCache(options.bankCache);
  }

  /** Discard this client's hybrid snapshot and detach outstanding refreshes. */
  clearBankCache(): void {
    this.bankCache.clear();
  }

  /**
   * Return bundled banks offline, normalized provider listings live, or enriched
   * provider listings in hybrid mode (default). Only verified rows carry a bank.
   */
  async getBanks(options: GetBanksOptions = {}): Promise<BankListResponse> {
    try {
      return await retrieveBanks(this.http, this.paymentProvider, options, this.bankCache);
    } catch (error) {
      return requestFailure(error, "Bank retrieval failed");
    }
  }

  /**
   * Check the account number format and resolve it through the provider.
   * Use validateChecksum separately for offline checksum validation.
   * @param accountNumber - Exactly ten digits, including leading zeros.
   * @param bankCode - A bank record or a provider code sent unchanged.
   * @param options - Timeout override and cancellation signal.
   * @returns Account details on success or a failure with an error code.
   * @example
   * ```typescript
   * import type { Nuban } from "ng-bank-account-validator";
   * export async function lookup(client: Nuban, accountNumber: string) {
   *   const result = await client.validateAccount(accountNumber, "057");
   *   return result.status ? result.data.account_name : result.errorCode;
   * }
   * ```
   */
  async validateAccount(
    accountNumber: string,
    bankCode: string | BankEntry,
    options: RequestOptions = {}
  ): Promise<AccountValidationResponse> {
    try {
      if (!isAccountNumber(accountNumber)) {
        return failure(
          ValidationErrorCode.INVALID_ACCOUNT_NUMBER,
          "Invalid account number, digits should be exactly 10"
        );
      }

      if (!Object.values(PaymentProvider).includes(this.paymentProvider)) {
        return failure(ValidationErrorCode.UNSUPPORTED_PROVIDER, "Unsupported payment provider");
      }

      const code =
        typeof bankCode === "string"
          ? bankCode
          : directory.accountCode(bankCode, this.paymentProvider);
      if (code === null) {
        return failure(
          ValidationErrorCode.BANK_NOT_SUPPORTED,
          "Bank is unsupported by this provider"
        );
      }
      if (code === undefined && typeof bankCode !== "string" && directory.describeBank(bankCode)) {
        return failure(
          ValidationErrorCode.BANK_CODE_UNAVAILABLE,
          "No verified code for this bank. Pass a code from the provider directory."
        );
      }
      if (!directory.isProviderCode(code)) {
        return failure(
          ValidationErrorCode.INVALID_BANK_CODE,
          `Invalid bank code for payment provider - ${this.paymentProvider}`
        );
      }

      const provider = providers[this.paymentProvider];
      const { url, body } = provider.accountRequest(accountNumber, code);
      const response = await this.http.requestJson(url, options, body);
      return parseAccount(response, accountNumber, provider);
    } catch (error) {
      return requestFailure(error, "Account validation failed");
    }
  }

  /**
   * Resolve a card BIN through the configured provider.
   * @param firstSixDigits - Exactly six digits as a string.
   * @param options - Timeout override and cancellation signal.
   * @returns Card details on success or a failure with an error code.
   * @example
   * ```typescript
   * import type { Nuban } from "ng-bank-account-validator";
   * export async function issuer(client: Nuban, bin: string) {
   *   const result = await client.resolveCardBin(bin);
   *   return result.status ? result.data.bank : result.errorCode;
   * }
   * ```
   */
  async resolveCardBin(
    firstSixDigits: string,
    options: RequestOptions = {}
  ): Promise<CardBinResponse> {
    try {
      // Validate input
      if (typeof firstSixDigits !== "string" || !/^\d{6}$/.test(firstSixDigits)) {
        return failure(
          ValidationErrorCode.INVALID_CARD_BIN,
          "Invalid card BIN - must be exactly 6 digits"
        );
      }

      if (!Object.values(PaymentProvider).includes(this.paymentProvider)) {
        return failure(ValidationErrorCode.UNSUPPORTED_PROVIDER, "Unsupported payment provider");
      }

      const url = providers[this.paymentProvider].binUrl(firstSixDigits);

      const data = await this.http.requestJson(url, options);
      return parseCardBin(data, this.paymentProvider, firstSixDigits);
    } catch (error) {
      return requestFailure(error, "Card bin resolution failed");
    }
  }

  /** Generate a check digit offline. Throws TypeError for malformed inputs. */
  static generateCheckDigit(serial: string, nubanCode: string): number {
    return generateCheckDigit(serial, nubanCode);
  }

  /** Check checksum compatibility offline. This cannot establish account ownership. */
  static validateChecksum(accountNumber: string, nubanCode: string): boolean {
    return validateChecksum(accountNumber, nubanCode);
  }

  /**
   * Gets all possible Nigerian banks that could have issued a NUBAN account number
   * based on CBN's NUBAN algorithm standard
   * @see {@link https://www.cbn.gov.ng/out/2020/psmd/revised%20standards%20on%20nigeria%20uniform%20bank%20account%20number%20(nuban)%20for%20banks%20and%20other%20financial%20institutions%20.pdf CBN NUBAN Standard}
   *
   * @param accountNumber - The 10-digit NUBAN account number to validate
   * @param banks - Optional array of banks to check against (defaults to Nuban.banks)
   * @returns Array of banks that could have issued the account number
   *
   * Historical entries and banks without a checksum prefix are skipped. A match
   * indicates checksum compatibility and does not confirm ownership.
   * @example
   * Nuban.getPossibleNubanBanks("0000014579", Nuban.weightedBanks);
   */
  static getPossibleNubanBanks<T extends readonly BankEntry[]>(
    accountNumber: string,
    banks: T
  ): BankResult<T[number]>[];
  static getPossibleNubanBanks(accountNumber: string, banks?: readonly Bank[]): ReadonlyBank[];
  static getPossibleNubanBanks(
    accountNumber: string,
    banks: readonly BankEntry[] = Nuban.banks
  ): BankEntry[] {
    return directory.getPossibleNubanBanks(accountNumber, banks);
  }

  /**
   * Rank a directory or checksum matches without changing the input.
   * Per-slug overrides take precedence over explicit and bundled weights.
   * Equal scores retain input order. Historical banks always come last.
   */
  static rankBanks<T extends readonly BankEntry[]>(
    banks: T,
    weightsBySlug?: Readonly<Record<string, number>>
  ): BankResult<T[number]>[];
  static rankBanks(
    banks?: readonly Bank[],
    weightsBySlug?: Readonly<Record<string, number>>
  ): ReadonlyBank[];
  static rankBanks(
    banks: readonly BankEntry[] = Nuban.banks,
    weightsBySlug: Readonly<Record<string, number>> = {}
  ): BankEntry[] {
    return directory.rankBanks(banks, Nuban.weightedBanks, weightsBySlug);
  }

  /** A string is mapped, null means unsupported, and undefined means unverified. */
  static getProviderBankCode(bank: Bank, provider: PaymentProvider): string | null | undefined {
    return directory.getProviderBankCode(bank, provider);
  }

  /** Return non-historical records with a known code for the provider. */
  static getProviderBanks(
    provider: PaymentProvider,
    banks: readonly Bank[] = Nuban.banks
  ): ReadonlyBank[] {
    return directory.getProviderBanks(provider, banks);
  }

  /** Search names, aliases, slugs and exact codes. Use an empty query to filter only. */
  static searchBanks<T extends readonly BankEntry[]>(
    query: string | undefined,
    options: BankSearchOptions<T> & { banks: T }
  ): BankResult<T[number]>[];
  static searchBanks(query?: string, options?: BankSearchOptions<readonly Bank[]>): ReadonlyBank[];
  static searchBanks(
    query?: string,
    options?: BankSearchOptions<readonly BankEntry[]>
  ): BankEntry[];
  static searchBanks(
    query = "",
    options: BankSearchOptions<readonly BankEntry[]> = {}
  ): BankEntry[] {
    return searchBanks(query, options, Nuban.banks);
  }

  /** Search banks by slug or directory code. Legacy codes search weightedBanks only. */
  static getBank(value: string, property: BankProperty): ReadonlyBank | undefined {
    return directory.getBank(value, property, this.banks, this.weightedBanks);
  }
}
