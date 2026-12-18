import { fieldValue } from './class-rows-interaction';
import { DoorFormField } from './door-form.component';

describe('door-form fieldValue (cpc A7)', () => {
  // typed as the door-form fields they are: an object literal passed straight to fieldValue({type?}) fails TS2353 (excess
  // property check) and that one error stopped the whole spec bundle from compiling
  const pitch: DoorFormField = { name: 'pitch', label: 'Pitch', type: 'number' };
  const name: DoorFormField = { name: 'name', label: 'Name' };

  it('sends a number field as a number, text as trimmed text', () => {
    expect(fieldValue(pitch, '1.5')).toBe(1.5);
    expect(fieldValue(pitch, ' ')).toBe('');
    expect(fieldValue(pitch, 'abc')).toBe('abc');
    expect(fieldValue(name, ' 10 ')).toBe('10');
  });
});
