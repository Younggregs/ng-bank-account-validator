// Compile against the emitted package declarations with npm run check:declarations.
import type {
  AccountValidationResponse,
  CardBinResponse,
  CardBrand,
  Nuban,
  ValidationErrorCode,
} from "../../dist";

declare const client: Nuban;
declare const code: ValidationErrorCode;

async function checkNarrowing() {
  const account = await client.validateAccount("0123456789", "057");
  if (account.status) {
    const name: string = account.data.account_name;
    const absent: undefined = account.errorCode;
  } else {
    const reason: ValidationErrorCode = account.errorCode;
    const absent: undefined = account.data;
  }

  const card = await client.resolveCardBin("123456");
  if (card.status) {
    const brand: CardBrand = card.data.brand;
    const absent: undefined = card.errorCode;
  } else {
    const reason: ValidationErrorCode = card.errorCode;
    const absent: undefined = card.data;
  }
}

// @ts-expect-error A successful account lookup must contain account details.
const missingAccount: AccountValidationResponse = { status: true, message: "OK" };
// @ts-expect-error A failed card lookup must contain an error code.
const missingCode: CardBinResponse = { status: false, message: "Failed" };
// @ts-expect-error Failures cannot include account data.
const mixedFailure: AccountValidationResponse = {
  status: false,
  message: "Failed",
  errorCode: code,
  data: { account_name: "Example", account_number: "0123456789" },
};
declare const cardData: NonNullable<CardBinResponse["data"]>;
// @ts-expect-error Successful card lookups cannot include an error code.
const mixedSuccess: CardBinResponse = {
  status: true,
  message: "OK",
  data: cardData,
  errorCode: code,
};
