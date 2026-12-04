// The printed set: the chessmen from 3d-prints/stl (the very pieces the board's printer makes),
// cut at their waists and necks into body parts and brought to life.
//
// Each piece is read from its STL, sliced into a few segments (a base to stand on, a body or
// two, a head; the rook's battlements and the queen's coronet come off too) and the segments
// are hung on a little spine of joints with a ball at each one, like an articulated doll. Every
// action is a pose for that spine, sprung onto it joint by joint, the upper joints lagging the
// lower ones, so the pieces waddle, wind up and head-butt, chomp, whirl and recoil with
// follow-through. A beaten piece breaks apart at its joints and its parts tumble onto the board.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import DATA from './pieces_data.gen.js';
import { stoneMaterial } from './stone.js';

export const MM = 0.027; // board units per millimetre of the printed piece (a square is 1)
const NAMES = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };

// Where each piece is cut, in mm above the board (between the profile's corners, so no cut runs
// along a flat face), and what each joint does. 'spine' joints bend the body, 'head' nods and
// looks, 'lid' opens like a jaw (hinged at the back), 'crown' lifts and spins.
const RIG = {
  pawn: [[8.53, 'spine'], [13.03, 'spine'], [19.73, 'head']],
  knight: [[12.03, 'spine'], [23.03, 'head']],
  bishop: [[9.03, 'spine'], [16.53, 'spine'], [26.03, 'head']],
  rook: [[10.03, 'spine'], [17.03, 'spine'], [24.03, 'head'], [27.53, 'lid']],
  queen: [[9.03, 'spine'], [18.53, 'spine'], [30.53, 'head'], [38.33, 'crown']],
  king: [[9.03, 'spine'], [19.53, 'spine'], [32.53, 'head']],
};

/** The top of each piece, in board units. */
export const TOP = { 1: 30 * MM, 2: 38 * MM, 3: 42.3 * MM, 4: 32 * MM, 5: 44.4 * MM, 6: 51 * MM };

function b64(s, Type) {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Type(u8.buffer);
}

/** The piece's triangles in mm, y up, facing +z: a flat [x,y,z, x,y,z, x,y,z, ...] list. */
function triangles(name) {
  const p = b64(DATA[name].p, Int16Array), idx = b64(DATA[name].i, Uint16Array);
  const out = new Float32Array(idx.length * 3);
  for (let i = 0; i < idx.length; i++) {
    const j = idx[i] * 3;
    const x = p[j] / 100, y = p[j + 1] / 100, z = p[j + 2] / 100; // printed: z up
    // y up; the knight's head is printed facing -x, ours face +z
    if (name === 'knight') out.set([-y, z, -x], i * 3);
    else out.set([x, z, -y], i * 3);
  }
  return out;
}

/**
 * Cuts a triangle list at height c. Returns the triangles below and above, and the cut's edge
 * as segments (pairs of points), from which the cut is capped and its joint placed.
 */
function cut(tris, c) {
  const lo = [], hi = [], seg = [];
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  const lerp = (a, b) => {
    const t = (c - a.y) / (b.y - a.y);
    return new THREE.Vector3().lerpVectors(a, b, t);
  };
  const push = (list, ...ps) => {
    for (const p of ps) list.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < tris.length; i += 9) {
    for (let k = 0; k < 3; k++) v[k].set(tris[i + k * 3], tris[i + k * 3 + 1], tris[i + k * 3 + 2]);
    const s = v.map((p) => (p.y >= c ? 1 : -1));
    if (s[0] === s[1] && s[1] === s[2]) {
      push(s[0] > 0 ? hi : lo, ...v);
      continue;
    }
    // the vertex alone on its side, then the other two in winding order
    const a = s[0] !== s[1] && s[0] !== s[2] ? 0 : s[1] !== s[0] && s[1] !== s[2] ? 1 : 2;
    const A = v[a], B = v[(a + 1) % 3], C = v[(a + 2) % 3];
    const P = lerp(A, B), Q = lerp(A, C);
    const one = s[a] > 0 ? hi : lo, two = s[a] > 0 ? lo : hi;
    push(one, A, P, Q);
    push(two, P, B, C, P, C, Q);
    seg.push([P, Q]);
  }
  return { lo: new Float32Array(lo), hi: new Float32Array(hi), seg };
}

