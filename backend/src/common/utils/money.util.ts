import { Decimal } from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export type MoneyValue = Decimal.Value;

export function toDecimal(value: MoneyValue | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value.toString());
}

export function addMoney(...values: (MoneyValue | null | undefined)[]): string {
  return values
    .reduce<Decimal>((acc, val) => acc.plus(toDecimal(val)), new Decimal(0))
    .toFixed(2);
}

export function subMoney(a: MoneyValue | null | undefined, b: MoneyValue | null | undefined): string {
  return toDecimal(a).minus(toDecimal(b)).toFixed(2);
}

export function mulMoney(a: MoneyValue | null | undefined, b: MoneyValue | null | undefined): string {
  return toDecimal(a).times(toDecimal(b)).toFixed(2);
}

export function pctMoney(amount: MoneyValue | null | undefined, pct: MoneyValue | null | undefined): string {
  return toDecimal(amount).times(toDecimal(pct)).dividedBy(100).toFixed(2);
}

export function compareMoney(a: MoneyValue, b: MoneyValue): number {
  return toDecimal(a).comparedTo(toDecimal(b));
}
