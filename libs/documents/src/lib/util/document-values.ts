import type { AbstractControl, ValidationErrors } from '@angular/forms';

export function normalizeDecimal(value: string): string {
  return value.trim().replace(',', '.');
}

export function validDecimal(value: string, allowZero = false): boolean {
  const normalized = normalizeDecimal(value);

  return /^\d{1,15}(?:\.\d{1,9})?$/.test(normalized) && (allowZero || /[1-9]/.test(normalized));
}

export function decimalValidator(allowZero = false): (control: AbstractControl) => ValidationErrors | null {
  return control => (validDecimal(String(control.value), allowZero) ? null : { decimal: true });
}

/** Exact multiplication of validated DECIMAL(24,9) strings, without floating point. */
export function decimalAmount(quantity: string, price: string): string {
  if (!validDecimal(quantity) || !validDecimal(price, true)) {
    return '—';
  }

  const [wholeQ, fractionQ = ''] = normalizeDecimal(quantity).split('.');
  const [wholeP, fractionP = ''] = normalizeDecimal(price).split('.');
  const scale = fractionQ.length + fractionP.length;
  const digits = (BigInt(wholeQ + fractionQ) * BigInt(wholeP + fractionP)).toString().padStart(scale + 1, '0');
  if (!scale) {
    return digits;
  }

  return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/0+$/, '').replace(/\.$/, '');
}

/** Sum derived amounts exactly; an incomplete or invalid line has no numeric total. */
export function decimalSum(values: readonly string[]): string {
  if (values.some(value => !/^\d+(?:\.\d+)?$/.test(value))) {
    return '—';
  }

  const parts = values.map(value => value.split('.'));
  const scale = Math.max(0, ...parts.map(([, fraction = '']) => fraction.length));
  const total = parts.reduce((sum, [whole, fraction = '']) => sum + BigInt(whole + fraction.padEnd(scale, '0')), 0n);
  const digits = total.toString().padStart(scale + 1, '0');

  return scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/0+$/, '').replace(/\.$/, '') : digits;
}

export function localDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);

  return adjusted.toISOString().slice(0, 19);
}

export function dateTimeValidator(control: AbstractControl): ValidationErrors | null {
  return control.value && Number.isFinite(new Date(control.value).getTime()) ? null : { dateTime: true };
}

export function dateFilter(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return '';
  }

  const date = new Date(`${value}T00:00:00Z`);

  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

/** MariaDB Decimal responses may use exponent notation, including 0E-9. */
export function decimalInput(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(value);
  if (!match) {
    return value;
  }

  const exponent = Number(match[3]);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 48) {
    return value;
  }

  const digits = match[1] + (match[2] ?? '');
  const point = match[1].length + exponent;
  if (point <= 0) {
    return `0.${'0'.repeat(-point)}${digits}`;
  }

  if (point >= digits.length) {
    return digits + '0'.repeat(point - digits.length);
  }

  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}
