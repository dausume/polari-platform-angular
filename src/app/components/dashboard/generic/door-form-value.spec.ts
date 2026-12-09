import { fieldValue } from './class-rows-interaction';

describe('door-form fieldValue (cpc A7)', () => {
  it('sends a number field as a number, text as trimmed text', () => {
    expect(fieldValue({ name: 'pitch', label: 'Pitch', type: 'number' }, '1.5')).toBe(1.5);
    expect(fieldValue({ name: 'pitch', label: 'Pitch', type: 'number' }, ' ')).toBe('');
    expect(fieldValue({ name: 'pitch', label: 'Pitch', type: 'number' }, 'abc')).toBe('abc');
    expect(fieldValue({ name: 'name', label: 'Name' }, ' 10 ')).toBe('10');
  });
});
