import { isQueued, queueDelay, isSolutionPath, parseSolutionPath, payloadRows, pickPath, queryValue, solutionPayload } from './data-source';
import { hasBlankParam } from './class-rows-interaction';
import { scopeValue } from './class-rows-action-run';

describe('data-source (cpc A3: solution-backed panel data)', () => {
  it('tells a solution path from a GET door', () => {
    expect(isSolutionPath('solution:mech-run-bench-parts')).toBeTrue();
    expect(isSolutionPath('/api/board/boards/readiness')).toBeFalse();
  });

  it('parses name, typed inputs and the pick path', () => {
    const s = parseSolutionPath('solution:mech-run-bench-inspect?part=nut%20m3&n=2&flag=true&ids=%5B%22a%22%5D#inspection.rows');
    expect(s.name).toBe('mech-run-bench-inspect');
    expect(s.inputs).toEqual({ part: 'nut m3', n: 2, flag: true, ids: ['a'] });
    expect(s.pick).toBe('inspection.rows');
  });

  it('keeps text that only looks numeric-ish as text', () => {
    expect(queryValue('M3x12')).toBe('M3x12');
    expect(queryValue('007a')).toBe('007a');
    expect(queryValue('1.5')).toBe(1.5);
  });

  it('an empty input still means "nothing picked yet"', () => {
    expect(hasBlankParam('solution:mech-run-bench-inspect?part=')).toBeTrue();
    expect(hasBlankParam('solution:mech-run-bench-inspect?part=x')).toBeFalse();
  });

  it('reads finalReturnValue, descends the pick, and turns refusals into {ok:false}', () => {
    const out = { success: true, trace: { finalReturnValue: { ok: true, parts: [{ id: 'a' }] } } };
    expect(solutionPayload(out, 'parts')).toEqual([{ id: 'a' }]);
    expect(solutionPayload(out, '')).toEqual(out.trace.finalReturnValue);
    expect(solutionPayload({ success: true, trace: { finalReturnValue: { ok: false, error: 'no part' } } }, 'parts'))
      .toEqual({ ok: false, error: 'no part' });
    expect(solutionPayload({ success: false, trace: { error: 'boom' } }, '')).toEqual({ ok: false, error: 'boom' });
    expect(pickPath({ a: [{ b: 1 }] }, 'a.0.b')).toBe(1);
  });

  it('then_scope.from reads a top field, a dot-path, or inside finalReturnValue', () => {
    const res = { name: 'x', trace: { finalReturnValue: { ok: true, screw: { id: 'fx-1' } } } };
    expect(scopeValue(res, 'name')).toBe('x');
    expect(scopeValue(res, 'trace.finalReturnValue.screw.id')).toBe('fx-1');
    expect(scopeValue(res, 'screw.id')).toBe('fx-1');
    expect(scopeValue(res, 'nope')).toBeUndefined();
  });

  it('payloadRows: arrays, {rows}, one solution object, plain values', () => {
    expect(payloadRows([{ a: 1 }], false)).toEqual([{ a: 1 }]);
    expect(payloadRows({ rows: [{ a: 1 }] }, false)).toEqual([{ a: 1 }]);
    expect(payloadRows({ id: 'p' }, true)).toEqual([{ id: 'p' }]);
    expect(payloadRows({ id: 'p' }, false)).toEqual([]);
    expect(payloadRows(['op-1', 'op-2'], true)).toEqual([{ value: 'op-1' }, { value: 'op-2' }]);
  });

  it('a run queued by the single-writer policy is resubmitted, a refusal is not', () => {
    expect(isQueued({ success: true, trace: { status: 'errored', errorSummary: "queued by the single-writer policy: lease held by 'run-x'" } })).toBeTrue();
    expect(isQueued({ success: true, trace: { finalReturnValue: { ok: false, error: 'Unknown part' } } })).toBeFalse();
    expect(queueDelay(0)).toBe(250);
    expect(queueDelay(20)).toBe(2000);
    expect(solutionPayload({ success: true, trace: { errorSummary: 'boom' } }, '').error).toBe('boom');
  });
});
