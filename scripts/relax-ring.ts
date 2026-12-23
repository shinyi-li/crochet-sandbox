// Settles round 1 of a piece worked in the round: stitches worked into a
// cinched magic ring, and how the round starts (the tail, the ring itself,
// and the chain that doesn't count as a stitch), then writes
// src/ringShapes.ts.
//
//   npx vite-node scripts/relax-ring.ts            (every stitch, every count)
//   TYPES=sc COUNTS=6,8 npx vite-node scripts/relax-ring.ts
//   DIAG=1 NOWRITE=1 ...   (say what's tightest and where, write nothing)
//
// The same physical relaxation as scripts/relax-stitches.ts: the yarn
// starts out thin in the right topology, then thickens to its real width
// while strands that touch push apart, held together by tension along the
// yarn and a weak pull back toward where it started. The difference is
// what a stitch repeats along: not a straight row but a ring, so its
// neighbors are copies of it turned about the ring's center instead of
// slid along. Each stitch starts as row 1 of a flat piece (worked under
// the chain's top strand) bent round the ring, which passes through the
// same opening in it.
//
// Results are stored in the stitch's own frame (src/roundProfile.ts maps
// them into the round), so a count that wasn't settled can borrow the
// nearest one that was.

import { existsSync, writeFileSync } from "node:fs"
import * as THREE from "three"
import { CHAIN_TURNS, STITCH_SHAPES } from "../src/stitchShapes"
import type { WorkedStitch } from "../src/stitchShapes"
import { OPEN_CROSS_S, openRingStrand, openRound, openTail, RING_V, RING_W, ringLocal, ringPoint, roundOne, startTail, TAIL_FIXED, TAIL_JOIN_S } from "../src/roundProfile"
import type { RoundOne, V3 } from "../src/roundProfile"

type Kind = WorkedStitch
type Entry = { stitch: V3[]; start: V3[] }
type Pts = Float64Array

const KINDS: Kind[] = ["sc", "hdc", "dc", "tr"]
export const RING_COUNTS = [4, 5, 6, 7, 8, 10, 12, 14, 16, 20]
const TARGET_RADIUS = 0.15
const TENSION = 0.03
const SHAPE_PULL = 0.03
const ITERATIONS = 2500
const OPEN_ITERATIONS = 2500
const NEAR = 2
// the least clearance (between strands' centers; touching yarn is 0.30) a
// settled stitch and start must have to be kept
const KEEP_STITCH = 0.25
const KEEP_START = 0.2
let startClearance = 0

