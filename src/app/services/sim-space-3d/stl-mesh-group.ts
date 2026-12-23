/**
 * @module sim-space-3d/stl-mesh-group
 *
 * mj-12: a body drawn with the SAME mesh files the physics ran (shapeRef
 * 'meshes'). The object's userData carries
 *
 *   meshes: [{ url, scale [3], pos [3], quat [w, x, y, z] }]   (body frame)
 *   box:    { center [3], size [3] }                          (stand-in)
 *
 * The group shows the body's box at once and swaps it for the meshes when
 * every file has loaded; a file that fails keeps the box and says so.
 * Parsed files are cached by URL; each body gets its own clone of the
 * geometry, so the renderer's dispose never frees a shared buffer.
 */

import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export interface MeshPlacement {
  url: string;
  scale: [number, number, number];
  pos: [number, number, number];
  quat: [number, number, number, number];
}

const cache = new Map<string, Promise<THREE.BufferGeometry>>();
const loader = new STLLoader();

function load(url: string): Promise<THREE.BufferGeometry> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url);
    p.catch(() => cache.delete(url));   // a later rebuild may retry
    cache.set(url, p);
  }
  return p;
}

function vec3(v: unknown, d: [number, number, number]): [number, number, number] {
  return Array.isArray(v) && v.length >= 3 && v.every(n => typeof n === 'number' && isFinite(n))
    ? [v[0], v[1], v[2]] : d;
}

/** Parse userData into placements; invalid entries are dropped (and named). */
export function placementsOf(userData: Record<string, unknown> | undefined): MeshPlacement[] {
  const raw = userData?.['meshes'];
  if (!Array.isArray(raw)) return [];
  const out: MeshPlacement[] = [];
  for (const m of raw) {
    if (!m || typeof m.url !== 'string') {
      console.warn('[stl-mesh-group] mesh entry without a url ignored', m);
      continue;
    }
    const q = Array.isArray(m.quat) && m.quat.length === 4 ? m.quat : [1, 0, 0, 0];
    out.push({ url: m.url, scale: vec3(m.scale, [1, 1, 1]), pos: vec3(m.pos, [0, 0, 0]),
               quat: [q[0], q[1], q[2], q[3]] });
  }
  return out;
}

/**
 * A group for one body: the box stand-in now, its meshes once loaded.
 * `material` is used for the stand-in and cloned for each mesh.
 */
export function buildMeshGroup(
  userData: Record<string, unknown> | undefined, material: THREE.Material, label: string,
): THREE.Group {
  const group = new THREE.Group();
  const box = userData?.['box'] as { center?: unknown; size?: unknown } | undefined;
  const size = vec3(box?.size, [0.05, 0.05, 0.05]).map(v => Math.max(v, 1e-4));
  const stand = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  stand.position.set(...vec3(box?.center, [0, 0, 0]));
  group.add(stand);

  const placements = placementsOf(userData);
  if (!placements.length) return group;
  Promise.all(placements.map(p => load(p.url))).then(geoms => {
    if (group.userData['polariDisposed']) return;   // the renderer rebuilt or dropped it meanwhile
    group.remove(stand);
    stand.geometry.dispose();
    placements.forEach((p, i) => {
      const mesh = new THREE.Mesh(geoms[i].clone(), material.clone());
      mesh.position.set(...p.pos);
      mesh.quaternion.set(p.quat[1], p.quat[2], p.quat[3], p.quat[0]);
      mesh.scale.set(...p.scale);
      group.add(mesh);
    });
  }).catch(err => {
    console.warn(`[stl-mesh-group] ${label}: a mesh file did not load; showing its box (${err?.message ?? err})`);
  });
  return group;
}
