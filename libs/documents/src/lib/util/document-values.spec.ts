import { dateFilter, decimalAmount, decimalInput, decimalSum, localDateTime, validDecimal } from './document-values';

describe('document decimal values', () => {
  it('multiplies exactly beyond JavaScript floating point precision', () => {
    expect(decimalAmount('0.1', '0.2')).toBe('0.02');
    expect(decimalAmount('999999999999999.999999999', '999999999999999.999999999')).toBe(
      '999999999999999999999998000000.000000000000000001',
    );
    expect(decimalAmount('1.250', '2.00')).toBe('2.5');
    expect(decimalAmount('1', '0')).toBe('0');
    expect(decimalAmount('2,5', '10,20')).toBe('25.5');
    expect(validDecimal('2,5')).toBe(true);
    expect(validDecimal('1,2.3')).toBe(false);
  });
  it('converts exponent-form API decimals without losing precision', () => {
    expect(decimalInput('0E-9')).toBe('0.000000000');
    expect(decimalInput('1E-9')).toBe('0.000000001');
    expect(decimalInput('1.234E+4')).toBe('12340');
    expect(decimalInput('9.99999999999999999999999E+14')).toBe('999999999999999.999999999');
    expect(decimalInput('0.100000000')).toBe('0.100000000');
    expect(dateFilter('bad-date')).toBe('');
    expect(dateFilter('2026-02-30')).toBe('');
    expect(dateFilter('2026-10-24')).toBe('2026-10-24');
  });

  it('enforces decimal storage bounds without silently rounding', () => {
    for (const value of ['0', '-1', 'NaN', 'Infinity', '1e3', '1000000000000000', '0.0000000001']) {
      expect(validDecimal(value)).toBe(false);
    }
    expect(validDecimal('0', true)).toBe(true);
    expect(validDecimal('0.000000001')).toBe(true);
    expect(decimalAmount('', '2')).toBe('—');
  });
  it('sums amounts with different scales exactly and leaves incomplete totals unresolved', () => {
    expect(decimalSum(['0.02', '0.04'])).toBe('0.06');
    expect(decimalSum(['999999999999999999999999.999999999999999999', '0.000000000000000001'])).toBe(
      '1000000000000000000000000',
    );
    expect(decimalSum(['2', '1.2500'])).toBe('3.25');
    expect(decimalSum([])).toBe('0');
    expect(decimalSum(['0', '—'])).toBe('—');
  });

  it('preserves the instant when converting persisted UTC into a local input value', () => {
    const value = '2026-10-24T10:30:25Z';
    expect(new Date(localDateTime(value)).toISOString()).toBe('2026-10-24T10:30:25.000Z');
  });
});
