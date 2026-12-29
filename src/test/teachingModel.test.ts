import { describe, expect, it } from 'vitest';
import {
  bookableUntil,
  cleanPhone,
  cleanReference,
  referenceKey,
  splitFee,
} from '../../convex/teaching/model';

describe('teaching rules', () => {
  it('rounds the platform fee down and never loses a franc', () => {
    expect(splitFee(5000, 0)).toEqual({ platformFeeXof: 0, scholarNetXof: 5000 });
    expect(splitFee(999, 1000)).toEqual({ platformFeeXof: 99, scholarNetXof: 900 });
    expect(splitFee(0, 3000)).toEqual({ platformFeeXof: 0, scholarNetXof: 0 });
  });

  it('closes paid consultation slots early enough for an admin to check the payment', () => {
    const startsAt = 1_800_000_000_000;
    const hours = (n: number) => n * 60 * 60 * 1000;
    expect(bookableUntil('course', 5000, startsAt)).toBe(startsAt);
    expect(bookableUntil('consultation', 5000, startsAt)).toBe(startsAt - hours(12));
    expect(bookableUntil('consultation', 0, startsAt)).toBe(startsAt - hours(0.25));
  });

  it('normalises phone numbers and receipt numbers', () => {
    expect(cleanPhone('+221 77 123 45 67')).toBe('+221771234567');
    expect(cleanPhone('call me')).toBeNull();
    expect(cleanReference(' mp 1234.ab ')).toBe('MP1234.AB');
    expect(cleanReference('<script>')).toBeNull();
    expect(referenceKey('wave', 'MP-12.34')).toBe(referenceKey('wave', 'MP1234'));
  });
});