const at = (P: Pts, k: number): V3 => [P[3 * k], P[3 * k + 1], P[3 * k + 2]]
const dist = (a: V3 | number[], b: V3 | number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const startRadius = (c: number) => Math.min(0.095, (c / 2) * 0.9)

// Turn a point of the round about its center (the y axis) by `turns`
// stitches' worth of angle.
function turned(r1: RoundOne, p: number[] | V3, turns: number, out: number[] = [0, 0, 0], i = 0) {
  const a = (2 * Math.PI * turns) / r1.around
  const c = Math.cos(a)
  const s = Math.sin(a)
  const x = p[i]
  const z = p[i + 2]
  out[0] = x * c + z * s
  out[1] = p[i + 1]
  out[2] = z * c - x * s
  return out
}

// The cinched ring strand, as points round the circle.
function ringStrand(r1: RoundOne, spacing = 0.06): number[] {
  const out: number[] = []
  const steps = Math.ceil((2 * Math.PI * r1.ring) / spacing)
  for (let i = 0; i < steps; i++) {
    const p = ringPoint(r1, [(r1.around * i) / steps, RING_V, RING_W])
    out.push(...p)
  }
  return out
}

// One round-1 stitch, repeating round the ring.
class RingUnit {
  r1: RoundOne
  S: number
  P: Pts
  seed: Pts
  anchors: number[]
  local: V3[]

  constructor(r1: RoundOne) {
    this.r1 = r1
    const shape = STITCH_SHAPES[r1.kind]
    this.local = shape.onChain as V3[]
    this.S = this.local.length
    this.P = new Float64Array(this.local.flatMap((p) => ringPoint(r1, p)))
    this.seed = this.P.slice()
    this.anchors = [...new Set([0, shape.begin, shape.entry, shape.legsTo])].sort((a, b) => a - b)
  }

  along(k: number, out: number[], P = this.P) {
    const i = ((k % this.S) + this.S) % this.S
    turned(this.r1, P, Math.floor(k / this.S), out, 3 * i)
  }

  segmentLength() {
    const a = [0, 0, 0]
    const b = [0, 0, 0]
    let len = 0
    for (let k = 0; k < this.S; k++) {
      this.along(k, a)
      this.along(k + 1, b)
      len += dist(a, b)
    }
    return len / this.S
  }

  clearance(others: number[], skipLen: number) {
    const skip = Math.ceil(skipLen / this.segmentLength())
    const q = [0, 0, 0]
    let best = { d: Infinity, k: 0, with: "" }
    for (let k = 0; k < this.S; k++) {
      const p = at(this.P, k)
      for (let g = -NEAR * this.S; g < (NEAR + 1) * this.S; g++) {
        if (Math.abs(g - k) <= skip) continue
        this.along(g, q)
        const d = dist(p, q)
        if (d < best.d) best = { d, k, with: `round sample ${g}` }
      }
      for (let j = 0; j < others.length; j += 3) {
        const d = Math.hypot(p[0] - others[j], p[1] - others[j + 1], p[2] - others[j + 2])
        if (d < best.d) best = { d, k, with: `ring ${j / 3}` }
      }
    }
    return best
  }

  // Back to even spacing along the strand between landmark samples, which
  // stay put so each keeps meaning the same place in the stitch.
  evenOut() {
    const P = this.P
    const S = this.S
    const marks = [...this.anchors, S]
    const pt = (k: number): V3 => {
      const q = [0, 0, 0]
      this.along(k, q)
      return q as V3
    }
    for (let a = 0; a < marks.length - 1; a++) {
      const from = marks[a]
      const to = marks[a + 1]
      if (to - from < 2) continue
      const pts: V3[] = []
      for (let k = from; k <= to; k++) pts.push(pt(k))
      const L = [0]
      for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + dist(pts[j], pts[j - 1]))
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

  relax(fromRadius: number, others: number[]) {
    const S = this.S
    const P = this.P
    const shape = this.seed
    const q = [0, 0, 0]
    const prev = [0, 0, 0]
    const next = [0, 0, 0]
    const push = new Float64Array(S * 3)
    for (let it = 0; it < ITERATIONS; it++) {
      if (it % 10 === 0) this.evenOut()
      const radius = fromRadius + (TARGET_RADIUS - fromRadius) * Math.min(1, it / (ITERATIONS * 0.6))
      const reach = 4 * radius * radius
      const moved = P.slice()
      for (let k = 0; k < S; k++) {
        this.along(k - 1, prev)
        this.along(k + 1, next)
        for (let c = 0; c < 3; c++) {
          let x = P[3 * k + c]
          x += ((prev[c] + next[c]) / 2 - x) * TENSION
          x += (shape[3 * k + c] - x) * SHAPE_PULL
          moved[3 * k + c] = x
        }
      }
      P.set(moved)

      const skip = Math.ceil((2.2 * radius) / this.segmentLength())
      push.fill(0)
      const add = (k: number, ox: number, oy: number, oz: number, weight = 1) => {
        const dx = P[3 * k] - ox
        const dy = P[3 * k + 1] - oy
        const dz = P[3 * k + 2] - oz
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 >= reach) return
        const d = Math.sqrt(d2) || 1e-6
        const f = ((2 * radius - d) / 2 / d) * weight
        push[3 * k] += dx * f
        push[3 * k + 1] += dy * f
        push[3 * k + 2] += dz * f
      }
      for (let k = 0; k < S; k++) {
        for (let g = -NEAR * S; g < (NEAR + 1) * S; g++) {
          if (Math.abs(g - k) <= skip) continue
          this.along(g, q)
          add(k, q[0], q[1], q[2])
        }
        // The ring is held still, so a stitch pressed against it takes
        // the whole push.
        for (let j = 0; j < others.length; j += 3) add(k, others[j], others[j + 1], others[j + 2], 2)
      }
      for (let i = 0; i < P.length; i++) P[i] += push[i]
    }
  }

  // Stitch j of the round, samples [from, to], in the round.
  run(j: number, from = 0, to = this.S - 1): V3[] {
    const out: V3[] = []
    for (let k = from; k <= to; k++) out.push(turned(this.r1, this.P, j, [0, 0, 0], 3 * k) as V3)
    return out
  }

  toLocal(): V3[] {
    const out: V3[] = []
    for (let k = 0; k < this.S; k++) out.push(ringLocal(this.r1, at(this.P, k), this.local[k][0]))
    return out
  }
}

// ---------------------------------------------------------------------
// How the round starts: the tail comes up out of the middle on the wrong
// side to the ring, the ring runs once round (under every stitch,
// clockwise, against the way they're worked, which is how the yarn lies
// after it's wrapped and the working yarn crossed over the tail), and the
// working yarn carries on from the end of the ring behind the first
// stitch's base into the starting chain: its first loop is pulled up
// under the ring (that's "insert the hook into the ring and pull up a
// loop"), the rest are chained off it, and the first stitch's head is
// pulled through the last of them, exactly as row 1 of a flat piece
// starts from the chain.

const RING_LEAVE_S = 1.35

// The ring itself, once round clockwise from the tail, then on behind the
// first stitch's base to where the starting chain begins, in the
// stitch's frame.
function ringControls(r1: RoundOne, chainStart: V3): V3[] {
  const out: V3[] = []
  const steps = Math.ceil(r1.around * 6)
  const end = TAIL_JOIN_S - r1.around + (RING_LEAVE_S - TAIL_JOIN_S)
  for (let i = 0; i <= steps; i++) {
    const s = TAIL_JOIN_S + ((end - TAIL_JOIN_S) * i) / steps
    out.push([s, RING_V, RING_W])
  }
  // round the far side of the tail, then down behind the stitch's base and
  // back along under it, where the chain's back bump lies in a flat piece
  const s0 = end
  out.push([s0 - 0.12, RING_V - 0.06, RING_W - 0.22], [s0 - 0.25, 0.2, -0.36], [s0 - 0.45, 0.08, -0.5], [chainStart[0] + 0.25, chainStart[1] - 0.03, chainStart[2] - 0.08])
  return out.map(([s, v, w]): V3 => [s + r1.around, v, w])
}

function sampleOpen(controls: V3[], spacing: number): V3[] {
  const curve = new THREE.CatmullRomCurve3(controls.map((p) => new THREE.Vector3(...p)))
  curve.arcLengthDivisions = controls.length * 40
  const total = curve.getLength()
  const count = Math.max(2, Math.round(total / spacing))
  const out: V3[] = []
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count)
    out.push([p.x, p.y, p.z])
  }
  return out
}

