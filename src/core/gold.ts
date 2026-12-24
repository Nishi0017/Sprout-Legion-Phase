// Gold has no fractional units. Persist decimal strings so that small payments
// still change the balance after it grows past Number's safe-integer range.
export type Gold = number | string;
export type GoldInput = Gold | bigint;

export const goldValue = (value: GoldInput) => BigInt(value);

export function goldAmount(value: bigint): Gold {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value.toString();
}

export const escalatingCost = (base: GoldInput, rate: bigint, steps: number) =>
  goldAmount(goldValue(base) * rate ** BigInt(Math.max(0, steps)));

export function displayGold(value: GoldInput) {
  const text = String(value);
  const negative = text.startsWith("-");
  const digits = negative ? text.slice(1) : text;
  if (digits.length <= 12) return text;
  const fraction = digits.slice(1, 4).replace(/0+$/, "");
  return `${negative ? "-" : ""}${digits[0]}${fraction ? "." + fraction : ""}e${digits.length - 1}`;
}

export function previousGoldTotal(value: string) {
  if (/^\d+$/.test(value)) return BigInt(value).toString();
  // Earlier statistics could hold break_eternity's scientific notation.
  const match = /^(\d+)(?:\.(\d+))?(?:e\+?(\d+))?$/.exec(value);
  if (!match) return;
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0);
  if (exponent > 10000) return;
  const digits = match[1] + fraction;
  const shift = exponent - fraction.length;
  if (shift >= 0) return BigInt(digits + "0".repeat(shift)).toString();
  if (!/^0*$/.test(digits.slice(shift))) return;
  return BigInt(digits.slice(0, shift)).toString();
}
