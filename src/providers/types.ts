import type { CardBrand, CardType } from "../types";

export interface ProviderAdapter {
  readonly name: string;
  readonly success: boolean | string;
  readonly failure: boolean | string;
  accountRequest(
    accountNumber: string,
    bankCode: string
  ): {
    url: string;
    body?: Record<string, string>;
  };
  binUrl(bin: string): string;
  cardFields(
    data: Record<string, unknown>,
    cardType: string
  ):
    | {
        bank: string;
        country_code: string | undefined;
        country_name: string;
        brand: CardBrand;
        card_type: CardType;
      }
    | undefined;
}
