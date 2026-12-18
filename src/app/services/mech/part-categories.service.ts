import { Injectable } from '@angular/core';
import { PartImplementationGroup } from './part-implementations.service';
import { PartLibraryRowsService, categoriesFromRows } from './part-library-rows.service';

export const MECHANICAL_CATEGORY_IDS = [
  'fasteners', 'extrusions', 'linear-guides', 'rotating-drive', 'mounts-brackets',
  'plates-panels', 'compliant-articulated',
] as const;
export interface MechanicalSourcePart {
  id: string; name: string; source_pd: number; occurrence_count: number; status: string;
  definition_ref?: string; generator_id?: string; source_refs: unknown[]; limits: string[];
}
export interface MechanicalMathDefinition {
  id: string; name: string; status: 'source-qualified' | 'math-defined' | 'envelope-only' | 'partial-field' | 'needs-definition';
  coverage: string; definition_ref: string; download_url?: string; limits: string[];
}
export interface MechanicalCategory {
  id: string; title: string; priority: number; description: string; in_scope: string[]; excluded: string[];
  generator_ids: string[]; part_count: number; source_definition_count: number; definition_status: string;
  parts: MechanicalSourcePart[]; next_work?: string[]; math_definitions?: MechanicalMathDefinition[];
}

/** This view is specifically the seven mechanical categories; do not fold other app domains into it. */
export function mechanicalCategories(categories: MechanicalCategory[]): MechanicalCategory[] {
  return MECHANICAL_CATEGORY_IDS.flatMap(id => {
    const category = categories.find(c => c.id === id);
    return category ? [category] : [];
  });
}

export function groupsForCategory(groups: PartImplementationGroup[], category?: MechanicalCategory): PartImplementationGroup[] {
  if (!category) return [];
  const generators = new Set(category.generator_ids);
  return groups.filter(group => generators.has(group.family_ref) ||
    group.implementations.some(node => !!node.recipe && generators.has(node.recipe.family)));
}

/** The category pages' data: MechLibrary* rows (generic CRUDE) and the mech-run-library-definition solution - the old
 *  /api/mech/part-categories doors are no longer called. Same methods and shapes. */
@Injectable({ providedIn: 'root' })
export class PartCategoriesService {
  constructor(private library: PartLibraryRowsService) {}
  async definition(category: MechanicalCategory, definition: MechanicalMathDefinition): Promise<unknown> {
    const path = `/api/mech/part-categories/${encodeURIComponent(category.id)}/definitions/${encodeURIComponent(definition.id)}`;
    if (definition.download_url !== path) throw new Error('This math definition has no download route.');
    const out = await this.library.run<{ text: string }>('definition', { category: category.id, definition: definition.id });
    return JSON.parse(out.text);
  }
  async categories(refresh = false): Promise<MechanicalCategory[]> {
    const out = categoriesFromRows(await this.library.rows(refresh));
    if (!out.ok || !Array.isArray(out.categories)) throw new Error('Mechanical part categories unavailable.');
    return mechanicalCategories(out.categories);
  }
}
