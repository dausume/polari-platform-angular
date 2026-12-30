/**
 * /ai-hosting — ai-7: remote-hosting suggestions with DATED prices
 * (Dustin: "a page for suggesting remote hosting services with
 * prices (dates on the prices for last update should be listed)").
 *
 * Reads /api/appstore/ai-tools/hosting-options: rentable options
 * whose fit against the localai hosting profiles is DERIVED from
 * declared specs (unverified where marketplace listings vary), and
 * whose every price wears its as-of date — stale dates (>90 days)
 * are flagged, not trusted. Connecting a rented box back to polari
 * is the store's "Connect a remotely-hosted instance" flow.
 */
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PolariService } from '@services/polari-service';

interface HostingFit {
  profile: string;
  verdict: string;
  detail: string[];
}

/** ai-8: one buyable build from the computerparts module. */
interface BuildReport {
  name: string;
  title: string;
  purpose: string;
  specs: { cores?: number; ram_mb?: number; disk_mb?: number;
           gpu_model?: string; vram_mb?: number };
  parts: { name: string; title: string; price_amount: number;
           price_as_of: string; price_note: string }[];
  missing_parts: string[];
  total_usd: number;
  price_as_of_oldest: string;
  notes: string;
  assembly?: { feasible: boolean | null; note: string;
               checks: { check: string; verdict: string;
                         detail: string }[] };
  fit?: HostingFit[];
  break_even?: { vs: string; monthly_usd: number;
                 months: number | null }[];
}

interface BuySection {
  available: boolean;
  note?: string;
  builds?: BuildReport[];
  advisory?: { sparing: string; sustained: string };
}

/** ai-9: one fork pin (or named gap). */
interface ForkPinRow {
  name: string;
  title: string;
  upstream_url: string;
  fork_url: string;
  license: string;
  role: string;
  status: string;
  cpu_ok: boolean;
  needed_for: string;
  verified_at: string;
  notes: string;
  /** open-weight agent category (appstore.custom.agent_hosting) */
  category?: string;
}

/** Open-weight agent categories (Dustin 2026-12-23). */
interface AgentCategory { key: string; title: string; what: string;
                          runs: string; }

/** A robot base model: code AND weights licences, verdict. */
interface RobotModel { name: string; category: string; framework: string;
                       params: number | null; code: string; weights: string;
                       base: string; verdict: string; src: string; }

/** An external agent host, by type, with its setup steps. */
interface AgentHost {
  name: string; option: string; provider: string; host_type: string;
  billing: string; billing_title: string; fixed_cost: boolean | null;
  budget_rule: string; workloads: string[]; categories: string[];
  sovereignty: string; energy: string; caveats: string[];
  setup: Record<string, string[]>; src: string; as_of: string;
}

interface AgentHostsSection {
  hosts: AgentHost[]; categories: AgentCategory[]; budget_rule: string;
  robot_models: RobotModel[]; note: string;
}

interface HostingOption {
  name: string;
  provider: string;
  title: string;
  kind: string;
  cores: number;
  ram_mb: number;
  disk_mb: number;
  gpu_model: string;
  price_amount: number;
  price_unit: string;
  price_as_of: string;
  price_source: string;
  price_note: string;
  sovereignty: string;
  notes: string;
  fit: HostingFit[];
  billing?: string;
  billing_title?: string;
  fixed_cost?: boolean | null;
  budget_rule?: string;
}

