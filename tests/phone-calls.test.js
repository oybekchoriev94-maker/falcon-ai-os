import { describe, it, expect } from 'vitest';
import { callOutcome, callerPhone } from '../backend/services/phone-calls.js';

describe('callerPhone — operator yuborgan raqam', () => {
  it.each([
    ['998901234567', '+998901234567'],
    ['+998 90 123-45-67', '+998901234567'],
    ['901234567', '+998901234567'],
    ['8901234567', '+998901234567'],
    ['anonymous', null],
    ['101', null],
    ['', null],
    [undefined, null],
  ])('%s -> %s', (raw, want) => expect(callerPhone(raw)).toBe(want));
});

describe('callOutcome', () => {
  it('xodim javob bergan', () => expect(callOutcome({ answered_at: 't', queued_at: 't' })).toBe('answered'));
  it('narxni eshitib qo\'ygan — javobsiz EMAS', () => expect(callOutcome({ choice: 'narx' })).toBe('info'));
  it('narxni eshitib, xodimni kutib, javob olmagan — javobsiz', () => expect(callOutcome({ choice: 'narx', queued_at: 't' })).toBe('missed'));
  it('salomlashuvda qo\'yib yuborgan — javobsiz', () => expect(callOutcome({})).toBe('missed'));
});