// Settle the free stretch P (between `before` and `after`, both fixed)
// against `others`.
function relaxOpen(P: V3[], before: V3[], after: V3[], others: number[], fromRadius: number) {
  const m = P.length
  const shape = P.map((p) => [...p] as V3)
  const strand = () => [...before, ...P, ...after]
  for (let it = 0; it < OPEN_ITERATIONS; it++) {
    const radius = fromRadius + (TARGET_RADIUS - fromRadius) * Math.min(1, it / (OPEN_ITERATIONS * 0.6))
    if (it % 10 === 0) evenOutOpen(P, before[before.length - 1], after[0])
    let pts = strand()
    for (let i = 0; i < m; i++) {
      const j = before.length + i
      for (let c = 0; c < 3; c++) {
        let x = P[i][c]
        x += ((pts[j - 1][c] + pts[j + 1][c]) / 2 - x) * TENSION * 3
        x += (shape[i][c] - x) * SHAPE_PULL
        P[i][c] = x
      }
    }
    pts = strand()
    const L = [0]
    for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + dist(pts[j], pts[j - 1]))
    const near = 2.2 * radius
    const push = P.map(() => [0, 0, 0])
    const add = (i: number, q: number[] | V3, qi = 0) => {
      const dx = P[i][0] - q[qi]
      const dy = P[i][1] - q[qi + 1]
      const dz = P[i][2] - q[qi + 2]
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= 4 * radius * radius) return
      const d = Math.sqrt(d2) || 1e-6
      const f = (2 * radius - d) / 2 / d
      push[i][0] += dx * f
      push[i][1] += dy * f
      push[i][2] += dz * f
    }
    for (let i = 0; i < m; i++) {
      const li = L[before.length + i]
      for (let j = 0; j < pts.length; j++) if (Math.abs(L[j] - li) > near) add(i, pts[j])
      for (let j = 0; j < others.length; j += 3) add(i, others, j)
    }
    for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) P[i][c] += push[i][c]
  }
}

