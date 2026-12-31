# ng-bank-account-validator

A TypeScript/Javascript package for validating Nigerian NUBAN (Nigerian Uniform Bank Account Number) bank accounts using Paystack or Flutterwave APIs.

A key advantage here is that you can swap payment providers and get the same response.

[![npm version](https://badge.fury.io/js/ng-bank-account-validator.svg)](https://www.npmjs.com/package/ng-bank-account-validator)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Features

- Validate Nigerian bank account numbers (NUBAN)
- Resolve card BIN (Bank Identification Number) information
- Look up current and historical bank directory records
- Support for multiple payment providers (Paystack, Flutterwave)
- TypeScript support with full type definitions
- Implements CBN's NUBAN algorithm
- Rank banks using the bundled shortlist or your own preferences

Pass a `Bank` to `validateAccount` to select the configured provider's code
automatically. You can also pass an explicit code from the provider's directory.

## Installation

Requires Node.js 22 or newer. CI checks Node.js 22, 24 and 26.
For production, use a maintained [Node.js LTS release](https://github.com/nodejs/Release#release-schedule).

```bash
npm install ng-bank-account-validator
```

### Module formats

Use named imports in ES modules and TypeScript.

```typescript
import { Nuban, PaymentProvider } from "ng-bank-account-validator";
```

Use `require` in CommonJS.

```javascript
const { Nuban, PaymentProvider } = require("ng-bank-account-validator");
```

Both entry points share one implementation and bank directory. Import from
the package root for the public API.

## Usage

### Initialize the Validator

```typescript
import { Nuban, PaymentProvider } from "ng-bank-account-validator";

// Initialize with Paystack
const nuban = new Nuban("sk_test_your_paystack_key", PaymentProvider.PAYSTACK);

// Or initialize with Flutterwave
const nuban = new Nuban("FLWSECK_TEST_your_flutterwave_key", PaymentProvider.FLUTTERWAVE);
```

### Runtime input validation

Pass credentials as nonempty strings. API keys must contain only visible
ASCII characters. Invalid keys and malformed client options throw during
construction. Pass account numbers and BINs as digit strings. Explicit bank
codes accept ASCII letters and digits, including leading zeros. The package
rejects whitespace and numeric inputs.

Malformed request options or signals return `INVALID_REQUEST_OPTIONS` before
any network call. Invalid bank lookups return `undefined`. Offline matching
returns an empty array for an invalid account or bank list and skips custom
entries missing a safe integer ID, nonblank name, slug, code or valid prefix.

### Timeouts and cancellation

Both account and BIN requests default to 10 seconds, including reading the
response body. Set `timeoutMs` on the client or override it for one call.
Use a positive integer up to 2,147,483,647 milliseconds. An invalid client
default throws a `RangeError`. An invalid override, timeout or cancellation
returns `status: false` with a descriptive message.

```typescript
const client = new Nuban(process.env.PAYSTACK_SECRET_KEY!, PaymentProvider.PAYSTACK, {
  timeoutMs: 5000,
});

const controller = new AbortController();
const pending = client.validateAccount("0123456789", "057", {
  signal: controller.signal,
  timeoutMs: 3000,
});

// Call this when the user cancels the lookup.
controller.abort();
const cancelled = await pending;

const card = await client.resolveCardBin("123456", { timeoutMs: 2000 });
```

### Select a provider bank code

```typescript
import { BankProperty, Nuban, PaymentProvider } from "ng-bank-account-validator";

const bank = Nuban.getBank("kuda_microfinance_bank", BankProperty.SLUG);
if (bank) {
  Nuban.getProviderBankCode(bank, PaymentProvider.PAYSTACK); // "50211"
  Nuban.getProviderBankCode(bank, PaymentProvider.FLUTTERWAVE); // "090267"
  const result = await nuban.validateAccount("0123456789", bank);
}

const choices = Nuban.getProviderBanks(PaymentProvider.PAYSTACK);
```

`getProviderBanks` filters the bundled directory or a supplied list to
non-historical entries with a mapped code. This is a snapshot, so check
[Paystack](https://paystack.com/docs/api/miscellaneous/#bank) or
[Flutterwave](https://developer.flutterwave.com/api/banks/get-all-banks)
for current availability. See [mapping rules](BANKS.md#provider-codes).

For custom banks, set `providerCodes` using the provider enum keys.
An absent mapping returns `undefined`. Explicit `null` means confirmed
unsupported. Neither case sends a request. The validator never falls back
to `code`, `oldCode` or `nubanCode`. A string argument is always sent
as the provider code, preserving case and leading zeros.

### Validate Account Number

```typescript
const result = await nuban.validateAccount("0123456789", "057");
// Returns:
// {
//   status: true,
//   message: 'Account found',
//   data: {
//     account_number: '0123456789',
//     account_name: 'John Doe',
//     bank_code: '057'
//   }
// }
```

### Resolve Card BIN

Pass the first six digits as a string. Both providers return a boolean
`status`. On success, unsupported brands and unrecognized funding types
use `CardBrand.UNKNOWN` and `CardType.UNKNOWN`. Flutterwave can include
a product label in the issuer name. The parser removes recognized trailing
labels such as `DEBITCLASSIC` and preserves unfamiliar text.

```typescript
const cardInfo = await nuban.resolveCardBin("123456");
// Returns:
// {
//   status: true,
//   message: 'Card BIN resolved',
//   data: {
//     bin: '123456',
//     brand: 'VISA',
//     card_type: 'DEBIT',
//     bank: 'Access Bank'
//   }
// }
```

### Offline checksum validation

No API key or network request is needed. Pass digit strings to preserve leading
zeros. Use the institution's six-digit CBN checksum prefix (`bank.nubanCode`).
Directory identifiers (`bank.code`) can look identical in format but produce
different check digits.

```typescript
import { generateCheckDigit, validateChecksum } from "ng-bank-account-validator";

const serial = "000001457";
const prefix = "000011";
const digit = generateCheckDigit(serial, prefix); // 9
validateChecksum(serial + digit, prefix); // true
validateChecksum("0000014570", prefix); // false
```

The same functions are available as `Nuban.generateCheckDigit` and
`Nuban.validateChecksum`. Generation requires exactly nine serial digits
and returns a number from 0 to 9. Malformed arguments throw a `TypeError`.
Validation requires ten account digits and returns `false` for malformed
arguments or a mismatched check digit. Neither function checks whether the
institution code is assigned or the account exists.

### Get Possible Banks for NUBAN

Offline lookup skips historical records and entries without a checksum prefix.
Both bank lists retain historical identifiers for lookup. Filter out entries
with `historicalReason` when building a picker. An unflagged record does not
guarantee a current licence or provider support. Check the provider's live
directory before offering a destination. See the [directory audit](BANKS.md)
for coverage and sources. A checksum match cannot confirm account existence
or ownership.

For custom banks, add `nubanCode` alongside the directory identifier `code`.
Under the [CBN standard](<https://www.cbn.gov.ng/out/2020/psmd/revised%20standards%20on%20nigeria%20uniform%20bank%20account%20number%20(nuban)%20for%20banks%20and%20other%20financial%20institutions%20.pdf>),
prefix a three-digit DMB institution code with `000` (011 becomes 000011)
or a five-digit OFI institution code with `9` (50547 becomes 950547).

```typescript
// Get all possible banks for an account number
const possibleBanks = Nuban.getPossibleNubanBanks("0123456789");

// Limit candidates to the bundled shortlist
const popularBanks = Nuban.getPossibleNubanBanks("0123456789", Nuban.weightedBanks);

// Create and use your own custom banks.
const customMatches = Nuban.getPossibleNubanBanks("0123456789", CustomArrayOfBanks);
```

### Rank banks

Use `Nuban.rankBanks()` for a directory picker, or pass checksum matches
to rank only those candidates. The example uses fictional selection counts.

```typescript
const matches = Nuban.getPossibleNubanBanks("0000014579");
const ranked = Nuban.rankBanks(matches, {
  united_bank_for_africa: 42,
  first_bank_of_nigeria: 17,
  access_bank: 0,
});
const topTwo = ranked.slice(0, 2);
```

Higher scores come first. Each bank uses the first finite, nonnegative
score from the slug override, its own `weight`, the bundled shortlist
weight, then zero. Zero is an explicit override. The shortlist gives all
members equal priority (1). Historical records sort last regardless of score.
Ties preserve input order. The returned array shares the original bank
objects. Ranking leaves the input unchanged and never changes checksum
eligibility. Scores express display preferences and cannot confirm ownership.

### Search and filter banks

```typescript
import { Nuban, PaymentProvider, type BankSearchOptions } from "ng-bank-account-validator";

const options: BankSearchOptions = {
  provider: PaymentProvider.PAYSTACK,
  limit: 10,
};
const matches = Nuban.searchBanks("GT Bank", options);
const withPrefixes = Nuban.searchBanks("", { hasNubanCode: true });
const shortlist = Nuban.searchBanks("first", { banks: Nuban.weightedBanks });
```

Search runs offline. Names, slugs and aliases ignore case, punctuation and
spacing. Exact matches come before partial matches, preserving input order
within each group. Codes match in full, ignoring case and retaining leading
zeros. Search checks directory codes, legacy codes when present and mapped
provider codes. With `provider`, only banks mapped to that provider are
eligible and code searches use only that provider's code.

Omit the query or use an empty string to filter only. Historical records
are hidden unless `includeHistorical` is true. Use `hasNubanCode: false` to
find entries missing a valid checksum prefix. Pass a custom or ranked
array as `banks` and a positive integer as `limit` to cap results.

### Get Bank

```typescript
// Get bank by slug, code or old code.
//
// Note: Using BankProperty.OLD_CODE searches only weightedBanks
// because that is the list of banks with oldCodes.
const bank = Nuban.getBank("000013", BankProperty.CODE);

// Returns:
// {
//   id: 11;
//   slug: 'bank_slug'
//   name: 'bank_name',
//   code: '000013'
// }
```

## API Reference

### `class Nuban`

#### Constructor

```typescript
interface NubanOptions {
  timeoutMs?: number;
}

interface RequestOptions extends NubanOptions {
  signal?: AbortSignal;
}

constructor(apiKey: string, paymentProvider: PaymentProvider, options?: NubanOptions)
```

#### Methods

- `validateAccount(accountNumber: string, bankCode: string | Bank, options?: RequestOptions): Promise<AccountValidationResponse>`
- `resolveCardBin(firstSixDigits: string, options?: RequestOptions): Promise<CardBinResponse>`
- `static generateCheckDigit(serial: string, nubanCode: string): number`
- `static validateChecksum(accountNumber: string, nubanCode: string): boolean`
- `static getPossibleNubanBanks(accountNumber: string, banks?: readonly Bank[]): ReadonlyBank[]`
- `static searchBanks(query?: string, options?: BankSearchOptions): ReadonlyBank[]`
- `static rankBanks(banks?: readonly Bank[], weightsBySlug?: Readonly<Record<string, number>>): ReadonlyBank[]`
- `static getProviderBankCode(bank: Bank, provider: PaymentProvider): string | null | undefined`
- `static getProviderBanks(provider: PaymentProvider, banks?: readonly Bank[]): ReadonlyBank[]`
- `static getBank(value: string, property: BankProperty): ReadonlyBank | undefined`

#### Static Properties

- `banks: readonly ReadonlyBank[]` - Bundled bank directory including historical entries
- `weightedBanks: readonly ReadonlyBank[]` - Bundled shortlist with legacy identifiers

### Working with read-only bank records

The bundled arrays, records, aliases and provider mappings are frozen.
Replacing a directory or changing a shared record can now throw a
`TypeError` in strict mode. TypeScript exposes these records as
`ReadonlyBank`. Search, ranking and filtering return new arrays that
you can reorder. Their entries still reference the original records.

```typescript
// Copy the array before sorting.
const alphabetical = [...Nuban.banks].sort((a, b) => a.name.localeCompare(b.name));

// Copy any nested values you plan to change.
const source = Nuban.weightedBanks[0];
const custom = {
  ...source,
  aliases: [...(source.aliases ?? [])],
  providerCodes: { ...source.providerCodes },
};
custom.aliases.push("My preferred bank");
const matches = Nuban.searchBanks("preferred", { banks: [custom] });
```

The package does not freeze caller-supplied arrays or records. Keep your
own references when editing custom data.

## Types

### `PaymentProvider`

```typescript
enum PaymentProvider {
  PAYSTACK = "PAYSTACK",
  FLUTTERWAVE = "FLUTTERWAVE",
}
```

### `Bank`

```typescript
interface Bank {
  id: number;
  slug: string;
  name: string;
  aliases?: readonly string[];
  code: string; // Directory identifier
  // Missing means unverified. Only explicit null means unsupported.
  providerCodes?: Partial<Record<PaymentProvider, string | null>>;
  historicalReason?: "merged" | "revoked";
  nubanCode?: string; // Six-digit CBN checksum prefix
  oldCode?: string; // Old 3 Digit Codes.
  weight?: number;
}
```

### `BankProperty`

```typescript
export enum BankProperty {
  SLUG = "SLUG",
  CODE = "CODE",
  OLD_CODE = "OLD_CODE",
}
```

### Response types

Both methods use `status` to distinguish successful and failed results.
TypeScript narrows the result after a status check.

```typescript
const result = await nuban.validateAccount("0123456789", "057");
if (result.status) {
  console.log(result.data.account_name);
} else {
  console.warn(result.errorCode, result.message);
}
```

The exported response types share this internal helper.

```typescript
type LookupResponse<T> =
  | { status: true; message: string; data: T; errorCode?: never }
  | { status: false; message: string; errorCode: ValidationErrorCode; data?: never };

type AccountValidationResponse = LookupResponse<{
  account_number: string;
  account_name: string;
  bank_code?: string;
}>;
```

### `CardType`

```typescript
enum CardType {
  DEBIT = "DEBIT",
  CREDIT = "CREDIT",
  UNKNOWN = "UNKNOWN",
}
```

### `CardBrand`

```typescript
enum CardBrand {
  MASTERCARD = "MASTERCARD",
  VERVE = "VERVE",
  VISA = "VISA",
  UNKNOWN = "UNKNOWN",
}
```

### `CardBinResponse`

```typescript
type CardBinResponse = LookupResponse<{
  bin: string;
  country_code: string;
  country_name: string;
  card_type: CardType;
  brand: CardBrand;
  bank: string;
  linked_bank_id?: number;
}>;
```

**TypeScript migration:** The response interfaces are now union types.
Replace interface inheritance with an intersection such as
`type Tracked = AccountValidationResponse & { requestId: string }`.
Mocks must supply data on success and an error code on failure.
Runtime response fields are unchanged.

## Error Handling

Both lookup methods resolve failures with `status: false`, a message and
an `errorCode`. Successful results omit the code. Use the exported enum
for program logic because message wording can change. Constructor errors
still throw synchronously.

```typescript
import { ValidationErrorCode } from "ng-bank-account-validator";

const result = await nuban.validateAccount("0123456789", "057");
if (!result.status && result.errorCode === ValidationErrorCode.RATE_LIMITED) {
  console.warn("Too many requests. Please try again later.");
}
```

| Code                                                                 | Meaning                                                                  |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `INVALID_ACCOUNT_NUMBER`, `INVALID_BANK_CODE`, `INVALID_CARD_BIN`    | Input failed local validation                                            |
| `BANK_CODE_UNAVAILABLE`                                              | Missing or malformed mapping. Pass the current provider code explicitly. |
| `BANK_NOT_SUPPORTED`                                                 | Bank explicitly marked unsupported for this provider                     |
| `INVALID_REQUEST_OPTIONS`, `INVALID_TIMEOUT`, `UNSUPPORTED_PROVIDER` | Invalid request settings                                                 |
| `REQUEST_CANCELLED`                                                  | Caller aborted the request                                               |
| `REQUEST_TIMEOUT`                                                    | Local deadline elapsed or HTTP 408 or 504                                |
| `NETWORK_ERROR`                                                      | Connection or body transfer failed                                       |
| `AUTHENTICATION_FAILED`, `PERMISSION_DENIED`                         | HTTP 401 or 403 respectively                                             |
| `RATE_LIMITED`                                                       | HTTP 429                                                                 |
| `PROVIDER_UNAVAILABLE`                                               | Other HTTP 5xx errors                                                    |
| `PROVIDER_ERROR`                                                     | Provider reported failure or returned another unsuccessful HTTP status   |
| `INVALID_RESPONSE`                                                   | Invalid JSON, missing fields or mismatched identifiers                   |
| `UNKNOWN_ERROR`                                                      | Unexpected internal failure                                              |

A provider rejection alone cannot establish that an account does not exist.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - see the [LICENSE](LICENSE) file for details.

## Author

[Retzam Danladi](https://github.com/Younggregs)

## Support

- For bugs and feature requests, please [create an issue](https://github.com/Younggregs/ng-bank-account-validator/issues)
- For contributions, please read our [contributing guide](CONTRIBUTING.md)
