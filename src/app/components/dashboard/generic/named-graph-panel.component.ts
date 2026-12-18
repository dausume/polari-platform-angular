import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterModule } from '@angular/router';

import {
  GraphRendererComponent,
} from '@components/graph-config/graph-renderer/graph-renderer';
import { NamedGraphConfig } from '@models/graphs/NamedGraphConfig';
import {
  GraphDefinitionService,
} from '@services/graph/graph-definition.service';
import { PolariService } from '@services/polari-service';
import { hasBlankParam } from './class-rows-interaction';
import { fetchData, isSolutionPath, payloadRows } from './data-source';

/**
 * Generic no-code panel for ONE named GraphDefinition — the
 * ORIGINAL graphs design (GraphDefinition rows + graph-renderer)
 * made display-page-embeddable, module-agnostic and static (the
 * msim graph panel is the live-polling sibling). The graph stays
 * CONFIGURABLE: the settings link opens it in the Graphs editor,
 * and edits to the row change this panel with zero code.
 *
 * Data source: `dataPath` GETs {ok, rows: [...]} (long-form or
 * flat — whatever the definition's dimensions name); a payload
 * carrying `refusal` renders verbatim. Without dataPath, the
 * definition's source_class rows are fetched via CRUDE.
 *
 * `dataPath` may also be `solution:<name>?input=value#pick` (data-source.ts): the solution's answer is charted - an array of
 * records, or `{rows}` - so a computed curve (a motor card's torque-speed points) plots without a GET door. A `{scope:key}` in
 * the path follows the page: a change reloads, and while the key is still blank `emptyText` is shown and nothing is asked.
 */
@Component({
  standalone: true,
  selector: 'named-graph-panel',
  imports: [CommonModule, RouterModule, MatIconModule,
            MatProgressSpinnerModule, GraphRendererComponent],
  template: `
    <div class="named-graph-panel">
      <div *ngIf="loading" class="state"><mat-spinner diameter="28"></mat-spinner></div>
      <div *ngIf="error" class="state error">{{ error }}</div>
      <div *ngIf="waiting" class="state">{{ emptyText }}</div>
      <div *ngIf="refusal" class="refusal">
        <strong [title]="config?.name || graphName">{{ friendlyName() }}</strong>
        <p>{{ refusal }}</p>
      </div>
      <ng-container *ngIf="!loading && !error && !refusal && !waiting && config">
        <div class="panel-title">
          <mat-icon>show_chart</mat-icon>
          <span>{{ config.name }}</span>
          <a mat-icon-button [routerLink]="['/graphs']"
             title="Configure this graph (Graphs page)">
            <mat-icon>settings</mat-icon>
          </a>
        </div>
        <p class="desc" *ngIf="config.description">{{ config.description }}</p>
        <graph-renderer [config]="config" [instanceData]="rows"
                        [classTypeData]="{}"></graph-renderer>
      </ng-container>
    </div>
  `,
  styles: [`
    .state { padding: 16px; color: var(--text-secondary, #666); }
    .state.error { color: var(--error-text, #b3261e); }
    .refusal { border-left: 3px solid var(--warning-text, #eb6834);
               padding: 8px 12px; }
    .refusal p, .desc { color: var(--text-secondary, #666);
                        font-size: 0.85em; margin: 4px 0; }
    .panel-title { display: flex; align-items: center; gap: 6px;
                   font-weight: 600; }
  `],
})
export class NamedGraphPanelComponent implements OnInit, OnChanges {
  /** GraphDefinition row NAME (seeded graphs address by name). */
  @Input() graphName = '';
  /** Optional data endpoint returning {ok, rows} or {refusal};
   *  omitted -> CRUDE rows of the definition's source_class. */
  @Input() dataPath = '';
  /** Shown while dataPath still has a blank input (a page scope nobody has picked). */
  @Input() emptyText = 'Pick a row above to see this graph.';

  config: NamedGraphConfig | null = null;
  rows: any[] = [];
  loading = true;
  error: string | null = null;
  refusal: string | null = null;
  waiting = false;

  constructor(private graphDefService: GraphDefinitionService,
              private http: HttpClient,
              private polariService: PolariService) {}

  ngOnInit(): void {
    if (!this.graphName) {
      this.loading = false;
      this.error = 'named-graph-panel: no graphName input.';
      return;
    }
    this.graphDefService.loadConfigByName(this.graphName).subscribe({
      next: (config: NamedGraphConfig) => {
        this.config = config;
        this.loadRows(config);
      },
      error: (err: any) => {
        this.loading = false;
        this.error = err?.message
          || `GraphDefinition "${this.graphName}" failed to load`;
      },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const c = changes['dataPath'];
    if (c && !c.firstChange && this.config) {
      this.refusal = null; this.error = null; this.rows = [];
      this.loadRows(this.config);
    }
  }

  private loadRows(config: NamedGraphConfig): void {
    this.waiting = !!this.dataPath && hasBlankParam(this.dataPath);
    if (this.waiting) { this.loading = false; return; }
    this.loading = true;
    if (isSolutionPath(this.dataPath)) {
      const path = this.dataPath;
      fetchData(this.http, this.polariService, path).subscribe((payload: any) => {
        if (path !== this.dataPath) { return; }          // a newer pick is already loading
        this.loading = false;
        if (payload && typeof payload === 'object' && !Array.isArray(payload) && payload.ok === false) {
          this.refusal = String(payload.error || 'The solution refused.');
          return;
        }
        this.rows = payloadRows(payload, false);
      });
      return;
    }
    const base = this.polariService.getBackendBaseUrl();
    const url = this.dataPath
      ? base + this.dataPath
      : `${base}/${config.source_class}`;
    this.http.get<any>(url, this.polariService.backendRequestOptions)
      .subscribe({
        next: (payload: any) => {
          this.loading = false;
          if (payload && payload.refusal) {
            this.refusal = payload.refusal;
            return;
          }
          this.rows = this.dataPath
            ? (payload?.rows || [])
            : this.crudeRows(payload);
        },
        error: (err: any) => {
          this.loading = false;
          const body = err?.error;
          // a backend REFUSAL (ok:false with error/refusal text, 422)
          // is information, not a fetch failure — show its words
          if (body && (body.refusal || (body.ok === false && body.error))) {
            this.refusal = String(body.refusal || body.error);
          } else {
            this.error = `data fetch failed: `
              + (err?.message || 'request failed');
          }
        },
      });
  }

  /** CRUDE read-all responses vary; accept the common shapes. */
  private crudeRows(payload: any): any[] {
    if (Array.isArray(payload)) { return payload; }
    if (Array.isArray(payload?.data)) { return payload.data; }
    if (Array.isArray(payload?.objects)) { return payload.objects; }
    return [];
  }

  /** Graph rows are named as identifiers (cnt-device-score-terms,
   *  cntfet-figure-vs1-fig7a); readers see a label. The identifier
   *  stays in the tooltip and the gear link. */
  friendlyName(): string {
    const n = String(this.config?.name || this.graphName || '');
    return n
      .replace(/^cnt-device-/, '')
      .replace(/^cntfet-figure-/, 'figure: ')
      .replace(/^si-refinement-/, 'refinement: ')
      .replace(/^cnt-library-/, 'library: ')
      .replace(/-/g, ' ');
  }
}