function evenOutOpen(P: V3[], start: V3, end: V3) {
  const pts = [start, ...P.map((p) => [...p] as V3), end]
  const L = [0]
  for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + dist(pts[j], pts[j - 1]))
  const total = L[L.length - 1]
  let j = 1
  for (let i = 0; i < P.length; i++) {
    const target = (total * (i + 1)) / (P.length + 1)
    while (L[j] < target) j++
    const t = (target - L[j - 1]) / (L[j] - L[j - 1] || 1)
    for (let c = 0; c < 3; c++) P[i][c] = pts[j - 1][c] + (pts[j][c] - pts[j - 1][c]) * t
  }
}

function openClearance(P: V3[], before: V3[], after: V3[], others: number[], window: number) {
  const pts = [...before, ...P, ...after]
  const L = [0]
  for (let j = 1; j < pts.length; j++) L.push(L[j - 1] + dist(pts[j], pts[j - 1]))
  let best = { d: Infinity, i: -1, with: "" }
  for (let i = 0; i < P.length; i++) {
    const li = L[before.length + i]
    for (let j = 0; j < pts.length; j++) {
      if (Math.abs(L[j] - li) <= window) continue
      const d = dist(P[i], pts[j])
      if (d < best.d) best = { d, i, with: `strand ${j - before.length}` }
    }
    for (let j = 0; j < others.length; j += 3) {
      const d = Math.hypot(P[i][0] - others[j], P[i][1] - others[j + 1], P[i][2] - others[j + 2])
      if (d < best.d) best = { d, i, with: `other ${j / 3}` }
    }
  }
  return best
}

