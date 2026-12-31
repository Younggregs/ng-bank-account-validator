import { CardBrand, CardType } from "../types";

export function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function brand(value: string): CardBrand {
  const key = value.toUpperCase().replace(/ /g, "");
  return Object.values(CardBrand).find((item) => item === key) ?? CardBrand.UNKNOWN;
}

export function funding(value: string): CardType {
  const key = value.toUpperCase();
  return Object.values(CardType).find((item) => item === key) ?? CardType.UNKNOWN;
}
