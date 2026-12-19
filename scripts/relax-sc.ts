// Generates the single crochet stitch and turning chain shapes in
// src/scStitch.ts (it writes that file itself).
//
//   npx vite-node scripts/relax-sc.ts
//
// Same idea as relax-chain.ts: hand-place the yarn's path with the right
// topology, then thicken the yarn while touching strands push apart.
//
// One stitch is relaxed in a unit frame: s along the row in the working
// direction, v up, w toward the row's front, 1 = one stitch width. The
// hole it is worked into (under the head of the stitch below) is at v = 0,
// and the next row's hole is at v = 1. A flat piece turns at every row,
// so the rows above and below are this row rotated half a turn about the
// vertical: (s, v, w) -> (0.95 - s, v +/- 1, -w).
//
// What one stitch's yarn does, in order (references: Wikimedia Commons
// "Single Crochet Stitch (Highlighted Loops).png"):
//   - the last stitch's head ends by coming down behind,
//   - into the hole from behind and out the front (insert, yarn over,
//     pull up a loop: L_up, both legs of which sit in front),
//   - up in front, around the new head's legs, back down in front,
//   - through the hole again, front to back,
//   - up behind (yarn over), then up through both L_up's end and the last
//     stitch's head (pull through both loops): L_new,
//   - L_new lies along the top of the row like a chain link on its side,
//     its end pointing in the working direction, and its second leg comes
//     back down behind into the next stitch.
import { writeFileSync } from "node:fs"
import * as THREE from "three"

// [s, v, w]
const SEED: [number, number, number][] = [
  // last head's second leg, coming down behind to the hole
  [-0.12, 0.62, -0.5],
  [-0.06, 0.35, -0.68],
  [0.02, 0.08, -0.5],
  // through the hole, back to front: L_up's first leg
  [0.05, 0, 0],
  [0.05, 0.08, 0.5],
  [0.03, 0.35, 0.68],
  // L_up's end, a ring around L_new's legs
  [-0.1, 0.72, 0.4],
  [-0.2, 0.82, 0],
  [0.12, 0.86, -0.36],
  [0.48, 0.82, -0.18],
  [0.55, 0.76, 0.15],
  [0.42, 0.66, 0.42],
  // L_up's second leg, down in front and back through the hole
  [0.36, 0.35, 0.68],
  [0.35, 0.08, 0.5],
  [0.35, 0, 0],
  // up behind, then L_new's first leg up through L_up and the last head
  [0.33, 0.08, -0.5],
  [0.3, 0.35, -0.68],
  [0.3, 0.62, -0.3],
  [0.27, 0.82, 0.06],
  [0.25, 1.12, 0.04],
  [0.35, 1.36, 0.14],
  // L_new's end: the head, front loop then back loop
  [0.65, 1.38, 0.36],
  [1.05, 1.28, 0.4],
  [1.38, 1.18, 0.2],
  [1.5, 1.14, 0],
  [1.38, 1.18, -0.2],
  [1.05, 1.28, -0.4],
  [0.65, 1.38, -0.36],
  // L_new's second leg, back down through L_up and the last head
  [0.25, 1.36, -0.14],
  [0.06, 1.12, -0.12],
  [0.04, 0.82, -0.08],
  [0.06, 0.6, -0.3],
  [0.35, 0.6, -0.6],
]

import { CHAIN_STITCH } from "../src/yarnPath"

const SAMPLES = 120
const TARGET_RADIUS = 0.15
const TENSION = 0.03
const SHAPE_PULL = 0.03
const ITERATIONS = 3000
const ROW_SHIFT = 0.95
// Row 1 is worked under the top strand of each chain loop. In row 1's
// frame, chain loop k (x along the chain, y across its face) sits at
// s = CHAIN_SHIFT - (x + k), v = y - CHAIN_DROP, w = z.
const CHAIN_SHIFT = 0.9
const CHAIN_DROP = 0.2

