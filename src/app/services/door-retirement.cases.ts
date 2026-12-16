import { MotorsService } from '@services/motors.service';
import { MagneticsService } from '@services/magnetics.service';

/**
 * cea-3/4 frontend regression (2026-12-10): MotorsService / MagneticsService answer from the motors-run-read-* /
 * magnetics-run-read-* solutions instead of /api/motors and /api/magnetics. One case per service method (and a refusal
 * case per design-taking method), shared by the Karma fullstack spec (door-retirement.integration.spec.ts) and the
 * node runner (scripts/test-door-retirement.ts), against a live backend with the seeded rows.
 *
 * Every case checks the CONTRACT the components rely on, which must keep holding after the doors are deleted:
 *   - the call resolves (never throws), to an object;
 *   - an answer is not a refusal (`ok !== false`) and carries the case's key fields; a refusal case is `ok: false`
 *     with words (`refusal` or `error`);
 *   - the row path's own keys never leak into the body (`http_status`, `_analysis`).
 * While a door still answers, the case ALSO checks parity: the service's body equals the door's body for the same
 * request. Once the door is gone (falcon's route-not-found), parity is reported as skipped, not failed.
 */
export interface Services { motors: MotorsService; magnetics: MagneticsService; }

/** Row names discovered from the live backend before the cases run (so the cases follow the seeded data). */
export interface Discovered { clockView: string; clockScene: string; part: string; fieldView: string; fieldViewGroup: string; }

export interface DoorRequest { method: 'GET' | 'POST'; path: string; body?: unknown; }

export interface ReadCase {
  name: string;
  expect: 'answer' | 'refusal';
  keys?: string[];
  call: (s: Services, d: Discovered) => Promise<any>;
  door: (d: Discovered) => DoorRequest;
}

const M0 = 'clock-lavet-m0', M1 = 'reluctance-6s4p-m1', M2 = 'ferrite-pm-m2', NOPE = 'nope';
const get = (path: string): DoorRequest => ({ method: 'GET', path });
const enc = encodeURIComponent;

export const READ_CASES: ReadCase[] = [
  { name: 'motors.designs', expect: 'answer', keys: ['designs'],
    call: s => s.motors.designs(), door: () => get('/api/motors/designs') },
  { name: 'motors.clockSim M0 4 pulses alternating', expect: 'answer', keys: ['stepsTaken', 'clockComparison'],
    call: s => s.motors.clockSim(M0, 4, true), door: () => get(`/api/motors/clock-sim/${M0}?pulses=4&alternating=true`) },
  { name: 'motors.clockSim M0 3 pulses NOT alternating (the param the first row seed dropped)', expect: 'answer',
    call: s => s.motors.clockSim(M0, 3, false), door: () => get(`/api/motors/clock-sim/${M0}?pulses=3&alternating=false`) },
  { name: 'motors.clockSim refuses an M2 design', expect: 'refusal',
    call: s => s.motors.clockSim(M2, 4, true), door: () => get(`/api/motors/clock-sim/${M2}?pulses=4&alternating=true`) },
  ...([['torque', 'torque'], ['materials', 'materials'], ['parts', 'parts'], ['winding', 'winding'],
       ['windingSweep', 'winding-sweep'], ['drive', 'drive'], ['verifySummary', 'verify']] as const)
    .flatMap(([method, route]) => [
      ...[M0, M1, M2].map((design): ReadCase => ({
        // M0 is the Lavet clock stepper: no torque curve and no FOC drive - those two refuse it by design
        name: `motors.${method} ${design}`,
        expect: design === M0 && (method === 'torque' || method === 'drive') ? 'refusal' : 'answer',
        call: s => (s.motors as any)[method](design), door: () => get(`/api/motors/${route}/${design}`) })),
      { name: `motors.${method} refuses an unknown design`, expect: 'refusal',
        call: s => (s.motors as any)[method](NOPE), door: () => get(`/api/motors/${route}/${NOPE}`) } as ReadCase,
    ]),
  { name: 'motors.recordVerification refuses an unknown design (no row written)', expect: 'refusal',
    call: s => s.motors.recordVerification(NOPE, { kind: 'bench', stepsCommanded: 1, stepsTaken: 1 }),
    door: () => ({ method: 'POST', path: `/api/motors/verify/${NOPE}`, body: { kind: 'bench', stepsCommanded: 1, stepsTaken: 1 } }) },
  { name: 'motors.sequence m1-sequence M1 12 steps (clock-scene replay)', expect: 'answer',
    call: s => s.motors.sequence('m1-sequence', M1, 12), door: () => get(`/api/motors/m1-sequence/${M1}?steps=12`) },
  { name: 'motors.sequence m2-rotation M2 12 steps (clock-scene replay)', expect: 'answer',
    call: s => s.motors.sequence('m2-rotation', M2, 12), door: () => get(`/api/motors/m2-rotation/${M2}?steps=12`) },
  { name: 'motors.clockScene default scene', expect: 'answer', keys: ['layers'],
    call: (s, d) => s.motors.clockScene(d.clockScene), door: d => get(`/api/motors/clock-scene/${enc(d.clockScene)}`) },
  { name: 'motors.clockScene refuses an unknown view', expect: 'refusal',
    call: s => s.motors.clockScene(NOPE), door: () => get(`/api/motors/clock-scene/${NOPE}`) },
  { name: 'motors.clockViews', expect: 'answer', keys: ['views'],
    call: s => s.motors.clockViews(), door: () => get('/api/motors/clock-views') },
  { name: 'motors.clockView first view, no params', expect: 'answer',
    call: (s, d) => s.motors.clockView(d.clockView, {}), door: d => get(`/api/motors/clock-view/${enc(d.clockView)}`) },
  { name: 'motors.clockView first view, design M0', expect: 'answer',
    call: (s, d) => s.motors.clockView(d.clockView, { design: M0, component: '' }),
    door: d => get(`/api/motors/clock-view/${enc(d.clockView)}?design=${M0}`) },
  { name: 'motors.componentView first part of M0', expect: 'answer',
    call: (s, d) => s.motors.componentView(d.part, M0), door: d => get(`/api/motors/component-view/${enc(d.part)}?design=${M0}`) },
  { name: 'motors.goals', expect: 'answer', keys: ['goals'],
    call: s => s.motors.goals(), door: () => get('/api/motors/goals') },
  { name: 'magnetics.fieldViews', expect: 'answer',
    call: s => s.magnetics.fieldViews(), door: () => get('/api/magnetics/fieldviews') },
  { name: 'magnetics.fieldView first view', expect: 'answer',
    call: (s, d) => s.magnetics.fieldView(d.fieldView), door: d => get(`/api/magnetics/fieldview/${enc(d.fieldView)}`) },
  { name: 'magnetics.fieldView refuses an unknown view', expect: 'refusal',
    call: s => s.magnetics.fieldView(NOPE), door: () => get(`/api/magnetics/fieldview/${NOPE}`) },
  { name: 'magnetics.fieldViewGroup first group', expect: 'answer',
    call: (s, d) => s.magnetics.fieldViewGroup(d.fieldViewGroup),
    door: d => get(`/api/magnetics/fieldview-group/${enc(d.fieldViewGroup)}`) },
  { name: 'magnetics.fieldViewGroup refuses an unknown group', expect: 'refusal',
    call: s => s.magnetics.fieldViewGroup(NOPE), door: () => get(`/api/magnetics/fieldview-group/${NOPE}`) },
];

