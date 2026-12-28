import { describe, expect, it } from 'vitest';
import {
  cleanMeetingUrl,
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

  it('accepts https links on known meeting services only', () => {
    for (const ok of [
      'https://meet.google.com/abc-defg-hij',
      'https://us02web.zoom.us/j/123456?pwd=x',
      'https://meet.jit.si/xamsadine-fiqh',
      'https://teams.microsoft.com/l/meetup-join/x',
    ]) {
      expect(cleanMeetingUrl(ok), ok).not.toBeNull();
    }
    for (const bad of [
      'http://meet.google.com/abc',
      'javascript:alert(1)',
      'https://wa.me/221770000000',
      'https://t.me/someone',
      'https://evilzoom.us/j/1',
      'https://zoom.us.evil.example/j/1',
      'https://user:pass@zoom.us/j/1',
      'https://zoom.us:8443/j/1',
      'https://zoom.us@evil.example/',
      'not a link',
    ]) {
      expect(cleanMeetingUrl(bad), bad).toBeNull();
    }
  });

  it('normalises phone numbers and receipt numbers', () => {
    expect(cleanPhone('+221 77 123 45 67')).toBe('+221771234567');
    expect(cleanPhone('call me')).toBeNull();
    expect(cleanReference(' mp 1234.ab ')).toBe('MP1234.AB');
    expect(cleanReference('<script>')).toBeNull();
    expect(referenceKey('wave', 'MP-12.34')).toBe(referenceKey('wave', 'MP1234'));
  });
});
