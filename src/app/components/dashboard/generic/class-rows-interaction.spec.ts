import { fixedText, clickIsOnControl, fieldText, hasBlankParam, nextSelection, percentText, searchRows } from './class-rows-interaction';

describe('class-rows-interaction (fsc-3)', () => {
  it('hasBlankParam: an unpicked scope leaves an empty value in the query', () => {
    expect(hasBlankParam('/api/x?mission=m&solution=&profile=p')).toBeTrue();
    expect(hasBlankParam('/api/x?solution=')).toBeTrue();
    expect(hasBlankParam('/api/x?mission=m&solution=s1')).toBeFalse();
    expect(hasBlankParam('/api/x')).toBeFalse();
    expect(hasBlankParam('')).toBeFalse();
    expect(hasBlankParam('/api/firmware-score-profiles//terms?rev=r')).toBeTrue();
    expect(hasBlankParam('/api/firmware-score-profiles/p1/terms?rev=r')).toBeFalse();
    expect(hasBlankParam('https://api.example/api/x?a=1')).toBeFalse();
  });

  it('nextSelection: a click selects, a second click on the same row clears (click-toggle rule)', () => {
    const row = { solution: 's1' };
    expect(nextSelection(row, 'solution', '')).toBe('s1');
    expect(nextSelection(row, 'solution', 's2')).toBe('s1');
    expect(nextSelection(row, 'solution', 's1')).toBe('');
  });

  it('nextSelection: a row without the field selects nothing', () => {
    expect(nextSelection({}, 'solution', 's1')).toBe('');
  });

  it('fieldText: missing and null are empty, numbers are text', () => {
    expect(fieldText({ a: null }, 'a')).toBe('');
    expect(fieldText({}, 'a')).toBe('');
    expect(fieldText({ a: 0 }, 'a')).toBe('0');
  });

  it('clickIsOnControl: a link or button inside the row is a control, a plain cell is not', () => {
    const cell = document.createElement('td');
    const link = document.createElement('a');
    cell.appendChild(link);
    expect(clickIsOnControl(link)).toBeTrue();
    const box = document.createElement('input');
    cell.appendChild(box);
    expect(clickIsOnControl(box)).toBeTrue();
    expect(clickIsOnControl(cell)).toBeFalse();
    expect(clickIsOnControl(null)).toBeFalse();
  });

  it('fixedText: one decimal by default, the asked number of decimals, and anything not a number as it came', () => {
    expect(fixedText('99.9535')).toBe('100.0');
    expect(fixedText('99.9535', '1')).toBe('100.0');
    expect(fixedText('3.14159', '2')).toBe('3.14');
    expect(fixedText('7', '0')).toBe('7');
    expect(fixedText('0.04', undefined)).toBe('0.0');
    expect(fixedText('n/a')).toBe('n/a');
    expect(fixedText('')).toBe('');
  });

  it('cpc A4 searchRows: every word must appear in some shown column, case-insensitive', () => {
    const rows = [{ id: 'iso4762-M3x12', name: 'ISO 4762 M3x12', family: 'iso4762' }, { id: 'iso4032-M3', name: 'ISO 4032 M3', family: 'iso4032' }];
    expect(searchRows(rows, ['id', 'name'], '').length).toBe(2);
    expect(searchRows(rows, ['id', 'name'], 'm3 4762').map((r) => r.id)).toEqual(['iso4762-M3x12']);
    expect(searchRows(rows, ['name'], 'iso4032').length).toBe(0);   // family not shown -> not searched
  });

  it('cpc A6 percentText: fraction to percent, non-numbers unchanged', () => {
    expect(percentText('0.4567', undefined)).toBe('45.7%');
    expect(percentText('1', '0')).toBe('100%');
    expect(percentText('n/a', undefined)).toBe('n/a');
  });

  it('cpc A3 hasBlankParam ignores a solution path\'s #pick', () => {
    expect(hasBlankParam('solution:mech-run-bench-inspect?part=#features')).toBeTrue();
    expect(hasBlankParam('solution:mech-run-bench-inspect?part=iso4762-M3x12#features')).toBeFalse();
  });
});
