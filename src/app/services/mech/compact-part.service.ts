import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RuntimeConfigService } from '@services/runtime-config.service';

export interface NumericField { type?: 'number' | 'integer'; title: string; minimum?: number; exclusiveMinimum?: number; maximum?: number; }
export interface CompactHole { id: string; kind: 'through-hole'; x_mm: number; y_mm: number; diameter_mm: number; }
export interface CompactRecipe {
  schema: 'polari.compact-part.v1'; family: string; units: 'mm';
  parameters: Record<string, number>; features: CompactHole[];
}
export interface CompactFamily {
  id: string; title: string; generator: string; default: CompactRecipe;
  schema: { properties: { parameters: { properties: Record<string, NumericField> }; features: { maxItems: number } } };
  constraints: string[]; frame: string; qualification: string;
}
export interface CompactPreview {
  ok: boolean; recipe: CompactRecipe; revision: string; shape_ref: string; shape_units: string;
  mm_per_shape_unit: number; mesh: { points: number[][]; triangles: number[][] };
  verification: { status: string; scope: string }; preview_only: boolean; preview_kind?: 'native-tessellation'; preview_warnings?: string[];
}

export interface GeneratedPart {
  ok: boolean; format: string; filename: string; contentType: string; contentBase64: string;
  sha256: string; geometry_revision: string; plan_sha256: string;
  verification: { status: string; scope: string; source_equivalence_checked: boolean; physical_qualification: boolean };
}

/** The backend checks native FCStd contents; the client checks identity and transfer integrity. */
export async function verifyGeneratedPart(result: GeneratedPart, revision: string): Promise<Uint8Array> {
  if (!result?.ok || result.format !== 'fcstd' || result.geometry_revision !== revision ||
      result.filename !== `compact-${revision}.FCStd` || result.contentType !== 'application/octet-stream' ||
      result.verification?.status !== 'roundtrip-passed' || !/^[a-f0-9]{64}$/.test(result.sha256) ||
      typeof result.contentBase64 !== 'string' || result.contentBase64.length > 90_000_000) {
    throw new Error('Generated file does not match the current validated part.');
  }
  const decoded = atob(result.contentBase64);
  if (decoded.length < 4 || decoded.slice(0, 2) !== 'PK') throw new Error('Generated file is not a FreeCAD archive.');
  const bytes = Uint8Array.from(decoded, c => c.charCodeAt(0));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  if (actual !== result.sha256) throw new Error('Generated file checksum mismatch.');
  return bytes;
}

@Injectable({ providedIn: 'root' })
export class CompactPartService {
  constructor(private http: HttpClient, private config: RuntimeConfigService) {}
  async families(): Promise<CompactFamily[]> {
    const response = await firstValueFrom(this.http.get<{ ok: boolean; families: CompactFamily[] }>(this.url('families')));
    if (!response.ok || !Array.isArray(response.families)) throw new Error('Part families unavailable.');
    return response.families;
  }
  async preview(recipe: CompactRecipe): Promise<CompactPreview> {
    const response = await firstValueFrom(this.http.post<CompactPreview>(this.url('preview'), { recipe, resolution: 24 }));
    if (!response.ok) throw new Error('Part preview was refused.');
    return response;
  }
  async generate(recipe: CompactRecipe): Promise<GeneratedPart> {
    return firstValueFrom(this.http.post<GeneratedPart>(this.url('generate'), { recipe }));
  }
  private url(action: string): string { return `${this.config.getBackendBaseUrl()}/api/mech/parametric/${action}`; }
}

/** Import is only a local draft; backend validation is authoritative. */
export function parseCompactRecipe(text: string, families: CompactFamily[]): CompactRecipe {
  if (text.length > 65536) throw new Error('Recipe exceeds 64 KiB.');
  const value = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'family,features,parameters,schema,units' ||
      value.schema !== 'polari.compact-part.v1' || value.units !== 'mm') throw new Error('Expected a compact part recipe in millimetres.');
  const family = families.find(f => f.id === value.family);
  if (!family || !value.parameters || typeof value.parameters !== 'object' || Array.isArray(value.parameters)) throw new Error('Unsupported family or parameters.');
  const fields = family.schema.properties.parameters.properties;
  if (Object.keys(value.parameters).sort().join(',') !== Object.keys(fields).sort().join(',')) throw new Error('Parameters do not match this family.');
  for (const [key, field] of Object.entries(fields)) {
    const n = value.parameters[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || (field.type === 'integer' && !Number.isInteger(n)) ||
        (field.minimum !== undefined && n < field.minimum) ||
        (field.exclusiveMinimum !== undefined && n <= field.exclusiveMinimum) ||
        (field.maximum !== undefined && n > field.maximum)) throw new Error(`Invalid ${field.title}.`);
  }
  if (!Array.isArray(value.features) || value.features.length > family.schema.properties.features.maxItems) throw new Error('Unsupported feature count.');
  const ids = new Set<string>();
  for (const h of value.features) {
    if (!h || Object.keys(h).sort().join(',') !== 'diameter_mm,id,kind,x_mm,y_mm' ||
        h.kind !== 'through-hole' || typeof h.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(h.id) ||
        ids.has(h.id) || ['bottom','top','axis'].includes(h.id) ||
        !['x_mm','y_mm','diameter_mm'].every(k => typeof h[k] === 'number' && Number.isFinite(h[k])) ||
        h.diameter_mm <= 0) throw new Error('Invalid or duplicate hole feature.');
    ids.add(h.id);
  }
  return value as CompactRecipe;
}
