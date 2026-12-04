// The printed set: the chessmen from 3d-prints/stl (the very pieces the board's printer makes),
// which unfold into living figures when they act.
//
// At rest each piece is just the printed chessman. Cut at its joints, it unfolds: the base
// splits into two feet and the body rises on legs, arms grow out of its shoulders holding its
// weapon (the pawn a sword and shield, the bishop a staff, the rook a hammer and a fist, the
// queen a sword and a dagger, the king a greatsword, the knight forelegs with hooves), the body
// stretches at its waist and neck, the rook's battlements open like a jaw and the queen's coronet
// spins. Every action is a pose for that body, sprung onto it joint by joint (the upper joints
// lagging the lower ones), and the legs walk with planted feet. A beaten piece breaks apart at
// its joints and the parts tumble onto the board. Back at rest, it folds up into a chessman.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import DATA from './pieces_data.gen.js';
import { stoneMaterial } from './stone.js';

export const MM = 0.027; // board units per millimetre of the printed piece (a square is 1)
const NAMES = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };

// Where each piece is cut, in mm above the board (between the profile's corners, so no cut runs
// along a flat face), and what each joint does. The first cut, through the base, frees the feet;
// 'pelvis' rises on the legs, 'spine' bends the body, 'head' nods and looks, 'lid' opens like a
// jaw (hinged at the back), 'crown' lifts and spins.
const RIG = {
  pawn: [[4.03, 'pelvis'], [8.53, 'spine'], [13.03, 'spine'], [19.73, 'head']],
  knight: [[4.03, 'pelvis'], [12.03, 'spine'], [23.03, 'head']],
  bishop: [[4.03, 'pelvis'], [9.03, 'spine'], [16.53, 'spine'], [26.03, 'head']],
  rook: [[4.03, 'pelvis'], [10.03, 'spine'], [17.03, 'spine'], [24.03, 'head'], [27.53, 'lid']],
  queen: [[4.03, 'pelvis'], [9.03, 'spine'], [18.53, 'spine'], [30.53, 'head'], [38.33, 'crown']],
  king: [[4.03, 'pelvis'], [9.03, 'spine'], [19.53, 'spine'], [32.53, 'head']],
};

// Arms (mm): shoulder height, half width, forward offset, upper arm and forearm, thickness,
// and what each hand holds. The knight's "arms" are forelegs.
const ARMS = {
  pawn: { y: 16.3, x: 3.9, z: 0, l1: 7, l2: 6.5, r: 1.6, right: 'sword', left: 'shield' },
  knight: { y: 15.5, x: 4.6, z: 2.6, l1: 7.5, l2: 7.5, r: 1.8, right: 'hoof', left: 'hoof' },
  bishop: { y: 22, x: 4.2, z: 0, l1: 7.5, l2: 7, r: 1.6, right: 'staff', left: 'hand' },
  rook: { y: 21.5, x: 6, z: 0, l1: 8.5, l2: 8, r: 2.3, right: 'hammer', left: 'fist' },
  queen: { y: 26.8, x: 4.4, z: 0, l1: 8, l2: 7.5, r: 1.6, right: 'sword', left: 'dagger' },
  king: { y: 28.8, x: 4.7, z: 0, l1: 8.5, l2: 8, r: 1.8, right: 'greatsword', left: 'hand' },
};
const LEG = { hip: 3.6, l1: 7.5, l2: 7.5, r: 2.1, lift: 9.5, stride: 4.5, raise: 3.2 };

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

const AX = ['x', 'y', 'z'];
/**
 * Cuts a triangle list where coordinate `axis` (0 x, 1 y, 2 z) equals c. Returns the triangles
 * below and above, and the cut's edge as segments, from which the cut is capped and its joint
 * placed.
 */
