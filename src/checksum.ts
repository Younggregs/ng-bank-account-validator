import { NUBAN_LENGTH, NUBAN_SERIAL_CODE_LENGTH } from "./constants";

const weights = [3, 7, 3];

export function isAccountNumber(value: unknown): value is string {
  return typeof value === "string" && value.length === NUBAN_LENGTH && /^\d+$/.test(value);
}

export function isNubanCode(value: unknown): value is string {
  return typeof value === "string" && /^(?:000\d{3}|9\d{5})$/.test(value);
}

// CBN revised NUBAN standard, section 3.1. The first 15 digits exclude the check digit.
function checkDigit(serial: string, nubanCode: string): number {
  const digits = nubanCode + serial;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += Number(digits[i]) * weights[i % weights.length];
  }
  return (10 - (sum % 10)) % 10;
}

/** Generate a numeric check digit from a nine-digit serial and six-digit CBN prefix.
 * @throws TypeError if either input is malformed.
 */
export function generateCheckDigit(serial: string, nubanCode: string): number {
  if (typeof serial !== "string" || serial.length !== NUBAN_SERIAL_CODE_LENGTH || !/^\d+$/.test(serial)) {
    throw new TypeError("Expected a nine-digit NUBAN serial string");
  }
  if (!isNubanCode(nubanCode)) {
    throw new TypeError("Expected a six-digit NUBAN prefix starting with 000 or 9");
  }
  return checkDigit(serial, nubanCode);
}

/** Compare the check digit offline. Invalid input returns false. */
export function validateChecksum(accountNumber: string, nubanCode: string): boolean {
  if (!isAccountNumber(accountNumber) || !isNubanCode(nubanCode)) return false;
  return matchesChecksum(accountNumber, nubanCode);
}

// Directory searches validate the account once before checking many prefixes.
export function matchesChecksum(accountNumber: string, nubanCode: string): boolean {
  const serial = accountNumber.slice(0, NUBAN_SERIAL_CODE_LENGTH);
  return checkDigit(serial, nubanCode) === Number(accountNumber[NUBAN_SERIAL_CODE_LENGTH]);
}
