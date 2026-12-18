import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { BottomFeedDesignerComponent } from './bottom-feed-designer.component';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { RuntimeConfigService } from '@services/runtime-config.service';
import { freshId } from '@services/mech/assembly-bench.service';

interface Variant {
  name: string;
  title: string;
  root_feed: string;
  hydraulic_model: string;
  interfaces: string[];
}
interface PulseSample {
  hours: number;
  soil_gain_ml: number;
  saturated_soil_ml: number;
  remaining_dose_ml: number;
  outlet_ml: number;
}
interface PulseResult {
  dose_ml: number;
  samples: PulseSample[];
}
interface Candidate {
  plants?: string[];
  variant: string;
  knobs: Record<string, number | string>;
}
interface Tier {
  plant: string;
  water_served: number;
  nutrient_served: Record<string, number>;
  overflow_l: number;
}
interface Result {
  worst_water: number;
  worst_nutrient: number;
  catch_l: number;
  tiers: Tier[];
  water_residual_l: number;
}
interface Ranking {
  candidate: Candidate;
  result: Result;
}
interface Study {
  name: string;
  title: string;
  scenario: Record<string, unknown>;
  candidates: Candidate[];
  objective: string;
}

@Component({
  standalone: true,
  selector: 'pot-flow-study',
  imports: [CommonModule, FormsModule, RouterLink, BottomFeedDesignerComponent],
  templateUrl: './pot-flow-study.component.html',
  styles: [
    `
      :host {
        display: block;
        color: var(--text-primary, #173633);
        background: var(--surface-primary, white);
        font:
          1rem/1.45 Inter,
          sans-serif;
      }
      main {
        max-width: 70rem;
        margin: auto;
        padding: 2rem;
      }
      h1,
      h2 {
        margin: 0 0 0.6rem;
      }
      h2 {
        font-size: 1.3rem;
      }
      section {
        border-top: 1px solid #aabbb5;
        padding: 1.3rem 0;
        margin-top: 1.4rem;
      }
      label {
        display: grid;
        gap: 0.3rem;
      }
      .controls {
        display: flex;
        gap: 1rem;
        flex-wrap: wrap;
        align-items: end;
      }
      input,
      button,
      textarea,
      select {
        font: inherit;
        padding: 0.4rem 0.6rem;
        max-width: 100%;
      }
      textarea {
        width: 100%;
        box-sizing: border-box;
        font: 0.9rem/1.3 monospace;
      }
      button {
        cursor: pointer;
      }
      .primary {
        background: #185f54;
        color: white;
        border: 1px solid #185f54;
        border-radius: 0.25rem;
      }
      table {
        border-collapse: collapse;
        width: 100%;
        margin: 0.7rem 0;
      }
      td,
      th {
        border-bottom: 1px solid #b5c6c0;
        padding: 0.5rem;
        text-align: left;
      }
      .error {
        color: #a23424;
      }
      details {
        margin: 0.8rem 0;
      }
      small {
        display: block;
      }
      button:disabled {
        opacity: 0.55;
      }
      .scroll {
        overflow: auto;
      }
    `,
  ],
})
export class PotFlowStudyComponent implements OnInit {
  variants: Variant[] = [];
  studies: Study[] = [];
  variant = '';
  pulse?: PulseResult;
  pulseScenario = '';
  get family() {
    return this.variants.find(v => v.name === this.variant)?.hydraulic_model;
  }
  selectVariant(name: string) {
    this.variant = name;
    this.pulse = undefined;
    const boundary = this.family === 'bottom-feed'
      ? { primed: true } : { dose_ml: 120, delivery_hours: 1, outlet_path_mm: 40 };
    this.pulseScenario = JSON.stringify({ medium: 'coir-perlite-mix', initial_vol: 0.30,
      residual_vol: 0.06, alpha_per_mm: 0.012, n: 1.65, hours: 12, ...boundary }, null, 2);
  }
  async runPulse() {
    await this.action(async () => {
      this.pulse = undefined;
      this.pulse = await firstValueFrom(this.http.post<PulseResult>(
        this.base + '/variants/' + encodeURIComponent(this.variant) + '/soil-pulse',
        JSON.parse(this.pulseScenario),
      ));
    });
  }
  study = '';
  scenario = '';
  candidates = '';
  objective = 'worst_nutrient';
  ranking: Ranking[] = [];
  active?: Ranking;
  busy = false;
  message = '';
  error = '';
  constructor(
    private http: HttpClient,
    private config: RuntimeConfigService,
    private router: Router,
    private changes: ChangeDetectorRef,
  ) {}
  get base() {
    return this.config.getBackendBaseUrl() + '/api/aquaponics/pot-flow';
  }
  async action(work: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await work();
    } catch (e: any) {
      this.error =
        e?.error?.error || e?.error?.title || e?.message || 'Request failed.';
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
  get isDesigner() { return this.router.url.split(/[?#]/)[0] === '/aquaponics/bottom-feed-design'; }
  ngOnInit() {
    if (this.isDesigner) return;
    void this.action(async () => {
      const [a, b] = await Promise.all([
        firstValueFrom(
          this.http.get<{ variants: Variant[] }>(this.base + '/variants'),
        ),
        firstValueFrom(
          this.http.get<{ scenarios: Study[] }>(this.base + '/scenarios'),
        ),
      ]);
      this.variants = a.variants;
      this.selectVariant(this.variants.find(v => v.hydraulic_model === 'bottom-feed')?.name || this.variants[0]?.name || '');
      this.studies = b.scenarios;
      if (this.studies.length) this.choose(this.studies[0].name);
    });
  }
  choose(name: string) {
    const study = this.studies.find((s) => s.name === name);
    if (!study) return;
    this.study = name;
    this.scenario = JSON.stringify(study.scenario, null, 2);
    this.candidates = JSON.stringify(study.candidates, null, 2);
    this.objective = study.objective;
    this.clear();
  }
  clear() {
    this.ranking = [];
    this.active = undefined;
    this.error = '';
    this.message = '';
  }
  async compare() {
    await this.action(async () => {
      this.ranking = [];
      this.active = undefined;
      const result = await firstValueFrom(
        this.http.post<{ ranked: Ranking[] }>(this.base + '/compare', {
          scenario: JSON.parse(this.scenario),
          candidates: JSON.parse(this.candidates),
          objective: this.objective,
        }),
      );
      this.ranking = result.ranked;
      this.active = this.ranking[0];
    });
  }
  async openBench(candidate: Candidate = { variant: this.variant, knobs: {} }) {
    await this.action(async () => {
      const id = freshId();
      await firstValueFrom(
        this.http.post(
          this.base +
            '/variants/' +
            encodeURIComponent(candidate.variant) +
            '/bench/' +
            id,
          candidate.knobs || {},
        ),
      );
      await this.router.navigate(['/assembly-bench'], {
        queryParams: { design: id },
      });
    });
  }
  async download(candidate: Candidate, cad: boolean) {
    await this.action(async () => {
      const path =
        this.base +
        '/variants/' +
        encodeURIComponent(candidate.variant) +
        (cad ? '/cad' : '');
      const blob = await firstValueFrom(
        this.http.post(path, candidate.knobs, { responseType: 'blob' }),
      );
      const url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = candidate.variant + (cad ? '.FCMacro' : '.json');
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
}
