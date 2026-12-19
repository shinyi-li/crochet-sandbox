// Generates the worked stitch and turning chain shapes in
// src/stitchShapes.ts (it writes that file itself).
//
//   npx vite-node scripts/relax-stitches.ts
//   TYPES=dc,tr npx vite-node scripts/relax-stitches.ts
//   TURNS=chain>dc,dc>tr npx vite-node scripts/relax-stitches.ts
//
// With TYPES, only those stitches (and the turning chains that touch
// them) are regenerated, and with TURNS only those turning chains;
// everything else is kept from the existing file. It takes a few minutes
// to do everything.
//
// Same idea as relax-chain.ts: hand-place the yarn's path with the right
// topology, then thicken the yarn while touching strands push apart.
//
// One stitch is relaxed in a unit frame: s along the row in the working
// direction, v up, w toward the row's front, 1 = one stitch width. The
// hole it is worked into (under the head of the stitch below) is at v = 0,
// and the next row's hole is at v = H, the stitch's height. A flat piece
// turns at every row, so the rows above and below are this row rotated
// half a turn about the vertical: (s, v, w) -> (0.95 - s, v +/- H, -w).
// Everything is shaped upright, then leaned along the row
// (src/stitchLean.ts) so every stitch's bottom and head center where the
// turned rows' do, and a piece of equal rows stacks straight up.
//
// What a stitch's yarn does, in order (references: Wikimedia Commons
// "Single Crochet Stitch (Highlighted Loops).png", and how-to guides for
// each stitch, e.g. sarahmaker.com's half double, double and treble):
//   - the last stitch's head ends by coming down behind,
//   - taller stitches wrap the yarn around the hook first, once for half
//     double and double, twice for treble: each wrap ends up as a loop
//     around the post,
//   - into the hole from behind and out the front (insert, yarn over,
//     pull up a loop: L_up, both legs of which sit in front),
//   - up in front, around what gets pulled through it next, back down in
//     front, and through the hole again, front to back,
//   - then loops are pulled through loops on the hook:
//       sc: one loop through L_up and the last stitch's head;
//       hdc: one loop through L_up, the wrap, and the last head at once;
//       dc, tr: a loop through L_up and the nearest wrap, then a loop
//         through that and the next wrap, and so on, the last one through
//         the last middle loop and the last head. So a tall stitch's post
//         is a little vertical chain, each link pulled through the one
//         below it and a wrap.
//   - the final loop, L_new, lies along the top of the row like a chain
//     link on its side, its end pointing in the working direction, and
//     its second leg comes back down behind into the next stitch.
import { existsSync, writeFileSync } from "node:fs"
import * as THREE from "three"
import { CHAIN_STITCH } from "../src/chainStitch"
import { LEAN, leanAt } from "../src/stitchLean"
import { STITCH_HEIGHT } from "../src/types"

type V3 = [number, number, number]
type Pts = Float64Array
type Kind = "sc" | "hdc" | "dc" | "tr"
const KINDS: Kind[] = ["sc", "hdc", "dc", "tr"]

const TARGET_RADIUS = 0.15
const TENSION = 0.03
const SHAPE_PULL = 0.03
const ITERATIONS = 3000
const ROW_SHIFT = 0.95
// Row 1 is worked under the top strand of each chain loop. In row 1's
// frame, chain loop k (x along the chain, y across its face) sits at
// s = CHAIN_SHIFT - (x + k), v = y - CHAIN_DROP, w = z.
// (Row 1's bottom leans forward by LEAN like every row's, src/stitchLean.ts,
// so the chain shifts with it.)
const OLD_CHAIN_SHIFT = 0.9
const CHAIN_SHIFT = OLD_CHAIN_SHIFT + LEAN
const CHAIN_DROP = 0.2
// Sample spacing along the yarn, about what single crochet has always
// used (120 samples per stitch).
const SC_SAMPLES = 120

const at = (P: Pts, k: number): V3 => [P[3 * k], P[3 * k + 1], P[3 * k + 2]]
const deg = (d: number) => (d * Math.PI) / 180

// ---------------------------------------------------------------------
// Seeds

interface Spec {
  height: number
  wraps: number
  // hdc pulls one loop through everything at once; dc and tr work them
  // off two at a time.
  allAtOnce: boolean
  // Where each link of the post stands, (s, w): column i is the middle of
  // ring i, which is where link i + 1's legs pass up through it. The last
  // is the top loop's legs, which also pass through the last head.
  columns: [number, number][]
  // Chain loops in the turning chain at the start of a row of these.
  turnLinks: number
}

const SPECS: Record<Kind, Spec> = {
  sc: { height: STITCH_HEIGHT.sc, wraps: 0, allAtOnce: false, columns: [[0.155, 0]], turnLinks: 1 },
  hdc: { height: STITCH_HEIGHT.hdc, wraps: 1, allAtOnce: true, columns: [[0.155, 0]], turnLinks: 1 },
  dc: { height: STITCH_HEIGHT.dc, wraps: 1, allAtOnce: false, columns: [[0.155, 0.2], [0.155, -0.12]], turnLinks: 2 },
  tr: {
    height: STITCH_HEIGHT.tr,
    wraps: 2,
    allAtOnce: false,
    columns: [
      [0.155, 0.2],
      [0.155, -0.15],
      [0.155, 0.1],
    ],
    turnLinks: 3,
  },
}

// Fractional control point indices of landmarks along a seed.
interface Marks {
  // where the stitch's own yarn starts: its first wrap, or for single
  // crochet the same as `entry`
  begin: number
  entry: number
  riseFrom: number
  headFrom: number
  legATop: number
  legBTop: number
  headTo: number
  legsTo: number
}

