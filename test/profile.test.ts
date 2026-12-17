import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { flatSlabs, latheProfile, pieceExtent, SCENE_UNITS_PER_INCH, STITCHES_PER_INCH_ASSUMED } from "../src/profile"
import { plainBlock } from "../src/types"
import type { Piece } from "../src/types"

function pieceOf(construction: "round" | "flat", ...stitchCounts: number[]): Piece {
  return {
    construction,
    rows: stitchCounts.map((count) => ({ id: `${count}`, blocks: [plainBlock("sc", count)] })),
  }
}

describe("latheProfile", () => {
  it("starts at the center point for a magic-circle start", () => {
    const results = evaluatePiece(pieceOf("round", 6, 12))
    const points = latheProfile(results)
    expect(points[0]).toEqual({ x: 0, y: 0 })
  })

  it("turns a bigger stitch count into a bigger radius", () => {
    const results = evaluatePiece(pieceOf("round", 6, 24))
    const points = latheProfile(results)
    // point 1 is the 6-stitch row, point 2 is the 24-stitch row
    expect(points[2].x).toBeGreaterThan(points[1].x)
  })

  it("matches the circumference math by hand for one row", () => {
    const results = evaluatePiece(pieceOf("round", 24))
    const points = latheProfile(results)
    const expectedRadiusInches = 24 / (2 * Math.PI * STITCHES_PER_INCH_ASSUMED)
    expect(points[1].x).toBeCloseTo(expectedRadiusInches * SCENE_UNITS_PER_INCH, 5)
  })

  it("skips a row with no stitches rather than pinching the shape shut", () => {
    const results = evaluatePiece(pieceOf("round", 6, 0, 12))
    const points = latheProfile(results)
    // center point, then the 6-row, then the 12-row: the empty row contributes nothing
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
})
