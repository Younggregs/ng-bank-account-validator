import api, {
  Nuban,
  type AccountValidationResponse,
  type Bank,
  type BankSearchOptions,
  type CardBinResponse,
  type NubanOptions,
  type ReadonlyBank,
  type RequestOptions,
} from "ng-bank-account-validator";
import cjs = require("ng-bank-account-validator");

// Both entry points must resolve to compatible class types, including private fields.
const esmClass: typeof Nuban = cjs.Nuban;
const cjsClass: typeof cjs.Nuban = api.Nuban;
const bank: ReadonlyBank = Nuban.banks[0];
const options: BankSearchOptions = { banks: cjs.Nuban.banks };
const results: readonly cjs.ReadonlyBank[] = Nuban.searchBanks("", options);
