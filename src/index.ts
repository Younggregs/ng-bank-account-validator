import {
  failure,
  httpError,
  RequestError,
  requestFailure,
  ValidationErrorCode,
} from "./errors";
export { ValidationErrorCode } from "./errors";
import {
  CARD_BIN_URL,
  NUBAN_LENGTH,
  NUBAN_SERIAL_CODE_LENGTH,
  VALIDATION_URL,
} from "./constants";
import { parseCardBin } from "./card-bin";
import { NIGERIAN_BANKS } from "./constants/banks";
import { WEIGHTED_NIGERIAN_BANKS } from "./constants/weighted-bank";
import {
  AccountValidationResponse,
  Bank,
  BankProperty,
  CardBinResponse,
  CardBrand,
  CardType,
  PaymentProvider,
} from "./types";

export interface NubanOptions {
  /** Request timeout in milliseconds. Defaults to 10,000. */
  timeoutMs?: number;
}

export interface RequestOptions extends NubanOptions {
  signal?: AbortSignal;
}

function isOptions(value: unknown): boolean {
  return value !== null && typeof value === "object" &&
    Object.prototype.toString.call(value) === "[object Object]";
}

function isSignal(value: unknown): value is AbortSignal {
  return value !== null && typeof value === "object" &&
    "aborted" in value && typeof value.aborted === "boolean" &&
    "addEventListener" in value && typeof value.addEventListener === "function" &&
    "removeEventListener" in value && typeof value.removeEventListener === "function";
}

function hasBankFields(bank: Bank): boolean {
  return (
    bank !== null && typeof bank === "object" &&
    Number.isSafeInteger(bank.id) &&
    typeof bank.name === "string" && bank.name.trim() !== "" &&
    typeof bank.slug === "string" && bank.slug.trim() !== "" &&
    typeof bank.code === "string" && bank.code.trim() !== ""
  );
}

function isAccountNumber(value: unknown): value is string {
  return typeof value === "string" && value.length === NUBAN_LENGTH && /^\d+$/.test(value);
}

function checkTimeout(timeoutMs: number): number {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError("timeoutMs must be an integer from 1 to 2147483647");
  }
  return timeoutMs;
}

/**
 * Nigerian NUBAN Account Validator
 * @class Nuban
 * @description Validates Nigerian bank account numbers using
 * NUBAN algorithm and bank APIs
 */
class Nuban {
  private readonly timeoutMs: number;
  private readonly apiKey: string;
  private readonly paymentProvider: PaymentProvider;
  static banks: Bank[] = NIGERIAN_BANKS;
  static weightedBanks: Bank[] = WEIGHTED_NIGERIAN_BANKS;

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
  constructor(
    apiKey: string,
    paymentProvider: PaymentProvider,
    options: NubanOptions = {}
  ) {
    if (typeof apiKey !== "string" || !/^[!-~]+$/.test(apiKey)) {
      throw new TypeError("API key must contain only visible ASCII characters");
    }
    if (!paymentProvider) {
      throw new Error("API Key and Payment Provider are required");
    }

    if (!isOptions(options)) throw new TypeError("Expected a client options object");
    const { timeoutMs = 10_000 } = options;
    this.timeoutMs = checkTimeout(timeoutMs);
    this.apiKey = apiKey;
    this.paymentProvider = paymentProvider;
  }

