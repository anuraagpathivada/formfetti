import { storedNumber, typedNumber, typingNumber } from './number-locale';

test.each([
  ['de-DE', '1.234,50', '1234.50'], ['de-DE', '12,50', '12.50'], ['de-DE', '1.234', '1234'], ['de-DE', '12.5', '12.5'], ['de-DE', '1.234.567', '1234567'], ['de-DE', '0,125', '0.125'],
  ['es-ES', '1.206,5', '1206.5'], ['fr-FR', '1 234,50', '1234.50'], ['fr-FR', '1\u202f234,50', '1234.50'], ['de-CH', '1’234.50', '1234.50'],
  ['en-US', '1,234.50', '1234.50'], ['en-US', '1,234', '1234'], ['en-US', '12,50', '12.50'], ['en-US', '1234.567', '1234.567'], ['en-US', '0.125', '0.125'], ['en-IN', '12,34,567.5', '1234567.5'],
  ['en-US', '-3.75', '-3.75'], ['en-US', '.5', '0.5'], ['en-US', '12.', '12'], ['en-US', '-', ''], ['en-US', '', ''],
  ['sv-SE', '−5 482,48', '-5482.48'], ['nb-NO', '−5 482,48', '-5482.48'], ['ar-EG', '١٬٢٣٤٫٥', '1234.5'], ['fa-IR', '‎−۱۲٫۵', '-12.5'], ['en-GB', '£1,234', '1234'], ['de-DE', '12,50 €', '12.50'],
  ['ar-EG', '١٫٢٣٤', '1.234'], ['ar-EG', '1٫234', '1.234'], ['fa-IR', '۱٫۲۳۴', '1.234'], ['ar-EG', '1.234٫567', '1234.567'], ['ar-EG', '1٫2٫3', '1٫2٫3'], ['ar-EG', '1٫234.5', '1٫234.5'],
  ['en-US', '10,0000', '10,0000'], ['en-US', '1234,567', '1234,567'], ['en-US', '1,2345', '1,2345'], ['de-DE', '0.125', '0.125'],
  // Not certain: as typed, never another number.
  ...['1.234,56,7', '1,234,56', '1,2,3', '1.234.56', '(5)', '5-', '1-2', '1e-7', '1.5e+21', '5 million', '12 3', 'abc'].map(text => ['de-DE', text, text]),
])('%s: %s is stored as %s', (locale, typed, stored) => { expect(storedNumber(typed, locale)).toBe(stored); });

test('a stored number comes back the same after it was shown, in every language', () => {
  for (const locale of ['de-DE', 'en-US', 'fr-FR', 'es-ES', 'de-CH', 'en-IN', 'pt-BR', 'ar-EG', 'sv-SE']) for (const stored of ['1.234', '12.5', '1234.567', '0.125', '-3.750', '100', '1234', '999.999'])
    expect(storedNumber(typedNumber(stored, locale), locale)).toBe(stored);
  expect(typedNumber(2.5, 'de-DE')).toBe('2,5');
  expect(typedNumber(null)).toBe('');
  expect(typingNumber('3.7x', '3.7')).toBe('3.7'); expect(typingNumber('3.75', '3.7')).toBe('3.75');
  expect(typingNumber('about 5 million', '')).toBe('about 5 million'); // pasted: seen whole, and refused by Pega
});