function cut(tris, c, axis = 1) {
  const lo = [], hi = [], seg = [];
  const k = AX[axis];
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  const lerp = (a, b) => new THREE.Vector3().lerpVectors(a, b, (c - a[k]) / (b[k] - a[k]));
  const push = (list, ...ps) => {
    for (const p of ps) list.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < tris.length; i += 9) {
    for (let j = 0; j < 3; j++) v[j].set(tris[i + j * 3], tris[i + j * 3 + 1], tris[i + j * 3 + 2]);
    const s = v.map((p) => (p[k] >= c ? 1 : -1));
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
  return { lo, hi, seg };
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

/** Closes a cut with a fan of triangles facing along +axis (up) or -axis. */
function cap(seg, mid, up, axis = 1) {
  const out = [];
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const [p, q] of seg) {
    n.crossVectors(e1.subVectors(p, mid), e2.subVectors(q, mid));
    const facesUp = n.getComponent(axis) > 0;
    const [a, b] = facesUp === up ? [p, q] : [q, p];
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
  let base = null;
  for (const [c, role] of RIG[name]) {
    const { lo, hi, seg } = cut(rest, c);
    const ring = ringOf(seg, c);
    const piece = [...lo, ...below, ...cap(seg, ring.mid, true)];
    if (!base) base = piece;
    else parts.push(geometry(piece));
    below = cap(seg, ring.mid, false);
    joints.push({ role, at: ring.mid.clone().multiplyScalar(MM), rx: ring.rx * MM, rz: ring.rz * MM });
    rest = hi;
  }
  parts.push(geometry([...rest, ...below]));
  // the base splits down the middle into two feet: left (+x) and right (-x)
  const halves = cut(base, 0, 0);
  const mid = new THREE.Vector3(0, 2, 0);
  const feet = [geometry([...halves.hi, ...cap(halves.seg, mid, false, 0)]), geometry([...halves.lo, ...cap(halves.seg, mid, true, 0)])];
  return (cache[type] = { parts, joints, feet });
}

// ------------------------------------------------------------------ limbs and weapons (mm)
const S = (g) => g.scale(MM, MM, MM);
const ballGeo = new THREE.SphereGeometry(1, 20, 12);
const limbGeo = new THREE.CylinderGeometry(1, 0.82, 1, 12, 1).translate(0, 0.5, 0); // y 0..1

function box(w, h, d, x, y, z) {
  return S(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
}
function ball(r, x, y, z, sx = 1, sy = 1, sz = 1) {
  return S(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z));
}
function rod(r, len, x, y, z, axis = 'z') {
  const g = new THREE.CylinderGeometry(r, r, len, 8);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return S(g.translate(x, y, z));
}
/** A blade along +z from z0, len long, its edges up and down (a chop leads with an edge). */
function blade(len, w, z0) {
  const s = new THREE.Shape();
  s.moveTo(0, -w / 2);
  s.lineTo(len * 0.86, -w / 2);
  s.lineTo(len, 0);
  s.lineTo(len * 0.86, w / 2);
  s.lineTo(0, w / 2);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 1 });
  // shape x -> z (along the blade), shape y -> y, extrusion -> x (its thickness)
  g.translate(0, 0, -0.25);
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  return S(g.translate(0, 0, z0));
}

/** What a hand holds, in hand space (the forearm runs up +y; forward is +z). Tip in mm. */
function weapon(kind, side) {
  const out = (x) => (side === 'left' ? x : -x); // the outside of the arm
  switch (kind) {
    case 'sword':
      return { parts: [rod(0.5, 3, 0, 0, 0), box(0.9, 3.6, 0.8, 0, 0, 1.7), ball(0.7, 0, 0, -1.7), blade(11, 1.7, 2)], tip: [0, 0, 13] };
    case 'greatsword':
      return { parts: [rod(0.55, 5, 0, 0, 0.6), box(1, 5.2, 1, 0, 0, 3.2), ball(0.8, 0, 0, -2.1), blade(19, 2.3, 3.6)], tip: [0, 0, 22.6] };
    case 'dagger':
      return { parts: [rod(0.45, 2.4, 0, 0, 0), box(0.7, 2.4, 0.6, 0, 0, 1.4), blade(5.5, 1.3, 1.6)], tip: [0, 0, 7.1] };
    case 'shield':
      return { parts: [S(new THREE.CylinderGeometry(4, 4, 0.8, 20).rotateZ(Math.PI / 2).translate(out(1.4), 1.5, 0.5)), ball(1, out(1.9), 1.5, 0.5, 0.6, 1, 1)], tip: [out(1.8), 1.5, 0.5] };
    case 'staff':
      return { parts: [rod(0.55, 24, 0, 5, 0, 'y'), ball(2.2, 0, 17.5, 0), ball(1, 0, -7.4, 0)], tip: [0, 17.5, 0] };
    case 'hammer':
      return { parts: [rod(0.85, 13, 0, 0, 4.5), box(6.5, 4.4, 4.4, 0, 0, 11.5), box(7.4, 1.2, 1.2, 0, 0, 11.5), box(1, 4.8, 4.8, 3.2, 0, 11.5), box(1, 4.8, 4.8, -3.2, 0, 11.5)], tip: [0, -2.2, 11.5] };
    case 'fist':
      return { parts: [ball(2.2, 0, -0.6, 0.3, 1, 1, 1.15)], tip: [0, -1.5, 1] };
    case 'hoof':
      return { parts: [S(new THREE.CylinderGeometry(1.5, 1.8, 1.8, 12).translate(0, -0.6, 0))], tip: [0, -1.4, 0] };
    default:
      return { parts: [ball(1.3, 0, -0.4, 0.2)], tip: [0, -0.8, 0.5] };
  }
}

/**
 * Builds a printed piece into `model` (a Group). Returns its materials, its joints (each a Group
 * hung at its pivot, holding its part and the joints above it), its feet, legs and arms.
 */
