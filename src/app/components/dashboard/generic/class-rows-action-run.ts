/**
 * The ONE place a configured RowActionConfig is executed (class-rows-table's edit boxes + row button, the `cards` item's card button, the
 * picker's modal): fill path + body from the row (class-rows-action.ts), one POST/PUT, read a refusal out of a 200, then on success set the
 * optional `then_scope`, save the returned file when `then_download` (resultFile), and bump page scope `rev` so every table/cards item whose door carries `rev=r{scope:rev}` fetches again.
 * Unit-tested through class-rows-action-run.spec.ts and the components that call it.
 */
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PolariService } from '@services/polari-service';
import { DisplayEventsService } from '@services/no-code-services/display-events.service';
import { pickPath } from './data-source';
import { RowActionConfig, actionRefusal, failureWords, fillBody, fillPath, resultFile } from './class-rows-action';

/** What happened: `ok` + the response (success) or the words for the refusal / failure. */
export interface ActionOutcome { ok: boolean; message: string; response?: any; }

export function runRowAction(
  http: HttpClient, polari: PolariService, events: DisplayEventsService,
  action: RowActionConfig, row: any, value?: number,
): Observable<ActionOutcome> {
  const url = polari.getBackendBaseUrl() + fillPath(action.path, row);
  const body = fillBody(action.body_template ?? {}, row, value);
  const req = (action.method || 'POST').toUpperCase() === 'PUT'
    ? http.put<any>(url, body, polari.backendRequestOptions)
    : http.post<any>(url, body, polari.backendRequestOptions);
  return req.pipe(
    map((res: any): ActionOutcome => {
      const refused = actionRefusal(res);
      if (refused) { return { ok: false, message: refused, response: res }; }          // a 200 that carries a failure is not "Done."
      const scoped = action.then_scope ? scopeValue(res, action.then_scope.from) : undefined;
      if (action.then_scope && scoped !== undefined && scoped !== null) {
        events.dispatch({ name: 'setScope', payload: { key: action.then_scope.key, value: String(scoped) }, sourceState: '', channel: 'frontend' });
      }
      if (action.then_download) {
        const file = resultFile(res);
        if (!file) { return { ok: false, message: 'The action returned no file.', response: res }; }
        saveFile(file.filename, file.contentType, file.bytes);
      }
      events.dispatch({ name: 'setScope', payload: { key: 'rev', value: String(Date.now()) }, sourceState: '', channel: 'frontend' });
      return { ok: true, message: '', response: res };
    }),
    catchError((err: any) => of<ActionOutcome>({ ok: false, message: failureWords(err) })),
  );
}

/** Save bytes as a browser download. */
export function saveFile(filename: string, contentType: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: contentType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);          // Firefox saves an anchor's download only while it is in the document
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);   // freed after the browser has read the blob (0 ms can cancel it)
}

/** cpc A3: the value `then_scope.from` names - a top-level response field as before, else a dot-path into the response, else the same
 *  dot-path inside a solution's finalReturnValue (`screw.id` after mech-run-bench-fixture). */
export function scopeValue(res: any, from: string): any {
  if (!res || !from) { return undefined; }
  if (res[from] !== undefined) { return res[from]; }
  const direct = pickPath(res, from);
  if (direct !== undefined) { return direct; }
  return pickPath(res?.displaySummary?.finalReturnValue ?? res?.trace?.finalReturnValue, from);
}
