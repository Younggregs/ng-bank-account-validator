export enum ValidationErrorCode {
  INVALID_ACCOUNT_NUMBER = "INVALID_ACCOUNT_NUMBER",
  BANK_NOT_SUPPORTED = "BANK_NOT_SUPPORTED",
  BANK_CODE_UNAVAILABLE = "BANK_CODE_UNAVAILABLE",
  INVALID_BANK_CODE = "INVALID_BANK_CODE",
  INVALID_CARD_BIN = "INVALID_CARD_BIN",
  INVALID_REQUEST_OPTIONS = "INVALID_REQUEST_OPTIONS",
  INVALID_TIMEOUT = "INVALID_TIMEOUT",
  UNSUPPORTED_PROVIDER = "UNSUPPORTED_PROVIDER",
  REQUEST_CANCELLED = "REQUEST_CANCELLED",
  REQUEST_TIMEOUT = "REQUEST_TIMEOUT",
  NETWORK_ERROR = "NETWORK_ERROR",
  AUTHENTICATION_FAILED = "AUTHENTICATION_FAILED",
  PERMISSION_DENIED = "PERMISSION_DENIED",
  RATE_LIMITED = "RATE_LIMITED",
  PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE",
  PROVIDER_ERROR = "PROVIDER_ERROR",
  INVALID_RESPONSE = "INVALID_RESPONSE",
  UNKNOWN_ERROR = "UNKNOWN_ERROR",
}

export function failure(errorCode: ValidationErrorCode, message: string) {
  return { status: false as const, message, errorCode };
}

export class RequestError extends Error {
  constructor(
    readonly code: ValidationErrorCode,
    message: string
  ) {
    super(message);
  }
}

export function requestFailure(error: unknown, context: string) {
  if (error instanceof RequestError) {
    return failure(error.code, `${context} - ${error.message}`);
  }
  return failure(ValidationErrorCode.UNKNOWN_ERROR, context);
}

export function httpError(status: number) {
  const codes: Partial<Record<number, ValidationErrorCode>> = {
    401: ValidationErrorCode.AUTHENTICATION_FAILED,
    403: ValidationErrorCode.PERMISSION_DENIED,
    408: ValidationErrorCode.REQUEST_TIMEOUT,
    429: ValidationErrorCode.RATE_LIMITED,
    504: ValidationErrorCode.REQUEST_TIMEOUT,
  };
  const fallback =
    status >= 500 ? ValidationErrorCode.PROVIDER_UNAVAILABLE : ValidationErrorCode.PROVIDER_ERROR;
  return new RequestError(codes[status] ?? fallback, `HTTP error! status: ${status}`);
}