type Pts = Float64Array
type V3 = [number, number, number]
const at = (P: Pts, k: number): V3 => [P[3 * k], P[3 * k + 1], P[3 * k + 2]]

// The seed curve, run over five stitches so the middle one blends into
// its neighbors, and the arc length along it at any curve parameter.
const seedRun: THREE.Vector3[] = []
for (let i = 0; i < 5; i++) for (const [s, v, w] of SEED) seedRun.push(new THREE.Vector3(s + i, v, w))
const seedCurve = new THREE.CatmullRomCurve3(seedRun)
const seedLengths = seedCurve.getLengths(seedRun.length * 200)
const arcAt = (t: number) => seedLengths[Math.round(t * (seedLengths.length - 1))]
const controlT = (c: number) => (2 * SEED.length + c) / (seedRun.length - 1)
const arc0 = arcAt(controlT(0))
const arc1 = arcAt(controlT(SEED.length))

// The middle stitch, sampled at even spacing along the yarn: uneven
// samples leave long gaps that a smooth curve drawn through them can
// sag across, closer to other strands than the samples themselves are.
function sampleSeed(): Pts {
  const total = seedLengths[seedLengths.length - 1]
  const P = new Float64Array(SAMPLES * 3)
  for (let k = 0; k < SAMPLES; k++) {
    const p = seedCurve.getPointAt((arc0 + ((arc1 - arc0) * k) / SAMPLES) / total)
    P[3 * k] = p.x - 2
    P[3 * k + 1] = p.y
    P[3 * k + 2] = p.z
  }
  return P
}

// Which sample a (possibly fractional) seed control point lands on.
const sampleOf = (c: number) => Math.round(((arcAt(controlT(c)) - arc0) / (arc1 - arc0)) * SAMPLES)

// Sample k of the endless row this stitch repeats along.
function along(P: Pts, k: number, out: number[]) {
  const i = ((k % SAMPLES) + SAMPLES) % SAMPLES
  out[0] = P[3 * i] + Math.floor(k / SAMPLES)
  out[1] = P[3 * i + 1]
  out[2] = P[3 * i + 2]
}

// The neighboring rows, a few stitches either side, as plain points.
const NEAR = 2
function rowOf(P: Pts, dv: number): number[] {
  const out: number[] = []
  const q = [0, 0, 0]
  for (let k = -NEAR * SAMPLES; k < (NEAR + 1) * SAMPLES; k++) {
    along(P, k, q)
    out.push(ROW_SHIFT - q[0], q[1] + dv, -q[2])
  }
  return out
}

function chainBelow(): number[] {
  const out: number[] = []
  for (let n = -NEAR - 1; n <= NEAR + 1; n++) {
    for (const [x, y, z] of CHAIN_STITCH) out.push(CHAIN_SHIFT - (x + n), y - CHAIN_DROP, z)
  }
  return out
}

function segmentLength(P: Pts) {
  const a = [0, 0, 0]
  const b = [0, 0, 0]
  let len = 0
  for (let k = 0; k < SAMPLES; k++) {
    along(P, k, a)
    along(P, k + 1, b)
    len += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  }
  return len / SAMPLES
}

// The closest any two non-neighboring bits of yarn come, center to
// center: the stitch against its own row (skipping the stretch of strand
// right next to each point) and against everything else nearby.
function clearance(P: Pts, others: number[], skipLen: number) {
  const skip = Math.ceil(skipLen / segmentLength(P))
  const q = [0, 0, 0]
  let best = { d: Infinity, k: 0, with: "" }
  for (let k = 0; k < SAMPLES; k++) {
    for (let g = -NEAR * SAMPLES; g < (NEAR + 1) * SAMPLES; g++) {
      if (Math.abs(g - k) <= skip) continue
      along(P, g, q)
      const d = Math.hypot(P[3 * k] - q[0], P[3 * k + 1] - q[1], P[3 * k + 2] - q[2])
      if (d < best.d) best = { d, k, with: `row sample ${g}` }
    }
    for (let j = 0; j < others.length; j += 3) {
      const d = Math.hypot(P[3 * k] - others[j], P[3 * k + 1] - others[j + 1], P[3 * k + 2] - others[j + 2])
      if (d < best.d) best = { d, k, with: `other ${j / 3}` }
    }
  }
  return best
}

