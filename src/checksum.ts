import { NUBAN_LENGTH, NUBAN_SERIAL_CODE_LENGTH } from "./constants";

const weights = [3, 7, 3];

export function isAccountNumber(value: unknown): value is string {
  return typeof value === "string" && value.length === NUBAN_LENGTH && /^\d+$/.test(value);
}

export function isNubanCode(value: unknown): value is string {
  return typeof value === "string" && /^(?:000\d{3}|9\d{5})$/.test(value);
}

// The six-digit prefix spans two full 3,7,3 cycles, so the serial starts
// at the same weight. Inputs are validated ASCII digits before summing.
function weightedSum(digits: string, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i++) {
    sum += (digits.charCodeAt(i) - 48) * weights[i % weights.length];
  }
  return sum;
}

function checkDigit(serialSum: number, nubanCode: string): number {
  const sum = serialSum + weightedSum(nubanCode, nubanCode.length);
  return (10 - (sum % 10)) % 10;
}

/** Generate a numeric check digit from a nine-digit serial and six-digit CBN prefix.
 * @throws TypeError if either input is malformed.
 */
export function generateCheckDigit(serial: string, nubanCode: string): number {
  if (
    typeof serial !== "string" ||
    serial.length !== NUBAN_SERIAL_CODE_LENGTH ||
    !/^\d+$/.test(serial)
  ) {
    throw new TypeError("Expected a nine-digit NUBAN serial string");
  }
  if (!isNubanCode(nubanCode)) {
    throw new TypeError("Expected a six-digit NUBAN prefix starting with 000 or 9");
  }
  return checkDigit(weightedSum(serial, NUBAN_SERIAL_CODE_LENGTH), nubanCode);
}

/** Compare the check digit offline. Invalid input returns false. */
export function validateChecksum(accountNumber: string, nubanCode: string): boolean {
  if (!isAccountNumber(accountNumber) || !isNubanCode(nubanCode)) return false;
  const sum = weightedSum(accountNumber, NUBAN_SERIAL_CODE_LENGTH);
  return checkDigit(sum, nubanCode) === Number(accountNumber[NUBAN_SERIAL_CODE_LENGTH]);
}

// Reuse the serial sum and check digit for every bank in one directory lookup.
export function createChecksumMatcher(accountNumber: string) {
  const sum = weightedSum(accountNumber, NUBAN_SERIAL_CODE_LENGTH);
  const digit = Number(accountNumber[NUBAN_SERIAL_CODE_LENGTH]);
  return (nubanCode: string) => checkDigit(sum, nubanCode) === digit;
}
