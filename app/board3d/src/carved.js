// The carved set: the same chessmen as the printable pieces (3d-prints/src/pieces.scad), turned
// in marble and obsidian. They are statues, not characters: they have no skeleton, so every
// action (gliding, leaping, winding up, striking, bracing, toppling) is a pose computed here
// and sprung onto the piece, so it rocks, settles and wobbles like a heavy thing of stone.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { stoneMaterial } from './stone.js';

export const MM = 0.027; // board units per millimetre of the printed piece (a square is 1)
const R = 10; // base radius, mm (PIECE_BASE / 2)

// ------------------------------------------------------------------ shapes, in mm
// Each turned part is a radius as a function of height; a piece of revolution is the union of
// its parts, so its profile is simply the largest radius at each height.
const poly = (pts, dy = 0) => {
  const p = pts.map(([r, y]) => [r, y + dy]);
  return (y) => {
    for (let i = 0; i < p.length - 1; i++) {
      const [r0, y0] = p[i], [r1, y1] = p[i + 1];
      if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y1 !== y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
    return 0;
  };
};
// turned(): a profile from the base up (its heights only ever rise)
const turned = (pts, dy) => poly(pts, dy);
const ball = (cy, r, sy = 1) => (y) => {
  const d = (y - cy) / (r * sy);
  return Math.abs(d) <= 1 ? r * Math.sqrt(1 - d * d) : 0;
};
const BASE = poly([[R, 0], [R, 1.4], [R - 0.8, 2.4], [R - 1.2, 5]]);

// Heights where the profile has a corner, so the sampling keeps them sharp.
const PIECES = {
  pawn: {
    parts: [BASE, turned([[7.5, 0], [6, 2], [4, 4], [3.2, 12], [5, 13], [5, 14], [3.5, 15]], 5), ball(25, 5)],
    top: 30, corners: [0, 1.4, 2.4, 5, 7, 9, 17, 18, 19, 20],
  },
  rook: {
    parts: [BASE, turned([[8, 0], [6.5, 2], [5.5, 6], [5.2, 18], [7, 20], [7, 24]], 5)],
    top: 29, corners: [0, 1.4, 2.4, 5, 7, 11, 23, 25, 29],
  },
  bishop: {
    parts: [BASE, turned([[8, 0], [6.5, 2], [4.5, 5], [3.5, 18], [5.5, 19.5], [5.5, 20.5], [3.8, 21.5]], 5), ball(40.5, 1.8)],
    top: 42.3, corners: [0, 1.4, 2.4, 5, 7, 10, 23, 24.5, 25.5, 26.5, 38.7],
  },
  queen: {
    parts: [BASE, turned([[8.5, 0], [7, 2], [5, 5], [3.8, 22], [6, 24], [6, 25], [4.2, 26], [6.2, 33]], 5), poly([[6.2, 38], [6.6, 41]]), ball(42, 2.4)],
    top: 44.4, corners: [0, 1.4, 2.4, 5, 7, 10, 27, 29, 30, 31, 38, 41],
  },
  king: {
    parts: [BASE, turned([[8.5, 0], [7, 2], [5, 5], [4, 24], [6.2, 26], [6.2, 27], [4.4, 28], [6.4, 35], [5, 37]], 5)],
    top: 42, corners: [0, 1.4, 2.4, 5, 7, 10, 29, 31, 32, 33, 40, 42],
  },
  knight: {
    parts: [BASE, turned([[8, 0], [6.5, 2], [5.5, 5], [5.5, 6]], 5)],
    top: 11, corners: [0, 1.4, 2.4, 5, 7, 10, 11],
  },
};

// Sample a piece's profile into lathe points: fine steps, its corners kept, and a flat ledge
// wherever the radius jumps (so ledges are flat rings, not slopes).
function profile({ parts, top, corners }) {
  const r = (y) => Math.max(0, ...parts.map((f) => f(y)));
  const ys = new Set([0, top]);
  for (let y = 0; y <= top; y += 0.35) ys.add(+y.toFixed(3));
  for (const c of corners) for (const d of [-0.04, 0, 0.04]) if (c + d >= 0 && c + d <= top) ys.add(+(c + d).toFixed(3));
  const sorted = [...ys].sort((a, b) => a - b);
  const pts = [new THREE.Vector2(0, 0)];
  let prev = null;
  for (const y of sorted) {
    const rr = r(y);
    if (prev && Math.abs(rr - prev.x) > 0.6) {
      // a ledge: put a few points across it so it shades as a flat ring
      for (let k = 1; k <= 3; k++) pts.push(new THREE.Vector2(prev.x + ((rr - prev.x) * k) / 4, (prev.y + y) / 2));
    }
    prev = new THREE.Vector2(rr, y);
    pts.push(prev);
  }
  if (prev.x > 0.01) {
    for (let k = 1; k <= 3; k++) pts.push(new THREE.Vector2(prev.x * (1 - k / 4), top));
    pts.push(new THREE.Vector2(0, top));
  }
  // drop points that lie on a straight run
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(cross) > 0.002 || b.distanceTo(a) > 3) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const geoCache = {};
function lathe(name, segments = 48) {
  const g = new THREE.LatheGeometry(profile(PIECES[name]), segments);
  return g;
}

// The rook's battlements: a ring of six merlons with slots between them.
function battlements() {
  const geos = [];
  const slot = 2.6 / 5.8; // slot width (radians at mid-ring)
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + slot / 2, a1 = ((i + 1) / 6) * Math.PI * 2 - slot / 2;
    const s = new THREE.Shape();
    s.absarc(0, 0, 7, a0, a1, false);
    s.absarc(0, 0, 4.6, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.3, bevelSegments: 2, curveSegments: 8 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, 29.05, 0);
    geos.push(g);
  }
  return geos;
}

