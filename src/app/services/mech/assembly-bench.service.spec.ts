import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { PolariService } from '@services/polari-service';
import { CRUDEclassService } from '@services/crude-class-service';
import { AssemblyBenchService, BenchDesign, BenchRefusal } from './assembly-bench.service';

const BASE = 'http://backend.test';
const STEPPED = BASE + '/executeSolutionStepped';
const CRUDE = BASE + '/MechBenchDesign';

/** The Bench reaches the backend ONLY through Polari's generic doors: /executeSolutionStepped and CRUDE. */
describe('AssemblyBenchService through Polari doors (no Bench API)', () => {
  let service: AssemblyBenchService;
  let http: HttpTestingController;
  const design: BenchDesign = { id: 'rack', name: 'Rack', parts: [{ id: 'a', part: 'p1' }], steps: [] };

  beforeEach(() => {
    const polari: any = {
      getBackendBaseUrl: () => BASE,
      getBackendBaseUrlForClass: () => BASE,
      backendRequestOptions: {},
      classServices: {} as Record<string, CRUDEclassService>,
    };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: PolariService, useValue: polari }],
    });
    http = TestBed.inject(HttpTestingController);
    const httpClient = TestBed.inject(HttpClient);
    // a real CRUDE class service over the testing HttpClient: the Bench reads rows the way every Polari page does
    polari.createServiceForClass = (name: string) => {
      const svc = new CRUDEclassService(httpClient, polari);
      svc.className = name;
      return svc;
    };
    service = TestBed.inject(AssemblyBenchService);
  });

  afterEach(() => http.verify());

  function answer(solution: string, result: any, success = true) {
    const req = http.expectOne((r) => r.method === 'POST' && r.url === STEPPED && r.body.solutionName === solution);
    req.flush({ success, solutionName: solution, trace: { status: 'completed', finalReturnValue: result } });
    return req.request.body;
  }

  it('runs each operation as its mech-run-bench-* solution', async () => {
    const parts = service.parts();
    answer('mech-run-bench-parts', { ok: true, parts: [{ id: 'p1' }] });
    expect((await parts).parts.length).toBe(1);

    const saved = service.save(design, 0);
    const body = answer('mech-run-bench-save', { ok: true, revision: 1, objects: {}, process: {} });
    expect(body.inputParams).toEqual({ design, revision: 0 });
    expect(body.targetRuntime).toBe('python_backend');
    expect((await saved).revision).toBe(1);

    const fixture = service.fixture({ major_diameter: 8 });
    expect(answer('mech-run-bench-fixture', { ok: true, screw: {}, insert: {} }).inputParams).toEqual({
      params: { major_diameter: 8 },
    });
    await fixture;
  });

  it('turns a refusal into the error shape the component reads (e.error.error)', async () => {
    const saved = service.save(design, 0);
    answer('mech-run-bench-save', { ok: false, status: 409, error: 'A newer revision exists. Reopen it before saving.' });
    await expectAsync(saved).toBeRejectedWith(jasmine.any(BenchRefusal));
    try {
      await saved;
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.error.error).toContain('newer revision');
    }
  });

  it('lists and loads saved designs from MechBenchDesign rows through CRUDE', async () => {
    const row = { id: 'x1', name: 'rack', display_name: 'Rack', revision: 2, body_json: JSON.stringify(design), objects_json: '{"MechAssembly":[]}' };
    const draft = { id: 'x2', name: 'draft', display_name: 'Draft', revision: 0, body_json: '{}', objects_json: '{}' };

    const list = service.list();
    http.expectOne((r) => r.method === 'GET' && r.url === CRUDE).flush([{ MechBenchDesign: [{ data: [row, draft] }] }]);
    expect((await list).designs).toEqual([{ id: 'rack', name: 'Rack', revision: 2 }]);

    const loaded = service.load('rack');
    http.expectOne((r) => r.method === 'GET' && r.url === CRUDE + '?name=rack').flush([{ MechBenchDesign: [{ data: [row] }] }]);
    await Promise.resolve();
    await Promise.resolve();
    const body = answer('mech-run-bench-compile', { ok: true, objects: { MechAssembly: [] }, process: { operations: [] } });
    expect(body.inputParams.objects).toEqual({ MechAssembly: [] });
    const result = await loaded;
    expect(result.revision).toBe(2);
    expect(result.design).toEqual(design);
    expect(result.process).toEqual({ operations: [] });
  });

  it('never calls a /api/mech/assembly-bench door', async () => {
    const parts = service.parts();
    answer('mech-run-bench-parts', { ok: true, parts: [] });
    await parts;
    http.expectNone((r) => r.url.includes('/api/mech/assembly-bench'));
  });
});