/** Row names for the cases, read through the services themselves. */
export async function discover(s: Services): Promise<Discovered> {
  const views = await s.motors.clockViews();
  const parts = await s.motors.parts(M0);
  const fv = await s.magnetics.fieldViews();
  const first = (xs: any, ...keys: string[]) => {
    const x = Array.isArray(xs) ? xs[0] : undefined;
    for (const k of keys) { if (x && typeof x[k] === 'string') { return x[k]; } }
    return typeof x === 'string' ? x : '';
  };
  const viewName = first(views?.views, 'name');
  return {
    clockView: viewName,
    clockScene: viewName,
    part: first(parts?.parts, 'part', 'name'),
    fieldView: first(fv?.views ?? fv?.fieldViews, 'name'),
    fieldViewGroup: first(fv?.groups ?? fv?.viewGroups, 'name'),
  };
}

/** The contract problems of one case's body ([] = holds). */
export function contractProblems(c: ReadCase, body: any): string[] {
  const out: string[] = [];
  if (!body || typeof body !== 'object') { return ['did not resolve to an object']; }
  for (const k of ['http_status', '_analysis']) { if (k in body) { out.push(`row-path key ${k} leaked into the body`); } }
  if (c.expect === 'answer') {
    if (body.ok === false) { out.push(`refused: ${body.refusal ?? body.error ?? JSON.stringify(body).slice(0, 160)}`); }
    for (const k of c.keys ?? []) { if (!(k in body)) { out.push(`missing key ${k}`); } }
  } else {
    if (body.ok !== false) { out.push('expected a refusal (ok: false)'); }
    if (!(body.refusal || body.error)) { out.push('refusal without words (refusal / error)'); }
  }
  return out;
}

/** Door retired = falcon's own route-not-found (a title, no ok), as opposed to a read's 404 refusal. */
export function doorRetired(status: number, body: any): boolean {
  return status === 404 && !!body && typeof body === 'object' && 'title' in body && !('ok' in body);
}

/** Deep JSON equality (key order ignored). */
export function sameJson(a: unknown, b: unknown): boolean {
  const norm = (v: any): any => Array.isArray(v) ? v.map(norm)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, norm(v[k])])) : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}