// The start of the round, in the first stitch's frame: the tail from
// where it comes up through the middle, the ring, and the starting chain,
// up to the first stitch's own yarn.
function settleStart(u: RingUnit): V3[] {
  const r1 = u.r1
  const shape = STITCH_SHAPES[r1.kind]
  // the chain as it starts row 1 of a flat piece, except that where it
  // wraps the strand it's worked into it only reaches in as deep as the
  // stitches' bases do round the ring (a flat foundation chain has more
  // strands below that one for it to go round)
  const deepest = Math.min(...u.local.map((p) => p[1]))
  const chainDeepest = Math.min(...CHAIN_TURNS[r1.kind].map((p) => p[1]))
  const squeeze = (RING_V - deepest) / (RING_V - chainDeepest)
  const chain = (CHAIN_TURNS[r1.kind] as V3[]).map(([s, v, w]): V3 => [s, v < RING_V ? RING_V - (RING_V - v) * squeeze : v, w])
  const spacing = u.segmentLength()
  // the tail's loose end stays put; where it comes up to the ring settles
  // with the rest, as it has to make room for the working yarn crossing it
  const tail = startTail(r1)
  const before = tail.slice(0, TAIL_FIXED)
  const free = sampleOpen(
    [
      ...tail.slice(TAIL_FIXED - 1),
      ...ringControls(r1, chain[0]).map((p) => ringPoint(r1, p)),
      ...chain.map((p) => ringPoint(r1, p)),
    ],
    spacing
  ).slice(1)
  const after = u.run(0, shape.begin, u.S - 1)
  // the stitches either side of the start: the first few and the last few
  // of the round (turned by their place in it, which leaves the starting
  // chain's gap between the last and the first)
  const n = r1.stitches
  const beside = [...new Set([1, 2, n - 1, n - 2, n - 3])].filter((j) => j > 0 && j < n)
  const others = beside.flatMap((j) => u.run(j).flat())
  const seed = openClearance(free, before, after, others, Math.PI * 0.05)
  console.error(`  start seed clearance ${seed.d.toFixed(3)} (${seed.with}) points ${free.length}`)
  if (process.env.DIAG) {
    const steps = [before[before.length - 1], ...free, after[0]].slice(1).map((p, i, a) => [i, dist(p, i === 0 ? before[before.length - 1] : a[i - 1])])
    console.error(`   seed long steps ${steps.filter(([, d]) => d > 0.2).map(([i, d]) => `${i}:${d.toFixed(2)}`).join(" ")}`)
  }
  relaxOpen(free, before, after, others, startRadius(seed.d))
  const maxStep = () => Math.max(...[...before.slice(-1), ...free, after[0]].slice(1).map((p, i, a) => dist(p, i === 0 ? before[before.length - 1] : a[i - 1])))
  if (process.env.DIAG) {
    console.error(`   start longest step ${maxStep().toFixed(3)} (spacing ${spacing.toFixed(3)})`)
    // what the long steps cross: the nearest other yarn to each one's middle
    const all = [...before, ...free, ...after]
    for (let i = 1; i < free.length; i++) {
      const a = free[i - 1]
      const b = free[i]
      if (dist(a, b) < 0.25) continue
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
      let best = { d: Infinity, what: "" }
      for (let j = 0; j < others.length; j += 3) {
        const d = dist(mid, [others[j], others[j + 1], others[j + 2]])
        const o = j / 3
        if (d < best.d) best = { d, what: `stitch ${beside[Math.floor(o / u.S)]} sample ${o % u.S} local ${u.local[o % u.S].map((x) => x.toFixed(2))}` }
      }
      for (let j = 0; j < all.length; j++) {
        const jj = j - before.length
        if (Math.abs(jj - i) < 6) continue
        const d = dist(mid, all[j])
        if (d < best.d) best = { d, what: `strand ${jj}${jj >= free.length ? " (stitch 0 sample " + (jj - free.length + shape.begin) + ")" : jj < 0 ? " (tail)" : ""}` }
      }
      const la = ringLocal(r1, a, TAIL_JOIN_S + r1.around)
      const lb = ringLocal(r1, b, TAIL_JOIN_S + r1.around)
      console.error(`   step ${i - 1}-${i} ${dist(a, b).toFixed(2)} ${la.map((x) => x.toFixed(2))} -> ${lb.map((x) => x.toFixed(2))} crosses ${best.what} (${best.d.toFixed(2)})`)
    }
  }
  const done = openClearance(free, before, after, others, Math.PI * TARGET_RADIUS)
  console.error(`  start relaxed ${done.d.toFixed(3)} (${done.with})`)
  startClearance = done.d
  if (process.env.DIAG && done.i >= 0) {
    const [what, idx] = done.with.split(" ")
    const o = Number(idx)
    const self = ringLocal(r1, free[done.i], TAIL_JOIN_S + r1.around)
    const other = what === "other" ? `stitch ${beside[Math.floor(o / u.S)]} sample ${o % u.S}/${u.S}` : `own point ${o}`
    console.error(`   free ${done.i}/${free.length} at ${self.map((x) => x.toFixed(2))} vs ${other}`)
  }
  // back into the first stitch's frame, each point near where it started
  const out: V3[] = []
  let near = TAIL_JOIN_S + r1.around
  for (const p of free) {
    const l = ringLocal(r1, p, near)
    out.push(l)
    near = l[0]
  }
  return out
}

// ---------------------------------------------------------------------
// Round 1 on the open ring, before the tail's pulled: the stitch (the
// same for any count that fits the ring), and how the working yarn gets
// from the X, where it's crossed over the tail, to the first stitch: on
// round a little, then caught from inside the ring and pulled up under
// it into the starting chain ("insert the hook into the ring, pull up a
// loop, chain 1").