// Thickening the yarn stretches it, unevenly, so samples drift apart
// where it's pushed hardest. This slides them back to even spacing along
// the strand, between anchor samples that stay put so each landmark
// sample keeps meaning the same place in the stitch.
let ANCHORS: number[] = [0]
function evenOutStitch(P: Pts) {
  const anchors = [...new Set([...ANCHORS, 0])].sort((a, b) => a - b)
  anchors.push(SAMPLES)
  const pt = (k: number): V3 => {
    const p = at(P, k % SAMPLES)
    return [p[0] + Math.floor(k / SAMPLES), p[1], p[2]]
  }
  for (let a = 0; a < anchors.length - 1; a++) {
    const from = anchors[a]
    const to = anchors[a + 1]
    if (to - from < 2) continue
    const pts: V3[] = []
    for (let k = from; k <= to; k++) pts.push(pt(k))
    const L = [0]
    for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]))
    const total = L[L.length - 1]
    let j = 1
    for (let i = 1; i < pts.length - 1; i++) {
      const target = (total * i) / (pts.length - 1)
      while (L[j] < target) j++
      const t = (target - L[j - 1]) / (L[j] - L[j - 1] || 1)
      const k = from + i
      for (let c = 0; c < 3; c++) P[3 * k + c] = pts[j - 1][c] + (pts[j][c] - pts[j - 1][c]) * t
    }
  }
}

// Thicken the yarn from `fromRadius` to TARGET_RADIUS while touching bits
// push apart. `surroundings` gives everything outside this row for the
// current shape of the stitch, so rows that are copies of it move with it.
function relax(P: Pts, shape: Pts, fromRadius: number, surroundings: (P: Pts) => number[]) {
  const q = [0, 0, 0]
  const prev = [0, 0, 0]
  const next = [0, 0, 0]
  const push = new Float64Array(SAMPLES * 3)
  for (let it = 0; it < ITERATIONS; it++) {
    if (it % 10 === 0) evenOutStitch(P)
    const radius = fromRadius + (TARGET_RADIUS - fromRadius) * Math.min(1, it / (ITERATIONS * 0.6))
    const reach = 4 * radius * radius

    const moved = P.slice()
    for (let k = 0; k < SAMPLES; k++) {
      along(P, k - 1, prev)
      along(P, k + 1, next)
      for (let c = 0; c < 3; c++) {
        let x = P[3 * k + c]
        x += ((prev[c] + next[c]) / 2 - x) * TENSION
        x += (shape[3 * k + c] - x) * SHAPE_PULL
        moved[3 * k + c] = x
      }
    }
    P.set(moved)

    const others = surroundings(P)
    const skip = Math.ceil((2.2 * radius) / segmentLength(P))
    push.fill(0)
    const add = (k: number, ox: number, oy: number, oz: number) => {
      const dx = P[3 * k] - ox
      const dy = P[3 * k + 1] - oy
      const dz = P[3 * k + 2] - oz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= reach) return
      const d = Math.sqrt(d2) || 1e-6
      const f = (2 * radius - d) / 2 / d
      push[3 * k] += dx * f
      push[3 * k + 1] += dy * f
      push[3 * k + 2] += dz * f
    }
    for (let k = 0; k < SAMPLES; k++) {
      for (let g = -NEAR * SAMPLES; g < (NEAR + 1) * SAMPLES; g++) {
        if (Math.abs(g - k) <= skip) continue
        along(P, g, q)
        add(k, q[0], q[1], q[2])
      }
      for (let j = 0; j < others.length; j += 3) add(k, others[j], others[j + 1], others[j + 2])
    }
    for (let i = 0; i < P.length; i++) P[i] += push[i]
  }
}

