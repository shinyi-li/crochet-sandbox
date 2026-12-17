import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { flatStitchPlacements, roundStitchPlacements } from "../src/stitchPlacements"
import { plainBlock } from "../src/types"
import type { Piece } from "../src/types"

function pieceOf(construction: "round" | "flat", ...stitchCounts: number[]): Piece {
  return {
    construction,
    rows: stitchCounts.map((count) => ({ id: `${count}`, blocks: [plainBlock("sc", count)] })),
  }
}

describe("roundStitchPlacements", () => {
  it("produces exactly one placement per stitch, not per row", () => {
    const results = evaluatePiece(pieceOf("round", 6, 12))
    expect(roundStitchPlacements(results)).toHaveLength(6 + 12)
  })

  it("places every stitch in a row at the same height and radius from center", () => {
    const results = evaluatePiece(pieceOf("round", 12))
    const placements = roundStitchPlacements(results)
    const ys = placements.map((p) => p.position.y)
    const radii = placements.map((p) => Math.hypot(p.position.x, p.position.z))
    expect(new Set(ys.map((y) => y.toFixed(6))).size).toBe(1)
    expect(new Set(radii.map((r) => r.toFixed(6))).size).toBe(1)
  })

  it("skips a row with no stitches", () => {
    const results = evaluatePiece(pieceOf("round", 6, 0, 12))
    expect(roundStitchPlacements(results)).toHaveLength(6 + 12)
  })

  it("gives each placement a unit-length outward vector", () => {
    const results = evaluatePiece(pieceOf("round", 8))
    for (const p of roundStitchPlacements(results)) {
      const len = Math.hypot(p.outward.x, p.outward.y, p.outward.z)
      expect(len).toBeCloseTo(1, 5)
    }
  })
})

describe("flatStitchPlacements", () => {
  it("produces exactly one placement per stitch", () => {
    const results = evaluatePiece(pieceOf("flat", 10, 14))
    expect(flatStitchPlacements(results)).toHaveLength(10 + 14)
  })

  it("centers a row's stitches around x = 0", () => {
    const results = evaluatePiece(pieceOf("flat", 10))
    const xs = flatStitchPlacements(results).map((p) => p.position.x)
    const span = Math.max(...xs) - Math.min(...xs)
    const center = (Math.max(...xs) + Math.min(...xs)) / 2
    expect(center).toBeCloseTo(0, 5)
    expect(span).toBeGreaterThan(0)
  })

  it("stacks rows upward without overlapping", () => {
    const results = evaluatePiece(pieceOf("flat", 10, 10))
    const placements = flatStitchPlacements(results)
    const rowOneY = placements[0].position.y
    const rowTwoY = placements[placements.length - 1].position.y
    expect(rowTwoY).toBeGreaterThan(rowOneY)
  })
})
