import { PaymentProvider } from "../types";
import { flutterwave } from "./flutterwave";
import { paystack } from "./paystack";
import type { ProviderAdapter } from "./types";

export const providers: Record<PaymentProvider, ProviderAdapter> = {
  [PaymentProvider.PAYSTACK]: paystack,
  [PaymentProvider.FLUTTERWAVE]: flutterwave,
};