@Component({
  standalone: true,
  selector: 'app-ai-hosting',
  imports: [CommonModule, MatButtonModule, MatIconModule,
            RouterModule],
  template: `
    <div class="hosting-page">
      <div class="head">
        <div>
          <h1>Remote hosting for self-hosted AI</h1>
          <p class="sub">
            When the isle can't realistically host a model, rent a
            machine, run the same LocalAI container there, and
            connect it back with the store's
            <a routerLink="/isle-store">"Connect a remotely-hosted
            instance"</a> flow. Every price below shows when it was
            last checked — <strong>re-check the source before
            deciding</strong>.
          </p>
          <p class="sub">
            Note: the LocalAI project itself sells NO hosted
            instances — it is MIT self-hosted software (checked
            2026-08-16). Renting a machine below and running the
            container IS the remote path; managed endpoints
            (OpenRouter-style) are intermediaries, priced
            per-token, not monthly.
          </p>
          <p class="sub honesty" *ngIf="honesty">{{ honesty }}</p>
        </div>
        <button mat-stroked-button (click)="load()"
                [disabled]="loading">
          <mat-icon>refresh</mat-icon> Refresh
        </button>
      </div>

      <div class="load-error" *ngIf="loadError">{{ loadError }}</div>
      <div class="loading" *ngIf="loading">Loading options…</div>

      <!-- ai-8: rent vs buy, said plainly -->
      <div class="advisory" *ngIf="buy?.advisory">
        <p><mat-icon inline>schedule</mat-icon>
          {{ buy!.advisory!.sparing }}</p>
        <p><mat-icon inline>savings</mat-icon>
          {{ buy!.advisory!.sustained }}</p>
      </div>

      <section *ngFor="let kind of kindsPresent()">
        <h2>{{ kindLabel[kind] || kind }}</h2>
        <div class="option" *ngFor="let o of ofKind(kind)">
          <div class="option-head">
            <strong>{{ o.provider }}</strong> — {{ o.title }}
            <span class="badge"
                  [class.badge-warn]="o.sovereignty === 'intermediary'">
              {{ o.sovereignty }}</span>
            <span class="badge badge-gpu" *ngIf="o.gpu_model">
              {{ o.gpu_model }}</span>
          </div>
          <div class="price-row">
            <span class="price">{{ o.price_amount }}
              {{ o.price_unit }}</span>
            <span class="badge"
                  [class.badge-warn]="isStale(o.price_as_of)"
                  [title]="isStale(o.price_as_of)
                    ? 'over 90 days old — re-check before trusting'
                    : 'when this price was last checked'">
              price as of {{ o.price_as_of }}
              {{ isStale(o.price_as_of) ? '⚠ stale' : '' }}</span>
            <a class="src" [href]="o.price_source" target="_blank"
               rel="noopener">source ↗</a>
            <span class="badge" *ngIf="o.billing"
                  [class.fit-fits]="o.fixed_cost === true"
                  [class.badge-warn]="o.fixed_cost === false"
                  [class.fit-unverified]="o.fixed_cost === null"
                  [title]="o.budget_rule || ''">
              {{ o.billing_title }}</span>
          </div>
          <div class="fit-row">
            <span *ngFor="let f of o.fit" class="badge fit-{{ f.verdict }}"
                  [title]="f.detail.join('; ') || 'fits this profile'">
              {{ f.profile }}: {{ f.verdict }}</span>
          </div>
          <p class="note" *ngIf="o.price_note">{{ o.price_note }}</p>
          <p class="note dim" *ngIf="o.notes">{{ o.notes }}</p>
        </div>
      </section>

      <!-- ai-10: external agent hosts by TYPE, with the budget rule
           and how to set an agent up on each (Dustin 2026-12-23). -->
      <section *ngIf="agentHosts?.hosts?.length">
        <h2>External agent hosts — how to set up an agent</h2>
        <p class="sub"><strong>Budget rule:</strong>
          {{ agentHosts!.budget_rule }}</p>
        <p class="sub">{{ agentHosts!.note }}</p>
        <div class="option" *ngFor="let h of agentHosts!.hosts">
          <div class="option-head">
            <strong>{{ h.provider }}</strong> — {{ h.host_type }}
            <span class="badge"
                  [class.fit-fits]="h.fixed_cost === true"
                  [class.badge-warn]="h.fixed_cost === false"
                  [class.fit-unverified]="h.fixed_cost === null"
                  [title]="h.budget_rule">{{ h.billing_title }}</span>
            <span class="badge"
                  [class.badge-warn]="h.sovereignty === 'intermediary'">
              {{ h.sovereignty }}</span>
            <span class="badge" *ngFor="let w of h.workloads">
              {{ w }}</span>
          </div>
          <p class="note">For: <span *ngFor="let c of h.categories;
              let last = last">{{ categoryTitle(c) }}{{ last ? ''
              : ' · ' }}</span></p>
          <p class="note dim">Energy: {{ h.energy }}</p>
          <ul class="note" *ngIf="h.caveats.length">
            <li *ngFor="let c of h.caveats">{{ c }}</li>
          </ul>
          <div *ngFor="let w of h.workloads">
            <p class="note"><strong>Set up for {{ w }}:</strong></p>
            <ol class="note steps">
              <li *ngFor="let st of h.setup[w] ?? []">{{ st }}</li>
            </ol>
          </div>
          <p class="note dim">Checked {{ h.as_of }} —
            <span *ngFor="let u of h.src.split(' ; ')">
              <a [href]="u" target="_blank" rel="noopener">{{ u }}</a>
            </span></p>
        </div>
      </section>

      <!-- ai-8: buy the machine instead — builds from the
           computerparts module, cost DERIVED from part rows,
           assembly checks derived from declared specs. -->
      <section *ngIf="buy">
        <h2>Or buy the machine (own it outright)</h2>
        <p class="sub" *ngIf="!buy.available">{{ buy.note }}</p>
        <div class="option" *ngFor="let b of buy.builds ?? []">
          <div class="option-head">
            <strong>{{ b.title }}</strong>
            <span class="badge badge-gpu"
                  *ngIf="b.specs.gpu_model">
              {{ b.specs.gpu_model }}</span>
            <span class="badge"
                  *ngIf="b.assembly?.feasible === true"
                  [title]="assemblyDetail(b)">assembly: checks
              pass</span>
            <span class="badge badge-warn"
                  *ngIf="b.assembly?.feasible === false"
                  [title]="assemblyDetail(b)">assembly:
              MISMATCH</span>
          </div>
          <p class="note">{{ b.purpose }}</p>
          <div class="price-row">
            <span class="price">\${{ b.total_usd }}</span>
            <span class="badge"
                  [class.badge-warn]="isStale(b.price_as_of_oldest)"
                  title="derived from the part rows — freshness of
                         the stalest part price">
              parts priced as of {{ b.price_as_of_oldest }}
              {{ isStale(b.price_as_of_oldest) ? '⚠ stale' : ''
              }}</span>
          </div>
          <div class="fit-row" *ngIf="b.fit">
            <span *ngFor="let f of b.fit"
                  class="badge fit-{{ f.verdict }}"
                  [title]="f.detail.join('; ') || 'fits'">
              {{ f.profile }}: {{ f.verdict }}</span>
          </div>
          <div class="fit-row" *ngIf="b.break_even?.length">
            <span class="badge" *ngFor="let be of b.break_even">
              pays for itself in {{ be.months }} mo vs
              {{ be.vs }} (\${{ be.monthly_usd }}/mo)</span>
          </div>
          <p class="note dim" *ngIf="b.notes">{{ b.notes }}</p>
          <p class="note dim">
            Parts: <span *ngFor="let p of b.parts; let last = last">
              {{ p.title }} (\${{ p.price_amount }}){{ last ? ''
              : ' · ' }}</span>
          </p>
        </div>
      </section>

      <!-- ai-9: the SOFTWARE half of self-hosting — every upstream
           pinned as a fork under dausume/ (upstreams can relicense;
           a fork cannot be retroactively changed), plus the named
           not-pinned gaps. verified_at = last checked on GitHub. -->
      <section *ngIf="pins.length || agentCategories.length">
        <h2>Open-weight agents — by category</h2>
        <div class="option" *ngFor="let c of agentCategories">
          <div class="option-head"><strong>{{ c.title }}</strong></div>
          <p class="note">{{ c.what }}</p>
          <p class="note dim">Runs: {{ c.runs }}</p>
          <p class="note" *ngIf="pinsOf(c.key).length">Pinned:
            <span *ngFor="let p of pinsOf(c.key); let last = last">
              {{ p.name }}{{ last ? '' : ' · ' }}</span></p>
          <table class="link-table" *ngIf="modelsOf(c.key).length">
            <tr><th>base model</th><th>framework</th><th>code</th>
              <th>weights</th><th>verdict</th></tr>
            <tr *ngFor="let m of modelsOf(c.key)"
                [class.pin-dim]="!m.verdict.startsWith('usable')"
                [title]="m.base ? 'base: ' + m.base : ''">
              <td><a [href]="m.src.split(' ; ')[0]" target="_blank"
                     rel="noopener">{{ m.name }}</a></td>
              <td>{{ m.framework }}</td><td>{{ m.code }}</td>
              <td>{{ m.weights }}</td><td>{{ m.verdict }}</td>
            </tr>
          </table>
        </div>
        <h2>The pinned forks — software for self-hosting</h2>
        <p class="sub">
          Forks under <code>github.com/dausume/</code> are this
          project's license pins (the rns relicensing lesson).
          A CPU-only machine needs the <strong>LocalAI</strong> pin
          + the cpu-ok backends; weights carry their own licenses —
          check both.
        </p>
        <table class="link-table pins-table">
          <tr><th>pin</th><th>role</th><th>license</th>
            <th>cpu</th><th>status</th><th>verified</th>
            <th>category</th></tr>
          <tr *ngFor="let p of pins"
              [class.pin-dim]="p.status !== 'forked'"
              [title]="p.needed_for + (p.notes ? ' — ' + p.notes
                       : '')">
            <td>
              <a *ngIf="p.fork_url" [href]="p.fork_url"
                 target="_blank" rel="noopener">{{ p.name }}</a>
              <span *ngIf="!p.fork_url">{{ p.name }}</span>
            </td>
            <td>{{ p.role }}</td>
            <td>{{ p.license }}</td>
            <td>{{ p.cpu_ok ? 'yes' : '—' }}</td>
            <td [class.proven]="p.status === 'forked'">
              {{ p.status }}</td>
            <td>{{ p.verified_at }}</td>
            <td>{{ categoryTitle(p.category || '') }}</td>
          </tr>
        </table>
        <p class="link-hint">{{ pinsHonesty }} Hover a row for
          what it serves.</p>
      </section>
    </div>
  `,
  styles: [`
    .hosting-page { padding: 16px 20px; max-width: 900px;
      color: var(--text-on-card); }
    .head { display: flex; align-items: flex-start; gap: 12px;
      justify-content: space-between; }
    h1 { margin: 0 0 6px; font-size: 1.3rem; }
    h2 { margin: 18px 0 8px; font-size: 1.05rem; }
    .sub { margin: 0 0 6px; color: var(--text-on-card-muted);
      max-width: 60em; }
    .honesty { font-size: .8rem; font-style: italic; }
    .load-error { color: var(--color-error-text); }
    .loading { color: var(--text-on-card-muted); padding: 16px 0; }
    .option { border: 1px solid var(--border-light);
      border-radius: 8px; padding: 10px 12px; margin: 8px 0;
      background: var(--surface-primary); }
    .option-head { display: flex; align-items: center; gap: 8px;
      flex-wrap: wrap; }
    .price-row { display: flex; align-items: center; gap: 10px;
      margin: 6px 0; flex-wrap: wrap; }
    .price { font-size: 1.05rem; font-weight: 700; }
    .src { font-size: .8rem; }
    .fit-row { display: flex; gap: 6px; flex-wrap: wrap;
      margin: 4px 0; }
    .badge { font-size: .7rem; font-weight: 600; border-radius: 4px;
      padding: 2px 6px; background: var(--surface-secondary);
      border: 1px solid var(--border-light); }
    .badge-warn { background: #b26a00; color: #fff; border: none; }
    .badge-gpu { background: #2e7d32; color: #fff; border: none; }
    .fit-fits { background: #2e7d32; color: #fff; border: none; }
    .fit-no { opacity: .6; }
    .fit-unverified { background: #b26a00; color: #fff;
      border: none; }
    .note { margin: 4px 0 0; font-size: .82rem; }
    .dim { color: var(--text-on-card-muted); }
    .advisory { border: 1px solid var(--border-light);
      border-radius: 8px; padding: 8px 12px; margin: 10px 0;
      background: var(--surface-secondary);
      p { margin: 4px 0; font-size: .88rem; } }
    .link-table { width: 100%; border-collapse: collapse;
      font-size: .8rem;
      th { text-align: left; color: var(--text-on-card-muted);
        padding: 2px 8px 2px 0; }
      td { padding: 3px 8px 3px 0;
        border-top: 1px solid var(--border-light); }
      td.proven { font-weight: 600; } }
    .pins-table { display: block; overflow-x: auto; }
    .pin-dim { opacity: .55; }
    .steps { padding-left: 1.4em; }
    .link-hint { font-size: .75rem;
      color: var(--text-on-card-muted); }
  `],
})
export class AiHostingComponent implements OnInit {
  options: HostingOption[] = [];
  buy: BuySection | null = null;
  pins: ForkPinRow[] = [];
  pinsHonesty = '';
  agentHosts: AgentHostsSection | null = null;
  agentCategories: AgentCategory[] = [];
  robotModels: RobotModel[] = [];
  honesty = '';
  loading = true;
  loadError = '';

