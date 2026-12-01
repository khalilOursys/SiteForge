import { isValidPhone } from './phone';

describe('isValidPhone', () => {
  it.each([
    '06 12 34 56 78',
    '0612345678',
    '01.23.45.67.89',
    '05-56-00-12-34',
    '+33 6 12 34 56 78',
    '+33 (0)6 12 34 56 78',
    '0033612345678',
    '+262 262 12 34 56',
    '+32 2 123 45 67',
  ])('accepts %s', (phone) => {
    expect(isValidPhone(phone)).toBe(true);
  });

  it.each(['', '12345', '06 12 34 56', '00 00 00 00 00', '+33 0 12 34 56 78', 'appelez-nous'])(
    'refuses %j',
    (phone) => {
      expect(isValidPhone(phone)).toBe(false);
    },
  );
});
