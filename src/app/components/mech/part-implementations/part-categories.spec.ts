import { BehaviorSubject } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { MechanicalCategory, PartCategoriesService, mechanicalCategories, groupsForCategory } from '@services/mech/part-categories.service';
import { PartImplementationGroup } from '@services/mech/part-implementations.service';
import { PartImplementationsComponent } from './part-implementations.component';

function category(id: string, generator: string): MechanicalCategory {
  return { id, title: id, priority: 1, description: 'Mechanical definition work', in_scope: [], excluded: [],
    generator_ids: [generator], part_count: 1, source_definition_count: 1, definition_status: 'source-recorded',
    parts: [{ id: 'part', name: 'Source part', source_pd: 2453242, occurrence_count: 2, status: 'needs-definition', source_refs: [], limits: ['Not checked'] }] };
}
function group(id: string, family: string): PartImplementationGroup {
  return { id, name: id, family_ref: family, variant_ref: '', component_ref: '', implementations: [], relations: [], comparisons: [], comparison_summary: [] };
}

describe('mechanical category pages', () => {
  it('keeps the seven-category order and excludes unrelated domain categories', () => {
    const fasteners = category('fasteners', 'annular-spacer');
    const mounts = category('mounts-brackets', 'structural-mount');
    const result = mechanicalCategories([category('motors', 'motor'), mounts, category('functional-hotend', 'hotend'), fasteners]);
    expect(result.map(c => c.id)).toEqual(['fasteners', 'mounts-brackets']);
    expect(result[0].parts[0].status).toBe('needs-definition');
    expect(result[0].definition_status).toBe('source-recorded');
  });
  it('shows only category generator families while retaining structural mounts', () => {
    const groups = [group('powered motor', 'motor'), group('motor mount', 'structural-mount'), group('heater', 'heater')];
    expect(groupsForCategory(groups, category('mounts-brackets', 'structural-mount')).map(g => g.id)).toEqual(['motor mount']);
    expect(groupsForCategory(groups, undefined)).toEqual([]);
  });
  it('refuses math definition links outside the category backend route', async () => {
    const http = { get: jasmine.createSpy('get') };
    const service = new PartCategoriesService(http as any, {} as any);
    await expectAsync(service.definition(category('fasteners', 'annular-spacer'), { id: 'screw', download_url: 'https://other/source' } as any)).toBeRejected();
    expect(http.get).not.toHaveBeenCalled();
  });
  it('selects the current category after loading and clears stale recipe selection on navigation', async () => {
    const params = new BehaviorSubject(convertToParamMap({ categoryId: 'fasteners' }));
    const data = new BehaviorSubject({ partMode: 'category' });
    let finish!: (categories: MechanicalCategory[]) => void;
    const categories = { categories: () => new Promise<MechanicalCategory[]>(resolve => finish = resolve) };
    const parts = { families: () => Promise.resolve([]) };
    const service = { groups: () => Promise.resolve({ configured: true, groups: [group('spacer', 'annular-spacer'), group('tube', 'rectangular-tube')] }) };
    const component = new PartImplementationsComponent({ paramMap: params, data } as any, service as any, parts as any, categories as any);
    const loading = component.ngOnInit();
    component.selectedRecipe = { family: 'annular-spacer' } as any;
    params.next(convertToParamMap({ categoryId: 'extrusions' }));
    expect(component.selectedRecipe).toBeUndefined();
    finish([category('fasteners', 'annular-spacer'), category('extrusions', 'rectangular-tube')]); await loading;
    expect(component.category?.id).toBe('extrusions');
    expect(component.visibleGroups.map(g => g.id)).toEqual(['tube']);
    params.next(convertToParamMap({ categoryId: 'motors' }));
    expect(component.category).toBeUndefined(); expect(component.visibleGroups).toEqual([]);
    component.mode = 'overview'; component.groups.push(group('powered motor', 'motor'));
    expect(component.visibleGroups.map(g => g.id)).toEqual(['spacer', 'tube']);
    component.ngOnDestroy();
  });
});

describe('source implementation groups', () => {
  it('finds source groups by their recipe without inventing a catalog family', () => {
    const source = group('voron-deck-panel', '');
    source.implementations = [{ id: 'baseline-recipe', recipe: { family: 'voron-deck-panel' } } as any];
    expect(groupsForCategory([source], category('plates-panels', 'voron-deck-panel'))).toEqual([source]);
    expect(source.family_ref).toBe('');
  });
  it('preserves STEP and FreeCAD download extensions', async () => {
    const service = { asset: () => Promise.resolve(new Blob(['test transfer'])) };
    const component = new PartImplementationsComponent({} as any, service as any, {} as any, {} as any);
    const names: string[] = [];
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function(this: HTMLAnchorElement) { names.push(this.download); });
    for (const format of ['STEP','FreeCAD']) {
      await component.downloadAsset(group('rail',''), { id: 'source', asset: { format } } as any);
    }
    expect(names).toEqual(['source.step','source.FCStd']); component.ngOnDestroy();
  });
});
