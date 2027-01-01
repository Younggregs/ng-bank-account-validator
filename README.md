# ng-bank-account-validator

Use TypeScript or JavaScript to check a Nigeria Uniform Bank Account Number (NUBAN)
offline or resolve account details and card BINs through Paystack or Flutterwave.
Both providers use the same response format.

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

### API key security

**Run provider lookups on your server.** Keep secret keys out of browser
bundles, mobile apps and public environment variables. Static methods such
as `Nuban.validateChecksum` and `Nuban.searchBanks` run offline without a key.

Inject the chosen provider's secret key through your server environment
or secrets manager. This Node.js example reads only the selected key.
The variable names are application conventions. The package does not
read environment variables automatically.

```javascript
const { Nuban, PaymentProvider } = require("ng-bank-account-validator");

function createClient(provider) {
  const keyName = {
    [PaymentProvider.PAYSTACK]: "PAYSTACK_SECRET_KEY",
    [PaymentProvider.FLUTTERWAVE]: "FLUTTERWAVE_SECRET_KEY",
  }[provider];
  if (!keyName) throw new Error("Unsupported provider");
  const key = process.env[keyName];
  if (!key) throw new Error(`Missing ${keyName}`);
  return new Nuban(key, provider);
}

const client = createClient(PaymentProvider.PAYSTACK);
```