  /**
   * Validates a Nigerian NUBAN account number
   * @param accountNumber - The account number to validate (10 digits)
   * @param bankCode - The bank code (e.g., "000015" for Zenith Bank)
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
    bankCode: string,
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

      if (!this.validateBankCode(bankCode)) {
        return failure(
          ValidationErrorCode.INVALID_BANK_CODE,
          `Invalid bank code for payment provider - ${this.paymentProvider}`
        );
      }

      const queryMethod = {
        [PaymentProvider.PAYSTACK]: this.paystackQuery,
        [PaymentProvider.FLUTTERWAVE]: this.flutterwaveQuery,
      }[this.paymentProvider];

      return await queryMethod.call(this, accountNumber, bankCode, options);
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

      const url = `${CARD_BIN_URL[this.paymentProvider]}${firstSixDigits}`;

      const data = await this.requestJson(url, options);
      return parseCardBin(data, this.paymentProvider, firstSixDigits);
    } catch (error) {
      return requestFailure(error, "Card bin resolution failed");
    }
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
    banks: Bank[] = Nuban.banks
  ): Bank[] {
    if (!isAccountNumber(accountNumber) || !Array.isArray(banks)) {
      return [];
    }

    return banks.filter((bank) =>
      hasBankFields(bank) &&
      !bank.historicalReason &&
      typeof bank.nubanCode === "string" &&
      /^(?:000|9[0-9]{2})[0-9]{3}$/.test(bank.nubanCode) &&
      Nuban.isPossibleNubanBank(accountNumber, bank.nubanCode)
    );
  }

  /**
   * Rank a directory or checksum matches without changing the input.
   * Per-slug overrides take precedence over explicit and bundled weights.
   * Equal scores retain input order. Historical banks always come last.
   */
  static rankBanks(
    banks: readonly Bank[] = Nuban.banks,
    weightsBySlug: Readonly<Record<string, number>> = {}
  ): Bank[] {
    if (!Array.isArray(banks)) return [];

    const defaults = new Map(Nuban.weightedBanks.map(bank => [bank.slug, bank.weight]));
    const score = (bank: Bank): number => {
      const override = weightsBySlug && Object.prototype.hasOwnProperty.call(weightsBySlug, bank.slug)
        ? weightsBySlug[bank.slug]
        : undefined;
      for (const weight of [override, bank.weight, defaults.get(bank.slug)]) {
        if (typeof weight === "number" && Number.isFinite(weight) && weight >= 0) {
          return weight;
        }
      }
      return 0;
    };

    return banks
      .filter(hasBankFields)
      .map(bank => ({ bank, weight: score(bank) }))
      .sort((a, b) =>
        Number(!!a.bank.historicalReason) - Number(!!b.bank.historicalReason) ||
        b.weight - a.weight
      )
      .map(entry => entry.bank);
  }

  /**
   * Get bank from slug, code or oldCode.
   * @param value - The value to find (e.g., '000013')
   * @param property - The bank property (e.g., BankProperty.CODE)
   * @returns Bank
   *
   * @example
   * ```typescript
   * const bank = getBank('000013', BankProperty.CODE);
   * // {
   * //   id: 11;
   * //   slug: 'bank_slug'
   * //   name: 'bank_name',
   * //   code: '000013'
   * // }
   * ```
   */
  static getBank(value: string, property: BankProperty): Bank | undefined {
    if (typeof value !== "string" || !value.trim()) return undefined;
    switch (property) {
      case BankProperty.SLUG:
        return this.banks.find(bank => bank.slug === value);
      case BankProperty.CODE:
        return this.banks.find(bank => bank.code === value);
      case BankProperty.OLD_CODE:
        return this.weightedBanks.find(bank => bank.oldCode === value);
      default:
        return undefined;
    }
  }

  private async requestJson(
    url: string,
    options: RequestOptions,
    body?: Record<string, string>
  ): Promise<unknown> {
    if (!isOptions(options)) {
      throw new RequestError(ValidationErrorCode.INVALID_REQUEST_OPTIONS, "Expected a request options object");
    }
    const { timeoutMs = this.timeoutMs, signal } = options;
    if (signal !== undefined && !isSignal(signal)) {
      throw new RequestError(ValidationErrorCode.INVALID_REQUEST_OPTIONS, "Expected an AbortSignal");
    }
    try {
      checkTimeout(timeoutMs);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new RequestError(ValidationErrorCode.INVALID_TIMEOUT, error.message);
      }
      throw error;
    }
    const cancelled = () =>
      new RequestError(ValidationErrorCode.REQUEST_CANCELLED, "Request cancelled");
    if (signal?.aborted) throw cancelled();

