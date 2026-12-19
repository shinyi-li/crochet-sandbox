import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { flatChainPaths, flatStitchPlacements, roundStitchPlacements, stitchSpacing } from "../src/stitchPlacements"
import { increaseBlock, plainBlock } from "../src/types"
import type { Block, Piece, StitchType } from "../src/types"

function pieceOf(construction: "round" | "flat", ...stitchCounts: number[]): Piece {
  return {
    construction,
    rows: stitchCounts.map((count) => ({ id: `${count}`, blocks: [plainBlock("sc", count)] })),
  }
}

// Flat pieces of rows still drawn with placeholder loops and posts (ones
// with increases), for the tests about those placements. Each count must
// be even: every stitch is one of an increase's two.
function placeholderPiece(...stitchCounts: number[]): Piece {
  return {
    construction: "flat",
    rows: stitchCounts.map((count) => ({ id: `${count}`, blocks: [increaseBlock("hdc", count / 2)] })),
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

  it("posts the first row's stitches down to the magic circle center", () => {
    const results = evaluatePiece(pieceOf("round", 6))
    for (const p of roundStitchPlacements(results)) {
      // 0 times a negative cosine can land on -0 in floating point, which
      // is the same point as 0 but not === it, so compare magnitude.
      expect(Math.hypot(p.postTo!.x, p.postTo!.y, p.postTo!.z)).toBeCloseTo(0, 10)
    }
  })

  it("posts a later row down to the row below's own radius and height, not the center", () => {
    const results = evaluatePiece(pieceOf("round", 6, 12))
    const secondRow = roundStitchPlacements(results).slice(6)
    for (const p of secondRow) {
      expect(p.postTo).not.toBeNull()
      const postRadius = Math.hypot(p.postTo!.x, p.postTo!.z)
      expect(postRadius).toBeGreaterThan(0)
      expect(p.postTo!.y).toBeLessThan(p.position.y)
    }
  })
})

describe("flatStitchPlacements", () => {
  it("produces exactly one placement per stitch", () => {
    const results = evaluatePiece(placeholderPiece(10, 14))
    expect(flatStitchPlacements(results)).toHaveLength(10 + 14)
  })

  it("centers a row's stitches around x = 0", () => {
    const results = evaluatePiece(placeholderPiece(10))
    const xs = flatStitchPlacements(results).map((p) => p.position.x)
    const span = Math.max(...xs) - Math.min(...xs)
    const center = (Math.max(...xs) + Math.min(...xs)) / 2
    expect(center).toBeCloseTo(0, 5)
    expect(span).toBeGreaterThan(0)
  })

  it("stacks rows upward without overlapping", () => {
    const results = evaluatePiece(placeholderPiece(10, 10))
    const placements = flatStitchPlacements(results)
    const rowOneY = placements[0].position.y
    const rowTwoY = placements[placements.length - 1].position.y
    expect(rowTwoY).toBeGreaterThan(rowOneY)
  })

  it("posts row 1 down to the foundation chain's height, below the row itself", () => {
    const results = evaluatePiece(placeholderPiece(10))
    for (const p of flatStitchPlacements(results)) {
      expect(p.postTo).toEqual({ x: p.position.x, y: -stitchSpacing(), z: 0 })
    }
  })
})

// Rows of plain stitches, or a block of any shaping.
function flatPiece(...rows: ([StitchType, number] | Block)[]): Piece {
  return {
    construction: "flat",
    rows: rows.map((row, i) => ({ id: `${i}`, blocks: [Array.isArray(row) ? plainBlock(row[0], row[1]) : row] })),
  }
}

