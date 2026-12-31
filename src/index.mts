// Share the CommonJS implementation so mixed imports use the same class and directory.
export {
  default,
  Nuban,
  generateCheckDigit,
  validateChecksum,
  ValidationErrorCode,
  BankProperty,
  CardBrand,
  CardType,
  PaymentProvider,
} from "./index.js";
export type {
  AccountValidationResponse,
  Bank,
  BankSearchOptions,
  CardBinResponse,
  NubanOptions,
  ReadonlyBank,
  RequestOptions,
} from "./index.js";
