import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RuntimeConfigService } from '@services/runtime-config.service';
import { CompactRecipe } from './compact-part.service';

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

@Injectable({ providedIn: 'root' })
export class PartImplementationsService {
  constructor(private http: HttpClient, private config: RuntimeConfigService) {}
  async groups(): Promise<{ configured: boolean; groups: PartImplementationGroup[] }> {
    const out = await firstValueFrom(this.http.get<{ ok: boolean; configured: boolean; groups: PartImplementationGroup[] }>(`${this.config.getBackendBaseUrl()}/api/mech/implementations`));
    if (!out.ok || !Array.isArray(out.groups)) throw new Error('Part implementations unavailable.');
    return out;
  }
  async asset(group: PartImplementationGroup, node: PartImplementation): Promise<Blob> {
    const path = `/api/mech/implementations/${encodeURIComponent(group.id)}/assets/${encodeURIComponent(node.id)}`;
    if (node.download_url !== path || !node.asset || !/^[a-f0-9]{64}$/.test(node.asset.sha256)) throw new Error('This implementation has no verified asset download.');
    const blob = await firstValueFrom(this.http.get(`${this.config.getBackendBaseUrl()}${path}`, { responseType: 'blob' }));
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const actual = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    if (actual !== node.asset.sha256) throw new Error('Implementation asset checksum mismatch.');
    return blob;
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
