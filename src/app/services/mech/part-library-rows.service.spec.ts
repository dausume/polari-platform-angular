import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { PolariService } from '@services/polari-service';
import { CRUDEclassService } from '@services/crude-class-service';
import { PartLibraryRowsService, categoriesFromRows, groupsFromRows } from './part-library-rows.service';
import { PartCategoriesService } from './part-categories.service';
import { PartImplementationsService } from './part-implementations.service';

const BASE = 'http://backend.test';
const STEPPED = BASE + '/executeSolutionStepped';
const CLASSES = ['MechLibrarySource', 'MechLibraryCategory', 'MechLibrarySourcePart', 'MechLibraryDefinition',
  'MechImplementationGroup', 'MechImplementation'];

const sha = 'f'.repeat(64);
const ROWS: Record<string, any[]> = {
  MechLibrarySource: [
    { name: 'categories', ok: true, configured: true, scope_note: 'Source-first', refreshed_at: 't' },
    { name: 'implementations', ok: true, configured: true, refreshed_at: 't' },
  ],
  MechLibraryCategory: [
    { name: 'extrusions', listed: 'yes', priority: 2, title: 'Extrusions', description: 'd', in_scope_json: '[]', excluded_json: '["Motors"]',
      generator_ids_json: '["rectangular-tube"]', next_work_json: '[]', part_count: 0, source_definition_count: 0, definition_status: 'source-inventory-only' },
    { name: 'fasteners', listed: 'yes', priority: 1, title: 'Fasteners', description: 'd', in_scope_json: '["Screws"]', excluded_json: '["Motors"]',
      generator_ids_json: '["annular-spacer"]', next_work_json: '[]', part_count: 3, source_definition_count: 1, definition_status: 'definitions-available' },
  ],
  MechLibrarySourcePart: [
    { name: 'pd-101', listed: 'yes', category_ref: 'fasteners', position: 0, label: 'Spacer', source_pd: 101, occurrence_count: 3,
      status: 'math-defined', definition_ref: 'spacer-def', source_refs_json: '[]', limits_json: '["gap"]', definition_refs_json: '["spacer-def"]' },
    { name: 'pd-999', listed: 'no', category_ref: 'fasteners', position: 1, label: 'Dropped', source_pd: 999, occurrence_count: 1, status: 'needs-definition' },
  ],
  MechLibraryDefinition: [
    { name: 'spacer-def', listed: 'yes', category_ref: 'fasteners', position: 0, label: 'Spacer def', status: 'math-defined', coverage: 'whole', limits_json: '[]' },
  ],
  MechImplementationGroup: [
    { name: 'spacer', listed: 'yes', position: 0, body_json: JSON.stringify({ id: 'spacer', name: 'Spacer', family_ref: 'spacers',
      implementations: [{ id: 'cad', kind: 'source-cad', asset: { format: 'STEP', sha256: sha } }, { id: 'recipe', kind: 'recipe' }] }) },
    { name: 'old', listed: 'no', position: 1, body_json: '{"id":"old","implementations":[]}' },
  ],
  MechImplementation: [],
};

describe('parts library rebuilt from rows', () => {
  it('categories: listed rows only, priority order, the door payload shape', () => {
    const out = categoriesFromRows(ROWS);
    expect(out.ok).toBeTrue();
    expect(out.categories.map((c) => c.id)).toEqual(['fasteners', 'extrusions']);
    const f = out.categories[0];
    expect(f.parts.map((p) => p.id)).toEqual(['pd-101']);
    expect(f.parts[0].definition_ref).toBe('spacer-def');
    expect(f.in_scope).toEqual(['Screws']);
    expect(f.math_definitions![0].download_url).toBe('/api/mech/part-categories/fasteners/definitions/spacer-def');
  });
  it('groups: listed rows only, asset-backed implementations keep their download route', () => {
    const out = groupsFromRows(ROWS);
    expect(out.groups.map((g) => g.id)).toEqual(['spacer']);
    expect(out.groups[0].implementations[0].download_url).toBe('/api/mech/implementations/spacer/assets/cad');
    expect(out.groups[0].implementations[1].download_url).toBeUndefined();
  });
  it('a source that failed validation lists nothing', () => {
    const failed = { ...ROWS, MechLibrarySource: [{ name: 'categories', ok: false, configured: true }] };
    expect(categoriesFromRows(failed)).toEqual({ ok: false, configured: true, categories: [] });
    expect(groupsFromRows(failed).ok).toBeFalse();
  });
});

