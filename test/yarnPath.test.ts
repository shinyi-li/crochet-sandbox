import * as THREE from "three"
import { describe, expect, it } from "vitest"
import {
  chainYarnPath,
  END_TAIL_POINTS,
  flatEndTailPoints,
  flatYarnPath,
  POINTS_PER_STITCH,
  START_TAIL_POINTS,
  YARN_RADIUS_FRACTION,
} from "../src/yarnPath"
import type { WorkedStitch, YarnRow } from "../src/yarnPath"
import { CHAIN_TURNS, STITCH_SHAPES, TURNS } from "../src/stitchShapes"

const ALONG = { x: 1, y: 0, z: 0 }
const FACE = { x: 0, y: 1, z: 0 }
const ORIGIN = { x: 0, y: 0, z: 0 }

// Samples the path the same way the renderer sweeps its tube, then finds
// the closest approach between any two stretches of yarn that aren't
// simply neighbors along the strand. Anything within half a turn of a
// yarn-wide circle along the strand counts as a neighbor: points that
// close are the same bend, like the hairpin into each back bump, not two
// strands touching.
function closestSelfApproach(points: { x: number; y: number; z: number }[], radius: number): number {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)))
  curve.arcLengthDivisions = points.length * 8
  const samples = curve.getSpacedPoints(points.length * 4)
  const step = curve.getLength() / (samples.length - 1)
  const skip = Math.ceil((Math.PI * radius) / step)
  let closest = Infinity
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + skip; j < samples.length; j++) {
      closest = Math.min(closest, samples[i].distanceTo(samples[j]))
    }
  }
  return closest
}

const stitchStart = (i: number) => START_TAIL_POINTS + i * POINTS_PER_STITCH

describe("chainYarnPath", () => {
  it("never passes the yarn through itself, tails included", () => {
    const spacing = 1
    const radius = YARN_RADIUS_FRACTION * spacing
    const points = chainYarnPath(ORIGIN, ALONG, FACE, 5, spacing)
    expect(closestSelfApproach(points, radius)).toBeGreaterThanOrEqual(radius * 2 * 0.95)
  })

  it("runs each stitch's legs from behind the chain out to its front", () => {
    const points = chainYarnPath(ORIGIN, ALONG, FACE, 4, 1)
    for (let i = 0; i < 4; i++) {
      expect(points[stitchStart(i)].z).toBeLessThan(0)
      expect(points[stitchStart(i) + 12].z).toBeGreaterThan(0)
    }
  })

  it("advances one stitch length per stitch along the chain", () => {
    const points = chainYarnPath(ORIGIN, ALONG, FACE, 4, 0.5)
    expect(points[stitchStart(3)].x - points[stitchStart(0)].x).toBeCloseTo(3 * 0.5, 10)
  })

  it("leaves a tail hanging down off each end of the chain", () => {
    const points = chainYarnPath(ORIGIN, ALONG, FACE, 4, 1)
    expect(points).toHaveLength(START_TAIL_POINTS + 4 * POINTS_PER_STITCH + END_TAIL_POINTS)

    const chain = points.slice(START_TAIL_POINTS, points.length - END_TAIL_POINTS)
    const lowestChain = Math.min(...chain.map((p) => p.y))
    const first = points[0]
    const last = points[points.length - 1]
    expect(first.y).toBeLessThan(lowestChain - 0.5)
    expect(last.y).toBeLessThan(lowestChain - 0.5)
    // Off either end, not dangling from the middle.
    expect(first.x).toBeLessThan(Math.min(...chain.map((p) => p.x)))
    expect(last.x).toBeGreaterThan(Math.max(...chain.map((p) => p.x)))
  })

  it("keeps the stitches themselves close to the chain's centerline", () => {
    const points = chainYarnPath(ORIGIN, ALONG, FACE, 5, 1)
    for (const p of points.slice(START_TAIL_POINTS, points.length - END_TAIL_POINTS)) {
      expect(Math.abs(p.y)).toBeLessThanOrEqual(0.6)
      expect(Math.abs(p.z)).toBeLessThanOrEqual(0.6)
    }
  })

  it("returns nothing for zero or negative links", () => {
    expect(chainYarnPath(ORIGIN, ALONG, FACE, 0, 1)).toHaveLength(0)
    expect(chainYarnPath(ORIGIN, ALONG, FACE, -2, 1)).toHaveLength(0)
  })

  it("translates with an arbitrary start point", () => {
    const start = { x: 2, y: 3, z: -1 }
    const atOrigin = chainYarnPath(ORIGIN, ALONG, FACE, 2, 1)
    const moved = chainYarnPath(start, ALONG, FACE, 2, 1)
    expect(moved[20].x - atOrigin[20].x).toBeCloseTo(2, 10)
    expect(moved[20].y - atOrigin[20].y).toBeCloseTo(3, 10)
    expect(moved[20].z - atOrigin[20].z).toBeCloseTo(-1, 10)
  })
})