// The queen's coronet: twelve scallops bitten out of its rim.
function scallop(g) {
  const pos = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.y < 37.5 || v.y > 41.2) continue;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      c.set(Math.cos(a) * 6.6, 39.5, Math.sin(a) * 6.6);
      const d = v.distanceTo(c);
      if (d < 1.6) {
        // push the point out of the sphere, inwards towards the axis
        const rr = Math.hypot(v.x, v.z);
        const dir = new THREE.Vector3(v.x / rr, 0, v.z / rr);
        for (let s = 0; s < 40 && v.distanceTo(c) < 1.6; s++) v.addScaledVector(dir, -0.06);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

// The bishop's mitre with its slanted slit. In the printed part a 1.6 mm slab, tilted 35°,
// is cut out of the mitre's top; here the surface sinks into a groove along that slab.
function mitre() {
  const g = new THREE.SphereGeometry(5.2, 64, 48);
  g.scale(1, 1.45, 1);
  // the slab's frame, in the printed part's axes (z up): rotate z45 . translate . rotate y35
  const toSlab = new THREE.Matrix4().makeRotationZ(Math.PI / 4)
    .multiply(new THREE.Matrix4().makeTranslation(0, -5, 2))
    .multiply(new THREE.Matrix4().makeRotationY((35 * Math.PI) / 180))
    .invert();
  const pos = g.attributes.position, v = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    s.set(v.x, -v.z, v.y).applyMatrix4(toSlab); // ours (y up) -> printed (z up) -> slab
    if (s.z < -0.3 || s.y < -0.3 || s.y > 10.3) continue;
    const w = 1 - Math.abs(s.x - 0.8) / 1.25;
    if (w <= 0) continue;
    // sink along the surface normal, deepest in the middle of the slit
    const n = new THREE.Vector3(v.x, v.y / (1.45 * 1.45), v.z).normalize();
    const depth = 2.4 * Math.min(1, w * 1.6) * Math.min(1, (s.z + 0.3) / 0.8);
    v.addScaledVector(n, -depth);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.translate(0, 32, 0);
  return g;
}

// The knight's head: the printed profile, extruded 9 mm with its corners softened.
function horseHead() {
  const P = [[-6, 0], [6, 0], [5.5, 6], [4, 14], [3, 20], [1, 26], [-2, 28], [-4, 27], [-9, 21], [-10, 18], [-8, 16.5], [-4, 18.5], [-2, 16], [-5, 9], [-6, 4]];
  const s = new THREE.Shape();
  const n = P.length, rad = 0.8;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector2(...P[i]), a = new THREE.Vector2(...P[(i - 1 + n) % n]), b = new THREE.Vector2(...P[(i + 1) % n]);
    const da = a.clone().sub(p), db = b.clone().sub(p);
    const ra = Math.min(rad, da.length() / 2), rb = Math.min(rad, db.length() / 2);
    const pa = p.clone().add(da.normalize().multiplyScalar(ra)), pb = p.clone().add(db.normalize().multiplyScalar(rb));
    if (i === 0) s.moveTo(pa.x, pa.y);
    else s.lineTo(pa.x, pa.y);
    s.quadraticCurveTo(p.x, p.y, pb.x, pb.y);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 7.4, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.7, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -3.7);
  g.translate(0, 10, 0);
  return g;
}
function mane() {
  const g = new THREE.SphereGeometry(2.6, 20, 14);
  g.scale(0.5, 2.5, 1);
  g.rotateZ((25 * Math.PI) / 180);
  g.translate(4.5, 22, 0);
  return g;
}