function chainInRing(u: RingUnit): V3[] {
  const deepest = Math.min(...u.local.map((p) => p[1]))
  const chainDeepest = Math.min(...CHAIN_TURNS[u.r1.kind].map((p) => p[1]))
  const squeeze = (RING_V - deepest) / (RING_V - chainDeepest)
  return (CHAIN_TURNS[u.r1.kind] as V3[]).map(([s, v, w]): V3 => [s, v < RING_V ? RING_V - (RING_V - v) * squeeze : v, w])
}

function settleOpenStart(u: RingUnit): V3[] {
  const r1 = u.r1
  const shape = STITCH_SHAPES[r1.kind]
  const chain = chainInRing(u)
  const c = OPEN_CROSS_S
  const ring = openRingStrand(r1)
  const before = [...openTail(), ...ring].map((p) => ringPoint(r1, p))
  const controls: V3[] = [
    ring[ring.length - 1],
    [c - 0.22, RING_V + 0.12, RING_W + 0.08],
    [c - 0.34, RING_V + 0.08, RING_W - 0.25],
    [c - 0.1, RING_V - 0.22, RING_W - 0.5],
    [c + 0.45, 0.05, -0.55],
    [chain[0][0] - 0.1, chain[0][1] + 0.02, chain[0][2] - 0.12],
    ...chain,
  ]
  const free = sampleOpen(controls.map((p) => ringPoint(r1, p)), u.segmentLength()).slice(1)
  const after = u.run(0, shape.begin, u.S - 1)
  const others = [...u.run(1).flat(), ...u.run(2).flat()]
  const seed = openClearance(free, before, after, others, Math.PI * 0.05)
  console.error(`  open start seed clearance ${seed.d.toFixed(3)} (${seed.with}) points ${free.length}`)
  relaxOpen(free, before, after, others, startRadius(seed.d))
  const done = openClearance(free, before, after, others, Math.PI * TARGET_RADIUS)
  console.error(`  open start relaxed ${done.d.toFixed(3)} (${done.with})`)
  const out: V3[] = []
  let near = c
  for (const p of free) {
    const l = ringLocal(r1, p, near)
    out.push(l)
    near = l[0]
  }
  return out
}

if (process.env.OPEN) {
  const openPath = new URL("../src/openRingShapes.ts", import.meta.url)
  let have: Record<string, Entry> = {}
  if (existsSync(openPath)) have = (await import("../src/openRingShapes")).OPEN_RING_SHAPES as never
  const kinds = (process.env.TYPES ?? KINDS.join(",")).split(",") as Kind[]
  const all: Record<string, Entry> = { ...have }
  for (const kind of kinds) {
    const r1 = openRound(kind, 6)
    console.error(`${kind} open: ring ${r1.ring.toFixed(2)}, cup ${((r1.cup * 180) / Math.PI).toFixed(0)}°`)
    const u = new RingUnit(r1)
    const ring = ringStrand(r1)
    const seedClear = u.clearance(ring, Math.PI * 0.05)
    console.error(`  stitch seed clearance ${seedClear.d.toFixed(3)} (${seedClear.with})`)
    u.relax(startRadius(seedClear.d), ring)
    const done = u.clearance(ring, Math.PI * TARGET_RADIUS)
    console.error(`  stitch relaxed ${done.d.toFixed(3)} (${done.with})`)
    all[kind] = { stitch: u.toLocal(), start: settleOpenStart(u) }
  }
  const fmt = (n: number) => (Math.abs(n) < 0.0005 ? "0" : n.toFixed(3))
  const rows = (pts: V3[]) => pts.map((p) => `      [${p.map(fmt).join(", ")}],`).join("\n")
  const entries = KINDS.filter((k) => all[k])
    .map((k) => `  ${k}: {\n    stitch: [\n${rows(all[k].stitch)}\n    ],\n    start: [\n${rows(all[k].start)}\n    ],\n  },`)
    .join("\n")
  if (!process.env.NOWRITE)
    writeFileSync(
      openPath,
      `// Generated by OPEN=1 scripts/relax-ring.ts. Don't edit by hand.
//
// Round 1 worked into a magic ring that's still open (before the tail is
// pulled), for each stitch: one stitch (it repeats along the ring), and
// how the working yarn gets from the X where it crosses the tail to the
// first stitch, through the starting chain. Points are in the first
// stitch's frame; src/roundProfile.ts (openRound) maps them into the ring.

import type { WorkedStitch } from "./stitchShapes"

type Local = [number, number, number]

export const OPEN_RING_SHAPES: Partial<Record<WorkedStitch, { stitch: Local[]; start: Local[] }>> = {
${entries}
}
`
    )
  process.exit(0)
}