describe('parts library services through Polari doors (no library API)', () => {
  let http: HttpTestingController;
  let categories: PartCategoriesService;
  let implementations: PartImplementationsService;

  beforeEach(() => {
    const polari: any = { getBackendBaseUrl: () => BASE, getBackendBaseUrlForClass: () => BASE, backendRequestOptions: {}, classServices: {} };
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: [{ provide: PolariService, useValue: polari }] });
    http = TestBed.inject(HttpTestingController);
    const httpClient = TestBed.inject(HttpClient);
    polari.createServiceForClass = (name: string) => {
      const svc = new CRUDEclassService(httpClient, polari);
      svc.className = name;
      return svc;
    };
    categories = TestBed.inject(PartCategoriesService);
    implementations = TestBed.inject(PartImplementationsService);
  });
  afterEach(() => {
    http.expectNone((r) => r.url.includes('/api/mech/part-categories') || r.url.includes('/api/mech/implementations'));
    http.verify();
  });

  const tick = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  function serveRows(rows: Record<string, any[]>) {
    for (const name of CLASSES) {
      http.expectOne((r) => r.method === 'GET' && r.url === BASE + '/' + name).flush([{ [name]: [{ data: rows[name] || [] }] }]);
    }
  }
  function answer(solution: string, result: any) {
    const req = http.expectOne((r) => r.method === 'POST' && r.url === STEPPED && r.body.solutionName === solution);
    req.flush({ success: true, trace: { status: 'completed', finalReturnValue: result } });
    return req.request.body;
  }

  it('reads rows through CRUDE; both pages share one read', async () => {
    const a = categories.categories();
    const b = implementations.groups();
    await tick();
    serveRows(ROWS);
    expect((await a).map((c) => c.id)).toEqual(['fasteners', 'extrusions']);
    expect((await b).groups.length).toBe(1);
  });

  it('refreshes once when the library was never read', async () => {
    const a = categories.categories();
    await tick();
    serveRows({ MechLibrarySource: [{ name: 'categories', ok: false, refreshed_at: '' }, { name: 'implementations', ok: false, refreshed_at: '' }] });
    await tick();
    expect(answer('mech-run-library-refresh', { ok: true }).targetRuntime).toBe('python_backend');
    await tick();
    serveRows(ROWS);
    expect((await a).length).toBe(2);
  });

  it('downloads a definition and a hash-checked asset through their solutions', async () => {
    const def = categories.definition({ id: 'fasteners' } as any,
      { id: 'spacer-def', download_url: '/api/mech/part-categories/fasteners/definitions/spacer-def' } as any);
    await tick();
    expect(answer('mech-run-library-definition', { ok: true, text: '{"length_mm":2}' }).inputParams)
      .toEqual({ category: 'fasteners', definition: 'spacer-def' });
    expect(await def).toEqual({ length_mm: 2 });

    const bytes = new Uint8Array([1, 2, 3]);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
    const node: any = { id: 'cad', download_url: '/api/mech/implementations/spacer/assets/cad', asset: { sha256: digest } };
    const blob = implementations.asset({ id: 'spacer' } as any, node);
    await tick();
    answer('mech-run-library-asset', { ok: true, content_type: 'application/octet-stream', data_base64: btoa('\u0001\u0002\u0003') });
    expect(new Uint8Array(await (await blob).arrayBuffer())).toEqual(bytes);

    const bad = implementations.asset({ id: 'spacer' } as any, { ...node, asset: { sha256: 'a'.repeat(64) } });
    await tick();
    answer('mech-run-library-asset', { ok: true, data_base64: btoa('\u0001\u0002\u0003') });
    await expectAsync(bad).toBeRejectedWithError(/checksum/);
  });

  it('a refused download keeps the error shape the component reads', async () => {
    const def = categories.definition({ id: 'fasteners' } as any,
      { id: 'x', download_url: '/api/mech/part-categories/fasteners/definitions/x' } as any);
    await tick();
    answer('mech-run-library-definition', { ok: false, status: 404, error: 'Mechanical definition not found.' });
    try { await def; fail('expected refusal'); } catch (e: any) { expect(e.status).toBe(404); expect(e.error.error).toContain('not found'); }
  });
});