function cross() {
  const a = new RoundedBoxGeometry(2.8, 9, 2.8, 2, 0.45);
  a.translate(0, 46.5, 0);
  const b = new RoundedBoxGeometry(8, 2.6, 2.8, 2, 0.45);
  b.translate(0, 47.3, 0);
  return [a, b];
}

/** The geometries of one piece, in board units, standing on y = 0 and facing +z. */
function geometriesFor(type) {
  if (geoCache[type]) return geoCache[type];
  let list;
  switch (type) {
    case 1: list = [lathe('pawn')]; break;
    case 2: {
      // the head is drawn facing -x in the printed part; we face +z
      list = [lathe('knight'), horseHead(), mane()];
      for (const g of list.slice(1)) g.rotateY(Math.PI / 2);
      break;
    }
    case 3: list = [lathe('bishop'), mitre()]; break;
    case 4: list = [lathe('rook'), ...battlements()]; break;
    case 5: list = [scallop(lathe('queen', 72))]; break;
    case 6: list = [lathe('king'), ...cross()]; break;
  }
  for (const g of list) g.scale(MM, MM, MM);
  return (geoCache[type] = list);
}

/** The top of each piece, in board units (where spells leave it from). */
export const TOP = { 1: 30 * MM, 2: 28 * MM, 3: 42 * MM, 4: 32 * MM, 5: 44 * MM, 6: 51 * MM };

/** Builds the meshes of a carved piece into `model` (a Group). Returns its materials. */
export function buildCarved(model, type, isWhite) {
  const materials = [];
  const side = isWhite ? 'white' : 'black';
  for (const g of geometriesFor(type)) {
    const m = stoneMaterial(null, side, 0, { scale: 9 });
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    model.add(mesh);
    materials.push(m);
  }
  // where a blow or a spell comes from: the crown of the piece
  const tip = new THREE.Object3D();
  tip.name = 'handslotr';
  tip.position.set(0, TOP[type] * 0.9, 0.08);
  model.add(tip);
  return materials;
}

// ------------------------------------------------------------------ the statues' motion
// A pose is a lean (forward and sideways), a lift, a shove along the facing, a squash and a
// spin. Each action sets the pose it wants over time; springs carry the piece there, so it
// overshoots, rocks back and settles like a heavy thing.
const SPRING = { k: 170, c: 13 };
const KEYS = ['lx', 'lz', 'y', 'fz', 'sx', 'sq', 'spin'];

