import { flutterwaveBanks } from "./banks";
import { CARD_BIN_URL, VALIDATION_URL } from "../constants";
import { CardType } from "../types";
import { brand, clean, funding } from "./card-fields";
import type { ProviderAdapter } from "./types";

export const flutterwave: ProviderAdapter = {
  name: "Flutterwave",
  success: "success",
  failure: "error",

  listBanks: flutterwaveBanks,
  accountRequest(accountNumber, bankCode) {
    return {
      url: VALIDATION_URL.FLUTTERWAVE,
      body: { account_number: accountNumber, account_bank: bankCode },
    };
  },

  binUrl: (bin) => CARD_BIN_URL.FLUTTERWAVE + bin,
  cardFields: flutterwaveFields,
};

// https://developer.flutterwave.com/api/misc/resolve-card-bins
function flutterwaveFields(data: Record<string, unknown>, cardType: string) {
  const country = clean(data.issuing_country).split(" ");
  const country_code = country.pop()?.toUpperCase();
  let bank = clean(data.issuer_info);
  let network = brand(cardType);
  let type = funding(cardType);

  // Older responses put the network first and the funding type in card_type.
  if (type !== CardType.UNKNOWN) {
    const prefix = bank.match(/^(master ?card|visa|verve)\b/i);
    if (prefix) {
      network = brand(prefix[1]);
      bank = bank.slice(prefix[0].length).trim();
    }
  } else {
    const suffix = bank.match(
      /\b(debit|credit)(?: ?(?:classic|gold|platinum|standard|premium|business))?$/i
    );
    if (suffix) {
      type = funding(suffix[1]);
      bank = bank.slice(0, suffix.index).trim();
    }
  }
  return { country_code, country_name: country.join(" "), bank, brand: network, card_type: type };
}
