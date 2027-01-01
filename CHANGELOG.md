# ng-bank-account-validator

## 2.1.0

### Minor Changes

- 1c397f1: Export bank retrieval modes, mapping statuses and read-only bank list types for TypeScript and JavaScript consumers.

  Use `client.getBanks()` for hybrid Paystack and Flutterwave listings, or choose live or offline mode. Only verified matches receive bundled bank metadata.

  Cache hybrid results per client with configurable freshness, manual refresh, independent cancellation and explicit stale or bundled fallback warnings.

  Search, rank and checksum provider listings, and pass selected rows to validateAccount with provider-specific routing.

  Keep API keys out of serialized clients and reject HTTP redirects on provider requests.

## 2.0.0

### Major Changes

- b86c9f3: Upgrade to Node.js 22 or newer. Both CommonJS and ES modules are supported.

  - Copy the bundled bank lists and any nested fields before editing them. The original records are now read-only.
  - Check `status` before accessing lookup data. Use `errorCode` for failures. Replace interfaces extending response types with intersections.
  - Pass account numbers, BINs and bank codes as strings. Pass a bank record to select its Paystack or Flutterwave code automatically, or supply the exact provider code.
  - Add a six-digit `nubanCode` to custom banks for offline matching. Historical entries and records without a checksum prefix are skipped.
  - Generate and validate check digits, search and rank banks offline, and set timeouts or cancel provider requests with an AbortSignal.