  readonly kindLabel: Record<string, string> = {
    'cpu-vps': 'CPU servers — the minimal profile '
      + '(small quantized models)',
    'gpu-vps': 'GPU cloud — the comfortable profile '
      + '(larger/faster models, audio & vision backends)',
    'gpu-dedicated': 'Dedicated GPU servers',
    'managed-endpoint': 'Managed endpoints (intermediaries)',
    'gpu-prepaid': 'GPU jobs on prepaid credit',
  };

  constructor(private http: HttpClient,
              private polariService: PolariService) {}

  ngOnInit(): void { this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.loadError = '';
    const data: any = await firstValueFrom(this.http.get(
      `${this.polariService.getBackendBaseUrl()}`
      + '/api/appstore/ai-tools/hosting-options',
      this.polariService.backendRequestOptions))
      .catch(() => null);
    this.loading = false;
    if (!data?.ok) {
      this.loadError = 'GET /api/appstore/ai-tools/hosting-options '
        + 'did not answer — is the appstore module deployed?';
      return;
    }
    this.options = data.options;
    this.buy = data.buy ?? null;
    this.honesty = data.honesty ?? '';
    this.agentHosts = data.agent_hosts ?? null;
    const forks: any = await firstValueFrom(this.http.get(
      `${this.polariService.getBackendBaseUrl()}`
      + '/api/appstore/ai-tools/fork-pins',
      this.polariService.backendRequestOptions))
      .catch(() => null);
    if (forks?.ok) {
      this.pins = forks.pins;
      this.pinsHonesty = forks.honesty ?? '';
      this.agentCategories = forks.categories ?? [];
      this.robotModels = forks.robot_models ?? [];
    }
  }

  assemblyDetail(b: BuildReport): string {
    return (b.assembly?.checks ?? [])
      .map((c) => `${c.check}: ${c.verdict} (${c.detail})`)
      .join('\n');
  }

  categoryTitle(key: string): string {
    const all = this.agentCategories.length ? this.agentCategories
      : (this.agentHosts?.categories ?? []);
    return all.find((c) => c.key === key)?.title ?? key;
  }

  pinsOf(key: string): ForkPinRow[] {
    return this.pins.filter((p) => p.category === key);
  }

  modelsOf(key: string): RobotModel[] {
    return this.robotModels.filter((m) => m.category === key);
  }

  kindsPresent(): string[] {
    return [...new Set(this.options.map((o) => o.kind))];
  }

  ofKind(kind: string): HostingOption[] {
    return this.options.filter((o) => o.kind === kind);
  }

  /** Over ~90 days old = stale; flagged, never silently trusted. */
  isStale(asOf: string): boolean {
    if (!asOf) { return true; }
    const age = Date.now() - new Date(asOf).getTime();
    return age > 90 * 24 * 3600 * 1000;
  }
}
