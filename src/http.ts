import { httpError, RequestError, ValidationErrorCode } from "./errors";

export interface NubanOptions {
  /** Request timeout in milliseconds. Defaults to 10,000. */
  timeoutMs?: number;
}

export interface RequestOptions extends NubanOptions {
  signal?: AbortSignal;
}

export function isOptions(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function isSignal(value: unknown): value is AbortSignal {
  return (
    value !== null &&
    typeof value === "object" &&
    "aborted" in value &&
    typeof value.aborted === "boolean" &&
    "addEventListener" in value &&
    typeof value.addEventListener === "function" &&
    "removeEventListener" in value &&
    typeof value.removeEventListener === "function"
  );
}

function checkTimeout(timeoutMs: number): number {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError("timeoutMs must be an integer from 1 to 2147483647");
  }
  return timeoutMs;
}

export class HttpClient {
  private readonly timeoutMs: number;

  constructor(
    private readonly apiKey: string,
    options: NubanOptions
  ) {
    if (!isOptions(options)) throw new TypeError("Expected a client options object");
    const { timeoutMs = 10_000 } = options;
    this.timeoutMs = checkTimeout(timeoutMs);
  }

  async requestJson(
    url: string,
    options: RequestOptions,
    body?: Record<string, string>
  ): Promise<unknown> {
    if (!isOptions(options)) {
      throw new RequestError(
        ValidationErrorCode.INVALID_REQUEST_OPTIONS,
        "Expected a request options object"
      );
    }
    const { timeoutMs = this.timeoutMs, signal } = options;
    if (signal !== undefined && !isSignal(signal)) {
      throw new RequestError(
        ValidationErrorCode.INVALID_REQUEST_OPTIONS,
        "Expected an AbortSignal"
      );
    }
    try {
      checkTimeout(timeoutMs);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new RequestError(ValidationErrorCode.INVALID_TIMEOUT, error.message);
      }
      throw error;
    }
    const cancelled = () =>
      new RequestError(ValidationErrorCode.REQUEST_CANCELLED, "Request cancelled");
    if (signal?.aborted) throw cancelled();

    const controller = new AbortController();
    const cancel = () => controller.abort(cancelled());
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => {
      controller.abort(
        new RequestError(
          ValidationErrorCode.REQUEST_TIMEOUT,
          `Request timed out after ${timeoutMs} ms`
        )
      );
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw httpError(response.status);
      }
      // Keep cancellation active until the response body has been read.
      return await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      if (error instanceof RequestError) throw error;
      // Native fetch can create JSON errors in a different JavaScript realm.
      if (error && typeof error === "object" && "name" in error && error.name === "SyntaxError") {
        throw new RequestError(ValidationErrorCode.INVALID_RESPONSE, "Invalid JSON response");
      }
      throw new RequestError(ValidationErrorCode.NETWORK_ERROR, "Network request failed");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
}