/** The middle and the half-widths of a cut's edge. */
function ringOf(seg, c) {
  const mid = new THREE.Vector3();
  let len = 0;
  for (const [p, q] of seg) {
    const l = p.distanceTo(q);
    mid.addScaledVector(p, l / 2).addScaledVector(q, l / 2);
    len += l;
  }
  mid.divideScalar(len || 1);
  mid.y = c;
  let rx = 0, rz = 0;
  for (const [p] of seg) {
    rx = Math.max(rx, Math.abs(p.x - mid.x));
    rz = Math.max(rz, Math.abs(p.z - mid.z));
  }
  return { mid, rx, rz };
}

/** Closes a cut with a fan of triangles facing up (on the part below) or down (above). */
function cap(seg, mid, up) {
  const out = [];
  for (const [p, q] of seg) {
    // a fan triangle mid-p-q faces up when (p-mid)x(q-mid) points up
    const cross = (p.x - mid.x) * (q.z - mid.z) - (p.z - mid.z) * (q.x - mid.x);
    const faceUp = cross < 0;
    const [a, b] = faceUp === up ? [p, q] : [q, p];
    out.push(mid.x, mid.y, mid.z, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  return out;
}

function geometry(list) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g = mergeVertices(g, 1e-3);
  g = toCreasedNormals(g, (32 * Math.PI) / 180); // smooth the facets, keep the turned edges
  g.scale(MM, MM, MM);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const cache = {};
/** The parts of a piece: geometries in board units (model space) and the joints between them. */
function rigFor(type) {
  if (cache[type]) return cache[type];
  const name = NAMES[type];
  let rest = triangles(name);
  const parts = [], joints = [];
  let below = [];
  for (const [c, role] of RIG[name]) {
    const { lo, hi, seg } = cut(rest, c);
    const ring = ringOf(seg, c);
    parts.push(geometry([...lo, ...below, ...cap(seg, ring.mid, true)]));
    below = cap(seg, ring.mid, false);
    joints.push({ role, at: ring.mid.clone().multiplyScalar(MM), rx: ring.rx * MM, rz: ring.rz * MM });
    rest = hi;
  }
  parts.push(geometry([...rest, ...below]));
  return (cache[type] = { parts, joints });
}

const ballGeo = new THREE.SphereGeometry(1, 24, 14);

/**
 * Builds a printed piece into `model` (a Group). Returns its materials and its joints: each
 * joint a Group hung at its pivot, holding its part and the joints above it.
 */
export function buildPrinted(model, type, isWhite) {
  const { parts, joints: rig } = rigFor(type);
  const m = stoneMaterial(null, isWhite ? 'white' : 'black', 0, { scale: 9 });
  const mesh = (g, parent, at) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = true;
    o.receiveShadow = true;
    if (at) o.position.copy(at).negate();
    parent.add(o);
    return o;
  };
  mesh(parts[0], model);
  const joints = [];
  let parent = model, parentAt = new THREE.Vector3();
  rig.forEach((j, i) => {
    const g = new THREE.Group();
    g.name = 'joint_' + j.role;
    let at = j.at.clone();
    // the battlements hinge on their back rim, so they open like a jaw
    if (j.role === 'lid') at.z -= j.rz;
    g.position.copy(at).sub(parentAt);
    parent.add(g);
    mesh(parts[i + 1], g, at);
    if (j.role !== 'lid' && j.role !== 'crown') {
      // a ball where the body was cut, so it bends like an articulated doll
      const ball = new THREE.Mesh(ballGeo, m);
      ball.scale.set(j.rx * 0.97, Math.min(j.rx, j.rz) * 0.62, j.rz * 0.97);
      ball.castShadow = false;
      g.add(ball);
    }
    joints.push({ g, role: j.role, at, part: parts[i + 1] });
    parent = g;
    parentAt = at;
  });
  // where a blow or a spell comes from: the top of the piece, carried by the top part
  const tip = new THREE.Object3D();
  tip.name = 'handslotr';
  tip.position.set(0, TOP[type] * 0.92, 0.06).sub(parentAt);
  parent.add(tip);
  return { materials: [m], joints };
}

// ------------------------------------------------------------------ the pieces' motion
const ROOT = { k: 170, c: 13 };
const ROOT_KEYS = ['lx', 'lz', 'y', 'fz', 'sx', 'sq', 'spin'];
const AXES = ['x', 'y', 'z', 'h'];
const R = 10 * MM; // base radius
const bump = (x, a0, a1) => (x <= a0 || x >= a1 ? 0 : Math.sin((Math.PI * (x - a0)) / (a1 - a0)));
const ramp = (x, a0, a1) => Math.min(1, Math.max(0, (x - a0) / (a1 - a0)));

export class PieceMotion {
  constructor(fig, strikeAt, joints) {
    this.fig = fig;
    this.type = fig.type;
    this.strikeAt = strikeAt;
    this.root = Object.fromEntries(ROOT_KEYS.map((k) => [k, 0]));
    this.rootV = Object.fromEntries(ROOT_KEYS.map((k) => [k, 0]));
    // stiffer low in the body, looser towards the head: the top lags and whips through
    const spines = joints.filter((j) => j.role === 'spine').length;
    let s = 0;
    this.joints = joints.map((j) => {
      const spring = j.role === 'spine' ? { k: 230 - 50 * s++, c: 15 - 2 * (s - 1) } : j.role === 'head' ? { k: 130, c: 9.5 } : { k: 320, c: 15 };
      return { ...j, spring, rest: j.g.position.clone(), p: { x: 0, y: 0, z: 0, h: 0 }, v: { x: 0, y: 0, z: 0, h: 0 } };
    });
    this.spines = Math.max(1, spines);
    this.action = { name: 'Idle', t: 0, d: 1, loop: true };
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.seed = Math.random() * 100;
    this.clock = 0;
    this.dead = null;
  }

  play(name, duration, loop) {
    // a whirl ends facing the same way: unwind the turn already made, not back the other way
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    this.root.spin = wrap(this.root.spin);
    this.action = { name, t: 0, d: Math.max(0.05, duration), loop };
    if (/^Death/.test(name) && !this.dead) this.dead = { t: 0, bodies: null };
  }

  /** What the current action wants: the whole piece's pose and its body's. */
  target(dt) {
    const a = this.action;
    a.t += dt;
    const u = a.loop ? (a.t / a.d) % 1 : Math.min(1, a.t / a.d);
    const n = a.name, type = this.type;
    const T = { lx: 0, lz: 0, y: 0, fz: 0, sx: 0, sq: 0, spin: 0, bend: 0, side: 0, twist: 0, nod: 0, tilt: 0, look: 0, lid: 0, lift: 0, crown: 0, crownLift: 0 };
    const S = this.strikeAt[n] ?? 0.5;
    const tt = this.clock + this.seed;
    const knight = type === 2, rook = type === 4, queen = type === 5;
    // alive even when still: breathing, glancing about
    T.bend = 0.025 * Math.sin(tt * 1.7);
    T.look = 0.4 * Math.sin(tt * 0.41) * Math.sin(tt * 0.17 + 1);
    T.tilt = 0.06 * Math.sin(tt * 0.53 + 2);
    T.crown = 0.6; // the coronet turns slowly (radians a second)
    if (/^Walking|^Running/.test(n)) {
      // a hopping waddle, one hop for each footstep the board plays; the knight canters
      const v = Math.min(1, this.speed / 2.2);
      const ph = (a.t / 0.27) * Math.PI;
      T.look *= 0.3;
      if (knight) {
        T.lx = 0.12 * Math.sin(ph) * v;
        T.y = 0.07 * Math.abs(Math.sin(ph)) * v;
        T.bend = 0.12 * v;
        T.nod = 0.3 * Math.sin(ph + 1.2) * v;
      } else {
        const hop = Math.abs(Math.sin(ph));
        T.y = 0.05 * hop * v;
        T.lz = 0.09 * Math.sin(ph) * v;
        T.side = -0.22 * Math.sin(ph) * v; // the body sways against the rock: a waddle
        T.bend = 0.14 * v;
        T.nod = -0.1 * v;
        T.tilt = 0.12 * Math.sin(ph - 0.6) * v;
        T.sq = -0.07 * Math.pow(1 - hop, 6) * v;
        T.lid = rook ? 0.12 * hop * v : 0;
      }
    } else if (/^Jump/.test(n)) {
      // crouch, spring up stretched tall, tuck forward in flight, land and squash
      T.sq = u < 0.15 ? -0.18 * bump(u, 0, 0.3) : u > 0.86 ? -0.16 * bump(u, 0.8, 1) : 0.08 * bump(u, 0.15, 0.5);
      T.bend = u < 0.15 ? 0.35 * bump(u, 0, 0.3) : u < 0.5 ? -0.25 * bump(u, 0.12, 0.5) : 0.3 * bump(u, 0.45, 0.95);
      T.nod = u < 0.5 ? -0.4 * bump(u, 0.1, 0.55) : 0.3 * bump(u, 0.5, 0.95);
      T.lx = 0.2 * bump(u, 0.15, 0.88);
    } else if (n === '1H_Melee_Attack_Jump_Chop') {
      // the knight rears up, leaps, and crashes down head first onto its victim
      T.lx = u < S - 0.25 ? -0.4 * bump(u, 0, S - 0.15) : u < S + 0.12 ? 0.55 : 0.12 * (1 - u);
      T.y = 0.55 * bump(u, 0.18, S + 0.02);
      T.fz = u > S - 0.2 && u < S + 0.2 ? 0.3 : 0;
      T.bend = u < S - 0.2 ? -0.45 * bump(u, 0, S - 0.1) : 0.5 * bump(u, S - 0.2, S + 0.3);
      T.nod = u < S - 0.12 ? -0.8 * bump(u, 0, S - 0.05) : 1.1 * bump(u, S - 0.12, S + 0.3);
      T.sq = u > S && u < S + 0.12 ? -0.2 : 0;
      T.look = 0;
    } else if (n === '2H_Melee_Attack_Spin') {
      // the king winds up, whirls round with his body trailing, and brings his cross down
      const w = ramp(u, 0.15, S - 0.1);
      T.spin = Math.PI * 2 * w * w * (3 - 2 * w);
      T.twist = -0.7 * bump(u, 0.1, S); // the body drags behind the turn
      T.look = -0.5 * bump(u, 0.12, S);
      T.lx = u < S - 0.3 ? -0.15 * bump(u, 0, S - 0.2) : 0.3 * bump(u, S - 0.3, S + 0.2);
      T.fz = 0.35 * bump(u, S - 0.2, S + 0.25);
      T.bend = u < S - 0.1 ? -0.4 * bump(u, 0.05, S - 0.05) : 0.85 * bump(u, S - 0.12, S + 0.3);
      T.nod = u < S - 0.1 ? -0.6 * bump(u, 0.05, S - 0.02) : 1.0 * bump(u, S - 0.1, S + 0.3);
    } else if (/^Spellcast/.test(n)) {
      // casters rise off the board, arch back as the power gathers, then thrust it out
      T.y = 0.2 * bump(u, 0.05, 0.98);
      T.bend = u < S - 0.05 ? -0.45 * bump(u, 0, S + 0.05) : 0.6 * bump(u, S - 0.05, S + 0.3);
      T.nod = u < S - 0.05 ? -0.6 * bump(u, 0, S + 0.05) : 0.8 * bump(u, S - 0.05, S + 0.3);
      T.side = Math.sin(tt * 9) * 0.06 * bump(u, 0.05, S);
      T.spin = Math.sin(tt * 3) * 0.15 * bump(u, 0.05, S);
      T.lx = 0.15 * bump(u, S - 0.05, S + 0.3);
      T.crownLift = queen ? 0.12 * bump(u, 0.05, S + 0.2) : 0;
      T.crown = 0.6 + 18 * bump(u, 0.05, S + 0.2); // the coronet spins up like a blade
      T.lid = rook ? 0.7 * bump(u, 0.05, S) : 0;
      T.look = 0;
    } else if (/Attack/.test(n)) {
      // wind up, arching back, then whip the whole body forward and butt the victim
      const heavy = /2H|Chop/.test(n);
      const back = heavy ? -0.65 : -0.45, fwd = heavy ? 0.95 : 0.75;
      T.bend = u < S - 0.12 ? back * bump(u, 0, S - 0.02) : fwd * bump(u, S - 0.14, S + 0.28);
      T.nod = u < S - 0.1 ? -0.55 * bump(u, 0, S) : (heavy ? 1.0 : 0.85) * bump(u, S - 0.1, S + 0.3);
      T.lx = u < S - 0.12 ? -0.12 * bump(u, 0, S - 0.02) : 0.25 * bump(u, S - 0.12, S + 0.25);
      T.fz = (heavy ? 0.32 : 0.26) * bump(u, S - 0.1, S + 0.3) - 0.05 * bump(u, 0, S - 0.05);
      T.y = heavy ? 0.1 * bump(u, S - 0.22, S + 0.02) : 0;
      T.sq = -0.07 * bump(u, 0, S - 0.05) + 0.05 * bump(u, S - 0.1, S + 0.05);
      T.look = 0;
      // the rook gapes as it winds up and its battlements slam shut on the blow: a bite
      if (rook) {
        T.lid = u < S ? 0.85 * bump(u, 0.02, S + 0.02) : 0;
        T.lift = u < S ? 0.06 * bump(u, 0.02, S + 0.02) : 0;
      }
      T.crown = 0.6 + 14 * bump(u, 0, S + 0.2);
    } else if (/^Block|^Blocking|2H_Melee_Idle/.test(n)) {
      // braced against the blow: hunched, head tucked in, trembling
      T.bend = 0.2;
      T.nod = 0.45;
      T.lx = -0.06;
      T.side = Math.sin(tt * 37) * 0.04;
      T.sq = -0.05;
      T.look = 0;
    } else if (/^Dodge/.test(n)) {
      const s = /Left/.test(n) ? 1 : -1;
      T.sx = 0.32 * s * bump(u, 0, 0.9);
      T.lz = -0.12 * s * bump(u, 0, 0.7);
      T.side = 0.6 * s * bump(u, 0, 0.75);
      T.tilt = 0.4 * s * bump(u, 0.05, 0.8);
    } else if (/^Hit/.test(n)) {
      // the blow snaps the body back and the head after it
      T.lx = -0.25 * bump(u, 0, 0.6);
      T.fz = -0.15 * bump(u, 0, 0.7);
      T.bend = -0.6 * bump(u, 0, 0.55);
      T.nod = -0.85 * bump(u, 0.02, 0.6);
      T.side = 0.15 * Math.sin(this.seed) * bump(u, 0, 0.6);
      T.lid = rook ? 0.5 * bump(u, 0, 0.5) : 0;
      T.look = 0;
    } else if (/^Death/.test(n)) {
      // staggers back as it cracks; then it falls apart (see update)
      T.bend = -0.5;
      T.nod = -0.9;
      T.lx = -0.1;
    } else if (n === 'Cheer' || n === 'Taunt') {
      // two triumphant hops, wiggling, the rook cackling and the queen's coronet spinning
      T.y = 0.16 * bump(u, 0.1, 0.4) + 0.1 * bump(u, 0.45, 0.7);
      T.sq = -0.1 * bump(u, 0.38, 0.5) - 0.07 * bump(u, 0.68, 0.8);
      T.side = 0.35 * Math.sin(u * Math.PI * 4) * bump(u, 0, 1);
      T.nod = -0.35 * bump(u, 0.05, 0.85);
      T.lid = rook ? 0.45 * Math.abs(Math.sin(u * Math.PI * 6)) * bump(u, 0, 1) : 0;
      T.crown = 0.6 + 12 * bump(u, 0, 1);
      T.look = 0;
    } else if (n === 'Use_Item' || n === 'Spellcast_Raise') {
      // fidgets: a stretch, a long look round, the rook yawning
      T.bend = -0.25 * bump(u, 0.05, 0.5) + 0.1 * bump(u, 0.55, 0.9);
      T.look = 0.9 * Math.sin(u * Math.PI * 2) * bump(u, 0.1, 0.95);
      T.lid = rook ? 0.8 * bump(u, 0.1, 0.55) : 0;
      T.lz = 0.04 * Math.sin(u * Math.PI * 2);
    }
    return T;
  }

  update(dt) {
    if (dt <= 0) return;
    this.clock += dt;
    const g = this.fig.group;
    const moved = g.position.distanceTo(this.lastPos);
    this.speed += (moved / dt - this.speed) * Math.min(1, dt * 10);
    if (moved > 1.5) this.speed = 0; // a jump (placed elsewhere), not travel
    this.lastPos.copy(g.position);
    const T = this.target(dt);
    if (this.dead) {
      this.dead.t += dt;
      if (this.dead.t > 0.16) {
        if (!this.dead.bodies) this.breakApart();
        this.tumble(dt);
        for (const k of ROOT_KEYS) T[k] = 0;
        T.lx = -0.12;
      }
    }

    // spring the whole piece, then each joint, towards the pose
    const step = Math.min(dt, 1 / 60);
    const J = this.joints;
    for (const j of J) {
      const t = j.t || (j.t = { x: 0, y: 0, z: 0, h: 0 });
      if (j.role === 'spine') {
        t.x = T.bend / this.spines;
        t.y = T.twist / this.spines;
        t.z = T.side / this.spines;
        t.h = 0;
      } else if (j.role === 'head') {
        t.x = T.nod;
        t.y = T.look;
        t.z = T.tilt;
        t.h = 0;
      } else if (j.role === 'lid') {
        t.x = -T.lid;
        t.y = 0;
        t.z = 0;
        t.h = T.lift;
      } else {
        t.x = 0;
        t.y = T.crown;
        t.z = 0;
        t.h = T.crownLift;
      }
    }
    for (let left = dt; left > 1e-6; left -= step) {
      const h = Math.min(step, left);
      for (const k of ROOT_KEYS) {
        const acc = ROOT.k * (T[k] - this.root[k]) - ROOT.c * this.rootV[k];
        this.rootV[k] += acc * h;
        this.root[k] += this.rootV[k] * h;
      }
      for (const j of J) {
        if (j.loose) continue;
        for (const ax of AXES) {
          if (j.role === 'crown' && ax === 'y') continue; // spun, not sprung
          const acc = j.spring.k * (j.t[ax] - j.p[ax]) - j.spring.c * j.v[ax];
          j.v[ax] += acc * h;
          j.p[ax] += j.v[ax] * h;
        }
      }
    }
    for (const j of J) {
      if (j.loose) continue;
      if (j.role === 'crown') {
        j.rate = (j.rate || 0) + (j.t.y - (j.rate || 0)) * Math.min(1, dt * 5);
        j.p.y = (j.p.y + j.rate * dt) % (Math.PI * 2);
      }
      j.g.rotation.set(j.p.x, j.p.y, j.p.z, 'YXZ');
      j.g.position.copy(j.rest);
      j.g.position.y += j.p.h;
    }
    // the base rocks on its rim rather than through the board
    const P = this.root, m = this.fig.model;
    m.rotation.set(P.lx, P.spin, P.lz, 'YXZ');
    m.position.set(
      -R * Math.sign(P.lz) * (1 - Math.cos(P.lz)) + P.sx,
      R * (Math.abs(Math.sin(P.lx)) + Math.abs(Math.sin(P.lz))) + Math.max(0, P.y),
      R * Math.sign(P.lx) * (1 - Math.cos(P.lx)) + P.fz,
    );
    const sq = P.sq;
    m.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
  }

  /** The beaten piece comes apart at its joints: each part flies off on its own. */
  breakApart() {
    const inner = this.fig.parts.inner;
    inner.updateMatrixWorld(true);
    const bodies = [];
    const n = this.joints.length;
    this.joints.forEach((j, i) => {
      j.loose = true;
      inner.attach(j.g); // keep where it is, now free of the part below
      const f = (i + 1) / n;
      const pts = [];
      const pos = j.part.attributes.position;
      const stride = Math.max(1, Math.floor(pos.count / 48));
      for (let k = 0; k < pos.count; k += stride) pts.push(new THREE.Vector3().fromBufferAttribute(pos, k).sub(j.at));
      bodies.push({
        g: j.g, pts,
        v: new THREE.Vector3((Math.random() - 0.5) * 0.9, 1.3 + 1.6 * f + Math.random() * 0.6, -(0.7 + 1.5 * f) - Math.random() * 0.4),
        w: new THREE.Vector3(-4 - Math.random() * 6, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
        landed: false,
      });
    });
    this.dead.bodies = bodies;
  }

  tumble(dt) {
    const step = Math.min(dt, 1 / 60);
    const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
    for (const b of this.dead.bodies) {
      for (let left = dt; left > 1e-6; left -= step) {
        const h = Math.min(step, left);
        b.v.y -= 13 * h;
        b.g.position.addScaledVector(b.v, h);
        const wl = b.w.length();
        if (wl > 1e-4) b.g.quaternion.premultiply(_q.setFromAxisAngle(_p.copy(b.w).divideScalar(wl), wl * h));
        // the lowest point of the part against the board
        b.g.updateMatrix();
        let low = Infinity;
        for (const p of b.pts) low = Math.min(low, _p.copy(p).applyMatrix4(b.g.matrix).y);
        if (low < 0) {
          b.g.position.y -= low;
          if (b.v.y < -1 && !b.landed) {
            b.landed = true;
            if (!this.landed) {
              this.landed = true;
              this.onLand?.();
            }
          }
          b.v.y = Math.max(0, -b.v.y * 0.3);
          b.v.x *= 0.82;
          b.v.z *= 0.82;
          b.w.multiplyScalar(0.8);
        }
      }
    }
  }
}
