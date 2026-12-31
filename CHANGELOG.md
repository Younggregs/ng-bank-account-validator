# ng-bank-account-validator

## 2.0.0

### Major Changes

- b86c9f3: Upgrade to Node.js 22 or newer. Both CommonJS and ES modules are supported.

  - Copy the bundled bank lists and any nested fields before editing them. The original records are now read-only.
  - Check `status` before accessing lookup data. Use `errorCode` for failures. Replace interfaces extending response types with intersections.
  - Pass account numbers, BINs and bank codes as strings. Pass a bank record to select its Paystack or Flutterwave code automatically, or supply the exact provider code.
  - Add a six-digit `nubanCode` to custom banks for offline matching. Historical entries and records without a checksum prefix are skipped.
  - Generate and validate check digits, search and rank banks offline, and set timeouts or cancel provider requests with an AbortSignal.
