/**
 * cea-3/4 frontend regression, no browser: the REAL MotorsService / MagneticsService / SolutionManagerService code,
 * bundled for node with a fetch-backed HttpClient, against a live backend. Same cases as
 * src/app/services/door-retirement.integration.spec.ts (door-retirement.cases.ts).
 *
 *   node_modules/.bin/esbuild scripts/test-door-retirement.ts --bundle --platform=node --tsconfig=tsconfig.json \
 *     --outfile=<tmp>/door-retirement.js && BACKEND_URL=http://localhost:3000 node <tmp>/door-retirement.js
 *
 * Exit 0 = every case's contract holds (and parity holds wherever the door still answers).
 */
import 'reflect-metadata';
import { from, Observable } from 'rxjs';
import { SolutionManagerService } from '../src/app/services/no-code-services/solution-manager.service';
import { MotorsService } from '../src/app/services/motors.service';
import { MagneticsService } from '../src/app/services/magnetics.service';
import { contractProblems, discover, doorRetired, READ_CASES, sameJson, Services } from '../src/app/services/door-retirement.cases';

const backend = (process.env['BACKEND_URL'] || 'http://localhost:3000').replace(/\/$/, '');

async function call(method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> {
  const r = await fetch(url, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
                               body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let parsed: any = text;
  try { parsed = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body: parsed };
}

/** The slice of HttpClient SolutionManagerService.executeSolutionStepped uses (an error status throws, as Angular's). */
const http = {
  post: (url: string, body: unknown): Observable<any> => from(call('POST', url, body).then(r => {
    if (r.status >= 400) { throw Object.assign(new Error('HTTP ' + r.status), { status: r.status, error: r.body }); }
    return r.body;
  })),
} as any;

async function main(): Promise<void> {
  const solutions = new SolutionManagerService(http, { getBackendBaseUrl: () => backend, backendRequestOptions: {} } as any);
  const services: Services = { motors: new MotorsService(solutions), magnetics: new MagneticsService(solutions) };
  const found = await discover(services);
  let failed = 0, parity = 0, retired = 0;
  const missing = Object.entries(found).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) { console.log('FAIL discovery: no', missing.join(', ')); failed++; }
  for (const c of READ_CASES) {
    const t = Date.now();
    let body: any;
    try { body = await c.call(services, found); } catch (e: any) { body = undefined; console.log('  threw:', e?.message); }
    const problems = contractProblems(c, body);
    const d = c.door(found);
    const door = await call(d.method, backend + d.path, d.body);
    let note = '';
    if (doorRetired(door.status, door.body)) { retired++; note = 'door retired'; }
    else if (sameJson(body, door.body)) { parity++; note = 'parity'; }
    else { problems.push('service body differs from the door body'); }
    if (problems.length) { failed++; }
    console.log(`${problems.length ? 'FAIL' : 'PASS'} ${c.name} [${note}] ${((Date.now() - t) / 1000).toFixed(1)}s`
      + (problems.length ? '\n     ' + problems.join('\n     ') : ''));
  }
  console.log(`\n${READ_CASES.length - failed}/${READ_CASES.length} cases pass; parity with the door on ${parity}, door retired on ${retired}`);
  process.exit(failed ? 1 : 0);
}
main();
