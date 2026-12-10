import { of, throwError } from 'rxjs';
import { queryInputs, runRead } from './solution-read';

/** cea-3/4: runRead hands back the door's body from a `<module>-run-read-*` solution run (no backend needed). */
describe('runRead (door bodies from read solutions)', () => {
  const run = (response: any) => ({ executeSolutionStepped: jasmine.createSpy('exec').and.returnValue(response) }) as any;

  it('returns the read\'s answer without the row path\'s keys', async () => {
    const s = run(of({ success: true, trace: { finalReturnValue: { ok: true, n: 1, _analysis: { name: 'x' } } } }));
    expect(await runRead(s, 'motors-run-read-designs', { a: '1' }, 'off')).toEqual({ ok: true, n: 1 });
    expect(s.executeSolutionStepped).toHaveBeenCalledWith('motors-run-read-designs', { a: '1' }, 'python_backend');
  });

  it('resolves a refusal as the door\'s refusal body (no http_status), never a throw', async () => {
    const s = run(of({ success: true, trace: { finalReturnValue: { ok: false, refusal: 'no design', http_status: 404 } } }));
    expect(await runRead(s, 'x', {}, 'off')).toEqual({ ok: false, refusal: 'no design' });
  });

  it('a run that did not complete, or an unreachable backend, resolves as a worded refusal', async () => {
    const failed = await runRead(run(of({ success: false, trace: { error: 'boom' } })), 'x', {}, 'module off');
    expect(failed.ok).toBeFalse();
    expect(failed.refusal).toContain('module off');
    expect(failed.refusal).toContain('boom');
    const down = await runRead(run(throwError(() => ({ status: 502 }))), 'x', {}, 'module off');
    expect(down).toEqual({ ok: false, refusal: 'module off (502)' });
  });

  it('an errored run (queued behind the single-writer lease) refuses with its errorSummary', async () => {
    const queued = await runRead(run(of({ success: true, trace: { status: 'errored', finalReturnValue: null,
      errorSummary: 'queued by the single-writer policy: not at the queue head ' } })), 'x', {}, 'module off');
    expect(queued).toEqual({ ok: false, refusal: 'module off (queued by the single-writer policy: not at the queue head)' });
  });

  it('query inputs go as strings, empties dropped (the door\'s query string)', () => {
    expect(queryInputs({ pulses: 4, alternating: false, design: '', scene: undefined, steps: 0 }))
      .toEqual({ pulses: '4', alternating: 'false', steps: '0' });
  });
});