export class StatueMotion {
  constructor(fig, strikeAt) {
    this.fig = fig;
    this.strikeAt = strikeAt;
    this.pose = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.action = { name: 'Idle', t: 0, d: 1, loop: true };
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.seed = Math.random() * 10;
    this.fallen = 0;
  }

  play(name, duration, loop) {
    // a whirl ends facing the same way: unwind the turn already made, not back the other way
    this.pose.spin = Math.atan2(Math.sin(this.pose.spin), Math.cos(this.pose.spin));
    this.action = { name, t: 0, d: Math.max(0.05, duration), loop };
  }

  /** What the current action wants the pose to be right now. */
  target(dt) {
    const a = this.action;
    a.t += dt;
    const u = a.loop ? (a.t / a.d) % 1 : Math.min(1, a.t / a.d);
    const n = a.name, T = { lx: 0, lz: 0, y: 0, fz: 0, sx: 0, sq: 0, spin: 0 };
    const S = this.strikeAt[n] ?? 0.5;
    const bump = (x, a0, a1) => (x <= a0 || x >= a1 ? 0 : Math.sin((Math.PI * (x - a0)) / (a1 - a0)));
    const tt = a.t + this.seed;
    if (/^Walking|^Running/.test(n)) {
      // gliding over the board: leaning into the travel, the stone grinding underneath
      const v = Math.min(1, this.speed / 2.2);
      T.lx = 0.16 * v;
      T.lz = Math.sin(tt * 31) * 0.012 * v;
      T.y = Math.abs(Math.sin(tt * 19)) * 0.006 * v;
    } else if (/^Jump/.test(n)) {
      // gather, spring, tuck forward in flight, land and squash
      T.sq = u < 0.15 ? -0.16 * bump(u, 0, 0.3) : u > 0.88 ? -0.14 * bump(u, 0.82, 1) : 0.06;
      T.lx = u > 0.15 && u < 0.88 ? 0.22 * Math.sin(Math.PI * (u - 0.15) / 0.73) : 0;
    } else if (n === '1H_Melee_Attack_Jump_Chop') {
      // the knight: rears, springs up and comes crashing down on its victim
      T.lx = u < S - 0.25 ? -0.35 * bump(u, 0, S - 0.15) : u < S + 0.12 ? 0.6 : 0.1 * (1 - u);
      T.y = 0.55 * bump(u, 0.18, S + 0.02);
      T.fz = u > S - 0.2 && u < S + 0.2 ? 0.3 : 0;
      T.sq = u > S && u < S + 0.12 ? -0.18 : 0;
    } else if (n === '2H_Melee_Attack_Spin') {
      // the king: winds up, whirls round, and his whole weight smashes into the victim
      T.lx = u < S - 0.3 ? -0.2 * bump(u, 0, S - 0.2) : u < S + 0.1 ? 0.45 * bump(u, S - 0.3, S + 0.15) : 0;
      T.spin = Math.PI * 2 * Math.min(1, Math.max(0, (u - 0.15) / (S - 0.1)));
      T.fz = 0.35 * bump(u, S - 0.2, S + 0.25);
    } else if (/^Spellcast/.test(n)) {
      // the casters rise off the board, sway back as the power gathers, then thrust it out
      T.y = 0.22 * bump(u, 0.05, 0.98);
      T.lx = u < S - 0.05 ? -0.24 * bump(u, 0, S + 0.05) : 0.32 * bump(u, S - 0.05, S + 0.3);
      T.lz = Math.sin(tt * 9) * 0.03 * bump(u, 0.05, S);
      T.spin = Math.sin(tt * 3) * 0.15 * bump(u, 0.05, S);
    } else if (/Attack/.test(n)) {
      // a charge: rock back, then hurl the whole piece forward into the blow
      const heavy = /2H|Chop/.test(n);
      const back = heavy ? -0.36 : -0.22, fwd = heavy ? 0.5 : 0.38;
      T.lx = u < S - 0.12 ? back * bump(u, 0, S - 0.02) : fwd * bump(u, S - 0.12, S + 0.25);
      T.fz = (heavy ? 0.3 : 0.24) * bump(u, S - 0.1, S + 0.3) - 0.06 * bump(u, 0, S - 0.05);
      T.y = heavy ? 0.12 * bump(u, S - 0.2, S + 0.02) : 0;
      T.sq = -0.06 * bump(u, 0, S - 0.05);
    } else if (/^Block|^Blocking|2H_Melee_Idle/.test(n)) {
      // braced against the blow, trembling
      T.lx = -0.1;
      T.lz = Math.sin(tt * 37) * 0.018;
      T.sq = -0.03;
    } else if (/^Dodge/.test(n)) {
      const s = /Left/.test(n) ? 1 : -1;
      T.sx = 0.32 * s * bump(u, 0, 0.9);
      T.lz = -0.3 * s * bump(u, 0, 0.7);
    } else if (/^Hit/.test(n)) {
      T.lx = -0.42 * bump(u, 0, 0.6);
      T.fz = -0.15 * bump(u, 0, 0.7);
    } else if (/^Death/.test(n)) {
      return null; // toppling: handled outside the springs
    } else if (n === 'Cheer' || n === 'Taunt') {
      // a triumphant hop and a half turn back to the board
      T.y = 0.16 * bump(u, 0.1, 0.4) + 0.1 * bump(u, 0.45, 0.7);
      T.sq = -0.08 * bump(u, 0.38, 0.5) - 0.06 * bump(u, 0.68, 0.8);
    } else if (n === 'Use_Item' || n === 'Spellcast_Raise') {
      // fidgets: a slow rock on the base
      T.lz = 0.07 * Math.sin(u * Math.PI * 2) * bump(u, 0, 1);
    }
    return T;
  }