const startRadius = (c: number) => Math.min(0.095, (c / 2) * 0.9)

// The seed's control points: P2 is just behind the hole, P19 is the
// head's first leg passing up through the last head, P29 its second leg
// coming back down through it, P30 below that.
const ENTRY = sampleOf(2)
const HEAD_FROM = sampleOf(19)
const HEAD_TO = sampleOf(29)
const LEGS_TO = sampleOf(30)
const LEG_A_TOP = sampleOf(19.7)
const LEG_B_TOP = sampleOf(28.5)
const RISE_FROM = sampleOf(16.2)
ANCHORS = [ENTRY, RISE_FROM, HEAD_FROM, LEG_A_TOP, LEG_B_TOP, HEAD_TO, LEGS_TO]
console.error("landmarks", { ENTRY, RISE_FROM, HEAD_FROM, LEG_A_TOP, LEG_B_TOP, HEAD_TO, LEGS_TO })

// Single crochet worked into single crochet: rows above and below are
// copies of this one, turned.
const seed = sampleSeed()
const onSc = seed.slice()
const rowsAround = (P: Pts) => [...rowOf(P, 1), ...rowOf(P, -1)]
const seedClear = clearance(onSc, rowsAround(onSc), Math.PI * 0.05)
console.error("sc on sc, seed clearance", seedClear)
relax(onSc, seed, startRadius(seedClear.d), rowsAround)
console.error("sc on sc, relaxed", clearance(onSc, rowsAround(onSc), Math.PI * TARGET_RADIUS))

// Row 1, worked into the chain, with a settled sc row above it.
const onChain = onSc.slice()
const fixed = [...rowOf(onSc, 1), ...chainBelow()]
const chainClear = clearance(onChain, fixed, Math.PI * TARGET_RADIUS)
console.error("sc on chain, start clearance", chainClear)
relax(onChain, onSc.slice(), startRadius(chainClear.d), () => fixed)
console.error("sc on chain, relaxed", clearance(onChain, fixed, Math.PI * TARGET_RADIUS))

// ---------------------------------------------------------------------
// Turning chains. Rows aren't endless: at the end of each one the work
// turns and a chain loop is pulled up through the last stitch's head,
// standing as tall as the new row, and the new row's first head is
// pulled through that loop in turn. Row 1 starts the same way from the
// chain, whose last loop (the one on the hook) stands up the same way.
// These are hand-shaped, then settled against everything around them
// like the stitches are, with the stitches held fixed.

// Landmarks along one stitch's samples (see src/yarnPath.ts).

const TIP_S = 1.5
const TURN_SNUG = 0.6
// Between rows the turning chain's legs have to clear the next row's
// first stitch, whose pulled-up loop sits beside it on the hook, so its
// end is drawn in less.
const SC_TURN_SNUG = 0.8
const TURN_ITERATIONS = 2500


// Samples [from, to] of `stitch` (a stitch index along its row), mapped
// by `place` from that row's frame into the frame being relaxed in.
function stitchRun(P: Pts, stitch: number, from: number, to: number, place: (p: V3) => V3): V3[] {
  const out: V3[] = []
  for (let k = from; k <= to; k++) {
    const [s, v, w] = at(P, k)
    out.push(place([s + stitch, v, w]))
  }
  return out
}
const same = (dv: number) => (p: V3): V3 => [p[0], p[1] + dv, p[2]]
// The next row (or the one before), turned: in the frame of a row whose
// last stitch is stitch -1, the row above starts at stitch 0 right where
// this one ends.
const turned = (dv: number) => (p: V3): V3 => [-(1 - ROW_SHIFT) - p[0], p[1] + dv, -p[2]]
// Row 1's frame with its first stitch as stitch 0, worked into chain
// loop 0; the chain's later loops (toward the hook) are loops 1, 2...
const chainLoop = (loop: number) => (p: V3): V3 => [CHAIN_SHIFT - (p[0] + loop), p[1] - CHAIN_DROP, p[2]]
const turnHead = (P: Pts, place: (p: V3) => V3, snug = TURN_SNUG) =>
  stitchRun(P, 0, HEAD_FROM, HEAD_TO, (p) => p).map(([s, v, w]) => place([TIP_S - (TIP_S - s) * snug - 1, v, w]))