Use test credentials during development. Keep local environment files out
of version control. If a key leaks, revoke it with the provider, replace it
in your server configuration and redeploy. Review provider activity for
unexpected requests. See [Paystack authentication](https://paystack.com/docs/api/authentication/)
and [Flutterwave best practices](https://developer.flutterwave.com/v3.0/docs/best-practices).

### Protect lookup data

- Authenticate callers, check their permissions and rate-limit your lookup
  endpoint. Return only the fields the caller needs.
- Never log or serialize a client instance. It holds the secret key.
  The key is excluded from JSON serialization. Redact the `Authorization`
  header in logs and traces. Provider requests reject HTTP redirects.
- Paystack account queries include the account number in the URL.
  Flutterwave sends it in the request body. Avoid recording full URLs,
  bodies or results, which can include account names. For failed lookups,
  log the provider and `errorCode` instead.
- Collect only the first six digits for `resolveCardBin`. Never send a full
  card number, CVV or PIN to a BIN lookup endpoint.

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
import { Nuban, PaymentProvider } from "ng-bank-account-validator";

export async function lookup(apiKey: string, accountNumber: string, signal: AbortSignal) {
  const client = new Nuban(apiKey, PaymentProvider.PAYSTACK, { timeoutMs: 5000 });
  // The caller can cancel the request with its AbortController.
  return client.validateAccount(accountNumber, "057", { signal, timeoutMs: 3000 });
}
```

### Select a provider bank code

```typescript
import { BankProperty, Nuban, PaymentProvider } from "ng-bank-account-validator";

const bank = Nuban.getBank("kuda_microfinance_bank", BankProperty.SLUG);
if (bank) {
  Nuban.getProviderBankCode(bank, PaymentProvider.PAYSTACK); // "50211"
  Nuban.getProviderBankCode(bank, PaymentProvider.FLUTTERWAVE); // "090267"
}

const choices = Nuban.getProviderBanks(PaymentProvider.PAYSTACK);
```

`getProviderBanks` filters the bundled directory or a supplied list to
non-historical entries with a mapped code. This is a snapshot, so check
[Paystack](https://paystack.com/docs/api/miscellaneous/#bank) or
[Flutterwave](https://developer.flutterwave.com/api/banks/get-all-banks)
for current availability. See [mapping rules](https://github.com/Younggregs/ng-bank-account-validator/blob/main/BANKS.md#provider-codes).

For custom banks, set `providerCodes` using the provider enum keys.
An absent mapping returns `undefined`. Explicit `null` means confirmed
unsupported. Neither case sends a request. The validator never falls back
to `code`, `oldCode` or `nubanCode`. A string argument is always sent
as the provider code, preserving case and leading zeros.

### Validate Account Number

```typescript
import { BankProperty, Nuban } from "ng-bank-account-validator";

export async function resolveKuda(client: Nuban, accountNumber: string) {
  const bank = Nuban.getBank("kuda_microfinance_bank", BankProperty.SLUG);
  if (!bank) throw new Error("Missing directory entry");
  const result = await client.validateAccount(accountNumber, bank);
  if (result.status) return result.data.account_name;
  throw new Error(result.message);
}
```

### Resolve Card BIN

Pass the first six digits as a string. Both providers return a boolean
`status`. On success, unsupported brands and unrecognized funding types
use `CardBrand.UNKNOWN` and `CardType.UNKNOWN`. Flutterwave can include
a product label in the issuer name. The parser removes recognized trailing
labels such as `DEBITCLASSIC` and preserves unfamiliar text.

```typescript
import type { Nuban } from "ng-bank-account-validator";

export async function resolveIssuer(client: Nuban, bin: string) {
  const result = await client.resolveCardBin(bin, { timeoutMs: 2000 });
  if (result.status) return result.data.bank;
  throw new Error(result.message);
}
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
directory before offering a destination. See the [directory audit](https://github.com/Younggregs/ng-bank-account-validator/blob/main/BANKS.md)
for coverage and sources. A checksum match cannot confirm account existence
or ownership.

For custom banks, add `nubanCode` alongside the directory identifier `code`.
Under the [CBN standard](<https://www.cbn.gov.ng/out/2020/psmd/revised%20standards%20on%20nigeria%20uniform%20bank%20account%20number%20(nuban)%20for%20banks%20and%20other%20financial%20institutions%20.pdf>),
prefix a three-digit DMB institution code with `000` (011 becomes 000011)
or a five-digit OFI institution code with `9` (50547 becomes 950547).

```typescript
import { Nuban } from "ng-bank-account-validator";

// Get all possible banks for an account number
const possibleBanks = Nuban.getPossibleNubanBanks("0000014579");

// Limit candidates to the bundled shortlist
const popularBanks = Nuban.getPossibleNubanBanks("0000014579", Nuban.weightedBanks);

const customBanks = [
  { id: 1, name: "First Bank", slug: "first_bank", code: "000016", nubanCode: "000011" },
];
const customMatches = Nuban.getPossibleNubanBanks("0000014579", customBanks);
```

### Rank banks

Use `Nuban.rankBanks()` for a directory picker, or pass checksum matches
to rank only those candidates. The example uses fictional selection counts.

```typescript
import { Nuban } from "ng-bank-account-validator";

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
import { BankProperty, Nuban } from "ng-bank-account-validator";

const bank = Nuban.getBank("000013", BankProperty.CODE);
console.log(bank?.name); // GUARANTY TRUST BANK
```

`CODE` and `SLUG` search `Nuban.banks`. `OLD_CODE` searches only
`Nuban.weightedBanks`. A missing record returns `undefined`.

### Retrieve provider bank lists

Call `client.getBanks()` on your server. The default `hybrid` mode keeps the
provider's display name and routing code. Only a verified identity receives
a nested `bank` with SDK metadata. A listing alone cannot guarantee account
resolution or transfer support.

```typescript
import { BankMappingStatus, BankRetrievalMode, type Nuban } from "ng-bank-account-validator";

export async function verifiedChoices(client: Nuban) {
  const result = await client.getBanks({ mode: "hybrid" });
  if (!result.status) throw new Error(result.errorCode);
  if (result.mode !== BankRetrievalMode.HYBRID) throw new Error("Expected hybrid mode");
  return result.data.flatMap((row) =>
    row.mappingStatus === BankMappingStatus.VERIFIED
      ? [{ name: row.name, code: row.providerCode, slug: row.bank.slug }]
      : []
  );
}
```

Use `live` for fresh normalized provider listings without enrichment and
`offline` for the full bundled directory including historical entries.
Use `Nuban.banks` directly when you have no credentials. Online modes accept
`signal` and `timeoutMs` per HTTP request. A failed page discards the entire refresh.

Hybrid responses preserve unmatched listings as `UNMAPPED`. Shared codes
or IDs can produce `AMBIGUOUS` listings. Changed codes, unrecognized renames
and historical matches can produce `CONFLICT`. Review these before routing.
Check `metadata.mappingCounts` and `metadata.warnings` for details.

### Search and select provider banks

Pass the returned rows through search, ranking and checksum matching. These
helpers preserve each original row, including its provider and mapping status.

```typescript
import { Nuban } from "ng-bank-account-validator";

export async function choices(client: Nuban, query: string, account: string) {
  const result = await client.getBanks();
  if (!result.status) throw new Error(result.errorCode);
  const manual = Nuban.rankBanks(Nuban.searchBanks(query, { banks: result.data }));
  return { manual, possible: Nuban.getPossibleNubanBanks(account, manual) };
}
```

Provider filters select the listing's source. Live rows and unmapped banks
remain searchable by name and exact provider code. Only verified hybrid rows
gain canonical names, aliases, slug weights and checksum prefixes. Rows
without metadata score zero and keep their relative order.

Pass a selected row to `client.validateAccount(account, row)`. Live and
`UNMAPPED` rows work only with their source provider. Live mode skips conflict
checks. Verified rows can use another provider's explicit mapping.
`CONFLICT` and `AMBIGUOUS` rows fail locally with `BANK_CODE_UNAVAILABLE`.
Passing a string sends that code unchanged.

Keep the provider list on the server. If a browser submits a selection,
look up the matching row in your server-side snapshot and reject missing
or duplicate matches. Do not trust client-supplied mapping statuses or
nested bank records. If your application requires current availability,
check `metadata.source` and `metadata.isStale` before accepting a selection.

### Hybrid cache and fallback

Reuse a client to share its in-memory hybrid snapshot. Live mode always
fetches from the provider and never reads or replaces the hybrid cache.
Offline mode uses the full bundled directory. No background polling runs.

```typescript
import { Nuban, PaymentProvider } from "ng-bank-account-validator";

export async function refresh(apiKey: string) {
  const client = new Nuban(apiKey, PaymentProvider.PAYSTACK, {
    bankCache: { ttlMs: 86_400_000, maxAgeMs: 604_800_000 },
  });
  const result = await client.getBanks({ forceRefresh: true });
  if (!result.status) throw new Error(result.errorCode);
  if (result.metadata.isStale) console.warn(result.metadata.warnings);
  return result;
}
```

- By default a snapshot stays fresh for 24 hours. Its maximum age is seven
  days from the successful fetch. Both options take nonnegative safe integers
  in milliseconds with `ttlMs <= maxAgeMs`. Set `bankCache: false` to disable
  snapshot storage.
- Use `forceRefresh: true` to bypass a fresh snapshot. Concurrent hybrid
  fetches with the same timeout share a request. Each caller can cancel
  independently. The final cancellation aborts the underlying request.
- Call `client.clearBankCache()` to drop the snapshot. Earlier requests can
  finish for existing callers but cannot repopulate the cache.
- On timeout, network failure, rate limiting, server errors or invalid responses,
  hybrid mode returns the last acceptable snapshot or the bundled provider
  mappings. Inspect `metadata.source`, `isStale`, `syncedAt` and
  `warnings[].errorCode` before using a fallback. Bundled data has no sync time.
  Authentication, permission and cancellation failures remain failures.
- When a refresh loses at least half the previous entries within the maximum
  age, the client returns the previous list with an `INCOMPLETE_SNAPSHOT`
  warning. The next hybrid lookup retries. A second matching set of records
  confirms the reduction even if the order changes.

## API Reference

### `class Nuban`

#### Constructor

`new Nuban(apiKey: string, paymentProvider: PaymentProvider, options?: NubanOptions)`

`NubanOptions` accepts optional `timeoutMs` and `bankCache` settings. Per-call `RequestOptions`
also accepts an optional `signal` of type `AbortSignal`.

#### Methods

- `clearBankCache(): void`

- `getBanks(options?: GetBanksOptions): Promise<BankListResponse>`
- `validateAccount(accountNumber: string, bankCode: string | Bank | ProviderBank | EnrichedBank, options?: RequestOptions): Promise<AccountValidationResponse>`
- `resolveCardBin(firstSixDigits: string, options?: RequestOptions): Promise<CardBinResponse>`
- `static generateCheckDigit(serial: string, nubanCode: string): number`
- `static validateChecksum(accountNumber: string, nubanCode: string): boolean`
- Search, ranking and checksum methods also accept provider and enriched lists and return rows of the supplied type. The bundled signatures follow.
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
import { Nuban } from "ng-bank-account-validator";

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

### Directory types

Import `Bank` for custom records and `ReadonlyBank` for lookup results.
Each bank requires a numeric `id` and strings for `name`, `slug` and `code`.
Optional fields include `aliases`, `providerCodes`, `historicalReason`,
`nubanCode`, `oldCode` and `weight`.

### Response types

Check `status` before accessing `data`. Both response types include a
`message` and expose `errorCode` on failure.

| Response                    | Required success fields in `data`                                   | Optional         |
| --------------------------- | ------------------------------------------------------------------- | ---------------- |
| `AccountValidationResponse` | `account_number`, `account_name`                                    | `bank_code`      |
| `CardBinResponse`           | `bin`, `country_code`, `country_name`, `card_type`, `brand`, `bank` | `linked_bank_id` |

`CardType` includes `DEBIT`, `CREDIT` and `UNKNOWN`.
`CardBrand` includes `MASTERCARD`, `VERVE`, `VISA` and `UNKNOWN`.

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
import { ValidationErrorCode, type AccountValidationResponse } from "ng-bank-account-validator";

export function handleFailure(result: AccountValidationResponse) {
  if (!result.status && result.errorCode === ValidationErrorCode.RATE_LIMITED) {
    console.warn("Too many requests. Please try again later.");
  }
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
