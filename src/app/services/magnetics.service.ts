import { Injectable } from '@angular/core';
import { SolutionManagerService } from '@services/no-code-services/solution-manager.service';
import { runRead } from '@services/solution-read';

/**
 * mag-7: the magnetics surface (field views first; circuits ride the same seam later).
 *
 * cea-3 (2026-12-10): each method runs the magnetics-run-read-* solution that answers what /api/magnetics/* did
 * (payload parity proved route by route), instead of calling the door. Refusal-shaped bodies resolve, never throw —
 * a gated-off module renders as a message, never a blank page (same contract as MotorsService).
 */
const UNREACHABLE = "backend unreachable or module off — is 'magnetics' in POLARI_MODULES?";

@Injectable({ providedIn: 'root' })
export class MagneticsService {
  constructor(private solutions: SolutionManagerService) {}

  private read(name: string, inputs: Record<string, unknown> = {}): Promise<any> {
    return runRead(this.solutions, 'magnetics-run-read-' + name, inputs, UNREACHABLE);
  }

  fieldViews(): Promise<any> {
    return this.read('fieldviews');
  }

  fieldView(name: string): Promise<any> {
    return this.read('fieldview', { view: name });
  }

  fieldViewGroup(name: string): Promise<any> {
    return this.read('fieldview-group', { group: name });
  }
}
