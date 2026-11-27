import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PolariService } from '@services/polari-service';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';
import type { MechanicalCategory } from './part-categories.service';
import type { PartImplementationGroup } from './part-implementations.service';

/** A refused library operation, shaped like the HttpErrorResponse the components already read (`e.error.error`). */
export class LibraryRefusal extends Error {
  constructor(public status: number, public error: { error: string }) {
    super(error.error);
  }
}

type Row = Record<string, any>;
export type LibraryRows = Record<string, Row[]>;
const listed = (rows: Row[] = []) => rows.filter((r) => r?.listed === 'yes').sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
const parse = (text: string | undefined, fallback: any) => {
  try { return text ? JSON.parse(text) : fallback; } catch { return fallback; }
};

/** The categories payload the old GET /api/mech/part-categories answered, rebuilt from the rows mech-run-library-refresh
 *  wrote (the same rebuild as custom/library_rows.categories_view, which the backend selftest holds equal to the door). */
export function categoriesFromRows(rows: LibraryRows): { ok: boolean; configured: boolean; categories: MechanicalCategory[] } {
  const source = (rows['MechLibrarySource'] || []).find((r) => r.name === 'categories');
  if (!source?.ok) return { ok: false, configured: !!source?.configured, categories: [] };
  const parts = listed(rows['MechLibrarySourcePart']);
  const defs = listed(rows['MechLibraryDefinition']);
  const categories = listed(rows['MechLibraryCategory']).sort((a, b) => a.priority - b.priority).map((c) => ({
    id: c.name, title: c.title, priority: c.priority, description: c.description,
    in_scope: parse(c.in_scope_json, []), excluded: parse(c.excluded_json, []),
    generator_ids: parse(c.generator_ids_json, []), next_work: parse(c.next_work_json, []),
    part_count: c.part_count, source_definition_count: c.source_definition_count, definition_status: c.definition_status,
    parts: parts.filter((p) => p.category_ref === c.name).map((p) => ({
      id: p.name, name: p.label, source_pd: p.source_pd, occurrence_count: p.occurrence_count, status: p.status,
      ...(p.definition_ref ? { definition_ref: p.definition_ref } : {}),
      source_refs: parse(p.source_refs_json, []), limits: parse(p.limits_json, []),
    })),
    math_definitions: defs.filter((d) => d.category_ref === c.name).map((d) => ({
      id: d.name, name: d.label, status: d.status, coverage: d.coverage, limits: parse(d.limits_json, []),
      definition_ref: d.name, download_url: `/api/mech/part-categories/${c.name}/definitions/${d.name}`,
    })),
  }));
  return { ok: true, configured: !!source.configured, categories };
}

/** The groups payload the old GET /api/mech/implementations answered, rebuilt from MechImplementationGroup rows. */
export function groupsFromRows(rows: LibraryRows): { ok: boolean; configured: boolean; groups: PartImplementationGroup[] } {
  const source = (rows['MechLibrarySource'] || []).find((r) => r.name === 'implementations');
  if (!source?.ok) return { ok: false, configured: !!source?.configured, groups: [] };
  const groups = listed(rows['MechImplementationGroup']).map((g) => {
    const body = parse(g.body_json, null);
    if (!body) return null;
    for (const node of body.implementations || []) {
      if (node.asset) node.download_url = `/api/mech/implementations/${body.id}/assets/${node.id}`;
    }
    return body as PartImplementationGroup;
  }).filter((g): g is PartImplementationGroup => !!g);
  return { ok: true, configured: !!source.configured, groups };
}

const CLASSES = ['MechLibrarySource', 'MechLibraryCategory', 'MechLibrarySourcePart', 'MechLibraryDefinition',
  'MechImplementationGroup', 'MechImplementation'];

/**
 * The parts library through Polari's own doors - no library API: rows are read through the generic CRUDE door, and
 * the three operations (refresh, definition download, asset download) run their seeded mech-run-library-* solutions
 * through /executeSolutionStepped. A never-read library is refreshed once, on first use.
 */
@Injectable({ providedIn: 'root' })
export class PartLibraryRowsService {
  private loading?: Promise<LibraryRows>;

  constructor(private solutions: SolutionManagerService, private polari: PolariService) {}

  async run<T>(name: string, inputParams: Record<string, unknown> = {}): Promise<T> {
    const out = await firstValueFrom(this.solutions.executeSolutionStepped('mech-run-library-' + name, inputParams, 'python_backend'));
    const result = out?.trace?.finalReturnValue ?? out?.trace?.result;
    if (!out?.success || !result) {
      throw new LibraryRefusal(500, { error: out?.trace?.error || out?.error || 'The library ' + name + ' solution did not complete.' });
    }
    if (result.ok === false && name !== 'refresh') {
      throw new LibraryRefusal(result.status || 400, { error: result.error || 'Refused.' });
    }
    return result as T;
  }

  private async read(): Promise<LibraryRows> {
    const out: LibraryRows = {};
    await Promise.all(CLASSES.map(async (name) => {
      const envelope: any = await firstValueFrom(this.polari.createServiceForClass(name).readAll());
      out[name] = envelope?.[0]?.[name]?.[0]?.data ?? [];
    }));
    return out;
  }

  /** Every library row; refreshes first when the sources were never read (or `refresh` is asked). Concurrent callers
   *  share one read. */
  rows(refresh = false): Promise<LibraryRows> {
    if (refresh || !this.loading) {
      this.loading = (async () => {
        if (refresh) await this.run('refresh');
        let rows = await this.read();
        if (!refresh && (rows['MechLibrarySource'] || []).every((s) => !s.refreshed_at)) {
          await this.run('refresh');
          rows = await this.read();
        }
        return rows;
      })();
      this.loading.catch(() => (this.loading = undefined));
    }
    return this.loading;
  }
}
