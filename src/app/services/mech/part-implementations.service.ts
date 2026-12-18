import { Injectable } from '@angular/core';
import { CompactRecipe } from './compact-part.service';
import { PartLibraryRowsService, groupsFromRows } from './part-library-rows.service';

export interface PartImplementation {
  id: string; label: string; kind: 'source-cad' | 'recipe' | 'derived-cad'; revision: string;
  geometry_revision?: string; recipe?: CompactRecipe; generator?: { id: string; version: string };
  asset?: { path: string; sha256: string; format: string }; download_url?: string;
  authorship?: 'manual' | 'imported' | 'reference-fixture'; units: string; coverage: string;
}
export interface ImplementationRelation {
  kind: 'parameterized-from' | 'generated-from'; source: string; target: string;
  source_revision: string; target_revision: string; basis: string; status: 'current' | 'stale';
}
export type ComparisonStatus = 'unchecked' | 'stale' | 'reported-equivalent' | 'reported-different';
export interface ImplementationComparison {
  id: string; left: string; right: string; status: ComparisonStatus; scope: string; reason: string;
  report?: Record<string, unknown>;
}
export interface PartImplementationGroup {
  id: string; name: string; family_ref: string; variant_ref: string; component_ref: string;
  catalog_scope?: string; implementations: PartImplementation[]; relations: ImplementationRelation[];
  comparisons: unknown[]; comparison_summary: ImplementationComparison[];
  reproductions?: Array<{ recipe: string; source: string; derived: string; status: string; scope: string }>;
}

/** The implementation pages' data: MechImplementation* rows (generic CRUDE) and the mech-run-library-asset solution -
 *  the old /api/mech/implementations doors are no longer called. Same methods and shapes; the asset hash is still
 *  checked in the browser after download. */
@Injectable({ providedIn: 'root' })
export class PartImplementationsService {
  constructor(private library: PartLibraryRowsService) {}
  async groups(refresh = false): Promise<{ configured: boolean; groups: PartImplementationGroup[] }> {
    const out = groupsFromRows(await this.library.rows(refresh));
    if (!out.ok || !Array.isArray(out.groups)) throw new Error('Part implementations unavailable.');
    return out;
  }
  async asset(group: PartImplementationGroup, node: PartImplementation): Promise<Blob> {
    const path = `/api/mech/implementations/${encodeURIComponent(group.id)}/assets/${encodeURIComponent(node.id)}`;
    if (node.download_url !== path || !node.asset || !/^[a-f0-9]{64}$/.test(node.asset.sha256)) throw new Error('This implementation has no verified asset download.');
    const out = await this.library.run<{ data_base64: string; content_type: string }>('asset', { group: group.id, implementation: node.id });
    const raw = atob(out.data_base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const actual = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    if (actual !== node.asset.sha256) throw new Error('Implementation asset checksum mismatch.');
    return new Blob([bytes], { type: out.content_type || 'application/octet-stream' });
  }
}

export function comparisonLabel(status?: string): string {
  return ({ unchecked: 'Unchecked', stale: 'Stale evidence', 'reported-equivalent': 'Reported equivalent',
    'reported-different': 'Reported different' } as Record<string, string>)[status ?? ''] ?? 'Unchecked';
}

export function implementationLabel(node: PartImplementation): string {
  if (node.kind === 'recipe') return 'Compact recipe';
  if (node.kind === 'derived-cad') return 'Generated CAD';
  return ({ manual: 'Authored CAD', imported: 'Imported CAD', 'reference-fixture': 'Reference fixture CAD' } as Record<string, string>)[node.authorship ?? ''] ?? 'Source CAD (authorship unspecified)';
}

export function reproductionLabel(group: PartImplementationGroup, recipeId: string): string {
  return group.reproductions?.some(r => r.recipe === recipeId && r.status === 'recorded-reproduction')
    ? 'Recorded reproduction for this parameter set'
    : group.reproductions?.some(r => r.recipe === recipeId && r.status === 'recorded-solid-reproduction')
      ? 'Recorded solid reproduction; interfaces not checked' : 'Reproduction not established';
}