const KINDS: WorkedStitch[] = ["sc", "hdc", "dc", "tr"]
const rowsOf = (kind: WorkedStitch, counts: number[]): YarnRow[] => counts.map((count) => ({ kind, count }))

describe("flatYarnPath", () => {
  // Strands are settled apart at their sample points, and the smooth tube
  // drawn through them can cut up to about a third of the yarn's width
  // closer between samples, mostly where the head's legs bend sharply
  // into it (where each stitch leans to stack straight, src/stitchLean.ts)
  // and where row 1 squeezes under the chain's top strands. Real yarn
  // squashes that much; a strand passing through another would show as a
  // near-zero approach instead.
  it.each(KINDS)("never passes the yarn through itself, across rows and turns (%s)", (kind) => {
    const radius = YARN_RADIUS_FRACTION
    for (const counts of [[4], [4, 4, 4], [4, 4, 2], [1, 1]]) {
      const n = Math.max(...counts)
      const points = flatYarnPath(ORIGIN, 1, n, rowsOf(kind, counts))
      expect(closestSelfApproach(points, radius)).toBeGreaterThanOrEqual(radius * 2 * 0.65)
    }
  })

  // Each stitch is settled against whatever row it's worked into, but a
  // turning chain only against rows worked into their own kind, so where
  // the stitch changes every row, a turn can press into the row it comes
  // off by up to about half the yarn's width. Yarn squashes that much;
  // what this guards against is a strand passing through another.
  it("never passes the yarn through itself where rows of different stitches meet", () => {
    const radius = YARN_RADIUS_FRACTION
    for (const below of KINDS) {
      for (const above of KINDS) {
        if (below === above) continue
        const rows: YarnRow[] = [
          { kind: below, count: 3 },
          { kind: above, count: 3 },
          { kind: below, count: 3 },
        ]
        expect(closestSelfApproach(flatYarnPath(ORIGIN, 1, 3, rows), radius)).toBeGreaterThanOrEqual(radius * 2 * 0.5)
      }
    }
  })

  it.each(KINDS)("is one unbroken strand, with no jumps between stitches, rows or turns (%s)", (kind) => {
    const points = flatYarnPath(ORIGIN, 1, 5, rowsOf(kind, [5, 5, 3]))
    // The loose tails at either end are drawn with sparser points.
    for (let i = START_TAIL_POINTS + 1; i < points.length - flatEndTailPoints(kind); i++) {
      const p = points[i - 1]
      const q = points[i]
      expect(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)).toBeLessThan(0.4)
    }
  })

  it("starts with the same chain a chain on its own would be", () => {
    const chain = chainYarnPath(ORIGIN, ALONG, FACE, 4, 1)
    const chainPart = START_TAIL_POINTS + 4 * POINTS_PER_STITCH
    for (const kind of KINDS) {
      const worked = flatYarnPath(ORIGIN, 1, 4, rowsOf(kind, [4]))
      expect(worked.slice(0, chainPart)).toEqual(chain.slice(0, chainPart))
    }
  })

  it.each(KINDS)("builds each row on top of the last, finishing where the last stitch made is (%s)", (kind) => {
    const one = flatYarnPath(ORIGIN, 1, 4, rowsOf(kind, [4]))
    const two = flatYarnPath(ORIGIN, 1, 4, rowsOf(kind, [4, 4]))
    const top = (pts: typeof one) => Math.max(...pts.map((p) => p.y))
    expect(top(two)).toBeGreaterThan(top(one) + 0.8)
    // Adding a row keeps everything already made exactly where it was.
    const madeBeforeTail = one.length - flatEndTailPoints(kind)
    expect(two.slice(0, madeBeforeTail)).toEqual(one.slice(0, madeBeforeTail))
  })

  // Turning at every row flips which way the stitches face, so any lean
  // in them would zigzag the piece from side to side; equal rows should
  // instead stack straight up, each centered over the one below. (Before
  // each stitch leaned to center itself they were off by a quarter to a
  // half of a stitch width; what's left is where the head's legs angle
  // into it.)
  it.each(KINDS)("stacks rows of equal width straight up, not zigzagging (%s)", (kind) => {
    const n = 4
    const centers: number[] = []
    for (let rows = 1; rows <= 5; rows++) {
      const before = rows === 1 ? null : flatYarnPath(ORIGIN, 1, n, rowsOf(kind, Array(rows - 1).fill(n)))
      const now = flatYarnPath(ORIGIN, 1, n, rowsOf(kind, Array(rows).fill(n)))
      // just this row's stitches, without the turning chain before them
      const turn = rows === 1 ? CHAIN_TURNS[kind] : TURNS[`${kind}>${kind}`]
      const from = (before ? before.length - flatEndTailPoints(kind) : START_TAIL_POINTS + n * POINTS_PER_STITCH) + turn.length
      const row = now.slice(from, now.length - flatEndTailPoints(kind))
      // the whole stitches in the middle, not the first and last, which
      // are only partly this row's
      const shape = STITCH_SHAPES[kind]
      const start = shape.stitch.length - shape.begin
      const middle = row.slice(start, start + (n - 2) * shape.stitch.length)
      centers.push(middle.reduce((sum, p) => sum + p.x, 0) / middle.length)
    }
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(0.12)
  })

  it("stacks taller stitches taller", () => {
    const top = (kind: WorkedStitch) => Math.max(...flatYarnPath(ORIGIN, 1, 4, rowsOf(kind, [4, 4])).map((p) => p.y))
    expect(top("hdc")).toBeGreaterThan(top("sc") + 0.4)
    expect(top("dc")).toBeGreaterThan(top("hdc") + 1)
    expect(top("tr")).toBeGreaterThan(top("dc") + 1.5)
  })

  it.each(KINDS)("works row 1 back along the chain and row 2 back the other way (%s)", (kind) => {
    const rowEndX = (counts: number[]) => {
      const pts = flatYarnPath(ORIGIN, 1, 6, rowsOf(kind, counts))
      return pts[pts.length - flatEndTailPoints(kind) - 1].x
    }
    // Row 1 ends near the chain's starting end, row 2 near its far end.
    expect(rowEndX([6])).toBeLessThan(1.5)
    expect(rowEndX([6, 6])).toBeGreaterThan(4.5)
  })

  it.each(KINDS)("draws a row in progress only as far as it has been made (%s)", (kind) => {
    const partial = flatYarnPath(ORIGIN, 1, 6, rowsOf(kind, [6, 2]))
    const full = flatYarnPath(ORIGIN, 1, 6, rowsOf(kind, [6, 6]))
    expect(partial.length).toBeLessThan(full.length)
    const made = partial.length - flatEndTailPoints(kind)
    expect(partial.slice(0, made)).toEqual(full.slice(0, made))
  })
})
