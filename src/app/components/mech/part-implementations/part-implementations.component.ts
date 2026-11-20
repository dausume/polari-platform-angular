import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, combineLatest } from 'rxjs';
import { CompactFamily, CompactPartService, CompactRecipe } from '@services/mech/compact-part.service';
import { PartImplementation, PartImplementationGroup, PartImplementationsService,
  comparisonLabel, implementationLabel, reproductionLabel } from '@services/mech/part-implementations.service';
import { CompactPartEditorComponent } from '../compact-part-editor/compact-part-editor.component';

@Component({
  standalone: true, selector: 'part-implementations', imports: [CommonModule, RouterLink, CompactPartEditorComponent],
  templateUrl: './part-implementations.component.html', styleUrls: ['./part-implementations.component.scss'],
})
export class PartImplementationsComponent implements OnInit, OnDestroy {
  groups: PartImplementationGroup[] = []; families: CompactFamily[] = [];
  configured = false; loading = true; error = ''; familyError = ''; assetError = ''; downloading = '';
  mode = 'overview'; selectedId = ''; selectedFamily = ''; selectedRecipe?: CompactRecipe;
  readonly reproductionLabel = reproductionLabel;
  readonly comparisonLabel = comparisonLabel; readonly implementationLabel = implementationLabel;
  private subscription?: Subscription; private destroyed = false;
  constructor(private route: ActivatedRoute, private service: PartImplementationsService, private parts: CompactPartService) {}
  async ngOnInit(): Promise<void> {
    this.subscription = combineLatest([this.route.paramMap, this.route.data]).subscribe(([params, data]) => {
      this.mode = data['partMode'] || 'overview'; this.selectedId = params.get('id') || '';
      this.selectedFamily = params.get('family') || ''; this.selectedRecipe = undefined;
    });
    await Promise.all([
      this.service.groups().then(out => { if (!this.destroyed) { this.groups = out.groups; this.configured = out.configured; } })
        .catch(error => { if (!this.destroyed) this.error = this.message(error); }),
      this.parts.families().then(out => { if (!this.destroyed) this.families = out; })
        .catch(error => { if (!this.destroyed) this.familyError = this.message(error); }),
    ]);
    this.loading = false;
  }
  get group(): PartImplementationGroup | undefined { return this.groups.find(g => g.id === this.selectedId); }
  get family(): CompactFamily | undefined { return this.families.find(f => f.id === this.selectedFamily); }
  get visibleGroups(): PartImplementationGroup[] {
    if (this.mode === 'part') return this.group ? [this.group] : [];
    if (this.mode === 'generator') return this.groups.filter(g => g.implementations.some(n => n.recipe?.family === this.selectedFamily));
    return this.groups;
  }
  get examples(): Array<{ group: PartImplementationGroup; node: PartImplementation }> {
    return this.visibleGroups.flatMap(group => group.implementations.filter(node => node.recipe?.family === this.selectedFamily).map(node => ({ group, node })));
  }
  get parameterKeys(): string[] {
    return Object.keys(this.family?.schema.properties.parameters.properties ?? {});
  }
  parameterTitle(key: string): string { return this.family?.schema.properties.parameters.properties[key]?.title ?? key; }
  differs(key: string): boolean {
    return new Set(this.examples.map(e => e.node.recipe?.parameters[key])).size > 1;
  }
  useExample(recipe: CompactRecipe): void { this.selectedRecipe = JSON.parse(JSON.stringify(recipe)); }
  nodeName(group: PartImplementationGroup, id: string): string { return group.implementations.find(n => n.id === id)?.label ?? id; }
  summary(group: PartImplementationGroup): string {
    return group.comparison_summary?.length
      ? [...new Set(group.comparison_summary.map(c => comparisonLabel(c.status)))].join(' · ')
      : comparisonLabel();
  }
  async downloadAsset(group: PartImplementationGroup, node: PartImplementation): Promise<void> {
    if (this.downloading) return;
    this.assetError = ''; this.downloading = `${group.id}/${node.id}`;
    try {
      const blob = await this.service.asset(group, node);
      if (this.destroyed) return;
      const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = `${node.id.replace(/[^A-Za-z0-9_-]/g, '_')}.FCStd`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) { if (!this.destroyed) this.assetError = this.message(error); }
    finally { if (!this.destroyed) this.downloading = ''; }
  }
  ngOnDestroy(): void { this.destroyed = true; this.subscription?.unsubscribe(); }
  private message(error: any): string { return error?.error?.error || error?.message || 'Request failed.'; }
}
