import { failure, RequestError, ValidationErrorCode } from "../errors";
import type { AccountValidationResponse } from "../types";
import type { ProviderAdapter } from "./types";

export function parseAccount(
  response: unknown,
  accountNumber: string,
  provider: ProviderAdapter
): AccountValidationResponse {
  const invalid = new RequestError(
    ValidationErrorCode.INVALID_RESPONSE,
    `Invalid ${provider.name} response format`
  );

  if (
    !response ||
    typeof response !== "object" ||
    !("message" in response) ||
    typeof response.message !== "string" ||
    !response.message.trim() ||
    !("status" in response)
  ) {
    throw invalid;
  }

  const { status, message } = response;
  if (status === provider.failure) {
    return failure(ValidationErrorCode.PROVIDER_ERROR, message);
  }
  if (status !== provider.success || !("data" in response)) {
    throw invalid;
  }

  const { data } = response;
  if (
    !data ||
    typeof data !== "object" ||
    !("account_number" in data) ||
    data.account_number !== accountNumber ||
    !("account_name" in data) ||
    typeof data.account_name !== "string" ||
    !data.account_name.trim() ||
    ("bank_code" in data && typeof data.bank_code !== "string")
  ) {
    throw invalid;
  }

  return {
    status: true,
    message,
    data: { ...data, account_number: accountNumber, account_name: data.account_name },
  };
}
