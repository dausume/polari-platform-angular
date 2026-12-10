import { Injectable } from '@angular/core';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';
import { queryInputs, runRead } from '@services/solution-read';

/**
 * mag-7: the /magnetics/motor surface (motors module seam).
 *
 * cea-4 (2026-12-10): every method runs the motors-run-read-* solution that answers what /api/motors/* did (the
 * door's handler bodies, lifted verbatim; payload parity proved route by route), instead of calling the door.
 *
 * Refusal-shaped bodies ({ok:false, refusal, suggestion}) resolve, never throw — a gated-off module renders as a
 * message, never a blank page.
 */
const UNREACHABLE = "backend unreachable or module off — is 'motors' in POLARI_MODULES?";

@Injectable({ providedIn: 'root' })
export class MotorsService {
  constructor(private solutions: SolutionManagerService) {}

  private read(name: string, inputs: Record<string, unknown> = {}): Promise<any> {
    return runRead(this.solutions, 'motors-run-read-' + name, inputs, UNREACHABLE);
  }

  designs(): Promise<any> { return this.read('designs'); }

  clockSim(design: string, pulses: number,
           alternating: boolean): Promise<any> {
    return this.read('clock-sim', {
      design_name: design, ...queryInputs({ pulses, alternating }) });
  }

  torque(design: string): Promise<any> {
    return this.read('torque', { design_name: design });
  }

  materials(design: string): Promise<any> {
    return this.read('materials', { design_name: design });
  }

  parts(design: string): Promise<any> {
    return this.read('parts', { design_name: design });
  }

  winding(design: string): Promise<any> {
    return this.read('winding', { design_name: design });
  }

  windingSweep(design: string): Promise<any> {
    return this.read('winding-sweep', { design_name: design });
  }

  drive(design: string): Promise<any> {
    return this.read('drive', { design_name: design });
  }

  verifySummary(design: string): Promise<any> {
    return this.read('verify', { design_name: design });
  }

  /** WRITES a verification record (the door's POST /verify/{design}). */
  recordVerification(design: string, body: {
    kind: string; stepsCommanded: number; stepsTaken: number;
    durationS?: number; notes?: string;
  }): Promise<any> {
    return this.read('verify-record', { design_name: design, payload: body });
  }

  /** The M1 / M2 step sequence the clock scene replays (was a direct /api/motors/{route}/{design}?steps= call). */
  sequence(route: 'm1-sequence' | 'm2-rotation', design: string,
           steps: number): Promise<any> {
    return this.read(route, { design_name: design, ...queryInputs({ steps }) });
  }

  /** viz-2 clock scene layers (was a direct /api/motors/clock-scene/{view}?scene= call). */
  clockScene(view: string, scene?: string): Promise<any> {
    return this.read('clock-scene', { view_name: view, ...queryInputs({ scene }) });
  }

  // view-1: discipline views as data + goals/scales.
  clockViews(): Promise<any> {
    return this.read('clock-views');
  }

  clockView(name: string, params: Record<string, string>):
      Promise<any> {
    return this.read('clock-view', { view_name: name, ...queryInputs(params) });
  }

  componentView(part: string, design: string): Promise<any> {
    return this.read('component-view', { part_name: part, ...queryInputs({ design }) });
  }

  goals(): Promise<any> { return this.read('goals'); }
}
