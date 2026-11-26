import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PolariService } from '@services/polari-service';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';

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
/** A refused Bench operation, shaped like the HttpErrorResponse the component already reads (`e.error.error`). */
export class BenchRefusal extends Error {
  constructor(public status: number, public error: { error: string }) {
    super(error.error);
  }
}

/**
 * The Assembly Bench through Polari's own doors - no Bench-specific API:
 *  - every operation runs a seeded solution (mech-run-bench-*, python analyses over the object tree) through the
 *    generic /executeSolutionStepped door (SolutionManagerService);
 *  - saved designs are read from the MechBenchDesign rows through the generic CRUDE door (CRUDEclassService).
 * The public methods and the shapes they resolve to are unchanged, so the component is untouched.
 */
@Injectable({ providedIn: 'root' })
export class AssemblyBenchService {
  constructor(
    private solutions: SolutionManagerService,
    private polari: PolariService,
  ) {}

  /** Run one mech-run-bench-* solution; resolve its analysis result, or reject with a BenchRefusal. */
  private async run<T>(name: string, inputParams: Record<string, unknown> = {}): Promise<T> {
    const out = await firstValueFrom(this.solutions.executeSolutionStepped('mech-run-bench-' + name, inputParams, 'python_backend'));
    const trace = out?.trace ?? {};
    const result = trace.finalReturnValue ?? trace.result;
    if (!out?.success || !result) {
      throw new BenchRefusal(500, { error: trace.error || out?.error || 'The ' + name + ' solution did not complete.' });
    }
    if (result.ok === false) {
      throw new BenchRefusal(result.status || 400, { error: result.error || result.refusal || 'Refused.' });
    }
    return result as T;
  }

  /** Every saved design row (MechBenchDesign) through the generic CRUDE read. */
  private async designRows(filter?: Record<string, string>): Promise<any[]> {
    const envelope: any = await firstValueFrom(this.polari.createServiceForClass('MechBenchDesign').readAll(filter));
    const rows = envelope?.[0]?.['MechBenchDesign']?.[0]?.data ?? [];
    return rows.filter((r: any) => (r?.revision ?? 0) > 0);
  }

  parts() {
    return this.run<{ parts: BenchPart[] }>('parts');
  }
  inspect(id: string, fixtures: string[] = []) {
    return this.run<Inspection>('inspect', { part: id, fixtures });
  }
  fixture(params: Record<string, number>) {
    return this.run<{ screw: BenchPart; insert: BenchPart }>('fixture', { params });
  }
  /** The FreeCAD macro of a generated fixture, offered to the browser as a download. */
  async downloadCad(id: string) {
    const r = await this.run<{ filename: string; content_type: string; text: string }>('cad', { part: id });
    const url = URL.createObjectURL(new Blob([r.text], { type: r.content_type || 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = r.filename || id + '.FCMacro';
    a.click();
    URL.revokeObjectURL(url);
  }
  replay(design: BenchDesign) {
    return this.run<{ steps: string[] }>('replay', { design });
  }
  compile(design: BenchDesign) {
    return this.run<{ objects: ObjectRows; process: Record<string, unknown> }>('compile', { design, objects: null });
  }
  async list(): Promise<{ designs: SavedDesign[] }> {
    const rows = await this.designRows();
    const designs = rows
      .map((r) => ({ id: r.name, name: r.display_name, revision: r.revision }))
      .sort((x, y) => (x.name || '').localeCompare(y.name || '') || x.id.localeCompare(y.id));
    return { designs };
  }
  async load(id: string): Promise<DesignResult> {
    const [row] = await this.designRows({ name: id });
    if (!row) {
      throw new BenchRefusal(404, { error: 'Assembly not found.' });
    }
    const design = JSON.parse(row.body_json) as BenchDesign;
    const objects = JSON.parse(row.objects_json) as ObjectRows;
    const { process } = await this.run<{ process: Record<string, unknown> }>('compile', { design, objects });
    return { revision: row.revision, design, objects, process };
  }
  save(design: BenchDesign, revision: number) {
    return this.run<Pick<DesignResult, 'objects' | 'revision' | 'process'>>('save', { design, revision });
  }
}
