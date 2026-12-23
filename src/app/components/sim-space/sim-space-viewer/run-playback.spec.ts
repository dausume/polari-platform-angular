import { SimSpaceCameraSet, SimSpaceObject } from '@models/sim-space/sim-space-types';
import {
  buildTrackIndex, cameraConfigFor, keepServerTrackKeys, objectsAt, scheduledCamera, serverTrackOf, slerp,
  SERVER_TRACK_KEY,
} from './run-playback';
import { verticalFovDeg } from '@services/sim-space-3d/camera-config';

function row(id: string, body: string, t: number, z: number,
             q: [number, number, number, number] = [1, 0, 0, 0]): SimSpaceObject {
  return {
    id, trackKey: body, position: [0, z, 0], quaternion: q, shapeRef: 'cube', styleRef: 'matte-blue',
    classRef: { className: 'MultibodyBodySimState', instanceId: id },
    userData: { bindingName: 'mb-3d' }, temporalValue: t,
  };
}

const h = Math.SQRT1_2;
const track = (o: SimSpaceObject) => `mb-3d|MultibodyBodySimState|${serverTrackOf(o)}`;

describe('run-playback (mj-12)', () => {
  it('keeps the server trackKey aside so two bodies of one class stay two tracks', () => {
    const objs = [row('a0', 'peg', 0, 1), row('b0', 'plate', 0, 0), row('a1', 'peg', 0.1, 0.9)];
    keepServerTrackKeys(objs);
    expect(objs[0].userData?.[SERVER_TRACK_KEY]).toBe('peg');
    const idx = buildTrackIndex(objs, track);
    expect(idx.size).toBe(2);
    const at = objectsAt(idx, 0.1, false).map(o => o.id).sort();
    expect(at).toEqual(['a1', 'b0']);
  });

  it('without interpolation shows the exact frame at or before t; a track not started yet is absent', () => {
    const objs = [row('a0', 'peg', 0, 1), row('a1', 'peg', 0.1, 0.9), row('c1', 'late', 0.1, 5)];
    keepServerTrackKeys(objs);
    const idx = buildTrackIndex(objs, track);
    const at = objectsAt(idx, 0.05, false);
    expect(at.map(o => o.id)).toEqual(['a0']);
    expect(at[0].position).toEqual([0, 1, 0]);
  });

  it('with interpolation blends position linearly and orientation by slerp; exact at frames', () => {
    const objs = [row('a0', 'peg', 0, 1, [1, 0, 0, 0]), row('a1', 'peg', 0.1, 0.9, [h, 0, 0, h])];
    keepServerTrackKeys(objs);
    const idx = buildTrackIndex(objs, track);
    const mid = objectsAt(idx, 0.05, true)[0];
    expect(mid.id).toBe('a0');
    expect(mid.position[1]).toBeCloseTo(0.95, 12);
    const q = mid.quaternion!;               // 45 deg about z: halfway of 0 -> 90 deg
    expect(q[0]).toBeCloseTo(Math.cos(Math.PI / 8), 12);
    expect(q[3]).toBeCloseTo(Math.sin(Math.PI / 8), 12);
    expect(objectsAt(idx, 0.1, true)[0].id).toBe('a1');
    expect(objectsAt(idx, 0.5, true)[0].id).toBe('a1');
  });

  it('slerp takes the short way round (q and -q are one rotation)', () => {
    const q = slerp([1, 0, 0, 0], [-h, 0, 0, -h], 0.5);
    expect(q[0]).toBeCloseTo(Math.cos(Math.PI / 8), 12);
    expect(q[3]).toBeCloseTo(Math.sin(Math.PI / 8), 12);
  });

  it('the schedule is half-open, the last range holding its own end', () => {
    const cam = (name: string) => ({ name, position: [1, 1, 1] as [number, number, number],
      target: [0, 0, 0] as [number, number, number], up: [0, 1, 0] as [number, number, number],
      lensMm: 35, hfovDeg: 54.432 });
    const set: SimSpaceCameraSet = { session: 's', fps: 10, width: 1280, height: 720, frame: 'z-up', sensorMm: 36,
      cameras: [cam('front'), cam('side')],
      schedule: [{ camera: 'front', t0: 0, t1: 0.1 }, { camera: 'side', t0: 0.1, t1: 0.2 }] };
    expect(scheduledCamera(set, 0)!.name).toBe('front');
    expect(scheduledCamera(set, 0.1)!.name).toBe('side');
    expect(scheduledCamera(set, 0.2)!.name).toBe('side');
    expect(scheduledCamera(set, 0.3)).toBeNull();
  });

  it('a session camera keeps its horizontal fov at any aspect', () => {
    const cfg = cameraConfigFor({ name: 'c', position: [1, 2, 3], target: [0, 0, 0], up: [0, 1, 0], lensMm: 35,
                                  hfovDeg: 54.432 });
    expect(cfg.mode).toBe('fixed');
    expect(cfg.fit).toBe('off');
    expect(cfg.hfov).toBe(54.432);
    for (const aspect of [16 / 9, 1, 0.5]) {
      const v = verticalFovDeg(54.432, aspect) * Math.PI / 180;
      const back = 2 * Math.atan(Math.tan(v / 2) * aspect) * 180 / Math.PI;
      expect(back).toBeCloseTo(54.432, 9);
    }
  });
});
