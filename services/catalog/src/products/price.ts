const PRINTED = /\d(?:[\d.,'’]|[\s  ](?=\d{3}(?!\d)))*/u;
const SPACERS = /[\s  '’]/gu;
const THOUSANDS_DIGITS = 3;

export function toCents(price: number | string | null | undefined): number | null {
  const amount = typeof price === "number" ? price : readPrinted(price ?? "");
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : null;
}

function readPrinted(price: string): number {
  const digits = (PRINTED.exec(price)?.[0] ?? "").replaceAll(SPACERS, "").replace(/[.,]+$/u, "");
  const point = decimalPoint(digits);
  return point === -1
    ? Number(withoutSeparators(digits))
    : Number(`${withoutSeparators(digits.slice(0, point))}.${digits.slice(point + 1)}`);
}

function decimalPoint(digits: string): number {
  const separators = [...digits.matchAll(/[.,]/gu)];
  const last = separators.at(-1);
  if (!last) {
    return -1;
  }
  const kinds = new Set(separators.map(([separator]) => separator)).size;
  const isAlone = separators.length === 1;
  const isGrouping = digits.length - last.index - 1 === THOUSANDS_DIGITS;
  return kinds > 1 || (isAlone && !isGrouping) ? last.index : -1;
}

function withoutSeparators(digits: string): string {
  return digits.replaceAll(/[.,]/gu, "");
}
