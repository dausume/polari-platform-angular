import { fakeAsync, tick } from '@angular/core/testing';
import { CompactPartEditorComponent } from './compact-part-editor.component';
import { CompactFamily, CompactPreview, parseCompactRecipe } from '@services/mech/compact-part.service';

const family: CompactFamily = {
  id: 'annular-spacer', title: 'Spacer', generator: 'compact-primitives-1',
  schema: { properties: { parameters: { properties: {
    inner_diameter_mm: { title: 'Bore', exclusiveMinimum: 0, maximum: 10000 },
    outer_diameter_mm: { title: 'Outside', exclusiveMinimum: 0, maximum: 10000 },
    thickness_mm: { title: 'Thickness', exclusiveMinimum: 0, maximum: 10000 },
  } }, features: { maxItems: 0 } } },
  default: { schema: 'polari.compact-part.v1', family: 'annular-spacer', units: 'mm',
    parameters: { inner_diameter_mm: 3, outer_diameter_mm: 7, thickness_mm: 2 }, features: [] },
  constraints: [], frame: '', qualification: '',
};
function result(revision: string): CompactPreview {
  return { ok: true, recipe: family.default, revision, shape_ref: revision, shape_units: 'cm',
    mm_per_shape_unit: 10, mesh: { points: [], triangles: [] },
    verification: { status: 'not-checked', scope: 'nominal' }, preview_only: true };
}

describe('compact part editor', () => {
  it('rejects imported units, unknown parameters and non-numeric dimensions', () => {
    expect(parseCompactRecipe(JSON.stringify(family.default), [family])).toEqual(family.default);
    expect(() => parseCompactRecipe(JSON.stringify({ ...family.default, units: 'cm' }), [family])).toThrow();
    expect(() => parseCompactRecipe(JSON.stringify({ ...family.default, parameters: { ...family.default.parameters, surprise: 1 } }), [family])).toThrow();
    expect(() => parseCompactRecipe(JSON.stringify({ ...family.default, parameters: { ...family.default.parameters, thickness_mm: '2' } }), [family])).toThrow();
  });
  it('drops a previous preview immediately and ignores a late response', fakeAsync(() => {
    const completions: Array<(p: CompactPreview) => void> = [];
    const service = { preview: () => new Promise<CompactPreview>(resolve => completions.push(resolve)) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [family]; editor.selectFamily(family.id); tick(300);
    editor.recipe!.parameters.thickness_mm = 3; editor.changed(); tick(300);
    completions[1](result('new')); tick(); expect(editor.preview!.revision).toBe('new');
    completions[0](result('old')); tick(); expect(editor.preview!.revision).toBe('new');
    editor.changed(); expect(editor.preview).toBeUndefined();
    editor.ngOnDestroy(); tick(300); expect(completions.length).toBe(2);
  }));
  it('does not turn an invalid draft into an exportable preview', fakeAsync(() => {
    const service = { preview: jasmine.createSpy('preview').and.returnValue(Promise.resolve(result('valid'))) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [family]; editor.selectFamily(family.id); tick(300); tick();
    expect(editor.preview).toBeDefined();
    editor.recipe!.parameters.thickness_mm = 0; editor.changed(); tick(300); tick();
    expect(editor.preview).toBeUndefined(); expect(editor.error).toContain('Thickness');
    expect(service.preview).toHaveBeenCalledTimes(1); editor.ngOnDestroy();
  }));
  it('does not reuse a removed hole identity in the same draft', fakeAsync(() => {
    const plate = JSON.parse(JSON.stringify(family)) as CompactFamily;
    plate.id = 'drilled-plate'; plate.default.family = plate.id;
    plate.schema.properties.features.maxItems = 32;
    const editor = new CompactPartEditorComponent({} as any, {} as any, {} as any);
    editor.families = [plate]; editor.selectFamily(plate.id);
    editor.addHole(); expect(editor.recipe!.features[0].id).toBe('hole-1');
    editor.removeHole(0); editor.addHole();
    expect(editor.recipe!.features[0].id).toBe('hole-2'); editor.ngOnDestroy();
  }));
  it('invalidates pending previews when destroyed', fakeAsync(() => {
    let finish!: (p: CompactPreview) => void;
    const service = { preview: () => new Promise<CompactPreview>(resolve => finish = resolve) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [family]; editor.selectFamily(family.id); tick(300);
    editor.ngOnDestroy(); finish(result('late')); tick(); expect(editor.preview).toBeUndefined();
  }));
});

describe('FreeCAD generation identity', () => {
  it('does not download a generation completed after parameters change', fakeAsync(() => {
    let finish!: (p: any) => void;
    const service = { generate: () => new Promise<any>(resolve => finish = resolve) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [family]; editor.recipe = JSON.parse(JSON.stringify(family.default));
    editor.preview = result('old'); const click = spyOn(HTMLAnchorElement.prototype, 'click');
    void editor.generateFreeCAD(); editor.recipe!.parameters.thickness_mm = 3; editor.changed();
    finish({ ok: true, geometry_revision: 'old' }); tick();
    expect(click).not.toHaveBeenCalled(); expect(editor.preview).toBeUndefined();
    editor.ngOnDestroy();
  }));
  it('reports an unavailable CAD worker without claiming a saved file', fakeAsync(() => {
    const service = { generate: () => Promise.reject({ status: 503, error: { error: 'CAD worker unavailable' } }) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.preview = result('current'); void editor.generateFreeCAD(); tick();
    expect(editor.generationError).toContain('CAD worker unavailable');
    expect(editor.generationMessage).toBe(''); expect(editor.generating).toBeFalse(); editor.ngOnDestroy();
  }));
  it('keeps a generator page within its selected family when importing', () => {
    const editor = new CompactPartEditorComponent({} as any, {} as any, {} as any);
    editor.families = [family]; editor.initialFamily = 'solid-round-rod'; editor.familyLocked = true;
    editor.importText = JSON.stringify(family.default); editor.importRecipe();
    expect(editor.error).toContain('selected generator family'); expect(editor.recipe).toBeUndefined();
    editor.ngOnDestroy();
  });
});