    const controller = new AbortController();
    const cancel = () => controller.abort(cancelled());
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => {
      controller.abort(new RequestError(
        ValidationErrorCode.REQUEST_TIMEOUT,
        `Request timed out after ${timeoutMs} ms`
      ));
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw httpError(response.status);
      }
      // Keep cancellation active until the response body has been read.
      return await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      if (error instanceof RequestError) throw error;
      // Native fetch can create JSON errors in a different JavaScript realm.
      if (error && typeof error === "object" && "name" in error && error.name === "SyntaxError") {
        throw new RequestError(ValidationErrorCode.INVALID_RESPONSE, "Invalid JSON response");
      }
      throw new RequestError(ValidationErrorCode.NETWORK_ERROR, "Network request failed");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }

  /**
   * Makes an API request to Paystack to validate account details
   * @param accountNumber - The account number to validate
   * @param bankCode - The bank code to validate against
   * @returns Promise<AccountValidationResponse>
   * @throws Will throw an error if the API request fails
   * @private
   */
  private async paystackQuery(
    accountNumber: string,
    bankCode: string,
    options: RequestOptions
  ) {
    const url = `${
      VALIDATION_URL[this.paymentProvider]
    }?account_number=${accountNumber}&bank_code=${bankCode}`;

    const data = await this.requestJson(url, options);
    return this.validateApiResponse(data, accountNumber);
  }

  /**
   * Makes an API request to Flutterwave to validate account details
   * @param accountNumber - The account number to validate
   * @param bankCode - The bank code to validate against
   * @throws Will throw an error if the API request fails
   * @private
   */
  private async flutterwaveQuery(
    accountNumber: string,
    bankCode: string,
    options: RequestOptions
  ) {
    const url = VALIDATION_URL[this.paymentProvider];

    const data = await this.requestJson(url, options, {
      account_number: accountNumber,
      account_bank: bankCode,
    });
    return this.validateApiResponse(data, accountNumber);
  }

  /**
   * Validates bank code format based on payment provider
   * @param bankCode - The bank code to validate
   * @returns boolean indicating if the bank code format is valid
   * @private
   *
   */
  private validateBankCode(bankCode: string): boolean {
    if (typeof bankCode !== "string" || !/^\d+$/.test(bankCode)) {
      return false;
    }

    switch (this.paymentProvider) {
      case PaymentProvider.PAYSTACK:
        return true;
      case PaymentProvider.FLUTTERWAVE:
        return bankCode.length === 3 || bankCode.length === 6;
      default:
        return false;
    }
  }

  /**
   * Validates and type checks the API response
   * @param response - Raw API response
   * @returns AccountValidationResponse
   * @throws Will throw an error if the response format is invalid
   * @private
   */
  private validateApiResponse(
    response: unknown,
    accountNumber: string
  ): AccountValidationResponse {
    const paystack = this.paymentProvider === PaymentProvider.PAYSTACK;
    const provider = paystack ? "Paystack" : "Flutterwave";
    const invalid = new RequestError(ValidationErrorCode.INVALID_RESPONSE, `Invalid ${provider} response format`);

    if (
      !response || typeof response !== "object" ||
      !("message" in response) || typeof response.message !== "string" ||
      !response.message.trim() || !("status" in response)
    ) {
      throw invalid;
    }

    const { status, message } = response;
    if (status === (paystack ? false : "error")) {
      return failure(ValidationErrorCode.PROVIDER_ERROR, message);
    }
    if (status !== (paystack ? true : "success") || !("data" in response)) {
      throw invalid;
    }

    const { data } = response;
    if (
      !data || typeof data !== "object" ||
      !("account_number" in data) || data.account_number !== accountNumber ||
      !("account_name" in data) || typeof data.account_name !== "string" ||
      !data.account_name.trim() ||
      ("bank_code" in data && typeof data.bank_code !== "string")
    ) {
      throw invalid;
    }

    return {
      status: true,
      message,
      data: { ...data, account_number: accountNumber, account_name: data.account_name },
    };
  }

  /**
   * Generates a seed array for NUBAN validation based on CBN's algorithm
   * @param length - Length of the seed array to generate
   * @returns Array of repeating checksum weights (3, 7, 3)
   * @private
   *
   * @example
   * [3, 7, 3, 3, 7, 3, 3, 7, 3]
   */
  private static generateSeed(length: number): number[] {
    const weights = [3, 7, 3];

    return Array.from(
      { length },
      (_, i) => weights[i % weights.length]
    );
  }

  /**
   * Validates the NUBAN serial code format
   * @param nubanSerialCode - 9-digit NUBAN serial code
   * @throws {Error} If serial code is invalid or exceeds maximum length
   * @returns true if the serial code is valid
   * @private
   */
  private static validateNubanSerialCode(nubanSerialCode: string): boolean {
    if (!nubanSerialCode || nubanSerialCode.length > NUBAN_SERIAL_CODE_LENGTH) {
      throw new Error(
        `Nuban serial code should not be more than ${NUBAN_SERIAL_CODE_LENGTH} digits`
      );
    }
    return true;
  }

  /**
   * Generates the check digit for a NUBAN account number using CBN's algorithm
   * @see {@link https://www.cbn.gov.ng/out/2020/psmd/revised%20standards%20on%20nigeria%20uniform%20bank%20account%20number%20(nuban)%20for%20banks%20and%20other%20financial%20institutions%20.pdf CBN NUBAN Standard}
   * @param nubanSerialCode - First 9 digits of the account number
   * @param bankCode - 6-digit bank code
   * @returns The check digit (last digit) of the NUBAN
   * @private
   *
   * @example
   * ```typescript
   * const checkDigit = Nuban.generateCheckDigit('123456789', '000014');
   * // Returns a number between 0-9
   * ```
   */
  private static generateCheckDigit(
    nubanSerialCode: string,
    bankCode: string
  ): number {
    this.validateNubanSerialCode(nubanSerialCode);

    const paddedCode = nubanSerialCode.padStart(NUBAN_SERIAL_CODE_LENGTH, "0");
    const crypto = bankCode + paddedCode;
    const seed = this.generateSeed(crypto.length);

    // Step 1: Calculate
    // A*3+B*7+C*3+D*3+E*7+F*3+G*3+H*7+I*3+J*3+K*7+L*3+M*3+N*7+O*3.
    const cryptoSum = crypto
      .split("")
      .reduce((sum, digit, index) => sum + seed[index] * Number(digit), 0);

    // Step 2: Calculate Modulo 10 of your result i.e. the remainder after dividing by 10
    const modulo = cryptoSum % 10;

    // Step 3: Subtract the remainder from 10.
    // Step 4: Use 0 if the resulting check digit is 10.
    return (10 - modulo) % 10;
  }

  /**
   * Checks if a bank could have issued a specific NUBAN account number
   * @param accountNumber - Complete 10-digit NUBAN account number
   * @param bankCode - 6-digit bank code to validate against
   * @returns boolean indicating if the bank could have issued the account number
   * @private
   *
   * @example
   * ```typescript
   * const isValid = Nuban.isPossibleNubanBank('0123456789', '000014');
   * // Returns true if the check digit matches the bank's algorithm
   * ```
   */
  private static isPossibleNubanBank(
    accountNumber: string,
    bankCode: string
  ): boolean {
    const nubanSerialCode = accountNumber.substring(0, 9);
    const checkDigit = this.generateCheckDigit(nubanSerialCode, bankCode);

    return checkDigit === Number(accountNumber[9]);
  }
}

export {
  Nuban,
  PaymentProvider,
  Bank,
  BankProperty,
  AccountValidationResponse,
  CardType,
  CardBrand,
  CardBinResponse,
};
