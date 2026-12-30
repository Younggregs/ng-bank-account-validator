import { failure, ValidationErrorCode } from "./errors";
import type { CardBinResponse, PaymentProvider } from "./types";
import { providers } from "./providers";
import { clean } from "./providers/card-fields";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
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

  const adapter = providers[provider];
  if (response.status === adapter.failure) {
    return failure(ValidationErrorCode.PROVIDER_ERROR, message);
  }
  const data = response.data;
  if (
    response.status !== adapter.success ||
    !isRecord(data) ||
    data.bin !== bin
  ) {
    return invalid;
  }

  const cardType = clean(data.card_type);
  if (!cardType) return invalid;
  const fields = adapter.cardFields(data, cardType);
  if (!fields) return invalid;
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