export function buildPrinted(model, type, isWhite) {
  const name = NAMES[type];
  const { parts, joints: rig, feet: footGeos } = rigFor(type);
  const m = stoneMaterial(null, isWhite ? 'white' : 'black', 0, { scale: 9 });
  const mesh = (g, parent, at) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = true;
    o.receiveShadow = true;
    if (at) o.position.copy(at).negate();
    parent.add(o);
    return o;
  };
  // the feet: halves of the base
  const feet = footGeos.map((g, i) => {
    const f = new THREE.Group();
    f.name = i ? 'foot_r' : 'foot_l';
    const at = new THREE.Vector3((i ? -1 : 1) * 4.6 * MM, 0, 0);
    f.position.copy(at);
    mesh(g, f, at);
    model.add(f);
    return { g: f, rest: at.clone() };
  });
  const joints = [];
  let parent = model, parentAt = new THREE.Vector3();
  rig.forEach((j, i) => {
    const g = new THREE.Group();
    g.name = 'joint_' + j.role;
    const at = j.at.clone();
    // the battlements hinge on their back rim, so they open like a jaw
    if (j.role === 'lid') at.z -= j.rz;
    g.position.copy(at).sub(parentAt);
    parent.add(g);
    mesh(parts[i], g, at);
    if (j.role === 'spine' || j.role === 'head') {
      // a ball where the body was cut, so it bends like an articulated doll
      const b = new THREE.Mesh(ballGeo, m);
      b.scale.set(j.rx * 0.97, Math.min(j.rx, j.rz) * 0.62, j.rz * 0.97);
      g.add(b);
    }
    joints.push({ g, role: j.role, at, part: parts[i] });
    parent = g;
    parentAt = at;
  });
  // legs: thigh, knee, shin, from the hips under the pelvis to the feet (posed every frame)
  const legs = [1, -1].map((side) => {
    const thigh = new THREE.Mesh(limbGeo, m), shin = new THREE.Mesh(limbGeo, m);
    const knee = new THREE.Mesh(ballGeo, m), hip = new THREE.Mesh(ballGeo, m);
    for (const o of [thigh, shin, knee, hip]) {
      o.castShadow = true;
      o.visible = false;
      model.add(o);
    }
    return { side, thigh, shin, knee, hip };
  });
  // arms: on the highest spine joint (the chest), folded away inside it until unfolded
  const A = ARMS[name];
  const chest = [...joints].reverse().find((j) => j.role === 'spine');
  const arms = ['right', 'left'].map((side) => {
    const sx = side === 'left' ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * A.x * MM, A.y * MM, A.z * MM).sub(chest.at);
    chest.g.add(shoulder);
    const limb = (len, r) => {
      const o = new THREE.Mesh(limbGeo, m);
      o.scale.set(r * MM, len * MM, r * MM);
      o.rotation.x = Math.PI; // hangs down from its joint
      o.castShadow = true;
      return o;
    };
    shoulder.add(limb(A.l1, A.r));
    const sb = new THREE.Mesh(ballGeo, m);
    sb.scale.setScalar(A.r * 1.3 * MM);
    shoulder.add(sb);
    const elbow = new THREE.Group();
    elbow.position.y = -A.l1 * MM;
    shoulder.add(elbow);
    const eb = new THREE.Mesh(ballGeo, m);
    eb.scale.setScalar(A.r * 1.05 * MM);
    elbow.add(eb, limb(A.l2, A.r * 0.85));
    const hand = new THREE.Group();
    hand.position.y = -A.l2 * MM;
    elbow.add(hand);
    const w = weapon(A[side], side);
    const big = new THREE.Group();
    big.scale.setScalar(1.35);
    hand.add(big);
    for (const g of w.parts) {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      big.add(o);
    }
    const tip = new THREE.Object3D();
    tip.name = side === 'right' ? 'handslotr' : 'handslotl';
    tip.position.set(...w.tip).multiplyScalar(MM);
    big.add(tip);
    shoulder.scale.setScalar(1e-3);
    shoulder.visible = false;
    return { side, sx, shoulder, elbow, hand, kind: A[side] };
  });
  return { materials: [m], joints, feet, legs, arms };
}

// ------------------------------------------------------------------ the pieces' motion
const ROOT = { k: 170, c: 13 };
const ROOT_KEYS = ['lx', 'lz', 'y', 'fz', 'sx', 'sq', 'spin'];
const AXES = ['x', 'y', 'z', 'h'];
const ARM_KEYS = ['rs', 'rz', 're', 'rw', 'ls', 'lz2', 'le', 'lw'];
const R = 10 * MM; // base radius
const bump = (x, a0, a1) => (x <= a0 || x >= a1 ? 0 : Math.sin((Math.PI * (x - a0)) / (a1 - a0)));
const ramp = (x, a0, a1) => Math.min(1, Math.max(0, (x - a0) / (a1 - a0)));
const smooth = (x) => x * x * (3 - 2 * x);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _k = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** Poses a limb mesh (a unit cylinder up +y) from a to b with thickness r. */
function bone(o, a, b, r) {
  _v.subVectors(b, a);
  const len = _v.length();
  o.position.copy(a);
  o.quaternion.setFromUnitVectors(_up, _v.divideScalar(len || 1));
  o.scale.set(r, len, r);
}

