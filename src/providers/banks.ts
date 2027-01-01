import { isProviderCode } from "../bank-directory";
import type { ProviderBank } from "../bank-list";
import { RequestError, ValidationErrorCode } from "../errors";
import type { HttpClient, RequestOptions } from "../http";
import { PaymentProvider } from "../types";
import { clean } from "./card-fields";

type Row = Record<string, unknown>;
type Client = Pick<HttpClient, "requestJson">;
const pageSize = 100;
const maxPages = 100;

function record(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function invalid(): never {
  throw new RequestError(ValidationErrorCode.INVALID_RESPONSE, "Invalid or incomplete bank list");
}

function page(value: unknown, provider: PaymentProvider) {
  if (!record(value)) invalid();
  const paystack = provider === PaymentProvider.PAYSTACK;
  if (value.status === (paystack ? false : "error")) {
    throw new RequestError(
      ValidationErrorCode.PROVIDER_ERROR,
      "Provider rejected bank list request"
    );
  }
  if (value.status !== (paystack ? true : "success") || !Array.isArray(value.data)) invalid();
  const rows: unknown[] = value.data;
  if (!rows.length || rows.length > (paystack ? pageSize : maxPages * pageSize)) invalid();
  return { rows, meta: value.meta };
}

function eligible(row: Row): boolean {
  if (
    typeof row.active !== "boolean" ||
    (row.is_deleted !== undefined && typeof row.is_deleted !== "boolean") ||
    !clean(row.country) ||
    !clean(row.currency) ||
    !clean(row.type)
  )
    invalid();
  return (
    row.active &&
    !row.is_deleted &&
    clean(row.country).toLowerCase() === "nigeria" &&
    clean(row.currency).toUpperCase() === "NGN" &&
    clean(row.type).toLowerCase() === "nuban"
  );
}

function normalize(row: Row, provider: PaymentProvider): ProviderBank {
  const name = clean(row.name);
  const code = typeof row.code === "string" ? row.code.trim() : undefined;
  const id = row.id;
  if (!name || !isProviderCode(code)) invalid();
  if (
    id !== undefined &&
    !(typeof id === "number" && Number.isSafeInteger(id) && id >= 0) &&
    !(typeof id === "string" && id.trim())
  )
    invalid();
  const type = provider === PaymentProvider.FLUTTERWAVE ? row.provider_type : row.type;
  if (type != null && !clean(type)) invalid();
  const capabilities: Record<string, boolean> = {};
  if (provider === PaymentProvider.PAYSTACK) {
    for (const key of ["pay_with_bank", "pay_with_bank_transfer"]) {
      const value = row[key];
      if (value == null) continue;
      if (typeof value !== "boolean") invalid();
      capabilities[key] = value;
    }
  }
  return Object.freeze({
    provider,
    providerCode: code,
    name,
    ...(id !== undefined && { providerId: id }),
    ...(type != null && { providerType: clean(type) }),
    ...(Object.keys(capabilities).length && { capabilities: Object.freeze(capabilities) }),
  });
}

function listings(rows: readonly unknown[], provider: PaymentProvider): readonly ProviderBank[] {
  // Only collapse identical normalized records. A shared code alone is not an identity.
  const unique = new Map<string, ProviderBank>();
  for (const row of rows) {
    if (!record(row)) invalid();
    if (provider === PaymentProvider.PAYSTACK && !eligible(row)) continue;
    const bank = normalize(row, provider);
    unique.set(JSON.stringify(bank), bank);
  }
  if (!unique.size) invalid();
  return Object.freeze([...unique.values()]);
}

export async function paystackBanks(client: Client, options: RequestOptions = {}) {
  const rows: unknown[] = [];
  const seen = new Set<string>();
  const url = new URL("https://api.paystack.co/bank");
  url.search = new URLSearchParams({
    country: "nigeria",
    currency: "NGN",
    type: "nuban",
    use_cursor: "true",
    perPage: String(pageSize),
  }).toString();
  for (let i = 0; i < maxPages; i++) {
    const response = await client.requestJson(url.toString(), options);
    const current = page(response, PaymentProvider.PAYSTACK);
    rows.push(...current.rows);
    if (!record(current.meta)) invalid();
    const next = current.meta.next;
    if (next === null) return listings(rows, PaymentProvider.PAYSTACK);
    if (typeof next !== "string" || !next.trim() || seen.has(next)) invalid();
    seen.add(next);
    url.searchParams.set("next", next);
  }
  return invalid();
}

export async function flutterwaveBanks(client: Client, options: RequestOptions = {}) {
  const response = await client.requestJson(
    "https://api.flutterwave.com/v3/banks/NG?include_provider_type=1",
    options
  );
  const { rows } = page(response, PaymentProvider.FLUTTERWAVE);
  return listings(rows, PaymentProvider.FLUTTERWAVE);
}
