import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RuntimeConfigService } from '@services/runtime-config.service';

export interface BenchPart {
  id: string;
  name: string;
  family: string;
  source: string;
  generated: boolean;
  definition_status: string;
  definition_refs: string[];
  dimensions: Record<string, string | number>;
}
export interface BenchMate {
  reserves: string[];
  mate_reserves: string[];
  part: string;
  name: string;
  feature: string;
  mate_feature: string;
  method: string;
  label: string;
  interface_key: string;
  engagement: { ok: boolean | null; required_mm: number; available_mm: number } | null;
}
export interface Inspection {
  part: BenchPart;
  features: { id: string; kind: string; key: string; role: string }[];
  mates: BenchMate[];
  used_by: {
    id: string;
    name: string;
    occurrence: string;
    joins: { step: string; method: string; mate: string; mate_occurrence: string }[];
  }[];
}
export interface Occurrence {
  id: string;
  part: string;
}
export interface BenchToolUse {
  method: 'hand' | 'tool';
  tool_refs: string[];
  approach: string;
  workholding: string;
  acceptance: string;
}
export interface BenchStep {
  tool_use?: BenchToolUse;
  id: string;
  a: string;
  b: string;
  fa: string;
  fb: string;
  method: string;
}
export interface BenchDesign {
  id: string;
  name: string;
  parts: Occurrence[];
  steps: BenchStep[];
  /** The occurrence the DOF count is relative to. Absent = the first occurrence (the checks page says so). */
  ground?: string;
}
export interface SavedDesign {
  id: string;
  name: string;
  revision: number;
}
export type ObjectRows = Record<string, Record<string, unknown>[]>;
export interface DesignResult {
  revision: number;
  design: BenchDesign;
  objects: ObjectRows;
  process: Record<string, unknown>;
}
export const freshId = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('');
@Injectable({ providedIn: 'root' })
export class AssemblyBenchService {
  constructor(
    private http: HttpClient,
    private config: RuntimeConfigService,
  ) {}
  private get base(): string {
    return this.config.getBackendBaseUrl() + '/api/mech/assembly-bench';
  }
  parts() {
    return firstValueFrom(this.http.get<{ parts: BenchPart[] }>(this.base + '/parts'));
  }
  inspect(id: string, fixtures: string[] = []) {
    const url = this.base + '/parts/' + encodeURIComponent(id);
    return firstValueFrom(
      fixtures.length ? this.http.post<Inspection>(url, { fixtures }) : this.http.get<Inspection>(url),
    );
  }
  fixture(params: Record<string, number>) {
    return firstValueFrom(
      this.http.post<{ screw: BenchPart; insert: BenchPart }>(this.base + '/fixture', params),
    );
  }
  cad(id: string) {
    return this.base + '/parts/' + encodeURIComponent(id) + '/cad';
  }
  replay(design: BenchDesign) {
    return firstValueFrom(this.http.post<{ steps: string[] }>(this.base + '/replay', design));
  }
  compile(design: BenchDesign) {
    return firstValueFrom(
      this.http.post<{ objects: ObjectRows; process: Record<string, unknown> }>(
        this.base + '/compile',
        design,
      ),
    );
  }
  list() {
    return firstValueFrom(this.http.get<{ designs: SavedDesign[] }>(this.base + '/designs'));
  }
  load(id: string) {
    return firstValueFrom(this.http.get<DesignResult>(this.base + '/designs/' + encodeURIComponent(id)));
  }
  save(design: BenchDesign, revision: number) {
    return firstValueFrom(
      this.http.put<Pick<DesignResult, 'objects' | 'revision' | 'process'>>(
        this.base + '/designs/' + encodeURIComponent(design.id),
        { design, revision },
      ),
    );
  }
}
