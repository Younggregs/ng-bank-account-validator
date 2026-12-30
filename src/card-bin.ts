import { failure, ValidationErrorCode } from "./errors";
import { CardBinResponse, CardBrand, CardType, PaymentProvider } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function brand(value: string): CardBrand {
  const key = value.toUpperCase().replace(/ /g, "");
  return Object.values(CardBrand).find(item => item === key) ?? CardBrand.UNKNOWN;
}

function funding(value: string): CardType {
  const key = value.toUpperCase();
  return Object.values(CardType).find(item => item === key) ?? CardType.UNKNOWN;
}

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
    const suffix = bank.match(/\b(debit|credit)(?: ?(?:classic|gold|platinum|standard|premium|business))?$/i);
    if (suffix) {
      type = funding(suffix[1]);
      bank = bank.slice(0, suffix.index).trim();
    }
  }
  return { country_code, country_name: country.join(" "), bank, brand: network, card_type: type };
}

export function parseCardBin(
  response: unknown,
  provider: PaymentProvider,
  bin: string
): CardBinResponse {
  const invalid = failure(ValidationErrorCode.INVALID_RESPONSE, "Invalid card BIN response");
  if (!isRecord(response)) return invalid;
  const message = clean(response.message);
  if (!message) return invalid;

  const flutterwave = provider === PaymentProvider.FLUTTERWAVE;
  if (response.status === (flutterwave ? "error" : false)) {
    return failure(ValidationErrorCode.PROVIDER_ERROR, message);
  }
  const data = response.data;
  if (
    response.status !== (flutterwave ? "success" : true) ||
    !isRecord(data) ||
    data.bin !== bin
  ) {
    return invalid;
  }

  const cardType = clean(data.card_type);
  if (!cardType || (!flutterwave && !clean(data.brand))) return invalid;
  const fields = flutterwave ? flutterwaveFields(data, cardType) : {
    bank: clean(data.bank),
    country_code: clean(data.country_code).toUpperCase(),
    country_name: clean(data.country_name),
    brand: brand(clean(data.brand)),
    card_type: funding(cardType),
  };
  const country_code = fields.country_code;
  if (!fields.bank || !fields.country_name || !country_code || !/^[A-Z]{2}$/.test(country_code)) {
    return invalid;
  }
  const linked = data.linked_bank_id;
  return {
    status: true,
    message,
    data: {
      ...fields,
      bin,
      country_code,
      ...(typeof linked === "number" ? { linked_bank_id: linked } : {}),
    },
  };
}