const flat = (pts: V3[]) => pts.flat()

// A smooth open curve through `controls`, picking up the directions of
// the strand it joins at either end, resampled at even spacing, without
// those end points themselves.
function sampleOpen(before: V3[], controls: V3[], after: V3[], spacing: number): Pts {
  const v = (p: V3) => new THREE.Vector3(...p)
  const all = [before[before.length - 2], before[before.length - 1], ...controls, after[0], after[1]].map(v)
  const curve = new THREE.CatmullRomCurve3(all)
  const lengths = curve.getLengths(all.length * 40)
  const total = lengths[lengths.length - 1]
  const t = (i: number) => lengths[Math.round(((i / (all.length - 1)) * (lengths.length - 1)))] / total
  const u0 = t(1)
  const u1 = t(all.length - 2)
  const count = Math.max(2, Math.round(((u1 - u0) * total) / spacing))
  const out = new Float64Array((count - 1) * 3)
  for (let i = 1; i < count; i++) {
    const p = curve.getPointAt(u0 + ((u1 - u0) * i) / count)
    out.set([p.x, p.y, p.z], 3 * (i - 1))
  }
  return out
}

function evenOut(P: Pts, start: V3, end: V3) {
  const m = P.length / 3
  const pts: V3[] = [start]
  for (let i = 0; i < m; i++) pts.push(at(P, i))
  pts.push(end)
  const L = [0]
  for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]))
  const total = L[L.length - 1]
  let j = 1
  for (let i = 0; i < m; i++) {
    const target = (total * (i + 1)) / (m + 1)
    while (L[j] < target) j++
    const t = (target - L[j - 1]) / (L[j] - L[j - 1] || 1)
    for (let c = 0; c < 3; c++) P[3 * i + c] = pts[j - 1][c] + (pts[j][c] - pts[j - 1][c]) * t
  }
}

// Settle a stretch of strand between two fixed ones, against everything
// else nearby (some of which may be copies of this same stretch).
function relaxOpen(P: Pts, before: V3[], after: V3[], others: (P: Pts) => number[], fromRadius: number) {
  const m = P.length / 3
  const strand = () => {
    const pts: V3[] = [...before]
    for (let i = 0; i < m; i++) pts.push(at(P, i))
    pts.push(...after)
    return pts
  }
  const shape = P.slice()
  const push = new Float64Array(P.length)
  for (let it = 0; it < TURN_ITERATIONS; it++) {
    // Pushes can bunch some points up and stretch others apart; sliding
    // them back to even spacing along the strand keeps it evenly sampled
    // without moving it sideways.
    if (it % 10 === 0) evenOut(P, before[before.length - 1], after[0])
    const radius = fromRadius + (TARGET_RADIUS - fromRadius) * Math.min(1, it / (TURN_ITERATIONS * 0.6))
    let pts = strand()
    for (let i = 0; i < m; i++) {
      const j = before.length + i
      for (let c = 0; c < 3; c++) {
        let x = P[3 * i + c]
        x += ((pts[j - 1][c] + pts[j + 1][c]) / 2 - x) * TENSION * 3
        x += (shape[3 * i + c] - x) * SHAPE_PULL * 0.3
        P[3 * i + c] = x
      }
    }
    pts = strand()
    const L = [0]
    for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]))
    const near = 2.2 * radius
    const o = others(P)
    push.fill(0)
    const add = (i: number, q: number[] | V3, qi = 0) => {
      const dx = P[3 * i] - q[qi]
      const dy = P[3 * i + 1] - q[qi + 1]
      const dz = P[3 * i + 2] - q[qi + 2]
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= 4 * radius * radius) return
      const d = Math.sqrt(d2) || 1e-6
      const f = (2 * radius - d) / 2 / d
      push[3 * i] += dx * f
      push[3 * i + 1] += dy * f
      push[3 * i + 2] += dz * f
    }
    for (let i = 0; i < m; i++) {
      const li = L[before.length + i]
      for (let j = 0; j < pts.length; j++) if (Math.abs(L[j] - li) > near) add(i, pts[j])
      for (let j = 0; j < o.length; j += 3) add(i, o, j)
    }
    for (let k = 0; k < P.length; k++) P[k] += push[k]
  }
}

