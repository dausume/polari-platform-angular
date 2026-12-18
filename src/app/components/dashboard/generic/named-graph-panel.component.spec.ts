import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { SimpleChange } from '@angular/core';
import { of } from 'rxjs';
import { NamedGraphPanelComponent } from './named-graph-panel.component';
import { ApiStructuredPanelComponent } from './api-structured-panel.component';
import { GraphDefinitionService } from '@services/graph/graph-definition.service';
import { PolariService } from '@services/polari-service';

describe('NamedGraphPanelComponent: solution data paths and page scope', () => {
  let posts: any[];
  let gets: string[];
  let reply: any;
  const config: any = { name: 'axf-srm-torque-speed', source_class: 'MotorDesignDefinition', renderStyle: 'lineY' };

  beforeEach(() => {
    posts = []; gets = [];
    reply = { success: true, trace: { finalReturnValue: { status: 'ok', curve: [{ speed_rps: 0, torque_nm: 0.026 }, { speed_rps: 0.5, torque_nm: 0.026 }] } } };
    TestBed.configureTestingModule({
      imports: [NamedGraphPanelComponent, ApiStructuredPanelComponent],
      providers: [
        { provide: HttpClient, useValue: {
          post: (u: string, b: any) => { posts.push([u, b]); return of(reply); },
          get: (u: string) => { gets.push(u); return of({ ok: true, rows: [{ x: 1 }] }); } } },
        { provide: PolariService, useValue: { getBackendBaseUrl: () => '', backendRequestOptions: {} } },
        { provide: GraphDefinitionService, useValue: { loadConfigByName: () => of(config) } },
      ],
    });
    // the renderer itself is not under test here
    TestBed.overrideComponent(NamedGraphPanelComponent, { set: { template: '<div></div>' } });
  });

  function make(dataPath: string) {
    const f = TestBed.createComponent(NamedGraphPanelComponent);
    f.componentInstance.graphName = 'axf-srm-torque-speed';
    f.componentInstance.dataPath = dataPath;
    f.componentInstance.ngOnInit();
    return f.componentInstance;
  }

  it('charts the picked array of a solution answer, sending the inputs typed', () => {
    const c = make('solution:motors-run-axf-srm-card?design=axf-srm-6s4r-lam05-mild&write=no#curve');
    expect(posts.length).toBe(1);
    expect(posts[0][0]).toBe('/executeSolutionStepped');
    expect(posts[0][1].inputParams).toEqual({ design: 'axf-srm-6s4r-lam05-mild', write: 'no' });
    expect(c.rows.length).toBe(2);
    expect(c.rows[1].torque_nm).toBe(0.026);
    expect(c.loading).toBeFalse();
  });

  it('waits without asking while the scope is blank, then loads when the page fills it', () => {
    const c = make('solution:motors-run-axf-srm-card?design=&write=no#curve');
    expect(c.waiting).toBeTrue();
    expect(posts.length).toBe(0);
    const next = 'solution:motors-run-axf-srm-card?design=axf-srm-6s4r-steel&write=no#curve';
    c.dataPath = next;
    c.ngOnChanges({ dataPath: new SimpleChange('x', next, false) });
    expect(c.waiting).toBeFalse();
    expect(posts.length).toBe(1);
    expect(c.rows.length).toBe(2);
  });

  it('shows a refused run as its words (an ok:false answer, a why)', () => {
    reply = { success: true, trace: { finalReturnValue: { ok: false, verdict: 'refused', why: 'no MotorDesignDefinition x' } } };
    const c = make('solution:motors-run-axf-srm-card?design=x#curve');
    expect(c.refusal).toContain('no MotorDesignDefinition x');
    expect(c.rows).toEqual([]);
  });

  it('a plain GET dataPath still reads {rows}', () => {
    const c = make('/api/some/rows');
    expect(gets).toEqual(['/api/some/rows']);
    expect(c.rows).toEqual([{ x: 1 }]);
  });

  it('api-structured-panel shows emptyText and asks nothing while its scope is blank', () => {
    const f = TestBed.createComponent(ApiStructuredPanelComponent);
    f.componentInstance.path = 'solution:motors-run-axf-assembly-check?design=';
    f.componentInstance.emptyText = 'Pick a design above.';
    f.detectChanges();
    expect(posts.length).toBe(0);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Pick a design above.');
  });
});
