import { TestBed } from '@angular/core/testing';
import { crudeInstances } from './crude-rows';
import { NamedGraphConfig } from '@models/graphs/NamedGraphConfig';
import { GraphRendererComponent } from '@components/graph-config/graph-renderer/graph-renderer';

/** aic-9: the class-backed graph path end to end - the backend's CRUDE envelope, unwrapped as embeddedGraph always
 *  has, drawn by the real graph-renderer from the seeded resources-training-trade-off GraphDefinition (copied
 *  verbatim from resources_page.SEED_RESOURCES_GRAPHS). */
describe('crudeInstances + the configured trade-off graph', () => {
  const seeded: any = {"id": "g1", "name": "resources-training-trade-off", "source_class": "TrainingPlanOption", "definition": "{\"graphConfig\": {\"renderStyle\": \"dot\", \"xDimension\": \"days\", \"yDimensions\": [\"usd\"], \"seriesColors\": [\"#2e6fbd\"], \"options\": {\"width\": 800, \"height\": 360, \"marginTop\": 20, \"marginRight\": 30, \"marginBottom\": 40, \"marginLeft\": 70, \"showLegend\": false, \"showGrid\": true, \"xLabel\": \"days of continuous running (buffered)\", \"yLabel\": \"cost, USD (buffered)\"}, \"aggregation\": {\"enabled\": false, \"strategy\": \"average\"}}}"};
  const option = (option: string, days: number, usd: number) => ({
    id: option, name: 'p|' + option, plan_name: 'p', option, kind: 'buy', hours: days * 24, days,
    time_text: days + ' days', usd, practical: 'practical', frontier: false, frontier_to_own: true,
    weighed_usd: 0, is_current: true, evaluated_at: '2026-12-28T15:45:00+00:00' });
  const rows = [option('a x1', 14.75, 3545.94), option('b x4', 7.61, 7211.98), option('c x4', 4.39, 20278.08)];
  const envelope = [{ TrainingPlanOption: [{ class: 'TrainingPlanOption', varsLimited: ['manager', 'inTree', 'branch'], data: rows }] }];

  it('reads every envelope shape to the same rows', () => {
    expect(crudeInstances(envelope, 'TrainingPlanOption')).toEqual(rows);
    expect(crudeInstances({ class: 'TrainingPlanOption', data: rows }, 'TrainingPlanOption')).toEqual(rows);
    expect(crudeInstances([{ class: 'TrainingPlanOption', data: rows }], 'TrainingPlanOption')).toEqual(rows);
    expect(crudeInstances(rows, 'TrainingPlanOption')).toEqual(rows);
    expect(crudeInstances({ data: rows }, '')).toEqual(rows);
    expect(crudeInstances(null, 'TrainingPlanOption')).toEqual([]);
  });

  it('the seeded definition parses to a dot graph of days against usd', () => {
    const gc = NamedGraphConfig.fromBackend(seeded).graphConfig;
    expect([gc.renderStyle, gc.xDimension, gc.yDimensions]).toEqual(['dot', 'days', ['usd']]);
    expect(gc.aggregation.enabled).toBeFalse();
  });

  async function draw(data: any[]): Promise<HTMLElement> {
    const f = TestBed.configureTestingModule({ imports: [GraphRendererComponent] }).createComponent(GraphRendererComponent);
    const c = f.componentInstance;
    c.config = NamedGraphConfig.fromBackend(seeded);
    c.instanceData = data;
    await c.ngOnChanges({ config: {} as any, instanceData: {} as any });
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('draws one dot per option row from the unwrapped envelope', async () => {
    const el = await draw(crudeInstances(envelope, 'TrainingPlanOption'));
    expect(el.querySelector('svg')).not.toBeNull();
    expect(el.querySelectorAll('svg circle').length).toBe(3);
  });

  it('the old fallback (the envelope handed over whole) drew no dots - the empty graph seen live', async () => {
    const el = await draw(envelope as any);
    expect(el.querySelectorAll('svg circle').length).toBe(0);
  });
});
