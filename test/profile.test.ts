import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { flatSlabs, latheProfile, pieceExtent, SCENE_UNITS_PER_INCH, STITCHES_PER_INCH_ASSUMED } from "../src/profile"
import { ringRadius } from "../src/roundProfile"
import { plainBlock } from "../src/types"
import type { Piece } from "../src/types"

const SPACING = SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED

function pieceOf(construction: "round" | "flat", ...stitchCounts: number[]): Piece {
  return {
    construction,
    rows: stitchCounts.map((count) => ({ id: `${count}`, blocks: [plainBlock("sc", count)] })),
  }
}

describe("latheProfile", () => {
  it("starts at the cinched magic ring, not a single center point", () => {
    const results = evaluatePiece(pieceOf("round", 6, 12))
    const points = latheProfile(results)
    expect(points[0]).toEqual({ x: ringRadius(6) * SPACING, y: 0 })
  })

  it("turns a bigger stitch count into a bigger radius", () => {
    const results = evaluatePiece(pieceOf("round", 6, 24))
    const points = latheProfile(results)
    // point 1 is the 6-stitch row, point 2 is the 24-stitch row
    expect(points[2].x).toBeGreaterThan(points[1].x)
  })

  it("lies flat while each round adds about 2 pi stitch heights of stitches", () => {
    // 6, 12, 18 single crochet: the classic flat circle
    const points = latheProfile(evaluatePiece(pieceOf("round", 6, 12, 18)))
    for (const p of points) expect(p.y).toBeCloseTo(0, 5)
    // each round one stitch height further out than the last
    expect(points[2].x - points[1].x).toBeCloseTo(SPACING, 5)
    expect(points[3].x - points[2].x).toBeCloseTo(SPACING, 5)
  })

  it("turns straight down into a wall for a round with no increases", () => {
    const points = latheProfile(evaluatePiece(pieceOf("round", 6, 12, 12)))
    expect(Math.abs(points[3].x - points[2].x)).toBeLessThan(0.1 * SPACING)
    expect(points[3].y).toBeLessThan(points[2].y - 0.99 * SPACING)
  })

  it("draws back in for a round of decreases, and cups round 1 with too few stitches to lie flat", () => {
    const points = latheProfile(evaluatePiece(pieceOf("round", 6, 12, 6)))
    expect(points[3].x).toBeLessThan(points[2].x)
    const cupped = latheProfile(evaluatePiece(pieceOf("round", 3)))
    expect(cupped[1].y).toBeLessThan(0)
  })

  it("skips a row with no stitches rather than pinching the shape shut", () => {
    const results = evaluatePiece(pieceOf("round", 6, 0, 12))
    const points = latheProfile(results)
    // the ring, then the 6-row, then the 12-row: the empty row contributes nothing
    expect(points).toHaveLength(3)
  })

  it("never produces fewer than two points, even for an empty piece", () => {
    expect(latheProfile([]).length).toBeGreaterThanOrEqual(2)
  })
})

describe("flatSlabs", () => {
  it("stacks slabs upward without overlapping", () => {
    const results = evaluatePiece(pieceOf("flat", 10, 10, 10))
    const slabs = flatSlabs(results)
    expect(slabs).toHaveLength(3)
    // each slab's bottom edge should sit right where the previous one's top edge is
    for (let i = 1; i < slabs.length; i++) {
      const prevTop = slabs[i - 1].centerY + slabs[i - 1].height / 2
      const thisBottom = slabs[i].centerY - slabs[i].height / 2
      expect(thisBottom).toBeCloseTo(prevTop, 10)
    }
  })

  it("gives a wider row a wider slab", () => {
    const results = evaluatePiece(pieceOf("flat", 10, 20))
    const slabs = flatSlabs(results)
    expect(slabs[1].width).toBeGreaterThan(slabs[0].width)
  })
})

describe("pieceExtent", () => {
  it("reports a larger 'across' for a flat row than a round row of the same stitch count", () => {
    // flat width is the stitch count directly; round radius divides by 2*pi,
    // so the same count reads much narrower across once it's wrapped into a circle.
    const round = pieceExtent(evaluatePiece(pieceOf("round", 24)), "round")
    const flat = pieceExtent(evaluatePiece(pieceOf("flat", 24)), "flat")
    expect(flat.across).toBeGreaterThan(round.across)
  })

  it("falls back to a small non-zero extent for an empty piece", () => {
    const extent = pieceExtent([], "round")
    expect(extent.across).toBeGreaterThan(0)
    expect(extent.height).toBeGreaterThan(0)
  })

  it("reaches down far enough for a cinched round piece's hanging tails", () => {
    const extent = pieceExtent(evaluatePiece(pieceOf("round", 6, 12)), "round")
    expect(extent.bottom).toBeLessThanOrEqual(-2.7 * SPACING)
    expect(extent.bottom + extent.height).toBeGreaterThan(0)
  })
})
