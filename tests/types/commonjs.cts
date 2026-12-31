import library = require("ng-bank-account-validator");

const client = new library.Nuban("test", library.PaymentProvider.PAYSTACK);
const bank: library.ReadonlyBank = library.Nuban.banks[0];
const result: Promise<library.AccountValidationResponse> = client.validateAccount(
  "0123456789",
  bank
);
const checksum: boolean = library.validateChecksum("0000014579", "000011");