// Single crochet's hand-placed seed, which the rest are built to match.
const SC_SEED: V3[] = [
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
const SC_MARKS: Marks = { begin: 2, entry: 2, riseFrom: 16.2, headFrom: 19, legATop: 19.7, legBTop: 28.5, headTo: 29, legsTo: 30 }

// The head, the same shape on every stitch, just raised to its height.
const HEAD = SC_SEED.slice(21, 28)

// A taller stitch's seed, following single crochet's wherever it can.
function tallSeed(spec: Spec): { controls: V3[]; marks: Marks; wrapTop: number } {
  const { height: H, wraps: n, allAtOnce } = spec
  const C = spec.columns.map(([s, w]) => ({ s, w }))
  // Height of ring i: L_up's end is ring 0, middle loop i's end is ring i.
  const level = (i: number) => (allAtOnce ? H - 0.55 : ((H - 0.25) * (i + 1)) / (n + 1))
  const topColumn = allAtOnce ? C[0] : C[n]
  const topRing = level(allAtOnce ? 0 : n)
  const vEnd = Math.min(H - 0.38, topRing - 0.13)
  const pts: V3[] = []
  const marks: Partial<Marks> = {}
  const mark = (name: keyof Marks, offset = 0) => (marks[name] = pts.length - 1 + offset)

  // the last head's second leg, down behind
  pts.push([-0.12, vEnd, -0.5])

  // the wraps, each a turn of yarn around a link of the post, top first
  const wrapAt = allAtOnce ? [{ v: H - 0.25, c: C[0] }] : Array.from({ length: n }, (_, k) => ({ v: level(n - 1 - k) + 0.28, c: C[n - 1 - k] }))
  marks.begin = 1
  for (const { v, c } of wrapAt) {
    const steps: [number, number][] = [
      [230, 0.07],
      [180, 0.05],
      [130, 0.03],
      [80, 0.01],
      [30, -0.01],
      [-20, -0.03],
      [-70, -0.05],
      [-120, -0.07],
    ]
    for (const [d, dv] of steps) pts.push([c.s + 0.36 * Math.cos(deg(d)), v + dv, c.w + 0.36 * Math.sin(deg(d))])
    pts.push([c.s - 0.25, v - 0.25, c.w - 0.55])
  }

  // down behind to the hole
  pts.push([-0.06, 0.35, -0.68])
  pts.push([0.02, 0.08, -0.5])
  mark("entry")

  // L_up, its end a ring round the first link's legs
  const l0 = level(0)
  const c0 = C[0]
  pts.push([0.05, 0, 0], [0.05, 0.08, 0.5], [0.03, l0 - 0.43, 0.68])
  for (const [s, v, w] of SC_SEED.slice(6, 12)) pts.push([s, v + l0 - 0.78, w + c0.w - 0.02])
  pts.push([0.36, l0 - 0.43, 0.68], [0.35, 0.08, 0.5], [0.35, 0, 0])
  // up behind
  pts.push([0.33, 0.08, -0.5], [0.3, 0.35, -0.68])
  mark("riseFrom", 0.2)
  pts.push([0.3, l0 - 0.16, c0.w - 0.3])

  // the middle loops, each pulled through the ring below it and a wrap
  if (!allAtOnce) {
    for (let i = 1; i <= n; i++) {
      const c = C[i - 1]
      const cn = C[i]
      const lp = level(i - 1)
      const li = level(i)
      pts.push([0.27, lp + 0.04, c.w + 0.06], [0.27, (lp + li) / 2, c.w + 0.06], [0.27, li - 0.12, c.w + 0.04])
      // its end, a ring round the next link's legs, from beside its own
      // legs round the far side and back
      const neck = Math.atan2(c.w - cn.w, c.s - cn.s)
      const dir = c.w < cn.w ? 1 : -1
      for (let a = 45; a <= 315; a += 45) {
        const t = neck + dir * deg(a)
        pts.push([cn.s + 0.36 * Math.cos(t), li + 0.04 * Math.sin(deg(a)), cn.w + 0.36 * Math.sin(t)])
      }
      pts.push([0.04, li - 0.12, c.w - 0.04], [0.04, (lp + li) / 2, c.w - 0.06], [0.04, lp - 0.22, c.w - 0.04])
      // out from under the ring below, up behind it and its wrap, and in
      // under this loop's ring for the next link
      const backW = c.w - 0.36 - 0.32
      const rise = Math.min(lp + 0.62, li - 0.42)
      pts.push([0.12, lp - 0.32, c.w - 0.3], [0.3, lp - 0.2, backW], [0.32, rise, backW], [0.3, li - 0.42, cn.w - 0.3])
    }
  }

  // the top loop, up through the last ring (and the wrap, for hdc) and
  // the last stitch's head, its end the head, and back down
  const c = topColumn
  pts.push([0.27, topRing + 0.04, c.w + 0.06])
  if (allAtOnce) pts.push([0.26, H - 0.25, c.w + 0.05])
  pts.push([0.25, H + 0.12, c.w + 0.04])
  mark("headFrom")
  mark("legATop", 0.7)
  pts.push([0.35, H + 0.36, c.w + 0.14])
  for (const [s, v, w] of HEAD) pts.push([s, v + H - 1, w])
  pts.push([0.25, H + 0.36, c.w - 0.14])
  mark("legBTop", 0.5)
  pts.push([0.06, H + 0.12, c.w - 0.12])
  mark("headTo")
  if (allAtOnce) pts.push([0.05, H - 0.25, c.w - 0.1])
  pts.push([0.04, topRing + 0.04, c.w - 0.08])
  mark("legsTo")
  pts.push([0.06, vEnd - 0.02, -0.3], [0.35, vEnd - 0.02, -0.6])
  return { controls: pts, marks: marks as Marks, wrapTop: wrapAt[0].v }
}

// ---------------------------------------------------------------------
// One stitch, repeating along its row

class Unit {
  kind: Kind
  H: number
  S: number
  P: Pts
  seed: Pts
  // height of its first wrap (taller stitches only)
  wrapTop: number
  // landmark sample indices
  begin: number
  entry: number
  riseFrom: number
  headFrom: number
  legATop: number
  legBTop: number
  headTo: number
  legsTo: number

  constructor(kind: Kind) {
    this.kind = kind
    const spec = SPECS[kind]
    this.H = spec.height
    const seed = kind === "sc" ? { controls: SC_SEED, marks: SC_MARKS, wrapTop: 0 } : tallSeed(spec)
    const { marks, wrapTop } = seed
    // Seeds are placed upright, then leaned so the piece stacks straight.
    const controls = seed.controls.map(([s, v, w]): V3 => [s + leanAt(spec.height, v), v, w])
    this.wrapTop = wrapTop

    // The seed curve, run over five stitches so the middle one blends into
    // its neighbors, and the arc length along it at any curve parameter.
    const run: THREE.Vector3[] = []
    for (let i = 0; i < 5; i++) for (const [s, v, w] of controls) run.push(new THREE.Vector3(s + i, v, w))
    const curve = new THREE.CatmullRomCurve3(run)
    const lengths = curve.getLengths(run.length * 200)
    const arcAt = (t: number) => lengths[Math.round(t * (lengths.length - 1))]
    const controlT = (c: number) => (2 * controls.length + c) / (run.length - 1)
    const arc0 = arcAt(controlT(0))
    const arc1 = arcAt(controlT(controls.length))
    const total = lengths[lengths.length - 1]
    // Even spacing along the yarn: uneven samples leave long gaps that a
    // smooth curve drawn through them can sag across, closer to other
    // strands than the samples themselves are.
    this.S = Math.round((SC_SAMPLES * (arc1 - arc0)) / SC_SEED_LENGTH)
    this.P = new Float64Array(this.S * 3)
    for (let k = 0; k < this.S; k++) {
      const p = curve.getPointAt((arc0 + ((arc1 - arc0) * k) / this.S) / total)
      this.P.set([p.x - 2, p.y, p.z], 3 * k)
    }
    this.seed = this.P.slice()
    const sampleOf = (c: number) => Math.round(((arcAt(controlT(c)) - arc0) / (arc1 - arc0)) * this.S)
    this.begin = sampleOf(marks.begin)
    this.entry = sampleOf(marks.entry)
    this.riseFrom = sampleOf(marks.riseFrom)
    this.headFrom = sampleOf(marks.headFrom)
    this.legATop = sampleOf(marks.legATop)
    this.legBTop = sampleOf(marks.legBTop)
    this.headTo = sampleOf(marks.headTo)
    this.legsTo = sampleOf(marks.legsTo)
  }

  anchors() {
    return [this.begin, this.entry, this.riseFrom, this.headFrom, this.legATop, this.legBTop, this.headTo, this.legsTo]
  }

  // Sample k of the endless row this stitch repeats along.
  along(k: number, out: number[], P = this.P) {
    const i = ((k % this.S) + this.S) % this.S
    out[0] = P[3 * i] + Math.floor(k / this.S)
    out[1] = P[3 * i + 1]
    out[2] = P[3 * i + 2]
  }

  // The neighboring row, a few stitches either side, turned, as points.
  rowOf(dv: number, P = this.P): number[] {
    const out: number[] = []
    const q = [0, 0, 0]
    for (let k = -NEAR * this.S; k < (NEAR + 1) * this.S; k++) {
      this.along(k, q, P)
      out.push(ROW_SHIFT - q[0], q[1] + dv, -q[2])
    }
    return out
  }

  segmentLength(P = this.P) {
    const a = [0, 0, 0]
    const b = [0, 0, 0]
    let len = 0
    for (let k = 0; k < this.S; k++) {
      this.along(k, a, P)
      this.along(k + 1, b, P)
      len += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    }
    return len / this.S
  }

  // The closest any two non-neighboring bits of yarn come, center to
  // center: the stitch against its own row (skipping the stretch of
  // strand right next to each point) and against everything else nearby.
  clearance(others: number[], skipLen: number) {
    const skip = Math.ceil(skipLen / this.segmentLength())
    const q = [0, 0, 0]
    const P = this.P
    let best = { d: Infinity, k: 0, with: "" }
    for (let k = 0; k < this.S; k++) {
      for (let g = -NEAR * this.S; g < (NEAR + 1) * this.S; g++) {
        if (Math.abs(g - k) <= skip) continue
        this.along(g, q)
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
  evenOut() {
    const P = this.P
    const S = this.S
    const anchors = [...new Set([...this.anchors(), 0])].sort((a, b) => a - b)
    anchors.push(S)
    const pt = (k: number): V3 => {
      const p = at(P, k % S)
      return [p[0] + Math.floor(k / S), p[1], p[2]]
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

  // Thicken the yarn from `fromRadius` to TARGET_RADIUS while touching
  // bits push apart. `surroundings` gives everything outside this row for
  // the current shape of the stitch, so rows that are copies of it move
  // with it.
  relax(shape: Pts, fromRadius: number, surroundings: () => number[]) {
    const S = this.S
    const P = this.P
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

      const others = surroundings()
      const skip = Math.ceil((2.2 * radius) / this.segmentLength())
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
      for (let k = 0; k < S; k++) {
        for (let g = -NEAR * S; g < (NEAR + 1) * S; g++) {
          if (Math.abs(g - k) <= skip) continue
          this.along(g, q)
          add(k, q[0], q[1], q[2])
        }
        for (let j = 0; j < others.length; j += 3) add(k, others[j], others[j + 1], others[j + 2])
      }
      for (let i = 0; i < P.length; i++) P[i] += push[i]
    }
  }

  clone(): Unit {
    const u = Object.create(Unit.prototype) as Unit
    Object.assign(u, this)
    u.P = this.P.slice()
    return u
  }
}

const NEAR = 2
const SC_SEED_LENGTH = (() => {
  const run: THREE.Vector3[] = []
  for (let i = 0; i < 5; i++) for (const [s, v, w] of SC_SEED) run.push(new THREE.Vector3(s + i, v, w))
  const curve = new THREE.CatmullRomCurve3(run)
  const lengths = curve.getLengths(run.length * 200)
  const arcAt = (t: number) => lengths[Math.round(t * (lengths.length - 1))]
  const t = (c: number) => (2 * SC_SEED.length + c) / (run.length - 1)
  return arcAt(t(SC_SEED.length)) - arcAt(t(0))
})()

function chainBelow(): number[] {
  const out: number[] = []
  for (let n = -NEAR - 1; n <= NEAR + 1; n++) {
    for (const [x, y, z] of CHAIN_STITCH) out.push(CHAIN_SHIFT - (x + n), y - CHAIN_DROP, z)
  }
  return out
}

const startRadius = (c: number) => Math.min(0.095, (c / 2) * 0.9)

// ---------------------------------------------------------------------
// Which stitches to regenerate this run, and what's kept from last time

const existingPath = new URL("../src/stitchShapes.ts", import.meta.url)
type Shape = { height: number; stitch: V3[]; onChain: V3[]; on: Partial<Record<Kind, V3[]>>; entry: number; legsTo: number }
let existing: { STITCH_SHAPES: Record<string, Shape>; TURNS: Record<string, V3[]>; CHAIN_TURNS: Record<string, V3[]> } | null = null
if (existsSync(existingPath)) existing = await import("../src/stitchShapes")
const onlyTurns = process.env.TURNS?.split(",")
const requested = onlyTurns ? [] : (process.env.TYPES ?? KINDS.join(",")).split(",").filter((k): k is Kind => KINDS.includes(k as Kind))
const toBuild = new Set<Kind>(requested)
// Stitches neither requested nor in the existing file are left out
// (handy while working on one).
const active = KINDS.filter((k) => toBuild.has(k) || existing?.STITCH_SHAPES[k])

function fromPoints(kind: Kind, pts: V3[]): Unit {
  const u = new Unit(kind)
  u.S = pts.length
  u.P = new Float64Array(pts.flat())
  u.seed = u.P.slice()
  return u
}

const units = {} as Record<Kind, { onSelf: Unit; onChain: Unit }>
for (const kind of active) {
  if (!toBuild.has(kind)) {
    const shape = existing!.STITCH_SHAPES[kind]
    const onSelf = fromPoints(kind, shape.stitch)
    const onChain = fromPoints(kind, shape.onChain)
    // landmarks come from the seed, the same as when it was generated
    units[kind] = { onSelf, onChain }
    continue
  }
  // Worked into a row of the same stitch: the rows above and below are
  // copies of this one, turned.
  const onSelf = new Unit(kind)
  console.error(kind, "samples", onSelf.S, "landmarks", onSelf.anchors())
  const around = () => [...onSelf.rowOf(onSelf.H), ...onSelf.rowOf(-onSelf.H)]
  const seedClear = onSelf.clearance(around(), Math.PI * 0.05)
  console.error(kind, "on itself, seed clearance", seedClear)
  onSelf.relax(onSelf.seed, startRadius(seedClear.d), around)
  console.error(kind, "on itself, relaxed", onSelf.clearance(around(), Math.PI * TARGET_RADIUS))

  // Row 1, worked into the chain, with a settled row above it.
  const onChain = onSelf.clone()
  const fixed = [...onSelf.rowOf(onSelf.H), ...chainBelow()]
  const chainClear = onChain.clearance(fixed, Math.PI * TARGET_RADIUS)
  console.error(kind, "on chain, start clearance", chainClear)
  onChain.relax(onSelf.P.slice(), startRadius(chainClear.d), () => fixed)
  console.error(kind, "on chain, relaxed", onChain.clearance(fixed, Math.PI * TARGET_RADIUS))
  units[kind] = { onSelf, onChain }
}

// Worked into a row of a different stitch: settled against that row below
// (and a row of its own kind above), starting from how it sits on its own
// kind. Holes and heads are much alike from stitch to stitch, but not
// exactly, and the difference is enough to press strands together.
const onRow = {} as Record<Kind, Partial<Record<Kind, Unit>>>
for (const kind of active) {
  onRow[kind] = {}
  for (const below of active) {
    if (below === kind) continue
    const kept = existing?.STITCH_SHAPES[kind]?.on?.[below]
    if (kept && !toBuild.has(kind) && !toBuild.has(below)) {
      onRow[kind][below] = fromPoints(kind, kept)
      continue
    }
    const self = units[kind].onSelf
    const U = units[below].onSelf
    const variant = self.clone()
    const fixed = [...self.rowOf(self.H), ...U.rowOf(-U.H)]
    const clear = variant.clearance(fixed, Math.PI * TARGET_RADIUS)
    console.error(`${kind} on ${below}, start clearance`, clear)
    variant.relax(self.P.slice(), startRadius(clear.d), () => fixed)
    console.error(`${kind} on ${below}, relaxed`, variant.clearance(fixed, Math.PI * TARGET_RADIUS))
    onRow[kind][below] = variant
  }
}
// The stitch `kind` as worked into a row of `below`.
const workedInto = (kind: Kind, below: Kind) => (kind === below ? units[kind].onSelf : onRow[kind][below]!)
if (process.env.STITCHES_ONLY) process.exit(0)

// ---------------------------------------------------------------------
// Turning chains. Rows aren't endless: at the end of each one the work
// turns and chain loops are pulled up through the last stitch's head,
// standing as tall as the new row, and the new row's first head is
// pulled through the last of them in turn. Row 1 starts the same way
// from the chain, whose last loops (the one on the hook and any more
// made for the turn) stand up the same way. These are hand-shaped, then
// settled against everything around them like the stitches are, with
// the stitches held fixed.

const TIP_S = 1.5
const TURN_SNUG = 0.6
// Between rows the turning chain's legs have to clear the next row's
// first stitch, whose pulled-up loop sits beside it on the hook, so its
// end is drawn in less.
const SC_TURN_SNUG = 0.8
const TURN_ITERATIONS = 2500

// Samples [from, to] of `stitch` (a stitch index along its row), mapped
// by `place` from that row's frame into the frame being relaxed in.
function stitchRun(u: Unit, stitch: number, from: number, to: number, place: (p: V3) => V3): V3[] {
  const out: V3[] = []
  for (let k = from; k <= to; k++) {
    const [s, v, w] = at(u.P, k)
    out.push(place([s + stitch, v, w]))
  }
  return out
}
const whole = (u: Unit, stitches: number[], place: (p: V3) => V3) => stitches.flatMap((j) => stitchRun(u, j, 0, u.S - 1, place))
const same = (dv: number) => (p: V3): V3 => [p[0], p[1] + dv, p[2]]
// The next row (or the one before), turned: in the frame of a row whose
// last stitch is stitch -1, the row above starts at stitch 0 right where
// this one ends.
const turned = (dv: number) => (p: V3): V3 => [-(1 - ROW_SHIFT) - p[0], p[1] + dv, -p[2]]
// Row 1's frame with its first stitch as stitch 0, worked into chain
// loop 0; the chain's later loops (toward the hook) are loops 1, 2...
const chainLoop = (loop: number) => (p: V3): V3 => [CHAIN_SHIFT - (p[0] + loop), p[1] - CHAIN_DROP, p[2]]
const turnHead = (u: Unit, place: (p: V3) => V3, snug = TURN_SNUG) =>
  stitchRun(u, 0, u.headFrom, u.headTo, (p) => p).map(([s, v, w]) => place([TIP_S - (TIP_S - (s - leanAt(u.H, v))) * snug - 1, v, w]))

// The turning chains are hand-shaped upright, the way the stitches'
// seeds are, against upright copies of the stitches they join; then the
// whole shape is leaned to match. In the frame of the row a turn starts
// from (of height `hu`), the lean is that row's below the next row's
// hole, and above it the next row's, turned (`hx` high).
const upright = (u: Unit): Unit => {
  const c = u.clone()
  for (let k = 0; k < c.S; k++) c.P[3 * k] -= leanAt(c.H, c.P[3 * k + 1])
  return c
}
const turnLean = (hu: number, hx: number) => (v: number) => (v <= hu ? leanAt(hu, v) : -leanAt(hx, v - hu))
// Row 1's turn, over the chain, which isn't a row with a head to lean
// back: below row 1's post the chain is just shifted by LEAN with it.
const chainTurnLean = (h: number) => {
  const lean = turnLean(h, h)
  return (v: number) => (v < 0.05 ? LEAN : lean(v))
}
const leaned = (lean: (v: number) => number) => ([s, v, w]: V3): V3 => [s + lean(v), v, w]
const flat = (pts: V3[]) => pts.flat()
const every = (n: number, offset = 0) => (_: unknown, i: number) => i % n === offset

// A smooth open curve through `controls`, picking up the directions of
// the strand it joins at either end, resampled at even spacing, without
// those end points themselves.
function sampleOpen(before: V3[], controls: V3[], after: V3[], spacing: number): Pts {
  const v = (p: V3) => new THREE.Vector3(...p)
  const all = [before[before.length - 2], before[before.length - 1], ...controls, after[0], after[1]].map(v)
  const curve = new THREE.CatmullRomCurve3(all)
  const lengths = curve.getLengths(all.length * 40)
  const total = lengths[lengths.length - 1]
  const t = (i: number) => lengths[Math.round((i / (all.length - 1)) * (lengths.length - 1))] / total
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

function evenOutOpen(P: Pts, start: V3, end: V3) {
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
function relaxOpen(P: Pts, before: V3[], after: V3[], others: (P: Pts) => number[], fromRadius: number, shapePull = SHAPE_PULL * 0.3) {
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
    if (it % 10 === 0) evenOutOpen(P, before[before.length - 1], after[0])
    const radius = fromRadius + (TARGET_RADIUS - fromRadius) * Math.min(1, it / (TURN_ITERATIONS * 0.6))
    let pts = strand()
    for (let i = 0; i < m; i++) {
      const j = before.length + i
      for (let c = 0; c < 3; c++) {
        let x = P[3 * i + c]
        x += ((pts[j - 1][c] + pts[j + 1][c]) / 2 - x) * TENSION * 3
        x += (shape[3 * i + c] - x) * shapePull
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

// Two legs of a loop twisting around each other on the way up, from
// (bottomA, bottomB) to (topA, topB), as `steps` points each (excluding
// both ends). Turning the work at the end of a row is what gives a
// turning chain its half twist.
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

// A turning chain of two or more loops, standing upright: the same loops
// as the foundation chain (src/chainStitch.ts), turned to run up the edge
// of the work instead of along it. Each loop's legs pass up through the
// end of the loop before, the first through the head it's pulled up from
// (which lies along the row, the way a chain loop's end does), and each
// loop's second leg comes back down through there and runs up the back of
// the loop as its back bump into the next. The chain's face spreads along
// the row, its back bump on the far side of the work.
//
// `base` is where loop 1's legs pass through that first head (s, v), and
// the chain leans out to stand at `column` (s), beside the row's first
// stitch, `out` (+1 or -1) being the outward direction along s. The last
// loop's legs twist into `head`, the loop the row's first stitch is pulled
// through. Returns the controls from the rise into loop 1's first leg to
// the last loop's back bump.
//
// Between rows the work is turned after the chain is made, which twists
// it (`twist`, radians, spread up its height): it starts with its back
// bump behind the row just finished and ends with it behind the new one,
// where the yarn needs to be to go on into the row's first stitch.
function verticalChain(opts: { base: [number, number]; column: number; out: number; links: number; head: V3[]; twist: number }): V3[] {
  const { links, head, out } = opts
  const [s0, v0] = opts.base
  const top = head[0][1]
  const L = (top - v0) / (links + 0.1)
  const lean = (x: number) => {
    const t = Math.min(1, Math.max(0, x / 0.8))
    return s0 + (opts.column - s0) * t * t * (3 - 2 * t)
  }
  const place = (loop: number, [x, y, z]: V3): V3 => {
    const along = x + loop
    const th = opts.twist * Math.min(1, Math.max(0, along / links))
    const ds = out * y * 0.6
    const dw = z * 0.85
    return [lean(along) + ds * Math.cos(th) - dw * Math.sin(th), v0 + along * L, ds * Math.sin(th) + dw * Math.cos(th)]
  }
  const loop = (j: number, from: number, to: number) => CHAIN_STITCH.slice(from, to + 1).map((p) => place(j, p))
  const pts: V3[] = []
  for (let j = 0; j < links - 1; j++) pts.push(...loop(j, 0, CHAIN_STITCH.length - 1).filter(every(2)))
  // the last loop, its legs twisting into the head
  const legA = loop(links - 1, 0, 10)
  const legB = loop(links - 1, 38, 48)
  const twist = twistedLegs(legA[legA.length - 1], legB[0], head[0], head[head.length - 1], 3)
  pts.push(...legA.filter(every(2)), ...twist.a, ...head.filter(every(2)), ...twist.b, ...legB.filter(every(2, 1)))
  // and its back bump
  pts.push(...loop(links - 1, 50, 56).filter(every(2)))
  return pts
}

// Where a stitch's own yarn starts, for the first stitch of a row: its
// first wrap round the hook for taller stitches, or straight down behind
// into the hole for single crochet. This leads into it from the turning
// chain, in the stitch's own frame.
const leadIn = (X: Unit): V3[] =>
  X.begin === X.entry
    ? []
    : // up behind the post to where the hook was, to wrap round it
      [
        [-0.25, X.wrapTop - 0.75, -0.6],
        [-0.3, X.wrapTop - 0.25, -0.55],
      ]

interface TurnResult {
  P: Pts
}

// Chain and turn from a row of `below` into a row of `above`, in the
// frame of the row just finished with its last stitch as stitch -1.
function rowTurn(below: Kind, above: Kind): TurnResult {
  const U = units[below].onSelf
  const X = workedInto(above, below)
  const HU = U.H
  const HX = X.H
  const spacing = U.segmentLength()
  const U0 = upright(U)
  const before = [...whole(U, [-4, -3, -2], same(0)), ...stitchRun(U, -1, 0, U.legsTo, same(0))]
  const after = [...stitchRun(X, 0, X.begin, X.S - 1, turned(HU)), ...whole(X, [1, 2, 3], turned(HU))]
  const fixedPts = flat([
    // the row below, which starts at this end
    ...stitchRun(U, 0, U.entry, U.S - 1, turned(-HU)),
    ...whole(U, [1, 2, 3], turned(-HU)),
    // the row above the next, which ends at this end
    ...whole(U, [-4, -3, -2], same(HU + HX)),
    ...stitchRun(U, -1, 0, U.legsTo, same(HU + HX)),
  ])
  const head = turnHead(X, turned(HU), SC_TURN_SNUG)
  const legA = at(U0.P, U.legATop)
  const legB = at(U0.P, U.legBTop)
  let controls: V3[]
  if (below === "sc" && above === "sc") {
    // The shape single crochet's turn has always had.
    const OUT_S = 0.52
    const OUT_V = 1.58
    const shiftOut = (p: V3): V3 => [p[0] - (legA[0] + legB[0]) / 2 + OUT_S, OUT_V, p[2]]
    const outA = shiftOut(legA)
    const outB = shiftOut(legB)
    const step = twistedLegs(legA, legB, outA, outB, 3)
    const twist = twistedLegs(outA, outB, head[0], head[head.length - 1], 5)
    controls = [
      // down behind from the last head, as if heading for another stitch
      ...stitchRun(U0, -1, U.legsTo + 2, U.S - 1, same(0)).filter(every(2)),
      ...stitchRun(U0, 0, 0, 1, same(0)),
      // then up behind and through the last head instead, like a
      // stitch's head would
      ...stitchRun(U0, 0, U.riseFrom, U.legATop, same(0)).filter(every(2)),
      ...step.a,
      outA,
      ...twist.a,
      ...head.filter(every(2)),
      ...twist.b,
      outB,
      ...step.b,
      ...stitchRun(U0, 0, U.legBTop, U.legsTo, same(0)).filter(every(2, 1)),
      // out under the last head's front loop, to go in under both its loops
      [0.05, 0.85, 0.35],
    ]
  } else {
    const links = SPECS[above].turnLinks
    const vE = HU - 0.4
    // down behind from the last head, along behind toward where another
    // stitch would go, then up behind and through the last head
    const rise: V3[] = [
      ...stitchRun(U0, -1, U.legsTo + 2, U.S - 1, same(0)).filter(every(2)),
      [0.12, vE, -0.6],
      [0.3, vE + 0.02, -0.58],
    ]
    if (links === 1) {
      // One loop, shaped like single crochet's, but as tall as the row
      // it starts.
      const OUT_S = 0.52
      const OUT_V = HU + 0.58 * HX
      const shiftOut = (p: V3): V3 => [p[0] - (legA[0] + legB[0]) / 2 + OUT_S, OUT_V, p[2]]
      const outA = shiftOut(legA)
      const outB = shiftOut(legB)
      const step = twistedLegs(legA, legB, outA, outB, 3)
      const twist = twistedLegs(outA, outB, head[0], head[head.length - 1], 5)
      controls = [
        ...rise,
        [0.32, HU - 0.18, -0.36],
        [0.27, HU - 0.02, 0.02],
        ...step.a,
        outA,
        ...twist.a,
        ...head.filter(every(2)),
        ...twist.b,
        outB,
        ...step.b,
        // back down through the last head, and out under its front loop
        [0.09, HU + 0.12, -0.12],
        [0.06, HU - 0.1, 0.05],
        [0.05, HU - 0.15, 0.35],
      ]
    } else {
      controls = [...rise, ...verticalChain({ base: [0.3, HU + 0.1], column: 0.62, out: 1, links, head, twist: Math.PI })]
    }
    controls.push(...leadIn(X).map(turned(HU)))
  }
  controls = controls.map(leaned(turnLean(HU, HX)))
  const P = sampleOpen(before, controls, after, spacing)
  // copies of this same turn two rows up and down, at this same end
  const copies = (Q: Pts) => {
    const out: number[] = []
    for (let i = 0; i < Q.length; i += 3) out.push(Q[i], Q[i + 1] + HU + HX, Q[i + 2], Q[i], Q[i + 1] - HU - HX, Q[i + 2])
    return out
  }
  const others = (Q: Pts) => [...fixedPts, ...copies(Q)]
  const seed = openClearance(P, before, after, others(P), Math.PI * 0.05)
  console.error(`${below}>${above} turn, seed clearance`, seed, "points", P.length / 3)
  relaxOpen(P, before, after, others, startRadius(seed.d))
  console.error(`${below}>${above} turn, relaxed`, openClearance(P, before, after, others(P), Math.PI * TARGET_RADIUS))
  return { P }
}

// Row 1's turning chain, from the chain: in row 1's frame, with its first
// stitch (stitch 0) worked into chain loop 0 and the loop on the hook as
// chain loop 1.
function chainTurn(kind: Kind, rowTwoTurn: Pts | null): TurnResult {
  const X = units[kind].onChain
  const above = units[kind].onSelf
  const H = X.H
  const rowTwoEnd = turned(H)
  const spacing = X.segmentLength()
  const before = [-2, -1, 0].flatMap((loop) => CHAIN_STITCH.map((p) => chainLoop(loop)(p)))
  const after = [...stitchRun(X, 0, X.begin, X.S - 1, same(0)), ...whole(X, [1, 2, 3], same(0))]
  const fixedPts = flat([
    // row 2, which ends above this end of row 1, then turns
    ...whole(above, [-4, -3, -2], rowTwoEnd),
    ...stitchRun(above, -1, 0, above.legsTo, rowTwoEnd),
    ...(rowTwoTurn ? Array.from({ length: rowTwoTurn.length / 3 }, (_, i) => rowTwoEnd(at(rowTwoTurn, i))) : []),
  ])
  // the loop on the hook, upright
  const hookLoop = (p: V3): V3 => [OLD_CHAIN_SHIFT - (p[0] + 1), p[1] - CHAIN_DROP, p[2]]
  const links = SPECS[kind].turnLinks
  // The head's height above single crochet's, which the hand-shaped
  // single crochet turn is stretched by.
  const lift = (p: V3): V3 => (p[1] > 0.25 ? [p[0], 0.25 + ((p[1] - 0.25) * (H + 0.11)) / 1.11, p[2]] : p)
  let controls: V3[]
  if (links === 1) {
    const head = turnHead(X, same(0))
    controls = [
      // the loop on the hook's first leg, up through the chain's last loop
      ...[0, 2, 4, 6, 8].map((k) => hookLoop(CHAIN_STITCH[k])),
      // standing up beside row 1's first stitch
      ...([
        [-0.44, 0.25, 0.26],
        [-0.38, 0.6, 0.2],
        [-0.31, 0.88, 0.14],
      ] as V3[]).map(lift),
      ...head.filter(every(2)),
      // second leg down behind the first, around it, and back down in
      // front of the chain, to go back through the chain's last loop
      ...([
        [-0.38, 0.8, -0.22],
        [-0.6, 0.6, -0.12],
        [-0.75, 0.4, 0.15],
        [-0.72, 0.15, 0.42],
        [-0.66, -0.15, 0.42],
        [-0.58, -0.38, 0.35],
      ] as V3[]).map(lift),
      ...[40, 42, 44, 46, 48].map((k) => hookLoop(CHAIN_STITCH[k])),
      ...leadIn(X),
    ]
  } else {
    // More than one loop: the loop on the hook stands up off the end of
    // the chain, the rest stacked on it, beside row 1's first stitch.
    const head = turnHead(X, same(0))
    controls = [
      ...verticalChain({ base: [-0.2, -0.3], column: -0.62, out: -1, links, head, twist: 0 }),
      ...leadIn(X),
    ]
  }
  controls = controls.map(leaned(chainTurnLean(H)))
  // A standing chain packs its loops tight, so it's sampled a little more
  // finely, to keep a smooth curve through the samples from cutting
  // corners close to other strands.
  const P = sampleOpen(before, controls, after, links > 1 ? spacing * 0.85 : spacing)
  const others = () => fixedPts
  const seed = openClearance(P, before, after, fixedPts, Math.PI * 0.05)
  console.error(`chain>${kind} turn, seed clearance`, seed, "points", P.length / 3)
  // A standing chain's last loop, which row 1's first stitch is pulled
  // through, is drawn hard toward the chain by everything below it; held
  // closer to its shape, it stays on that stitch instead of being pulled
  // off over the stitch's legs.
  relaxOpen(P, before, after, others, startRadius(seed.d), links > 1 ? SHAPE_PULL : undefined)
  console.error(`chain>${kind} turn, relaxed`, openClearance(P, before, after, fixedPts, Math.PI * TARGET_RADIUS))
  return { P }
}

const turns: Record<string, Pts> = {}
const chainTurns: Record<string, Pts> = {}
const toPts = (pts: V3[]) => new Float64Array(pts.flat())
for (const below of active) {
  for (const above of active) {
    const key = `${below}>${above}`
    const wanted = onlyTurns ? onlyTurns.includes(key) : toBuild.has(below) || toBuild.has(above)
    if (wanted || !existing?.TURNS[key]) turns[key] = rowTurn(below, above).P
    else turns[key] = toPts(existing.TURNS[key])
  }
}
for (const kind of active) {
  const wanted = onlyTurns ? onlyTurns.includes(`chain>${kind}`) : toBuild.has(kind)
  if (wanted || !existing?.CHAIN_TURNS[kind]) chainTurns[kind] = chainTurn(kind, turns[`${kind}>${kind}`]).P
  else chainTurns[kind] = toPts(existing.CHAIN_TURNS[kind])
}

// ---------------------------------------------------------------------
// Output

const f = (n: number) => (Math.abs(n) < 0.0005 ? "0" : n.toFixed(3))
const list = (P: Pts, indent: string) => {
  const lines: string[] = []
  for (let k = 0; k < P.length / 3; k++) lines.push(`${indent}[${f(P[3 * k])}, ${f(P[3 * k + 1])}, ${f(P[3 * k + 2])}],`)
  return `[\n${lines.join("\n")}\n${indent.slice(2)}]`
}

const shapeEntries = active.map((kind) => {
  const { onSelf, onChain } = units[kind]
  const marks = new Unit(kind)
  return `  ${kind}: {
    height: ${onSelf.H},
    begin: ${marks.begin},
    entry: ${marks.entry},
    legsTo: ${marks.legsTo},
    stitch: ${list(onSelf.P, "      ")},
    onChain: ${list(onChain.P, "      ")},
    on: {
${Object.entries(onRow[kind])
  .map(([below, u]) => `      ${below}: ${list(u!.P, "        ")},`)
  .join("\n")}
    },
  },`
}).join("\n")
const turnEntries = Object.entries(turns)
  .map(([key, P]) => `  "${key}": ${list(P, "    ")},`)
  .join("\n")
const chainTurnEntries = Object.entries(chainTurns)
  .map(([key, P]) => `  ${key}: ${list(P, "    ")},`)
  .join("\n")

writeFileSync(
  existingPath,
  `// Worked stitch yarn paths, generated by scripts/relax-stitches.ts.
// Regenerate rather than hand-editing: the points are tuned so no strand
// passes through another.
//
// Each stitch is in a unit frame where 1 = one stitch width: s along the
// row in the working direction, v up (the hole the stitch is worked into
// is at v = 0, the next row's hole at v = height), w toward the row's
// front. \`stitch\` is worked into a row of the same stitch; \`onChain\` is
// the first row, worked under the top strand of each chain loop; and
// \`on\` has it worked into rows of each other stitch.
//
// Landmarks along a stitch's samples: \`begin\` is where its own yarn
// starts (everything before that is the last stitch's head coming down
// from it), at its first wrap round the hook for stitches taller than
// single crochet; \`entry\` is where its path first reaches behind the
// hole; and \`legsTo\` where its head's second leg has come back down
// through the loops under the head.

type Local = [number, number, number]

export type WorkedStitch = "sc" | "hdc" | "dc" | "tr"

export interface StitchShape {
  height: number
  begin: number
  entry: number
  legsTo: number
  stitch: Local[]
  onChain: Local[]
  on: Partial<Record<WorkedStitch, Local[]>>
}

export const STITCH_SHAPES = {
${shapeEntries}
} as Record<WorkedStitch, StitchShape>

// Chain and turn between rows, keyed "below>above": from the last stitch
// of a row (after its sample \`legsTo\`) to the first stitch of the next
// (at its sample \`begin\`), in the frame of the row just finished with
// its last stitch as stitch -1, so this starts at s = 0.
export const TURNS: Record<string, Local[]> = {
${turnEntries}
}

// Row 1's turning chain, keyed by row 1's stitch: the chain's last loops
// standing up, from the end of the chain's last worked loop to row 1's
// first stitch (at its sample \`begin\`), in row 1's frame with its first
// stitch as stitch 0.
export const CHAIN_TURNS = {
${chainTurnEntries}
} as Record<WorkedStitch, Local[]>
`
)
console.error("wrote src/stitchShapes.ts")
