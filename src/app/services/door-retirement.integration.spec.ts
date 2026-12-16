/**
 * cea-3/4 frontend regression: MotorsService / MagneticsService through their seeded solutions, against a REAL backend
 * (fullstack mode: `npm run test:fullstack` / docker-compose.test.yml with TEST_MODE=fullstack). Self-skips otherwise.
 * Cases + checks: door-retirement.cases.ts (also run by scripts/test-door-retirement.ts, no browser needed).
 */
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpClientModule } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PolariService } from '@services/polari-service';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';
import { MotorsService } from '@services/motors.service';
import { MagneticsService } from '@services/magnetics.service';
import { contractProblems, Discovered, discover, doorRetired, READ_CASES, sameJson, Services } from './door-retirement.cases';

const fullstack = (window as any)['__TEST_MODE__'] === 'fullstack';
const backend = String((window as any)['__BACKEND_URL__'] || 'http://localhost:3000').replace(/\/$/, '');
const describeIfFullstack = fullstack ? describe : xdescribe;

describeIfFullstack('door retirement: motors + magnetics services answer from solutions (live backend)', () => {
  let services: Services;
  let http: HttpClient;
  let found: Discovered;

  beforeAll(async () => {
    jasmine.DEFAULT_TIMEOUT_INTERVAL = 300000;
    TestBed.configureTestingModule({
      imports: [HttpClientModule],
      providers: [{ provide: PolariService, useValue: { getBackendBaseUrl: () => backend, backendRequestOptions: {} } },
                  SolutionManagerService, MotorsService, MagneticsService],
    });
    services = { motors: TestBed.inject(MotorsService), magnetics: TestBed.inject(MagneticsService) };
    http = TestBed.inject(HttpClient);
    found = await discover(services);
  });

  it('discovers the seeded rows the cases read', () => {
    expect(found.clockView).toBeTruthy();
    expect(found.part).toBeTruthy();
    expect(found.fieldView).toBeTruthy();
    expect(found.fieldViewGroup).toBeTruthy();
  });

  for (const c of READ_CASES) {
    it(c.name, async () => {
      const body = await c.call(services, found);
      expect(contractProblems(c, body)).toEqual([]);
      const d = c.door(found);
      const res: any = await firstValueFrom(d.method === 'GET'
        ? http.get(backend + d.path, { observe: 'response' })
        : http.post(backend + d.path, d.body, { observe: 'response' })).catch((e: any) => e);
      const status = res?.status ?? 0, doorBody = res?.body ?? res?.error;
      if (doorRetired(status, doorBody)) { return; }            // the door is gone: parity no longer applies
      expect(sameJson(body, doorBody)).withContext('service body equals the door body').toBeTrue();
    }, 300000);
  }
});
