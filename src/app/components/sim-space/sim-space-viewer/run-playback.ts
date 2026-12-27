/**
 * @module sim-space-viewer/run-playback
 *
 * mj-12 (multibody runs in the 3D viewer): pure helpers the viewer uses for
 * replaying a recorded or live run.
 *
 *   - per-track index of the snapshot's temporal objects (one track per
 *     binding|class, or per binding|class|serverTrackKey when the server
 *     names a per-object track, e.g. one per multibody body);
 *   - the pose AT a time: the latest row at or before it (exact recorded
 *     frames), or, when interpolation is on, a blend of the two bracketing
 *     rows (position and scale linear, orientation by slerp);
 *   - the camera a render-session schedule shows at a time (half-open
 *     ranges, the last one holding its own end, as the offline job);
 *   - a session camera as a fixed SimSpaceCameraConfig at the canvas
 *     aspect (vertical fov from the session's horizontal fov).
 *
 * No Angular, no three.js: unit-testable on its own.
 */

import {
  SimSpaceCameraConfig, SimSpaceCameraSet, SimSpaceObject, SimSpaceRenderCamera,
} from '@models/sim-space/sim-space-types';

/** userData key where the viewer keeps the server-sent trackKey (the
 *  viewer re-stamps `trackKey` itself, so the original is set aside). */
export const SERVER_TRACK_KEY = 'serverTrackKey';

/** Move each object's server trackKey into userData (call once per
 *  snapshot, before the viewer stamps its own track keys). */
export function keepServerTrackKeys(objects: SimSpaceObject[]): void {
  for (const o of objects) {
    if (o.trackKey !== undefined && o.userData?.[SERVER_TRACK_KEY] === undefined) {
      o.userData = { ...(o.userData || {}), [SERVER_TRACK_KEY]: o.trackKey };
    }
  }
}

/** The server's per-object track (or '' when it named none). */
export function serverTrackOf(o: { userData?: Record<string, unknown> }): string {
  const v = o.userData?.[SERVER_TRACK_KEY];
  return v === undefined || v === null ? '' : String(v);
}

/** Temporal objects grouped by track, each group sorted by time. */
export function buildTrackIndex(
  objects: SimSpaceObject[], trackOf: (o: SimSpaceObject) => string,
): Map<string, SimSpaceObject[]> {
  const index = new Map<string, SimSpaceObject[]>();
  for (const o of objects) {
    if (o.temporalValue === undefined) continue;
    const k = trackOf(o);
    const list = index.get(k);
    if (list) list.push(o); else index.set(k, [o]);
  }
  for (const list of index.values()) {
    list.sort((a, b) => a.temporalValue! - b.temporalValue!);
  }
  return index;
}

/** Index of the last element with temporalValue <= t, or -1. */
function lastAtOrBefore(list: SimSpaceObject[], t: number): number {
  let lo = 0, hi = list.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].temporalValue! <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

type Quat = [number, number, number, number];

/** Shortest-arc slerp of unit quaternions [w, x, y, z]. */
export function slerp(a: Quat, b: Quat, u: number): Quat {
  let [bw, bx, by, bz] = b;
  let dot = a[0] * bw + a[1] * bx + a[2] * by + a[3] * bz;
  if (dot < 0) { dot = -dot; bw = -bw; bx = -bx; by = -by; bz = -bz; }
  let s0: number, s1: number;
  if (dot > 0.9995) {
    s0 = 1 - u; s1 = u;
  } else {
    const th = Math.acos(Math.min(1, dot));
    const sin = Math.sin(th);
    s0 = Math.sin((1 - u) * th) / sin;
    s1 = Math.sin(u * th) / sin;
  }
  const q: Quat = [s0 * a[0] + s1 * bw, s0 * a[1] + s1 * bx, s0 * a[2] + s1 * by, s0 * a[3] + s1 * bz];
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

function lerp3(a: number[], b: number[], u: number): [number, number, number] {
  return [0, 1, 2].map(i => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * u) as [number, number, number];
}

/**
 * The object each track shows at time t. Without interpolation: the latest
 * row at or before t (an exact recorded frame). With it: between two rows
 * the pose is blended (the earlier row's id, label and visuals are kept, so
 * picking still names a real row); at or past the last row, the last row.
 * Tracks with no row at or before t are absent (not yet started).
 */
export function objectsAt(
  index: Map<string, SimSpaceObject[]>, t: number, interpolate: boolean,
): SimSpaceObject[] {
  const out: SimSpaceObject[] = [];
  for (const list of index.values()) {
    const i = lastAtOrBefore(list, t);
    if (i < 0) continue;
    const a = list[i];
    const b = list[i + 1];
    if (!interpolate || !b || a.temporalValue === t) { out.push(a); continue; }
    const span = b.temporalValue! - a.temporalValue!;
    const u = span > 0 ? (t - a.temporalValue!) / span : 0;
    const o: SimSpaceObject = { ...a, position: lerp3(a.position as number[], b.position as number[], u) };
    if (a.quaternion && b.quaternion) {
      o.quaternion = slerp(a.quaternion, b.quaternion, u);
    } else if (Array.isArray(a.rotation) && Array.isArray(b.rotation)) {
      o.rotation = lerp3(a.rotation as number[], b.rotation as number[], u) as any;
    }
    if (Array.isArray(a.scale) && Array.isArray(b.scale)) {
      o.scale = lerp3(a.scale as number[], b.scale as number[], u) as any;
    }
    out.push(o);
  }
  return out;
}

/** The camera a schedule shows at t ([t0, t1), the last range holding its
 *  own end), or null when t is outside it. */
export function scheduledCamera(set: SimSpaceCameraSet, t: number): SimSpaceRenderCamera | null {
  if (!set.schedule.length) return null;
  const end = Math.max(...set.schedule.map(e => e.t1));
  const eps = 1e-9;
  for (const e of set.schedule) {
    if ((e.t0 - eps <= t && t < e.t1 - eps) || (e.t1 === end && Math.abs(t - end) <= eps)) {
      return set.cameras.find(c => c.name === e.camera) ?? null;
    }
  }
  return null;
}

/** A session camera as a FIXED camera config: the exact pose (no
 *  auto-fit) and the session's HORIZONTAL fov, which the camera code turns
 *  into a vertical one at the live aspect (camera-config verticalFovDeg). */
export function cameraConfigFor(cam: SimSpaceRenderCamera): SimSpaceCameraConfig {
  return {
    mode: 'fixed', fit: 'off', position: cam.position, target: cam.target, up: cam.up,
    hfov: cam.hfovDeg,
  };
}