describe("flatChainPaths", () => {
  it("adds a starting chain under a piece that begins with worked stitches", () => {
    const results = evaluatePiece(placeholderPiece(12, 12))
    const paths = flatChainPaths(results)
    expect(paths).toHaveLength(1)
    // a continuous yarn path samples many points per link, not 1:1 with
    // stitch count the way the old discrete placements did
    expect(paths[0].length).toBeGreaterThan(12)
  })

  it("sits that starting chain below row 1, apart from its hanging tails", () => {
    const results = evaluatePiece(placeholderPiece(12))
    const [path] = flatChainPaths(results)
    const row1Y = flatStitchPlacements(results)[0].position.y
    const chainTop = Math.max(...path.map((p) => p.y))
    expect(chainTop).toBeLessThan(row1Y)
  })

  it("draws a row of only chains as one chain, with no second chain or loops on top", () => {
    const results = evaluatePiece(flatPiece(["ch", 3]))
    expect(flatChainPaths(results)).toHaveLength(1)
    expect(flatStitchPlacements(results)).toHaveLength(0)
  })

  it("works the next row into a starting chain row exactly as into the automatic one", () => {
    const chainedFirst = flatStitchPlacements(evaluatePiece(flatPiece(["ch", 6], increaseBlock("hdc", 3))))
    const automatic = flatStitchPlacements(evaluatePiece(flatPiece(increaseBlock("hdc", 3))))
    expect(chainedFirst.map((p) => p.position.y)).toEqual(automatic.map((p) => p.position.y))
    expect(chainedFirst.map((p) => p.postTo)).toEqual(automatic.map((p) => p.postTo))
  })

  it("draws a later chain-only row as its own chain, above the rows below it", () => {
    const results = evaluatePiece(flatPiece(increaseBlock("hdc", 3), ["ch", 6]))
    const paths = flatChainPaths(results)
    expect(paths).toHaveLength(2)
    const rowY = flatStitchPlacements(results)[0].position.y
    const later = paths[1].slice(20, 60)
    expect(Math.min(...later.map((p) => p.y))).toBeGreaterThan(rowY - stitchSpacing())
  })

  it("is empty for a piece with no real rows yet", () => {
    expect(flatChainPaths([])).toHaveLength(0)
  })

  it("draws plain rows and their chain as one strand, with no placeholders", () => {
    for (const stitch of ["sc", "hdc", "dc", "tr"] as const) {
      const results = evaluatePiece(flatPiece([stitch, 5], [stitch, 5], [stitch, 5]))
      expect(flatChainPaths(results)).toHaveLength(1)
      expect(flatStitchPlacements(results)).toHaveLength(0)
    }
  })

  it("draws plain rows of different stitches as one strand too", () => {
    const results = evaluatePiece(flatPiece(["sc", 4], ["dc", 4], ["hdc", 4], ["tr", 4]))
    expect(flatChainPaths(results)).toHaveLength(1)
    expect(flatStitchPlacements(results)).toHaveLength(0)
  })

  it("draws the same strand on a starting chain row as on the automatic chain", () => {
    const chained = flatChainPaths(evaluatePiece(flatPiece(["ch", 5], ["sc", 5], ["sc", 5])))
    const automatic = flatChainPaths(evaluatePiece(flatPiece(["sc", 5], ["sc", 5])))
    expect(chained).toEqual(automatic)
  })

  it("draws a row still being made into a chain as yarn, as far as it goes", () => {
    const results = evaluatePiece(flatPiece(["ch", 6], ["sc", 2]))
    const [path] = flatChainPaths(results)
    const chainOnly = flatChainPaths(evaluatePiece(flatPiece(["ch", 6])))[0]
    expect(flatStitchPlacements(results)).toHaveLength(0)
    expect(path.length).toBeGreaterThan(chainOnly.length)
  })

  it("goes back to placeholders for rows past the plain ones", () => {
    const results = evaluatePiece(flatPiece(["sc", 4], increaseBlock("sc", 2)))
    expect(flatChainPaths(results)).toHaveLength(1)
    expect(flatStitchPlacements(results)).toHaveLength(4)
  })

  it("leaves a row wider than its chain as placeholders on a plain chain", () => {
    const results = evaluatePiece(flatPiece(["ch", 3], ["sc", 5]))
    expect(flatChainPaths(results)).toHaveLength(1)
    expect(flatStitchPlacements(results)).toHaveLength(5)
  })
})