function openClearance(P: Pts, before: V3[], after: V3[], others: number[], window: number) {
  const pts: V3[] = [...before]
  const m = P.length / 3
  for (let i = 0; i < m; i++) pts.push(at(P, i))
  pts.push(...after)
  const L = [0]
  for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]))
  let best = { d: Infinity, i: -1, with: "" }
  for (let i = 0; i < m; i++) {
    const li = L[before.length + i]
    const p = at(P, i)
    for (let j = 0; j < pts.length; j++) {
      if (Math.abs(L[j] - li) <= window) continue
      const d = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1], p[2] - pts[j][2])
      if (d < best.d) best = { d, i, with: `strand ${j - before.length}` }
    }
    for (let j = 0; j < others.length; j += 3) {
      const d = Math.hypot(p[0] - others[j], p[1] - others[j + 1], p[2] - others[j + 2])
      if (d < best.d) best = { d, i, with: `other ${j / 3}` }
    }
  }
  return best
}

// Two legs of a loop twisting half a turn around each other on the way
// up, from (bottomA, bottomB) to (topA, topB), as `steps` points each
// (excluding both ends). Turning the work at the end of a row is what
// gives a turning chain this twist.
function twistedLegs(bottomA: V3, bottomB: V3, topA: V3, topB: V3, steps: number): { a: V3[]; b: V3[] } {
  const mid = (p: V3, q: V3) => [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2]
  const m0 = mid(bottomA, bottomB)
  const m1 = mid(topA, topB)
  const ang = (p: V3, m: number[]) => Math.atan2(p[2] - m[1], p[0] - m[0])
  const r0 = Math.hypot(bottomA[0] - m0[0], bottomA[2] - m0[1])
  const r1 = Math.hypot(topA[0] - m1[0], topA[2] - m1[1])
  const a0 = ang(bottomA, m0)
  let a1 = ang(topA, m1)
  while (a1 > a0) a1 -= 2 * Math.PI
  const a: V3[] = []
  const b: V3[] = []
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1)
    const mx = m0[0] + (m1[0] - m0[0]) * t
    const mz = m0[1] + (m1[1] - m0[1]) * t
    const r = r0 + (r1 - r0) * t
    const th = a0 + (a1 - a0) * t
    const v = bottomA[1] + (topA[1] - bottomA[1]) * t
    const vb = bottomB[1] + (topB[1] - bottomB[1]) * t
    a.push([mx + r * Math.cos(th), v, mz + r * Math.sin(th)])
    b.push([mx - r * Math.cos(th), vb, mz - r * Math.sin(th)])
  }
  return { a, b: b.reverse() }
}

const SPACING = segmentLength(onSc)

