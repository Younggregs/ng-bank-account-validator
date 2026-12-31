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
 * Nigerian NUBAN Account Validator
 * @class Nuban
 * @description Validates Nigerian bank account numbers using
 * NUBAN algorithm and bank APIs
 */
export class Nuban {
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
   * Creates an instance of NUBAN validator
   * @param apiKey - The API key for the payment provider (Paystack or Flutterwave)
   * @param paymentProvider - The payment provider to use (PAYSTACK or FLUTTERWAVE)
   * @throws Will throw an error if credentials are missing or client options are invalid
   *
   * @example
   * ```typescript
   * // Initialize with Paystack
   * const nuban = new Nuban('sk_test_...', PaymentProvider.PAYSTACK);
   *
   * // Initialize with Flutterwave
   * const nuban = new Nuban('FLWSECK_TEST-...', PaymentProvider.FLUTTERWAVE);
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
  }

  /**
   * Validates a Nigerian NUBAN account number
   * @param accountNumber - The account number to validate (10 digits)
   * @param bankCode - A bank record or an explicit provider code
   * @returns Promise<AccountValidationResponse>
   *
   * @example
   * ```typescript
   * const nuban = new Nuban('your-api-key', 'PAYSTACK');
   *
   * // Validate account using Paystack
   * const result = await nuban.validateAccount('0123456789', '057');
   * // { status: true, message: 'Account found', data: { account_name: 'John Doe', ... } }
   *
   * // Invalid account number
   * const invalid = await nuban.validateAccount('12345', '057');
   * // { status: false, errorCode: 'INVALID_ACCOUNT_NUMBER', message: 'Invalid account number, digits should be exactly 10' }
   * ```
   */
  async validateAccount(
    accountNumber: string,
    bankCode: string | Bank,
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
          : Nuban.getProviderBankCode(bankCode, this.paymentProvider);
      if (code === null) {
        return failure(
          ValidationErrorCode.BANK_NOT_SUPPORTED,
          "Bank is unsupported by this provider"
        );
      }
      if (code === undefined && typeof bankCode !== "string" && directory.hasBankFields(bankCode)) {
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
   * Resolves card BIN (Bank Identification Number) information
   * @param firstSixDigits - First 6 digits of the card number
   * @returns Promise<CardBinResponse> Card BIN information including brand, type, and issuing bank
   *
   * Returns status false if the card BIN resolution fails.
   *
   * @example
   * ```typescript
   * const nuban = new Nuban('your-api-key', PaymentProvider.PAYSTACK);
   *
   * // Resolve card BIN
   * const cardInfo = await nuban.resolveCardBin('123456');
   * // {
   * //   status: true,
   * //   message: 'Card BIN resolved',
   * //   data: {
   * //     bin: '123456',
   * //     brand: 'VISA',
   * //     card_type: 'DEBIT',
   * //     bank: 'Access Bank'
   * //   }
   * // }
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
   * @param banks - Optional array of banks to check against (defaults to all Nigerian banks)
   * @returns Array of banks that could have issued the account number
   *
   * Historical entries and banks without a checksum prefix are skipped. A match
   * indicates checksum compatibility and does not confirm ownership.
   * @example
   * Nuban.getPossibleNubanBanks("0000014579", Nuban.weightedBanks);
   */
  static getPossibleNubanBanks(
    accountNumber: string,
    banks: readonly Bank[] = Nuban.banks
  ): ReadonlyBank[] {
    return directory.getPossibleNubanBanks(accountNumber, banks);
  }

  /**
   * Rank a directory or checksum matches without changing the input.
   * Per-slug overrides take precedence over explicit and bundled weights.
   * Equal scores retain input order. Historical banks always come last.
   */
  static rankBanks(
    banks: readonly Bank[] = Nuban.banks,
    weightsBySlug: Readonly<Record<string, number>> = {}
  ): ReadonlyBank[] {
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
  static searchBanks(query = "", options: BankSearchOptions = {}): ReadonlyBank[] {
    return searchBanks(query, options, Nuban.banks);
  }

  /** Find a bank by slug, directory code or legacy code. */
  static getBank(value: string, property: BankProperty): ReadonlyBank | undefined {
    return directory.getBank(value, property, this.banks, this.weightedBanks);
  }
}
