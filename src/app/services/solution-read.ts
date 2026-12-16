import { firstValueFrom } from 'rxjs';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';

/**
 * Backend-first door retirement (cea-3/4, 2026-12-10): a module door's GET/POST is now a seeded `<module>-run-read-*`
 * solution answering the door's exact payload. This runs one through the generic /executeSolutionStepped door and
 * hands back what the door's body was:
 *  - the read's answer, with the two keys the row path adds removed (`http_status`, the door's refusal status, and
 *    `_analysis`, the AnalysisCall's provenance);
 *  - a refusal resolves as the refusal body, as the door's error statuses did for these services (never a throw);
 *  - a run that did not complete (or errored) resolves as `{ok: false, refusal}`: `unreachable` plus the reason.
 * Inputs go as strings where the door took a query string, so the reads parse them exactly as before.
 */
export async function runRead(solutions: SolutionManagerService, solution: string,
                              inputs: Record<string, unknown>, unreachable: string): Promise<any> {
  let out: any;
  try {
    out = await firstValueFrom(solutions.executeSolutionStepped(solution, inputs, 'python_backend'));
  } catch (err: any) {
    return { ok: false, refusal: `${unreachable} (${err?.status ?? '?'})` };
  }
  const trace = out?.trace ?? {};
  const result = trace.finalReturnValue ?? trace.result;
  // An errored run (e.g. a writing read queued behind the single-writer lease) reports through `errorSummary`.
  if (!out?.success || trace.status === 'errored' || result === undefined || result === null) {
    const why = trace.errorSummary || trace.error || out?.error || solution + ' did not complete';
    return { ok: false, refusal: `${unreachable} (${String(why).trim()})` };
  }
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const { http_status: _status, _analysis: _provenance, ...body } = result;
    return body;
  }
  return result;
}

/** Query-string values as the door saw them: strings, empties dropped. */
export function queryInputs(params: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') { out[k] = String(v); }
  }
  return out;
}
