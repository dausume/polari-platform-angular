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

describe('Voron deck workflow', () => {
  const deck: CompactFamily = {
    id: 'voron-deck-panel', title: 'Voron deck', generator: 'compact-voron-deck-1',
    schema: { properties: { parameters: { properties: { thickness_mm: { title: 'Thickness (mm)', minimum: 0.5, maximum: 12 } } }, features: { maxItems: 0 } } },
    default: { schema: 'polari.compact-part.v1', family: 'voron-deck-panel', units: 'mm', parameters: { thickness_mm: 3 }, features: [] },
    constraints: [], frame: 'XZ outline; thickness along +Y.', qualification: 'Nominal geometry',
  };
  it('supports thickness only and rejects imports outside its range', () => {
    expect(parseCompactRecipe(JSON.stringify(deck.default), [deck])).toEqual(deck.default);
    for (const thickness of [0.49, 12.01]) {
      const recipe = { ...deck.default, parameters: { thickness_mm: thickness } };
      expect(() => parseCompactRecipe(JSON.stringify(recipe), [deck])).toThrow();
    }
    const recipe = { ...deck.default, features: [{ id: 'hole', kind: 'through-hole', x_mm: 0, y_mm: 0, diameter_mm: 3 }] };
    expect(() => parseCompactRecipe(JSON.stringify(recipe), [deck])).toThrow();
  });
  it('keeps only the latest native preview when thickness is edited and restored', fakeAsync(() => {
    const finish: Array<(p: CompactPreview) => void> = [];
    const service = { preview: () => new Promise<CompactPreview>(resolve => finish.push(resolve)) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [deck]; editor.selectFamily(deck.id); tick(300);
    editor.recipe!.parameters.thickness_mm = 6; editor.changed(); tick(300);
    editor.recipe!.parameters.thickness_mm = 3; editor.changed(); tick(300);
    const restored = { ...result('baseline'), recipe: deck.default, preview_kind: 'native-tessellation' as const };
    finish[2](restored); tick();
    finish[1]({ ...restored, revision: 'edited' }); finish[0](restored); tick();
    expect(editor.preview!.revision).toBe('baseline'); expect(editor.preview!.preview_kind).toBe('native-tessellation');
    editor.ngOnDestroy();
  }));
  it('downloads only a hash-verified artifact for the preview revision', async () => {
    // Client transfer fixture; real FreeCAD archive content is checked by native integration tests.
    const bytes = new Uint8Array([80,75,3,4]);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
    const revision = 'a'.repeat(64);
    const reply = { ok: true, format: 'fcstd', geometry_revision: revision, filename: `compact-${revision}.FCStd`,
      contentType: 'application/octet-stream', contentBase64: btoa(String.fromCharCode(...bytes)), sha256,
      verification: { status: 'roundtrip-passed' } };
    const editor = new CompactPartEditorComponent({ generate: () => Promise.resolve(reply) } as any, {} as any, {} as any);
    editor.preview = { ...result(revision), recipe: deck.default, preview_kind: 'native-tessellation' };
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    await editor.generateFreeCAD(); expect(click).toHaveBeenCalledTimes(1);
    reply.geometry_revision = 'b'.repeat(64);
    await editor.generateFreeCAD(); expect(click).toHaveBeenCalledTimes(1);
    expect(editor.generationError).toContain('current validated part'); editor.ngOnDestroy();
  });
});

describe('Voron rail workflow', () => {
  const rail: CompactFamily = {
    id: 'voron-mgn7-rail', title: 'Voron MGN7 rail', generator: 'compact-voron-rail-1',
    schema: { properties: { parameters: { properties: {
      length_mm: { title: 'Length', minimum: 10, maximum: 500 },
      first_hole_mm: { title: 'First hole', minimum: 2.31, maximum: 500 },
      pitch_mm: { title: 'Pitch', minimum: 4.61, maximum: 500 },
      hole_count: { title: 'Hole count', type: 'integer', minimum: 1, maximum: 32 },
    } }, features: { maxItems: 0 } } },
    default: { schema: 'polari.compact-part.v1', family: 'voron-mgn7-rail', units: 'mm',
      parameters: { length_mm: 150, first_hole_mm: 5, pitch_mm: 15, hole_count: 10 }, features: [] },
    constraints: [], frame: 'XY section; length along +Z.', qualification: 'Full nominal rail',
  };
  it('requires bounded integer counts while allowing fractional lengths and pitch', () => {
    expect(parseCompactRecipe(JSON.stringify(rail.default), [rail])).toEqual(rail.default);
    for (const count of [0, 2.5, 33]) {
      expect(() => parseCompactRecipe(JSON.stringify({ ...rail.default, parameters: { ...rail.default.parameters, hole_count: count } }), [rail])).toThrow();
    }
    expect(parseCompactRecipe(JSON.stringify({ ...rail.default, parameters: { ...rail.default.parameters, length_mm: 150.5, pitch_mm: 15.01 } }), [rail]).parameters.length_mm).toBe(150.5);
  });
  it('shows a cross-field pattern refusal without an exportable old preview', fakeAsync(() => {
    const service = { preview: () => Promise.reject({ error: { error: 'Hole pattern outside rail envelope' } }) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [rail]; editor.selectFamily(rail.id); editor.recipe!.parameters.length_mm = 142;
    editor.changed(); tick(300); tick();
    expect(editor.error).toContain('Hole pattern outside'); expect(editor.preview).toBeUndefined();
    expect(editor.busy).toBeFalse(); editor.ngOnDestroy();
  }));
  it('discards a rail download when the mounting pattern changes', fakeAsync(() => {
    let finish!: (value: any) => void;
    const service = { generate: () => new Promise(resolve => finish = resolve) };
    const editor = new CompactPartEditorComponent(service as any, {} as any, {} as any);
    editor.families = [rail]; editor.recipe = JSON.parse(JSON.stringify(rail.default));
    editor.preview = { ...result('baseline'), recipe: rail.default, preview_kind: 'native-tessellation' };
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    void editor.generateFreeCAD(); editor.recipe!.parameters.first_hole_mm = 6; editor.changed();
    finish({ ok: true, geometry_revision: 'baseline' }); tick();
    expect(click).not.toHaveBeenCalled(); expect(editor.preview).toBeUndefined(); editor.ngOnDestroy();
  }));
});
