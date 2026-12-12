import { describe, it, expect } from 'vitest';
import { money, newKey, ApiError } from '../src/lib/api';

describe('money formatting (display only, string based)', () => {
  it('groups thousands and keeps 2 decimals without using floats', () => {
    expect(money('4610.25')).toBe('4,610.25 INR');
    expect(money('1234567.5')).toBe('1,234,567.50 INR');
    expect(money('0')).toBe('0.00 INR');
    expect(money('-1500.1234')).toBe('-1,500.12 INR');
  });
  it('does not lose precision on huge values', () => {
    expect(money('9007199254740993.1')).toBe('9,007,199,254,740,993.10 INR');
  });
});

describe('idempotency keys', () => {
  it('are unique and long enough for the server (8 to 128 chars)', () => {
    const a = newKey(), b = newKey();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(a.length).toBeLessThanOrEqual(128);
  });
});

describe('ApiError', () => {
  it('keeps status, code and request id for support', () => {
    const e = new ApiError(403, 'STEP_UP_REQUIRED', 'confirm', 'req-1');
    expect([e.status, e.code, e.requestId]).toEqual([403, 'STEP_UP_REQUIRED', 'req-1']);
  });
});