  update(dt) {
    if (dt <= 0) return;
    const g = this.fig.group;
    const moved = g.position.distanceTo(this.lastPos);
    this.speed += (moved / dt - this.speed) * Math.min(1, dt * 10);
    if (moved > 1.5) this.speed = 0; // a jump (placed elsewhere), not travel
    this.lastPos.copy(g.position);
    const T = this.target(dt);
    const m = this.fig.model;
    if (T === null) {
      // falling over backwards, away from the blow, onto the board
      this.fallen = Math.min(1, this.fallen + dt / 0.7);
      const f = this.fallen * this.fallen;
      const ang = -(Math.PI / 2 - 0.12) * f;
      m.rotation.set(ang, this.pose.spin, 0);
      const rb = R * MM;
      m.position.set(0, rb * Math.abs(Math.sin(ang)), rb * (Math.cos(ang) - 1));
      if (this.fallen >= 1 && !this.landed) {
        this.landed = true;
        this.onLand?.();
      }
      return;
    }
    // spring each part of the pose towards its target (a bit wobbly: it's heavy stone)
    const step = Math.min(dt, 1 / 60);
    for (let left = dt; left > 1e-6; left -= step) {
      const h = Math.min(step, left);
      for (const k of KEYS) {
        const acc = SPRING.k * (T[k] - this.pose[k]) - SPRING.c * this.vel[k];
        this.vel[k] += acc * h;
        this.pose[k] += this.vel[k] * h;
      }
    }
    // braking tips the piece forward over its base, setting off pushes it back
    const P = this.pose;
    const lx = P.lx, lz = P.lz;
    const rb = R * MM;
    m.rotation.set(lx, P.spin, lz, 'YXZ');
    // rock on the edge of the base rather than through the board
    m.position.set(
      -rb * Math.sign(lz) * (1 - Math.cos(lz)) + P.sx,
      rb * (Math.abs(Math.sin(lx)) + Math.abs(Math.sin(lz))) + Math.max(0, P.y),
      rb * Math.sign(lx) * (1 - Math.cos(lx)) + P.fz,
    );
    const sq = P.sq;
    m.scale.set(this.baseScale * (1 - sq * 0.5), this.baseScale * (1 + sq), this.baseScale * (1 - sq * 0.5));
  }
}
