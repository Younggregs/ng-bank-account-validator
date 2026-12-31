import type { ValidationErrorCode } from "./errors";

export interface Bank {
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

/** A bank viewed through a directory lookup. */
export type ReadonlyBank = Readonly<Omit<Bank, "providerCodes">> & {
  readonly providerCodes?: Readonly<NonNullable<Bank["providerCodes"]>>;
};

export enum BankProperty {
  SLUG = "SLUG",
  CODE = "CODE",
  OLD_CODE = "OLD_CODE",
}

export enum PaymentProvider {
  PAYSTACK = "PAYSTACK",
  FLUTTERWAVE = "FLUTTERWAVE",
}

type LookupResponse<T> =
  | { status: true; message: string; data: T; errorCode?: never }
  | { status: false; message: string; errorCode: ValidationErrorCode; data?: never };

export type AccountValidationResponse = LookupResponse<{
  account_number: string;
  account_name: string;
  bank_code?: string;
}>;

export enum CardType {
  DEBIT = "DEBIT",
  CREDIT = "CREDIT",
  UNKNOWN = "UNKNOWN",
}

export enum CardBrand {
  MASTERCARD = "MASTERCARD",
  VERVE = "VERVE",
  VISA = "VISA",
  UNKNOWN = "UNKNOWN",
}

export type CardBinResponse = LookupResponse<{
  bin: string;
  country_code: string;
  country_name: string;
  card_type: CardType;
  brand: CardBrand;
  bank: string;
  linked_bank_id?: number;
}>;

export type FlutterwaveCardResponse = {
  status: "success";
  message: string;
  data: {
    issuing_country: string;
    bin: string;
    card_type: string;
    issuer_info: string;
  };
};
