/**
 * cpc A3 (Dustin 2026-12-08: convert bespoke pages, "expand capabilities as needed"): ONE way for a configured panel to read data -
 * either a backend GET path (as before) or what a seeded SOLUTION computes, so a page can list an analysis's output without a custom
 * GET door and without page-specific Angular.
 *
 *   solution:<solutionName>?<input>=<value>&...#<pick.path>
 *
 * Inputs come from the query part (URL-decoded; a value that parses as JSON - a number, true/false, an object or array - is sent
 * typed, anything else as text), so `{scope:key}` substitution works exactly as it does in a GET dataPath, and an empty `input=`
 * still means "nothing picked yet" (hasBlankParam). The call is POST /executeSolutionStepped (python_backend); the payload is the
 * solution's finalReturnValue, optionally descended to `#pick.path`. A failed run or `ok: false` reads as `{ok: false, error}`.
 * Unit-tested in data-source.spec.ts.
 */
import { HttpClient } from '@angular/common/http';
import { Observable, of, timer } from 'rxjs';
import { catchError, map, mergeMap } from 'rxjs/operators';
import { PolariService } from '@services/polari-service';

export interface SolutionPath { name: string; inputs: Record<string, any>; pick: string; }

/** True when the data path names a solution rather than a GET door. */
export function isSolutionPath(path: string): boolean {
  return /^solution:/.test(path || '');
}

/** A query value: JSON when it parses as a number / boolean / null / object / array, else the text itself. */
export function queryValue(text: string): any {
  const t = text.trim();
  if (/^(-?\d+(\.\d+)?([eE][-+]?\d+)?|true|false|null)$/.test(t) || /^[[{]/.test(t)) {
    try { return JSON.parse(t); } catch { return text; }
  }
  return text;
}

/** `solution:name?a=1&b=x#rows` -> {name, inputs: {a: 1, b: 'x'}, pick: 'rows'}. */
export function parseSolutionPath(path: string): SolutionPath {
  const body = (path || '').replace(/^solution:/, '');
  const hash = body.indexOf('#');
  const pick = hash < 0 ? '' : body.slice(hash + 1);
  const head = hash < 0 ? body : body.slice(0, hash);
  const q = head.indexOf('?');
  const name = decodeURIComponent(q < 0 ? head : head.slice(0, q));
  const inputs: Record<string, any> = {};
  if (q >= 0) {
    head.slice(q + 1).split('&').filter(Boolean).forEach((kv) => {
      const j = kv.indexOf('=');
      const key = decodeURIComponent(j < 0 ? kv : kv.slice(0, j));
      inputs[key] = j < 0 ? '' : queryValue(decodeURIComponent(kv.slice(j + 1)));
    });
  }
  return { name, inputs, pick };
}

/** Descend a dot-path ('a.b.0.c'); '' returns the value itself. */
export function pickPath(value: any, path: string): any {
  if (!path) { return value; }
  return path.split('.').filter(Boolean).reduce((v, k) => (v === null || v === undefined ? undefined : v[k]), value);
}

/** The payload a solution run answered: finalReturnValue (or the older `result`), picked; refusals as {ok: false, error}. */
export function solutionPayload(out: any, pick: string): any {
  const trace = out?.trace ?? {};
  const result = trace.finalReturnValue ?? trace.result ?? out?.displaySummary?.finalReturnValue;
  if (!out?.success || result === undefined || result === null) {
    return { ok: false, error: trace.error || trace.errorSummary || out?.error || 'The solution did not complete.' };
  }
  if (result && typeof result === 'object' && result.ok === false) {
    return { ok: false, error: result.error || result.refusal || result.why || 'Refused.' };
  }
  return pickPath(result, pick);
}

/** GET a backend path, or run the named solution; either way one payload. Errors from a GET are left to the caller's handler. */
export function fetchData(http: HttpClient, polari: PolariService, dataPath: string): Observable<any> {
  if (!isSolutionPath(dataPath)) {
    const url = /^https?:\/\//.test(dataPath) ? dataPath : polari.getBackendBaseUrl() + dataPath;
    return http.get<any>(url, polari.backendRequestOptions);
  }
  const s = parseSolutionPath(dataPath);
  const body = { solutionName: s.name, inputParams: s.inputs, targetRuntime: 'python_backend' };
  const post = () => http.post<any>(polari.getBackendBaseUrl() + '/executeSolutionStepped', body, polari.backendRequestOptions);
  // The single-writer policy QUEUES a run while another holds the lease; resubmitting adopts the queued entry and starts it
  // at the head (sim_queue.request_run_slot "retry-as-start"). A page firing several panels at once resubmits with backoff.
  const attempt = (n: number): Observable<any> => post().pipe(
    mergeMap((out) => (isQueued(out) && n < QUEUE_RETRIES ? timer(queueDelay(n)).pipe(mergeMap(() => attempt(n + 1))) : of(out))));
  return attempt(0).pipe(
    map((out) => solutionPayload(out, s.pick)),
    catchError((err) => of({ ok: false, error: err?.error?.error || err?.message || 'The solution call failed.' })),
  );
}

export const QUEUE_RETRIES = 40;

/** True when the run was queued behind another (single-writer policy), not refused. */
export function isQueued(out: any): boolean {
  const t = out?.trace ?? {};
  return /queued by the single-writer policy/.test(String(t.errorSummary || t.error || ''));
}

/** Backoff before resubmission n: 250 ms growing to 2 s. */
export function queueDelay(n: number): number {
  return Math.min(2000, 250 * Math.pow(1.5, n));
}

/** The rows a table shows for a payload: an array as-is, `{rows}` as its rows; for a SOLUTION payload a lone object is one row
 *  (an inspected part, a generated fixture). Plain values (a list of step ids) become `{value}` rows. */
export function payloadRows(payload: any, fromSolution: boolean): any[] {
  let rows: any[];
  if (Array.isArray(payload)) { rows = payload; }
  else if (payload && Array.isArray(payload.rows)) { rows = payload.rows; }
  else if (fromSolution && payload && typeof payload === 'object') { rows = [payload]; }
  else { rows = []; }
  return rows.map((r) => (r !== null && typeof r === 'object' ? r : { value: r }));
}