// Chain 1 and turn, between two single crochet rows: in the frame of the
// row just finished, whose last stitch is stitch -1.
const scBefore = [
  ...[-4, -3, -2].flatMap((j) => stitchRun(onSc, j, 0, SAMPLES - 1, same(0))),
  ...stitchRun(onSc, -1, 0, LEGS_TO, same(0)),
]
const scAfter = [
  ...stitchRun(onSc, 0, ENTRY, SAMPLES - 1, turned(1)),
  ...[1, 2, 3].flatMap((j) => stitchRun(onSc, j, 0, SAMPLES - 1, turned(1))),
]
const scFixed = flat([
  // the row below, which starts at this end
  ...stitchRun(onSc, 0, ENTRY, SAMPLES - 1, turned(-1)),
  ...[1, 2, 3].flatMap((j) => stitchRun(onSc, j, 0, SAMPLES - 1, turned(-1))),
  // the row above the next, which ends at this end
  ...[-4, -3, -2].flatMap((j) => stitchRun(onSc, j, 0, SAMPLES - 1, same(2))),
  ...stitchRun(onSc, -1, 0, LEGS_TO, same(2)),
])
const legBottomA = at(onSc, LEG_A_TOP)
const legBottomB = at(onSc, LEG_B_TOP)
const scHead = turnHead(onSc, turned(1), SC_TURN_SNUG)
// Up through the last head's end, then out past the end of the next
// row's first stitch (its pulled-up loop sits beside this one on the
// hook, so these legs mustn't pass through it), then twisting half a
// turn up to this loop's end.
const OUT_S = 0.52
const OUT_V = 1.58
const shiftOut = (p: V3): V3 => [p[0] - (legBottomA[0] + legBottomB[0]) / 2 + OUT_S, OUT_V, p[2]]
const outA = shiftOut(legBottomA)
const outB = shiftOut(legBottomB)
const scStep = twistedLegs(legBottomA, legBottomB, outA, outB, 3)
const scTwist = twistedLegs(outA, outB, scHead[0], scHead[scHead.length - 1], 5)
const scControls: V3[] = [
  // down behind from the last head, as if heading for another stitch
  ...stitchRun(onSc, -1, LEGS_TO + 2, SAMPLES - 1, same(0)).filter((_, i) => i % 2 === 0),
  ...stitchRun(onSc, 0, 0, 1, same(0)),
  // then up behind and through the last head instead, like a stitch's
  // head would
  ...stitchRun(onSc, 0, RISE_FROM, LEG_A_TOP, same(0)).filter((_, i) => i % 2 === 0),
  ...scStep.a,
  outA,
  ...scTwist.a,
  ...scHead.filter((_, i) => i % 2 === 0),
  ...scTwist.b,
  outB,
  ...scStep.b,
  ...stitchRun(onSc, 0, LEG_B_TOP, LEGS_TO, same(0)).filter((_, i) => i % 2 === 1),
  // out under the last head's front loop, to go in under both its loops
  [0.05, 0.85, 0.35],
]
const scTurn = sampleOpen(scBefore, scControls, scAfter, SPACING)
const scCopies = (P: Pts) => {
  const out: number[] = []
  for (let i = 0; i < P.length; i += 3) out.push(P[i], P[i + 1] + 2, P[i + 2], P[i], P[i + 1] - 2, P[i + 2])
  return out
}
const scOthers = (P: Pts) => [...scFixed, ...scCopies(P)]
const scTurnSeed = openClearance(scTurn, scBefore, scAfter, scOthers(scTurn), Math.PI * 0.05)
console.error("sc turn, seed clearance", scTurnSeed, "points", scTurn.length / 3)
relaxOpen(scTurn, scBefore, scAfter, scOthers, startRadius(scTurnSeed.d))
console.error("sc turn, relaxed", openClearance(scTurn, scBefore, scAfter, scOthers(scTurn), Math.PI * TARGET_RADIUS))

