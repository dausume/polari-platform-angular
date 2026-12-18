import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AssemblyBenchService,
  BenchDesign,
  BenchMate,
  BenchPart,
  Inspection,
  ObjectRows,
  Occurrence,
  SavedDesign,
  freshId,
} from '@services/mech/assembly-bench.service';

function blank(): BenchDesign {
  return { id: freshId(), name: 'Untitled assembly', parts: [], steps: [] };
}
@Component({
  standalone: true,
  selector: 'assembly-bench',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './assembly-bench.component.html',
  styleUrls: ['./assembly-bench.component.scss'],
})
export class AssemblyBenchComponent implements OnInit {
  @ViewChild('picker', { static: true }) picker!: ElementRef<HTMLDialogElement>;
  design = blank();
  revision = 0;
  dirty = false;
  busy = false;
  loading = true;
  parts: BenchPart[] = [];
  saved: SavedDesign[] = [];
  private process: Record<string, unknown> = {};
  private draftFixtures = new Set<string>();
  toolMode: '' | 'hand' | 'tool' = '';
  toolNames = '';
  approach = '';
  workholding = '';
  acceptance = '';
  private objectRows: ObjectRows = {};
  private occupied = new Set<string>();
  get records() {
    return this.objectRows;
  }
  set records(rows: ObjectRows) {
    this.objectRows = rows;
    this.occupied.clear();
    for (const row of rows['RoutingOperation'] || []) {
      const inputs = JSON.parse(String(row['join_inputs_json'] || '[]')) as {
        occurrence_ref: string;
        feature_ref: string;
        reserved_features?: string[];
      }[];
      for (const input of inputs)
        for (const feature of input.reserved_features || [input.feature_ref])
          this.occupied.add(input.occurrence_ref.split('/').pop() + '/' + feature);
    }
  }
  detail?: Inspection;
  search = '';
  family = '';
  method = '';
  mateFilter = '';
  choice?: BenchMate;
  selectedOccurrence = '';
  mateOccurrence = '';
  tab: 'parts' | 'saved' | 'generator' = 'parts';
  error = '';
  feedback = '';
  inspecting = false;
  page = 0;
  pageSize = 30;
  readonly preset = 'printed-screw~8~2~6~12~0.32';
  params: Record<string, number> = { major_diameter: 8, pitch: 2, grip: 6, key_af: 12, clearance: 0.32 };
  readonly fields = [
    ['major_diameter', 'Major diameter'],
    ['pitch', 'Pitch'],
    ['grip', 'Grip'],
    ['key_af', 'Key across flats'],
    ['clearance', 'Radial clearance'],
  ];
  private seq = 0;
  constructor(
    public api: AssemblyBenchService,
    private route: ActivatedRoute,
    private changes: ChangeDetectorRef,
  ) {}
  async ngOnInit() {
    try {
      const [p, s] = await Promise.all([this.api.parts(), this.api.list()]);
      this.parts = p.parts;
      this.saved = s.designs;
      const assembly = this.route.snapshot.queryParamMap.get('design');
      if (assembly) await this.load(assembly);
      const id = this.route.snapshot.queryParamMap.get('part');
      if (this.route.snapshot.data['partsTable'] || id) {
        this.open('parts');
        if (id) await this.inspect(id);
      }
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading = false;
      this.changes.markForCheck();
    }
  }
  fail(e: any) {
    this.error = e?.error?.error || e?.message || 'Request failed.';
  }
  open(tab: 'parts' | 'saved' | 'generator') {
    this.tab = tab;
    this.error = '';
    if (!this.picker.nativeElement.open) this.picker.nativeElement.showModal();
  }
  close() {
    if (!this.busy) this.picker.nativeElement.close();
  }
  get families() {
    return [...new Set(this.parts.map((p) => p.family))].sort();
  }
  get filtered() {
    const q = this.search.trim().toLowerCase();
    return this.parts.filter(
      (p) =>
        (!this.family || this.family === p.family) &&
        (!q || (p.name + ' ' + p.id + ' ' + p.family).toLowerCase().includes(q)),
    );
  }
  private availableOn(occ: string, features: string[]) {
    return features.every((f) => !this.occupied.has(occ + '/' + f));
  }
  get available() {
    return (this.detail?.mates || []).filter((m) => this.availableOn(this.selectedOccurrence, m.reserves));
  }
  get methods() {
    return [...new Map(this.available.map((m) => [m.method, m.label])).entries()];
  }
  get mates() {
    const q = this.mateFilter.toLowerCase();
    return this.available.filter(
      (m) =>
        (!this.method || m.method === this.method) &&
        (!q || (m.name + ' ' + m.interface_key).toLowerCase().includes(q)),
    );
  }
  partName(id: string) {
    return this.parts.find((p) => p.id === id)?.name || id;
  }
  instances(id: string) {
    return this.design.parts.filter((p) => p.part === id);
  }
  mateInstances(m: BenchMate) {
    const connected = new Set([this.selectedOccurrence]);
    // Walk the undirected joins because a new step must merge distinct inputs.
    const neighbors = new Map<string, string[]>();
    for (const s of this.design.steps) {
      neighbors.set(s.a, [...(neighbors.get(s.a) || []), s.b]);
      neighbors.set(s.b, [...(neighbors.get(s.b) || []), s.a]);
    }
    for (const occ of connected) for (const next of neighbors.get(occ) || []) connected.add(next);
    return this.instances(m.part).filter(
      (o) => !connected.has(o.id) && this.availableOn(o.id, m.mate_reserves),
    );
  }
  exportDesign() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { design: this.design, revision: this.revision, process: this.process, objects: this.records },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = this.design.id + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  ref(p: Occurrence) {
    return 'P' + (this.design.parts.findIndex((row) => row.id === p.id) + 1);
  }
  occurrenceName(id: string) {
    const p = this.design.parts.find((row) => row.id === id);
    return p ? this.ref(p) + ' · ' + this.partName(p.part) : id;
  }
  stepInputs(index: number) {
    const raw = this.records['RoutingOperation']?.[index]?.['join_inputs_json'];
    if (typeof raw !== 'string') return '';
    return (JSON.parse(raw) as { kind: string; ref: string; occurrence_ref: string }[])
      .map((i) => {
        if (i.kind === 'part') return this.occurrenceName(i.occurrence_ref.split('/').pop()!);
        const n = this.design.steps.findIndex((s) => s.id === i.ref.split('/').pop());
        return 'Subassembly ' + (n + 1);
      })
      .join(' + ');
  }
  resetToolPlan() {
    this.toolMode = '';
    this.toolNames = '';
    this.approach = '';
    this.workholding = '';
    this.acceptance = '';
  }
  get toolPlanReady() {
    return (
      !this.toolMode ||
      (!!this.approach.trim() &&
        !!this.workholding.trim() &&
        !!this.acceptance.trim() &&
        (this.toolMode === 'hand' || !!this.toolNames.trim()))
    );
  }
  async inspect(id: string, occurrence = '') {
    this.resetToolPlan();
    const token = ++this.seq;
    this.inspecting = true;
    this.error = '';
    this.detail = undefined;
    this.choice = undefined;
    this.method = '';
    this.mateFilter = '';
    this.selectedOccurrence = occurrence;
    this.mateOccurrence = '';
    try {
      const d = await this.api.inspect(id, [...this.draftFixtures]);
      if (token === this.seq) this.detail = d;
    } catch (e) {
      if (token === this.seq) this.fail(e);
    } finally {
      if (token === this.seq) this.inspecting = false;
      this.changes.markForCheck();
    }
  }
  async start(id: string, occ = '') {
    this.open('parts');
    await this.inspect(id, occ);
  }
  selectMate(m: BenchMate) {
    this.resetToolPlan();
    this.choice = m;
    this.mateOccurrence = '';
  }
  async generate() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const p = await this.api.fixture(this.params);
      this.draftFixtures.add(p.screw.id);
      for (const v of [p.screw, p.insert]) if (!this.parts.some((r) => r.id === v.id)) this.parts.unshift(v);
      this.tab = 'parts';
      await this.inspect(p.screw.id);
      this.choice = this.detail?.mates.find((m) => m.part === p.insert.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  private async apply(next: BenchDesign) {
    const validated = await this.api.compile(next);
    this.design = next;
    this.records = validated.objects;
    this.process = validated.process;
    this.dirty = true;
  }
  async add(join: boolean) {
    if (this.busy || !this.detail || (join && !this.choice)) return;
    this.busy = true;
    this.error = '';
    try {
      const next = structuredClone(this.design);
      const put = (part: string, existing: string) => {
        if (existing) return existing;
        const id = freshId();
        next.parts.push({ id, part });
        return id;
      };
      const a = put(this.detail.part.id, join ? this.selectedOccurrence : '');
      if (join && this.choice) {
        const m = this.choice;
        const b = put(m.part, this.mateOccurrence);
        const use = this.toolMode
          ? {
              method: this.toolMode,
              tool_refs:
                this.toolMode === 'hand'
                  ? []
                  : this.toolNames
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
              approach: this.approach.trim(),
              workholding: this.workholding.trim(),
              acceptance: this.acceptance.trim(),
            }
          : undefined;
        next.steps.push({
          id: freshId(),
          a,
          b,
          fa: m.feature,
          fb: m.mate_feature,
          method: m.method,
          ...(use ? { tool_use: use } : {}),
        });
      }
      await this.apply(next);
      this.feedback = join ? 'Join added.' : 'Part added.';
      this.picker.nativeElement.close();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  async remove(id: string, step = false) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const next = structuredClone(this.design);
      if (step) next.steps.pop();
      else {
        next.parts = next.parts.filter((p) => p.id !== id);
        if (next.ground === id) delete next.ground;
      }
      await this.apply(next);
      this.feedback = step ? 'Last join removed.' : 'Occurrence removed.';
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  /** The fixed body for the DOF count: a named occurrence, or (when none is named) the first occurrence. */
  groundOf(): string {
    return this.design.ground ?? this.design.parts[0]?.id ?? '';
  }
  async setGround(id: string) {
    if (this.busy || this.design.ground === id) return;
    this.busy = true;
    this.error = '';
    try {
      await this.apply({ ...structuredClone(this.design), ground: id });
      this.feedback = 'Fixed body set.';
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  inUse(id: string) {
    return this.design.steps.some((s) => s.a === id || s.b === id);
  }
  async replay() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const result = await this.api.replay(this.design);
      this.feedback =
        'Replayed ' +
        result.steps.length +
        ' planned ' +
        (result.steps.length === 1 ? 'join' : 'joins') +
        ' in dependency order.';
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  async save() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const r = await this.api.save(this.design, this.revision);
      this.records = r.objects;
      this.process = r.process;
      this.revision = r.revision;
      this.dirty = false;
      this.feedback = 'Saved revision ' + r.revision;
      this.saved = (await this.api.list()).designs;
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  async load(id: string) {
    if (this.busy || (this.dirty && !window.confirm('Discard unsaved changes and open this assembly?')))
      return;
    this.busy = true;
    this.error = '';
    try {
      const r = await this.api.load(id);
      this.design = r.design;
      this.revision = r.revision;
      this.records = r.objects;
      this.process = r.process;
      this.dirty = false;
      this.feedback = 'Opened revision ' + r.revision;
      this.detail = undefined;
      this.picker.nativeElement.close();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  newDesign() {
    if (this.dirty && !window.confirm('Discard unsaved changes and start a new assembly?')) return;
    this.design = blank();
    this.revision = 0;
    this.dirty = false;
    this.records = {};
    this.process = {};
    this.feedback = '';
    this.detail = undefined;
    this.close();
  }
}