export class PieceMotion {
  constructor(fig, strikeAt, rig) {
    const { joints, feet = [], legs = [], arms = [] } = Array.isArray(rig) ? { joints: rig } : rig;
    this.fig = fig;
    this.type = fig.type;
    this.strikeAt = strikeAt;
    this.root = Object.fromEntries(ROOT_KEYS.map((k) => [k, 0]));
    this.rootV = Object.fromEntries(ROOT_KEYS.map((k) => [k, 0]));
    this.arm = Object.fromEntries(ARM_KEYS.map((k) => [k, 0]));
    this.armV = Object.fromEntries(ARM_KEYS.map((k) => [k, 0]));
    // stiffer low in the body, looser towards the head: the top lags and whips through
    let s = 0;
    this.joints = joints.map((j) => {
      const spring = j.role === 'spine' ? { k: 230 - 50 * s, c: 15 - 2 * s++ } : j.role === 'head' ? { k: 130, c: 9.5 } : j.role === 'pelvis' ? { k: 260, c: 18 } : { k: 320, c: 15 };
      return { ...j, spring, rest: j.g.position.clone(), p: { x: 0, y: 0, z: 0, h: 0 }, v: { x: 0, y: 0, z: 0, h: 0 }, t: { x: 0, y: 0, z: 0, h: 0 } };
    });
    this.spines = Math.max(1, s);
    this.feet = feet;
    this.legs = legs;
    this.arms = arms;
    this.unfold = 0;
    this.unfoldV = 0;
    this.gait = 0;
    this.stride = 0;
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

  /** What the current action wants: the whole piece's pose, its body's and its arms'. */
  target(dt) {
    const a = this.action;
    a.t += dt;
    const u = a.loop ? (a.t / a.d) % 1 : Math.min(1, a.t / a.d);
    const n = a.name, type = this.type;
    const T = {
      lx: 0, lz: 0, y: 0, fz: 0, sx: 0, sq: 0, spin: 0,
      bend: 0, side: 0, twist: 0, nod: 0, tilt: 0, look: 0, lid: 0, lift: 0, crown: 0.6, crownLift: 0,
      unfold: 1, crouch: 0,
      // arms at the ready: weapon forward, shield or off hand up
      rs: -0.45, rz: -0.18, re: -0.95, rw: 0, ls: -0.35, lz2: 0.2, le: -0.8, lw: 0,
    };
    const S = this.strikeAt[n] ?? 0.5;
    const tt = this.clock + this.seed;
    const knight = type === 2, rook = type === 4, king = type === 6, bishop = type === 3;
    const right = this.arms[0]?.kind;
    // alive even when still: breathing, glancing about
    T.bend = 0.025 * Math.sin(tt * 1.7);
    T.look = 0.4 * Math.sin(tt * 0.41) * Math.sin(tt * 0.17 + 1);
    T.tilt = 0.06 * Math.sin(tt * 0.53 + 2);
    if (knight) {
      // forelegs down, ready to paw
      T.rs = T.ls = -0.25;
      T.re = T.le = 0.5;
      T.rz = T.lz2 = 0;
    }
    if (bishop) {
      T.rs = -0.25;
      T.re = -0.25; // the staff upright at his side
    }
    if (king) {
      // the greatsword held up before him in both hands
      T.rs = T.ls = -0.7;
      T.re = T.le = -1.1;
      T.rz = 0.32;
      T.lz2 = -0.32;
    }
    const twoHanded = king;
    const strike = (wind, hit) => {
      // ready -> wind-up (slow), wind-up -> blow (fast), hold the follow-through, recover
      for (const k of Object.keys(wind)) {
        const r = T[k], w = wind[k], h = hit[k] ?? r;
        if (u < S - 0.1) T[k] = r + (w - r) * smooth(ramp(u, 0.02, S - 0.14));
        else if (u < S) T[k] = w + (h - w) * smooth(ramp(u, S - 0.1, S - 0.01));
        else if (u < S + 0.28) T[k] = h;
        else T[k] = h + (r - h) * smooth(ramp(u, S + 0.28, 0.98));
      }
    };

    if (n === 'Idle' || n === 'Idle_B') {
      T.unfold = 0; // at rest it is a chessman again
    } else if (/^Walking|^Running/.test(n)) {
      // striding on its legs, arms swinging against them, the knight cantering
      T.look *= 0.3;
      T.bend = knight ? 0.18 : 0.1;
      T.nod = -0.08;
      T.walk = 1;
    } else if (/^Jump/.test(n)) {
      // crouch, spring, tuck in flight, land on bent legs
      T.crouch = u < 0.15 ? 0.7 * bump(u, 0, 0.3) : u > 0.86 ? 0.8 * bump(u, 0.8, 1) : -0.2 * bump(u, 0.15, 0.5);
      T.bend = u < 0.15 ? 0.35 * bump(u, 0, 0.3) : u < 0.5 ? -0.25 * bump(u, 0.12, 0.5) : 0.3 * bump(u, 0.45, 0.95);
      T.nod = u < 0.5 ? -0.4 * bump(u, 0.1, 0.55) : 0.3 * bump(u, 0.5, 0.95);
      T.lx = 0.15 * bump(u, 0.15, 0.88);
      T.rs = T.ls = -2.4 * bump(u, 0.12, 0.8) - 0.4;
      T.re = T.le = -0.4;
    } else if (n === '1H_Melee_Attack_Jump_Chop') {
      // the knight rears up pawing the air, leaps, and comes down hooves and head first
      T.lx = u < S - 0.25 ? -0.4 * bump(u, 0, S - 0.15) : u < S + 0.12 ? 0.5 : 0.12 * (1 - u);
      T.y = 0.5 * bump(u, 0.18, S + 0.02);
      T.fz = u > S - 0.2 && u < S + 0.2 ? 0.3 : 0;
      T.bend = u < S - 0.2 ? -0.5 * bump(u, 0, S - 0.1) : 0.5 * bump(u, S - 0.2, S + 0.3);
      T.nod = u < S - 0.12 ? -0.8 * bump(u, 0, S - 0.05) : 1.1 * bump(u, S - 0.12, S + 0.3);
      T.crouch = u > S && u < S + 0.15 ? 0.7 : u < 0.15 ? 0.5 * bump(u, 0, 0.3) : 0;
      const paw = Math.sin(tt * 22);
      if (u < S - 0.08) {
        T.rs = -2.3 + 0.5 * paw;
        T.ls = -2.3 - 0.5 * paw;
        T.re = T.le = -1.6;
      } else {
        T.rs = T.ls = -0.5;
        T.re = T.le = 0.1;
      }
      T.look = 0;
    } else if (n === '2H_Melee_Attack_Spin') {
      // the king whirls with his greatsword held out, body dragging behind, then cleaves down
      const w = ramp(u, 0.15, S - 0.1);
      T.spin = Math.PI * 2 * smooth(w);
      T.twist = -0.7 * bump(u, 0.1, S);
      T.look = -0.5 * bump(u, 0.12, S);
      T.lx = u < S - 0.3 ? -0.15 * bump(u, 0, S - 0.2) : 0.3 * bump(u, S - 0.3, S + 0.2);
      T.fz = 0.35 * bump(u, S - 0.2, S + 0.25);
      T.bend = u < S - 0.1 ? -0.4 * bump(u, 0.05, S - 0.05) : 0.85 * bump(u, S - 0.12, S + 0.3);
      T.nod = u < S - 0.1 ? -0.4 * bump(u, 0.05, S - 0.02) : 0.7 * bump(u, S - 0.1, S + 0.3);
      if (u < S - 0.18) {
        T.rs = T.ls = -1.5;
        T.rz = -1.2 * bump(u, 0.05, S - 0.1) + 0.32;
        T.re = T.le = -0.3;
        T.lz2 = -0.32;
      } else if (u < S - 0.04) {
        T.rs = T.ls = -2.9;
        T.re = T.le = -1.2;
      } else {
        T.rs = T.ls = -0.35;
        T.re = T.le = -0.1;
      }
    } else if (/^Spellcast/.test(n)) {
      // casters rise, raise the staff (or the open hand) as the power gathers, then thrust it out
      T.y = 0.12 * bump(u, 0.05, 0.98);
      T.bend = u < S - 0.05 ? -0.4 * bump(u, 0, S + 0.05) : 0.5 * bump(u, S - 0.05, S + 0.3);
      T.nod = u < S - 0.05 ? -0.5 * bump(u, 0, S + 0.05) : 0.6 * bump(u, S - 0.05, S + 0.3);
      T.side = Math.sin(tt * 9) * 0.06 * bump(u, 0.05, S);
      T.spin = Math.sin(tt * 3) * 0.15 * bump(u, 0.05, S);
      T.crownLift = 0.12 * bump(u, 0.05, S + 0.2);
      T.crown = 0.6 + 18 * bump(u, 0.05, S + 0.2); // the coronet spins up like a blade
      T.lid = rook ? 0.7 * bump(u, 0.05, S) : 0;
      const up = u < S - 0.05;
      if (u < S + 0.3) {
        T.rs = up ? -2.9 : -1.6;
        T.re = up ? -0.1 : 0;
        T.rz = -0.15;
        T.ls = up ? -2.6 : -1.5;
        T.lz2 = up ? 0.5 : 0.1;
        T.le = 0;
      }
      T.look = 0;
    } else if (/Attack/.test(n)) {
      // wind up, then whip the whole body forward behind the blow
      const heavy = /2H|Chop/.test(n) || rook;
      const back = heavy ? -0.55 : -0.4, fwd = heavy ? 0.8 : 0.65;
      T.bend = u < S - 0.12 ? back * bump(u, 0, S - 0.02) : fwd * bump(u, S - 0.14, S + 0.28);
      T.nod = u < S - 0.1 ? -0.4 * bump(u, 0, S) : 0.5 * bump(u, S - 0.1, S + 0.3);
      T.lx = u < S - 0.12 ? -0.1 * bump(u, 0, S - 0.02) : 0.2 * bump(u, S - 0.12, S + 0.25);
      T.fz = (heavy ? 0.3 : 0.24) * bump(u, S - 0.1, S + 0.3) - 0.05 * bump(u, 0, S - 0.05);
      T.crouch = 0.35 * bump(u, S - 0.1, S + 0.3);
      T.look = 0;
      if (knight) {
        // rears up on its hind legs, pawing the air, and stamps down with both forehooves
        T.bend = u < S - 0.05 ? -0.55 * bump(u, 0, S + 0.05) : 0.6 * bump(u, S - 0.08, S + 0.3);
        T.nod = u < S - 0.05 ? -0.6 * bump(u, 0, S + 0.05) : 0.8 * bump(u, S - 0.08, S + 0.3);
        T.lx = u < S - 0.05 ? -0.3 * bump(u, 0, S + 0.05) : 0.18 * bump(u, S - 0.08, S + 0.25);
        const paw = Math.sin(tt * 20);
        if (u < S - 0.08) {
          const up = smooth(ramp(u, 0, 0.25));
          T.rs = -0.25 + (-2.2 + 0.5 * paw + 0.25) * up;
          T.ls = -0.25 + (-2.2 - 0.5 * paw + 0.25) * up;
          T.re = T.le = 0.5 - 2.0 * up;
        } else {
          T.rs = T.ls = -0.6;
          T.re = T.le = 0.15;
        }
      } else if (/Stab/.test(n)) {
        // draw back, then lunge and thrust straight through
        strike({ rs: 0.5, re: -2.1, rz: -0.2, ls: -1.2, le: -0.6 }, { rs: -1.5, re: 0, rz: 0.05, ls: 0.4, le: -0.3 });
        T.twist = 0.5 * bump(u, 0, S) - 0.4 * bump(u, S - 0.1, S + 0.3);
      } else if (/Slice_Diagonal/.test(n)) {
        // up and out to the side, then a slash across the body
        strike({ rs: -2.5, re: -0.9, rz: -1.0 }, { rs: -0.55, re: -0.15, rz: 0.55 });
        T.twist = 0.55 * bump(u, 0, S) - 0.5 * bump(u, S - 0.1, S + 0.35);
      } else if (twoHanded || /2H/.test(n)) {
        strike({ rs: -2.9, re: -1.3, rz: 0.32, ls: -2.9, le: -1.3, lz2: -0.32 }, { rs: -0.3, re: -0.1, rz: 0.32, ls: -0.3, le: -0.1, lz2: -0.32 });
      } else if (rook) {
        // the hammer overhead and the fist raised, both brought crashing down; the jaw bites
        strike({ rs: -2.9, re: -1.2, ls: -2.6, le: -1.0, lz2: 0.3 }, { rs: -0.45, re: -0.1, ls: -0.6, le: -0.2, lz2: 0.1 });
      } else {
        // an overhead chop
        strike({ rs: -2.8, re: -1.3, rz: -0.25 }, { rs: -0.35, re: -0.1, rz: 0.05 });
      }
      if (rook) {
        T.lid = u < S ? 0.85 * bump(u, 0.02, S + 0.02) : 0;
        T.lift = u < S ? 0.06 * bump(u, 0.02, S + 0.02) : 0;
      }
      T.crown = 0.6 + 14 * bump(u, 0, S + 0.2);
    } else if (/^Block|^Blocking|2H_Melee_Idle/.test(n)) {
      // braced: weapon held across above the head, shield or hand up, knees bent
      T.bend = 0.12;
      T.nod = 0.3;
      T.crouch = 0.3;
      T.side = Math.sin(tt * 37) * 0.03;
      T.rs = -2.2;
      T.re = -1.3;
      T.rz = -0.35;
      T.ls = -1.5;
      T.le = -0.9;
      T.lz2 = 0.35;
      T.look = 0;
    } else if (/^Dodge/.test(n)) {
      const s = /Left/.test(n) ? 1 : -1;
      T.sx = 0.32 * s * bump(u, 0, 0.9);
      T.side = 0.6 * s * bump(u, 0, 0.75);
      T.tilt = 0.4 * s * bump(u, 0.05, 0.8);
      T.crouch = 0.4 * bump(u, 0, 0.8);
      T.rz = -1.1;
      T.lz2 = 1.1;
    } else if (/^Hit/.test(n)) {
      // the blow snaps the body back, the head after it, arms flung out
      T.lx = -0.2 * bump(u, 0, 0.6);
      T.fz = -0.15 * bump(u, 0, 0.7);
      T.bend = -0.55 * bump(u, 0, 0.55);
      T.nod = -0.8 * bump(u, 0.02, 0.6);
      T.side = 0.15 * Math.sin(this.seed) * bump(u, 0, 0.6);
      T.lid = rook ? 0.5 * bump(u, 0, 0.5) : 0;
      T.rs = -1.2 * bump(u, 0, 0.7) - 0.3;
      T.rz = -1.2 * bump(u, 0, 0.7);
      T.lz2 = 1.2 * bump(u, 0, 0.7);
      T.ls = -1.0 * bump(u, 0, 0.7);
      T.look = 0;
    } else if (/^Death/.test(n)) {
      // staggers back as it cracks; then it falls apart (see update)
      T.bend = -0.5;
      T.nod = -0.9;
      T.lx = -0.1;
      T.rz = -1.4;
      T.lz2 = 1.4;
      T.rs = T.ls = -1.2;
    } else if (n === 'Cheer' || n === 'Taunt') {
      // the weapon thrust up in triumph, two hops, the rook cackling
      T.y = 0.12 * bump(u, 0.1, 0.4) + 0.08 * bump(u, 0.45, 0.7);
      T.crouch = 0.5 * bump(u, 0.38, 0.5) + 0.4 * bump(u, 0.68, 0.8);
      T.side = 0.25 * Math.sin(u * Math.PI * 4) * bump(u, 0, 1);
      T.nod = -0.35 * bump(u, 0.05, 0.85);
      T.lid = rook ? 0.45 * Math.abs(Math.sin(u * Math.PI * 6)) * bump(u, 0, 1) : 0;
      T.crown = 0.6 + 12 * bump(u, 0, 1);
      T.rs = -3.0 + 0.3 * Math.sin(u * Math.PI * 6);
      T.re = -0.1;
      T.rz = -0.2;
      T.rw = right === 'staff' ? 0 : 1.5; // blade (or hammer) pointing at the sky
      T.ls = knight ? -2.3 : -0.4;
      if (twoHanded) {
        T.ls = T.rs;
        T.le = T.re;
        T.lz2 = 0.2;
        T.lw = T.rw;
      }
      T.look = 0;
    } else if (n === 'Use_Item' || n === 'Spellcast_Raise') {
      // a stretch, a twirl of the weapon and a long look round
      T.bend = -0.25 * bump(u, 0.05, 0.5) + 0.1 * bump(u, 0.55, 0.9);
      T.look = 0.9 * Math.sin(u * Math.PI * 2) * bump(u, 0.1, 0.95);
      T.lid = rook ? 0.8 * bump(u, 0.1, 0.55) : 0;
      T.rs = -1.4;
      T.re = -0.6 + 0.9 * Math.sin(u * Math.PI * 6);
      T.rz = -0.6 * Math.cos(u * Math.PI * 6);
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
    const step = Math.min(dt, 1 / 60);

    // unfolding: slow enough to see the legs and arms come out
    {
      let left = dt;
      while (left > 1e-6) {
        const h = Math.min(step, left);
        this.unfoldV += (70 * (T.unfold - this.unfold) - 14 * this.unfoldV) * h;
        this.unfold = Math.min(1.05, Math.max(0, this.unfold + this.unfoldV * h));
        left -= h;
      }
    }
    const U = this.dead?.bodies ? 0 : Math.min(1, this.unfold);

    // the walk: the feet step, planted on the board while the body moves over them
    const v = this.speed;
    const walking = T.walk && U > 0.3;
    this.stride += ((walking ? Math.min(1, v / 0.6) : 0) - this.stride) * Math.min(1, dt * 6);
    const S = LEG.stride * MM;
    if (this.stride > 0.01) this.gait += ((Math.PI * Math.max(v, 0.35)) / (2 * S * Math.max(this.stride, 0.3))) * dt;
    const ph = this.gait, w = this.stride;
    const knight = this.type === 2;
    if (w > 0.01) {
      T.lz += 0.04 * Math.sin(ph) * w;
      T.side += -0.12 * Math.sin(ph) * w;
      T.rs += 0.4 * Math.sin(ph) * w;
      T.ls += (knight ? 0.9 * Math.sin(ph + 0.8) : -0.4 * Math.sin(ph)) * w;
      if (knight) {
        T.rs += 0.5 * Math.sin(ph + 0.4) * w;
        T.nod += 0.25 * Math.sin(ph * 2 + 1) * w;
      }
    }

    // spring the whole piece, its joints and its arms towards the pose
    for (const j of this.joints) {
      const t = j.t;
      t.x = t.y = t.z = t.h = 0;
      if (j.role === 'spine') {
        t.x = T.bend / this.spines;
        t.y = T.twist / this.spines;
        t.z = T.side / this.spines;
        t.h = U * 1.3 * MM; // the body stretches as it unfolds
      } else if (j.role === 'head') {
        t.x = T.nod;
        t.y = T.look;
        t.z = T.tilt;
        t.h = U * 1.5 * MM;
      } else if (j.role === 'lid') {
        t.x = -T.lid;
        t.h = T.lift;
      } else if (j.role === 'crown') {
        t.y = T.crown;
        t.h = T.crownLift;
      } else if (j.role === 'pelvis') {
        // up on its legs; bobbing with each step; crouching
        t.h = U * LEG.lift * MM * (1 - 0.45 * Math.max(-0.4, T.crouch)) + w * 0.9 * MM * Math.abs(Math.cos(ph));
        t.z = 0.05 * Math.sin(ph) * w;
      }
    }
    for (let left = dt; left > 1e-6; left -= step) {
      const h = Math.min(step, left);
      for (const k of ROOT_KEYS) {
        const acc = ROOT.k * (T[k] - this.root[k]) - ROOT.c * this.rootV[k];
        this.rootV[k] += acc * h;
        this.root[k] += this.rootV[k] * h;
      }
      for (const k of ARM_KEYS) {
        const acc = 300 * (T[k] - this.arm[k]) - 20 * this.armV[k];
        this.armV[k] += acc * h;
        this.arm[k] += this.armV[k] * h;
      }
      for (const j of this.joints) {
        if (j.loose) continue;
        for (const ax of AXES) {
          if (j.role === 'crown' && ax === 'y') continue; // spun, not sprung
          const acc = j.spring.k * (j.t[ax] - j.p[ax]) - j.spring.c * j.v[ax];
          j.v[ax] += acc * h;
          j.p[ax] += j.v[ax] * h;
        }
      }
    }
    let pelvis = null;
    for (const j of this.joints) {
      if (j.role === 'pelvis') pelvis = j;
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

    // feet: together as a base when folded, stepping when walking
    if (!this.dead?.bodies) this.feet.forEach((f, i) => {
      const fp = ph + (i ? Math.PI : 0);
      const spread = 1 + 0.25 * U;
      f.g.position.set(f.rest.x * spread, Math.max(0, -Math.sin(fp)) * LEG.raise * MM * w, Math.cos(fp) * S * w);
      f.g.rotation.x = -0.25 * Math.max(0, -Math.sin(fp)) * w;
    });

    // legs: two bones from hip to ankle, knees forward
    const r = smooth(Math.min(1, Math.max(0, (U - 0.12) / 0.5)));
    if (pelvis) {
      pelvis.g.updateMatrix();
      for (const [i, L] of this.legs.entries()) {
        const vis = r > 0.02 && !(this.dead?.bodies);
        for (const o of [L.thigh, L.shin, L.knee, L.hip]) o.visible = vis;
        if (!vis) continue;
        const hip = _w.set(L.side * LEG.hip * MM, -0.4 * MM, 0).applyMatrix4(pelvis.g.matrix).clone();
        const foot = this.feet[i].g;
        const ankle = foot.position.clone();
        ankle.y += 3.4 * MM;
        const L1 = LEG.l1 * MM, L2 = LEG.l2 * MM;
        _v.subVectors(ankle, hip);
        const d = Math.min(_v.length(), L1 + L2 - 1e-4);
        const dir = _v.normalize().clone();
        _k.set(0, 0, 1).addScaledVector(dir, -dir.z).normalize();
        const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
        const knee = hip.clone().addScaledVector(dir, along).addScaledVector(_k, Math.sqrt(Math.max(0, L1 * L1 - along * along)));
        const end = hip.clone().addScaledVector(dir, d);
        bone(L.thigh, hip, knee, LEG.r * MM * r);
        bone(L.shin, knee, end, LEG.r * 0.85 * MM * r);
        L.knee.position.copy(knee);
        L.knee.scale.setScalar(LEG.r * 1.05 * MM * r);
        L.hip.position.copy(hip);
        L.hip.scale.setScalar(LEG.r * 1.2 * MM * r);
      }
    }

    // arms: grow out of the shoulders as the piece unfolds
    const ar = this.dead?.bodies ? 1 : smooth(Math.min(1, Math.max(0, (U - 0.2) / 0.6)));
    const A = this.arm;
    for (const arm of this.arms) {
      const left = arm.side === 'left';
      arm.shoulder.visible = ar > 0.02;
      arm.shoulder.scale.setScalar(Math.max(1e-3, ar));
      const s = left ? A.ls : A.rs, z = left ? A.lz2 : A.rz, e = left ? A.le : A.re;
      // folded, the arm lies down along the body; unfolded it swings out to its pose
      arm.shoulder.rotation.set(s * ar, 0, (z + arm.sx * 0.12) * ar + arm.sx * 0.05, 'ZXY');
      arm.elbow.rotation.set(e * ar, 0, 0);
      arm.hand.rotation.set((left ? A.lw : A.rw) * ar, 0, 0);
    }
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
    // the base cracks in two as well
    for (const f of this.feet) {
      const geo = f.g.children[0].geometry, pos = geo.attributes.position, pts = [];
      const stride = Math.max(1, Math.floor(pos.count / 32));
      for (let k = 0; k < pos.count; k += stride) pts.push(new THREE.Vector3().fromBufferAttribute(pos, k).sub(f.rest));
      inner.attach(f.g);
      bodies.push({ g: f.g, pts, v: new THREE.Vector3(Math.sign(f.rest.x) * 0.5, 0.5, 0.2), w: new THREE.Vector3(0, 0, Math.sign(f.rest.x) * -3), landed: true });
    }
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