// ---------------------------------------------------------------------

const outPath = new URL("../src/ringShapes.ts", import.meta.url)
let existing: Record<string, Record<number, Entry>> = {}
if (existsSync(outPath)) existing = (await import("../src/ringShapes")).RING_SHAPES as never
const types = (process.env.TYPES ?? KINDS.join(",")).split(",") as Kind[]
const counts = (process.env.COUNTS ?? RING_COUNTS.join(",")).split(",").map(Number)

const shapes: Record<string, Record<number, Entry>> = {}
for (const kind of KINDS) shapes[kind] = { ...(existing[kind] ?? {}) }
for (const kind of types) {
  for (const n of counts) {
    const r1 = roundOne(kind, n)
    console.error(`${kind} x${n}: ring ${r1.ring.toFixed(2)}, cup ${((r1.cup * 180) / Math.PI).toFixed(0)}°`)
    const u = new RingUnit(r1)
    const ring = ringStrand(r1)
    const seedClear = u.clearance(ring, Math.PI * 0.05)
    console.error(`  stitch seed clearance ${seedClear.d.toFixed(3)} (${seedClear.with})`)
    u.relax(startRadius(seedClear.d), ring)
    const done = u.clearance(ring, Math.PI * TARGET_RADIUS)
    console.error(`  stitch relaxed ${done.d.toFixed(3)} (${done.with})`)
    const start = settleStart(u)
    // only keep a settle that came out clean; other counts borrow the
    // nearest one that did (src/ringPath.ts)
    const startClear = startClearance
    if (done.d >= KEEP_STITCH && startClear >= KEEP_START) shapes[kind][n] = { stitch: u.toLocal(), start }
    else {
      delete shapes[kind][n]
      console.error(`  not kept (stitch ${done.d.toFixed(3)}, start ${startClear.toFixed(3)})`)
    }
  }
}

const f = (n: number) => (Math.abs(n) < 0.0005 ? "0" : n.toFixed(3))
const list = (pts: V3[], indent: string) => pts.map((p) => `${indent}[${p.map(f).join(", ")}],`).join("\n")
const body = KINDS.filter((k) => Object.keys(shapes[k]).length > 0)
  .map((kind) => {
    const entries = Object.entries(shapes[kind])
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([n, e]) => `    ${n}: {\n      stitch: [\n${list(e.stitch, "        ")}\n      ],\n      start: [\n${list(e.start, "        ")}\n      ],\n    },`)
      .join("\n")
    return `  ${kind}: {\n${entries}\n  },`
  })
  .join("\n")

if (!process.env.NOWRITE) writeFileSync(
  outPath,
  `// Generated by scripts/relax-ring.ts. Don't edit by hand.
//
// Round 1 worked into a cinched magic ring, for each stitch and some
// stitch counts: one stitch (it repeats round the ring), and the start of
// the round (the ring from where the tail joins it, then the chain up to
// the first stitch's own yarn). Points are in the first stitch's frame,
// as for STITCH_SHAPES; src/roundProfile.ts maps them into the round.

import type { WorkedStitch } from "./stitchShapes"

type Local = [number, number, number]

export const RING_SHAPES: Partial<Record<WorkedStitch, Record<number, { stitch: Local[]; start: Local[] }>>> = {
${body}
}
`
)
if (!process.env.NOWRITE) console.error("wrote", outPath.pathname)
