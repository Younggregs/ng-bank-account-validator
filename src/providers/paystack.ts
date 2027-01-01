import { paystackBanks } from "./banks";
import { CARD_BIN_URL, VALIDATION_URL } from "../constants";
import { brand, clean, funding } from "./card-fields";
import type { ProviderAdapter } from "./types";

export const paystack: ProviderAdapter = {
  name: "Paystack",
  success: true,
  failure: false,

  listBanks: paystackBanks,
  accountRequest(accountNumber, bankCode) {
    const query = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
    return { url: `${VALIDATION_URL.PAYSTACK}?${query}` };
  },

  binUrl: (bin) => CARD_BIN_URL.PAYSTACK + bin,

  cardFields(data, cardType) {
    const network = clean(data.brand);
    if (!network) return undefined;
    return {
      bank: clean(data.bank),
      country_code: clean(data.country_code).toUpperCase(),
      country_name: clean(data.country_name),
      brand: brand(network),
      card_type: funding(cardType),
    };
  },
};
