import { actionRefusal, actionShown, failureWords, fillBody, fillPath, parseWeight, resultFile, rowEditable } from './class-rows-action';

describe('class-rows-action (fsc-3)', () => {
  const row = { profile: 'my-fast', term: 'wires', editable: true, seeded: false, name: 'fsc-fastest' };

  it('fillBody: {field} in keys and values comes from the row; "{value}" is the edited number itself', () => {
    const body = fillBody({ name: '{profile}', weights: { '{term}': '{value}' } }, row, 0.25);
    expect(body).toEqual({ name: 'my-fast', weights: { wires: 0.25 } });
    expect(typeof body.weights.wires).toBe('number');
  });

  it('fillBody: a text value around a field stays text, and arrays are templated', () => {
    expect(fillBody({ name: 'my-{name}', copy_of: '{name}', list: ['{term}'] }, row)).toEqual({ name: 'my-fsc-fastest', copy_of: 'fsc-fastest', list: ['wires'] });
  });

  it('fillBody: a field the row lacks becomes empty, never the word undefined', () => {
    expect(fillBody({ a: '{nope}' }, row)).toEqual({ a: '' });
  });

  it('fillPath: row fields are URL-encoded into the path', () => {
    expect(fillPath('/api/p/{name}/x', { name: 'a b/c' })).toBe('/api/p/a%20b%2Fc/x');
  });

  it('parseWeight: a number of 0 or more, else null', () => {
    expect(parseWeight('0.5')).toBe(0.5);
    expect(parseWeight(' 2 ')).toBe(2);
    expect(parseWeight('0')).toBe(0);
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('-1')).toBeNull();
    expect(parseWeight('Infinity')).toBeNull();
  });

  it('parseWeight signed (tmp-1): a negative number is kept, text and infinity still refused', () => {
    expect(parseWeight('-40', true)).toBe(-40);
    expect(parseWeight('-0.0039', true)).toBe(-0.0039);
    expect(parseWeight('abc', true)).toBeNull();
    expect(parseWeight('-Infinity', true)).toBeNull();
  });

  it('rowEditable: no enabling field means editable; otherwise the field must be truthy', () => {
    expect(rowEditable(row, '')).toBeTrue();
    expect(rowEditable(row, 'editable')).toBeTrue();
    expect(rowEditable({ editable: false }, 'editable')).toBeFalse();
    expect(rowEditable({ editable: 'false' }, 'editable')).toBeFalse();
    expect(rowEditable({}, 'editable')).toBeFalse();
  });

  it('actionShown: a Copy-to-edit button shows only on seeded rows', () => {
    const action = { path: '/x', show_when_field: 'seeded' };
    expect(actionShown({ seeded: true }, action)).toBeTrue();
    expect(actionShown({ seeded: false }, action)).toBeFalse();
    expect(actionShown({}, null)).toBeFalse();
  });

  it('failureWords: the door\'s own error text, else a plain sentence', () => {
    expect(failureWords({ error: { ok: false, error: 'profile is seeded: copy it' } })).toBe('profile is seeded: copy it');
    expect(failureWords({})).toBe('The change could not be saved.');
  });
  it('fillBody: a value that is exactly one {field} keeps the row field TYPE (booleans stay booleans)', () => {
    const body = fillBody({ solutionName: 'light-toggle', inputParams: { object: '{name}', led_on: '{led_on}', label: 'is {led_on}' } },
                          { name: 'uno-light', led_on: false });
    expect(body).toEqual({ solutionName: 'light-toggle', inputParams: { object: 'uno-light', led_on: false, label: 'is false' } });
  });
  it('actionRefusal: a 200 that carries a failure is not Done', () => {
    expect(actionRefusal({ success: true, displaySummary: { status: 'completed' } })).toBe('');
    expect(actionRefusal({ success: true, displaySummary: { status: 'errored' },
      trace: { steps: [{ status: 'completed' }, { status: 'errored', executionError: 'instanceRef did not resolve' }] } })).toBe('instanceRef did not resolve');
    expect(actionRefusal({ ok: false, error: 'no' })).toBe('no');
    expect(actionRefusal(null)).toBe('');
  });

  it('resultFile: the file a solution returned, text or base64 file, from displaySummary or trace; none -> null', () => {
    const text = resultFile({ displaySummary: { finalReturnValue: { ok: true, filename: 'd.json', content_type: 'application/json', text: '{"a":1}' } } });
    expect(text?.filename).toBe('d.json');
    expect(text?.contentType).toBe('application/json');
    expect(new TextDecoder().decode(text!.bytes)).toBe('{"a":1}');
    const bin = resultFile({ trace: { finalReturnValue: { filename: 'g/x.step', data_base64: btoa('ISO\u0001') } } });
    expect(bin?.filename).toBe('g_x.step');
    expect(bin?.contentType).toBe('application/octet-stream');
    expect(Array.from(bin!.bytes)).toEqual([73, 83, 79, 1]);
    expect(resultFile({ trace: { finalReturnValue: { ok: true } } })).toBeNull();
    expect(resultFile(null)).toBeNull();
  });
});
