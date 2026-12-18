import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CompactFamily, CompactPartService, CompactPreview, CompactRecipe, parseCompactRecipe, verifyGeneratedPart } from '@services/mech/compact-part.service';
import { SimSpaceRendererFactory } from '@services/sim-space/sim-space-renderer-factory.service';
import { SimSpaceRenderer } from '@services/sim-space/sim-space-renderer.interface';
import { MathShapeGeometryLibraryService } from '@services/sim-space-3d/math-shape-geometry-library.service';

@Component({
  standalone: true, selector: 'compact-part-editor', imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './compact-part-editor.component.html', styleUrls: ['./compact-part-editor.component.scss'],
})
export class CompactPartEditorComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @Input() initialFamily = '';
  @Input() initialRecipe?: CompactRecipe;
  @Input() familyLocked = false;
  @Input() embedded = false;
  generating = false; generationMessage = ''; generationError = '';
  @ViewChild('previewHost', { static: true }) previewHost!: ElementRef<HTMLElement>;
  families: CompactFamily[] = []; family?: CompactFamily; recipe?: CompactRecipe;
  preview?: CompactPreview; loading = true; busy = false; error = ''; renderError = ''; importText = '';
  private renderer?: SimSpaceRenderer; private timer?: ReturnType<typeof setTimeout>;
  private nextHole = 1;
  private issuedHoleIds = new Set<string>();
  private generation = 0; private destroyed = false; private cachedShape?: string;
  private readonly cacheNamespace = `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  constructor(private service: CompactPartService, private rendererFactory: SimSpaceRendererFactory,
              private geometry: MathShapeGeometryLibraryService) {}

  async ngOnInit(): Promise<void> {
    try {
      this.families = await this.service.families();
      if (!this.destroyed && this.families.length) this.applyInitial();
    } catch (error) { if (!this.destroyed) this.error = this.message(error); }
    finally { this.loading = false; }
  }
  ngOnChanges(changes: SimpleChanges): void {
    if (!this.loading && (changes['initialRecipe'] || changes['initialFamily'])) this.applyInitial();
  }
  private applyInitial(): void {
    if (this.initialRecipe) {
      try { this.loadRecipe(parseCompactRecipe(JSON.stringify(this.initialRecipe), this.families)); }
      catch (error) { this.recipe = undefined; this.family = undefined; this.changed(); this.error = this.message(error); }
    } else this.selectFamily(this.initialFamily || this.families[0]?.id || '');
  }
  private loadRecipe(recipe: CompactRecipe): void {
    if (this.familyLocked && this.initialFamily && recipe.family !== this.initialFamily) throw new Error('This page accepts only its selected generator family.');
    this.recipe = recipe; this.family = this.families.find(f => f.id === recipe.family);
    this.nextHole = 1; this.issuedHoleIds = new Set(recipe.features.map(f => f.id));
    this.changed();
  }
  async ngAfterViewInit(): Promise<void> {
    try {
      const renderer = await this.rendererFactory.create('3d');
      if (this.destroyed) { renderer.destroy(); return; }
      this.renderer = renderer;
      renderer.attach(this.previewHost.nativeElement);
      renderer.loadDefinition({ id: this.cacheNamespace, name: 'Compact part preview', dimensionality: '3d',
        coordinateSystem: 'math', definition: '{}' });
      this.renderPreview();
    } catch (error) { if (!this.destroyed) this.renderError = `3D preview unavailable: ${this.message(error)}`; }
  }
  get fields(): Array<{ key: string; title: string; type?: 'number' | 'integer'; minimum?: number; maximum?: number }> {
    return Object.entries(this.family?.schema.properties.parameters.properties ?? {}).map(([key, field]) => ({ key, ...field }));
  }
  selectFamily(id: string): void {
    this.family = this.families.find(f => f.id === id);
    this.recipe = this.family ? JSON.parse(JSON.stringify(this.family.default)) : undefined;
    this.nextHole = 1; this.issuedHoleIds = new Set(this.recipe?.features.map(f => f.id) ?? []);
    this.changed();
  }
  addHole(): void {
    if (!this.recipe || !this.family || this.recipe.features.length >= this.family.schema.properties.features.maxItems) return;
    while (this.issuedHoleIds.has(`hole-${this.nextHole}`)) this.nextHole++;
    const id = `hole-${this.nextHole++}`; this.issuedHoleIds.add(id);
    this.recipe.features.push({ id, kind: 'through-hole', x_mm: 0, y_mm: 0, diameter_mm: 3 });
    this.changed();
  }
  removeHole(index: number): void { this.recipe?.features.splice(index, 1); this.changed(); }
  changed(): void {
    const generation = ++this.generation;
    clearTimeout(this.timer); this.preview = undefined; this.error = ''; this.busy = false;
    this.generationMessage = ''; this.generationError = '';
    this.clearRendered();
    if (!this.recipe) return;
    this.busy = true;
    this.timer = setTimeout(() => { void this.requestPreview(generation); }, 300);
  }
  async requestPreview(generation: number): Promise<void> {
    if (generation !== this.generation || this.destroyed || !this.recipe) return;
    try {
      const recipe = parseCompactRecipe(JSON.stringify(this.recipe), this.families);
      const response = await this.service.preview(recipe);
      if (generation !== this.generation || this.destroyed) return;
      if (response.shape_units !== 'cm' || response.mm_per_shape_unit !== 10 || !response.preview_only) throw new Error('Unsupported preview representation.');
      this.preview = response; this.renderPreview();
    } catch (error) { if (generation === this.generation && !this.destroyed) { this.preview = undefined; this.error = this.message(error); } }
    finally { if (generation === this.generation && !this.destroyed) this.busy = false; }
  }
  importRecipe(): void {
    try {
      const recipe = parseCompactRecipe(this.importText, this.families);
      this.loadRecipe(recipe);
    } catch (error) { this.error = this.message(error); }
  }
  download(): void {
    if (!this.preview || this.busy) return;
    const blob = new Blob([JSON.stringify(this.preview.recipe, null, 2)+'\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `${this.preview.recipe.family}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  async generateFreeCAD(): Promise<void> {
    if (!this.preview || this.busy || this.generating) return;
    const revision = this.preview.revision; const generation = this.generation;
    const recipe = JSON.parse(JSON.stringify(this.preview.recipe));
    this.generating = true; this.generationMessage = ''; this.generationError = '';
    try {
      const result = await this.service.generate(recipe);
      if (generation !== this.generation || this.destroyed) return;
      const bytes = await verifyGeneratedPart(result, revision);
      if (generation !== this.generation || this.destroyed || this.preview?.revision !== revision) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: result.contentType }));
      const link = document.createElement('a'); link.href = url; link.download = result.filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      this.generationMessage = 'FreeCAD file downloaded. Native save/reopen passed; source equivalence and physical suitability are not checked.';
    } catch (error) {
      if (generation === this.generation && !this.destroyed) this.generationError = this.message(error);
    } finally { if (!this.destroyed) this.generating = false; }
  }
  ngOnDestroy(): void {
    this.destroyed = true; ++this.generation; clearTimeout(this.timer);
    this.clearRendered(); this.renderer?.destroy();
  }
  private clearRendered(): void {
    this.renderer?.setObjects([]);
    if (this.cachedShape) this.geometry.invalidate(this.cachedShape);
    this.cachedShape = undefined;
  }
  private renderPreview(): void {
    if (!this.renderer || !this.preview) return;
    this.clearRendered();
    const name = `${this.cacheNamespace}-${this.preview.revision}`;
    this.geometry.setTransientSurface(name, this.preview.mesh.points, this.preview.mesh.triangles);
    this.cachedShape = name;
    this.renderer.setObjects([{ id: name, label: this.family?.title, position: [0,0,0],
      shapeRef: `mathshape:${name}`, styleRef: '', colorOverride: '#77929e' }]);
    this.renderer.zoomToFit();
  }
  private message(error: any): string { return error?.error?.error || error?.message || 'Request failed.'; }
}
