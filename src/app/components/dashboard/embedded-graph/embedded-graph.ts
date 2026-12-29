import { Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GraphDefinitionService } from '@services/graph/graph-definition.service';
import { CRUDEservicesManager } from '@services/crude-services-manager';
import { NamedGraphConfig } from '@models/graphs/NamedGraphConfig';
import { GraphRendererComponent } from '@components/graph-config/graph-renderer/graph-renderer';
import { crudeInstances } from '../crude-rows';

/**
 * Thin wrapper that loads a graph config by ID and renders it via graph-renderer.
 * Display definitions only store the config ID in componentProps — this component
 * resolves the full config at render time.
 */
@Component({
  standalone: true,
  selector: 'embedded-graph',
  template: `
    <graph-renderer *ngIf="loadedConfig"
      [config]="loadedConfig"
      [instanceData]="instanceData"
      [classTypeData]="classTypeData">
    </graph-renderer>
    <div *ngIf="loading" class="embedded-loading">Loading graph...</div>
    <div *ngIf="error" class="embedded-error">{{ error }}</div>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    .embedded-loading {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      color: #666;
      font-size: 14px;
    }
    .embedded-error {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      color: #c62828;
      background: #ffebee;
      font-size: 13px;
      border-radius: 4px;
    }
  `],
  imports: [CommonModule, GraphRendererComponent]
})
export class EmbeddedGraphComponent implements OnInit {
  @Input() graphConfigId!: string;

  /** Resolve the config by its seeded NAME instead of a runtime id.
   *  Ids are instance-local (they change on every fresh volume), so
   *  a seeded display row can only ever know the graph's name — the
   *  gap the climate arc named. When both are set, name wins. */
  @Input() graphName = '';

  /** Field holding the reference this embed is scoped to
   *  (e.g. 'design_ref'). Empty = every row of the class.
   *
   *  A per-object definition describes HOW to render a class; the
   *  reference says WHICH rows this page is about. Without it an
   *  embed on an M0 page silently showed every design's rows. */
  @Input() filterField = '';

  /** The reference value (e.g. 'clock-lavet-m0'). */
  @Input() filterValue = '';
  @Input() className: string = '';
  @Input() classTypeData: any = {};

  loadedConfig: NamedGraphConfig | null = null;
  instanceData: any[] = [];
  loading: boolean = true;
  error: string = '';

  constructor(
    private graphDefService: GraphDefinitionService,
    private crudeManager: CRUDEservicesManager
  ) {}

  ngOnInit(): void {
    if (!this.graphConfigId && !this.graphName) {
      this.loading = false;
      this.error = 'No graph config ID or name provided';
      return;
    }

    const load$ = this.graphName
      ? this.graphDefService.loadConfigByName(this.graphName)
      : this.graphDefService.loadConfig(this.graphConfigId);
    load$.subscribe({
      next: (config: NamedGraphConfig) => {
        this.loadedConfig = config;
        this.loadInstanceData();
      },
      error: (err: any) => {
        this.loading = false;
        this.error = this.graphName
          ? `Failed to load graph config "${this.graphName}"`
          : 'Failed to load graph config';
        console.error('[EmbeddedGraph] Load config error:', err);
      }
    });
  }

  private loadInstanceData(): void {
    if (!this.className) {
      this.loading = false;
      return;
    }

    const crudeService = this.crudeManager.getCRUDEclassService(this.className);
    const filter = this.filterField && this.filterValue
      ? { [this.filterField]: this.filterValue }
      : undefined;
    crudeService.readAll(filter).subscribe({
      next: (data: any) => {
        this.instanceData = this.parseInstances(data);
        this.loading = false;
      },
      error: () => {
        this.instanceData = [];
        this.loading = false;
      }
    });
  }

  private parseInstances(data: any): any[] {
    return crudeInstances(data, this.className);
  }
}