// Row 1's turning chain, from the chain: in row 1's frame, with its first
// stitch (stitch 0) worked into chain loop 0 and the loop on the hook as
// chain loop 1.
const chainBefore = [-2, -1, 0].flatMap((loop) => CHAIN_STITCH.map((p) => chainLoop(loop)(p)))
const chainAfter = [
  ...stitchRun(onChain, 0, ENTRY, SAMPLES - 1, same(0)),
  ...[1, 2, 3].flatMap((j) => stitchRun(onChain, j, 0, SAMPLES - 1, same(0))),
]
const rowTwoEnd = (p: V3) => turned(1)(p)
const chainFixed = flat([
  // row 2, which ends above this end of row 1, then turns
  ...[-4, -3, -2].flatMap((j) => stitchRun(onSc, j, 0, SAMPLES - 1, rowTwoEnd)),
  ...stitchRun(onSc, -1, 0, LEGS_TO, rowTwoEnd),
  ...Array.from({ length: scTurn.length / 3 }, (_, i) => rowTwoEnd(at(scTurn, i))),
])
const hookLoop = chainLoop(1)
const chainHead = turnHead(onChain, same(0))
const chainControls: V3[] = [
  // the loop on the hook's first leg, up through the chain's last loop
  ...[0, 2, 4, 6, 8].map((k) => hookLoop(CHAIN_STITCH[k])),
  // standing up beside row 1's first stitch
  [-0.44, 0.25, 0.26],
  [-0.38, 0.6, 0.2],
  [-0.31, 0.88, 0.14],
  ...chainHead.filter((_, i) => i % 2 === 0),
  // second leg down behind the first, around it, and back down in front
  // of the chain, to go back through the chain's last loop
  [-0.38, 0.8, -0.22],
  [-0.6, 0.6, -0.12],
  [-0.75, 0.4, 0.15],
  [-0.72, 0.15, 0.42],
  [-0.66, -0.15, 0.42],
  [-0.58, -0.38, 0.35],
  ...[40, 42, 44, 46, 48].map((k) => hookLoop(CHAIN_STITCH[k])),
]
const chainTurn = sampleOpen(chainBefore, chainControls, chainAfter, SPACING)
const chainOthers = () => chainFixed
const chainTurnSeed = openClearance(chainTurn, chainBefore, chainAfter, chainFixed, Math.PI * 0.05)
console.error("chain turn, seed clearance", chainTurnSeed, "points", chainTurn.length / 3)
relaxOpen(chainTurn, chainBefore, chainAfter, chainOthers, startRadius(chainTurnSeed.d))
console.error("chain turn, relaxed", openClearance(chainTurn, chainBefore, chainAfter, chainFixed, Math.PI * TARGET_RADIUS))

const f = (n: number) => (Math.abs(n) < 0.0005 ? "0" : n.toFixed(3))
const list = (name: string, P: Pts) => {
  const lines: string[] = []
  for (let k = 0; k < P.length / 3; k++) lines.push(`  [${f(P[3 * k])}, ${f(P[3 * k + 1])}, ${f(P[3 * k + 2])}],`)
  return `export const ${name}: [number, number, number][] = [\n${lines.join("\n")}\n]\n`
}

writeFileSync(
  new URL("../src/scStitch.ts", import.meta.url),
  `// Single crochet yarn paths, generated by scripts/relax-sc.ts. Regenerate
// rather than hand-editing: the points are tuned so no strand passes
// through another.
//
// One stitch in a unit frame where 1 = one stitch width: s along the row
// in the working direction, v up (the hole the stitch is worked into is
// at v = 0, the next row's hole at v = 1), w toward the row's front.
// SC_STITCH is single crochet worked into single crochet; SC_ON_CHAIN_STITCH
// is the first row, worked under the top strand of each chain loop.

// Landmarks along a stitch's samples: where its path first reaches
// behind the hole (everything before that is the last stitch's head
// coming down to it), and where its head's second leg has come back down
// through the loops under the head.
export const SC_ENTRY = ${ENTRY}
export const SC_LEGS_TO = ${LEGS_TO}

${list("SC_STITCH", onSc)}
${list("SC_ON_CHAIN_STITCH", onChain)}
// Chain 1 and turn, from the last stitch of a row (after its sample
// SC_LEGS_TO) to the first stitch of the next (at its sample SC_ENTRY),
// in the frame of the row just finished with its last stitch as stitch
// -1, so this starts at s = 0.
${list("SC_TURN", scTurn)}
// Row 1's turning chain: the chain's loop on the hook standing up, from
// the end of the chain's last worked loop to row 1's first stitch (at
// its sample SC_ENTRY), in row 1's frame with its first stitch as
// stitch 0.
${list("SC_CHAIN_TURN", chainTurn)}`
)
console.error("wrote src/scStitch.ts")
