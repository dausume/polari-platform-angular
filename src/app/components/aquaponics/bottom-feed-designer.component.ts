import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { RuntimeConfigService } from '@services/runtime-config.service';

type Knobs = Record<string, number | string>;
interface Channel {
  profile: string;
  usable_ml: number;
  soil_ml: number;
  target_pct: number;
  equilibrium_gain_ml: number;
  equilibrium_level_mm: number;
  initial_vol: number;
  math_shape: { name: string; primitive_kind: string; parameters_json: string };
}
interface Geometry {
  channel: Channel;
  top_radius: number;
  bottom_radius: number;
  wall: number;
  height: number;
  deck_z: number;
  media_top: number;
  distributor: { plate_mm: number };
}
interface Sample { hours: number; saturated_pct: number; soil_gain_ml: number; remaining_dose_ml: number; }

@Component({
  standalone: true, selector: 'bottom-feed-designer', imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './bottom-feed-designer.component.html', styleUrls: ['./bottom-feed-designer.component.css'],
})
export class BottomFeedDesignerComponent implements OnInit, OnDestroy {
  @Input() busy = false;
  @Output() cad = new EventEmitter<Knobs>();
  @Output() bench = new EventEmitter<Knobs>();
  @ViewChild('plan', { static: true }) plan!: ElementRef<HTMLCanvasElement>;
  target = 1;
  scale = 1;
  medium = 'coir-perlite-mix';
  initial = 0.45;
  hours = 72;
  geometry?: Geometry;
  samples?: Sample[];
  error = '';
  sizing = false;
  running = false;
  readonly url: string;
  private pending?: Subscription;
  private pulse?: Subscription;
  constructor(private http: HttpClient, config: RuntimeConfigService, private changes: ChangeDetectorRef) {
    this.url = config.getBackendBaseUrl() + '/api/aquaponics/pot-flow/variants/open-manual-bottom-fed';
  }
  get knobs(): Knobs {
    return { target_pct: this.target, size_scale: this.scale, medium: this.medium, initial_vol: this.initial };
  }
  ngOnInit() { this.resize(); }
  ngOnDestroy() { this.pending?.unsubscribe(); this.pulse?.unsubscribe(); }
  changeMedium(name: string) {
    this.medium = name;
    this.initial = name === 'sandy-loam' ? 0.27 : 0.45;
    this.resize();
  }
  resetTrial() {
    this.pulse?.unsubscribe();
    this.samples = undefined;
    this.running = false;
  }
  resize() {
    this.pending?.unsubscribe();
    this.resetTrial();
    this.geometry = undefined;
    this.error = '';
    const canvas = this.plan.nativeElement;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    this.sizing = true;
    this.pending = this.http.post<Geometry>(this.url + '/geometry', this.knobs).subscribe({
      next: g => {
        this.geometry = g;
        this.drawPlan(g);
        this.sizing = false;
        this.changes.markForCheck();
      },
      error: e => { this.sizing = false; this.error = e.error?.error || e.message; this.changes.markForCheck(); },
    });
  }
  run() {
    this.resetTrial();
    this.error = '';
    this.running = true;
    this.pulse = this.http.post<{ samples: Sample[] }>(this.url + '/soil-pulse',
      { knobs: this.knobs, primed: true, hours: this.hours, cells: 200 }).subscribe({
      next: r => { this.samples = r.samples; this.running = false; this.changes.markForCheck(); },
      error: e => { this.running = false; this.error = e.error?.error || e.message; this.changes.markForCheck(); },
    });
  }
  downloadDefinition() {
    if (!this.geometry) return;
    const record = { variant: 'open-manual-bottom-fed', knobs: this.knobs, MathShapeDefinition: this.geometry.channel.math_shape };
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'bottom-feed-' + this.target + 'pct.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  private drawPlan(g: Geometry) {
    const ctx = this.plan.nativeElement.getContext('2d');
    if (!ctx) return;
    const p = JSON.parse(g.channel.math_shape.parameters_json);
    const round = g.channel.profile === 'round';
    const outer = round ? p.center[1]*10 + p.radius*10 : p.r_outer*10;
    const extent = Math.max(outer + 4, g.top_radius);
    const scale = 220 / extent;
    ctx.save();
    ctx.translate(320, 250);
    ctx.scale(scale, -scale);
    ctx.fillStyle = '#ede6d6'; ctx.strokeStyle = '#776c57'; ctx.lineWidth = 2/scale;
    ctx.beginPath(); ctx.arc(0,0,g.top_radius,0,2*Math.PI); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,0,g.top_radius-g.wall,0,2*Math.PI); ctx.stroke();
    ctx.fillStyle = '#78bbbd'; ctx.strokeStyle = '#1e646b';
    ctx.beginPath();
    if (round) {
      ctx.arc(0,p.center[1]*10,p.radius*10,0,2*Math.PI);
    } else {
      const start = (p.azimuth_deg-p.half_angle_deg)*Math.PI/180;
      const end = (p.azimuth_deg+p.half_angle_deg)*Math.PI/180;
      ctx.arc(0,0,p.r_outer*10,start,end);
      if (g.channel.profile === 'ring') ctx.moveTo(p.r_inner*10*Math.cos(end),p.r_inner*10*Math.sin(end));
      ctx.arc(0,0,p.r_inner*10,end,start,true);
      ctx.closePath();
    }
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
