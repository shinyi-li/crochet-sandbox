import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { OPEN_RING_RADIUS, ringRadius } from "../src/roundProfile"
import { flatChainPaths, flatStitchPlacements, roundStitchPlacements, roundYarnPaths, stitchSpacing } from "../src/stitchPlacements"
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

// Round pieces whose rounds are all increases, so still drawn with
// placeholder loops and posts. Each count must be even.
function placeholderRound(...stitchCounts: number[]): Piece {
  return {
    construction: "round",
    rows: stitchCounts.map((count, i) => ({ id: `${i}`, blocks: count === 0 ? [] : [increaseBlock("sc", count / 2)] })),
  }
}

describe("roundStitchPlacements", () => {
  it("produces exactly one placement per stitch, not per row", () => {
    const results = evaluatePiece(placeholderRound(6, 12))
    expect(roundStitchPlacements(results)).toHaveLength(6 + 12)
  })

  it("leaves no placeholders for a plain round 1, which is drawn as yarn in the ring", () => {
    expect(roundStitchPlacements(evaluatePiece(pieceOf("round", 6)))).toHaveLength(0)
    expect(roundStitchPlacements(evaluatePiece(pieceOf("round", 6, 12)))).toHaveLength(12)
  })

  it("places every stitch in a row at the same height and radius from center", () => {
    const results = evaluatePiece(placeholderRound(12))
    const placements = roundStitchPlacements(results)
    const ys = placements.map((p) => p.position.y)
    const radii = placements.map((p) => Math.hypot(p.position.x, p.position.z))
    expect(new Set(ys.map((y) => y.toFixed(6))).size).toBe(1)
    expect(new Set(radii.map((r) => r.toFixed(6))).size).toBe(1)
  })

  it("skips a row with no stitches", () => {
    const results = evaluatePiece(placeholderRound(6, 0, 12))
    expect(roundStitchPlacements(results)).toHaveLength(6 + 12)
  })

  it("gives each placement unit-length outward and up vectors, square to each other", () => {
    const results = evaluatePiece(placeholderRound(8, 8))
    for (const p of roundStitchPlacements(results)) {
      expect(Math.hypot(p.outward.x, p.outward.y, p.outward.z)).toBeCloseTo(1, 5)
      expect(Math.hypot(p.up.x, p.up.y, p.up.z)).toBeCloseTo(1, 5)
      expect(p.outward.x * p.up.x + p.outward.y * p.up.y + p.outward.z * p.up.z).toBeCloseTo(0, 5)
    }
  })

  it("posts round 1's stitches down to the cinched magic ring", () => {
    const results = evaluatePiece(placeholderRound(6))
    const sp = stitchSpacing()
    for (const p of roundStitchPlacements(results)) {
      expect(Math.hypot(p.postTo!.x, p.postTo!.z)).toBeCloseTo(ringRadius(6) * sp, 10)
      expect(p.postTo!.y).toBeCloseTo(0, 10)
    }
  })

  it("posts a later round down to the round below's own radius and height", () => {
    const results = evaluatePiece(placeholderRound(6, 12, 12))
    const placements = roundStitchPlacements(results)
    const radiusOf = (p: { x: number; z: number }) => Math.hypot(p.x, p.z)
    const second = placements.slice(6, 18)
    const third = placements.slice(18)
    for (const p of third) {
      expect(radiusOf(p.postTo!)).toBeCloseTo(radiusOf(second[0].position), 6)
      expect(p.postTo!.y).toBeCloseTo(second[0].position.y, 6)
      // a round without increases hangs straight down below the one before
      expect(p.position.y).toBeLessThan(p.postTo!.y)
    }
  })
})

describe("roundYarnPaths", () => {
  const sp = stitchSpacing()

  it("shows an open magic ring before round 1 has any stitches", () => {
    for (const piece of [{ construction: "round" as const, rows: [] }, pieceOf("round", 0)]) {
      const paths = roundYarnPaths(evaluatePiece(piece))
      expect(paths).toHaveLength(1)
      const radii = paths[0].map((p) => Math.hypot(p.x, p.z) / sp)
      // a loop of yarn round the middle, with both ends trailing off past it
      expect(Math.min(...radii)).toBeGreaterThan(OPEN_RING_RADIUS * 0.9)
      expect(radii[0]).toBeGreaterThan(OPEN_RING_RADIUS * 1.5)
      expect(radii[radii.length - 1]).toBeGreaterThan(OPEN_RING_RADIUS * 1.5)
    }
  })

  const plainRounds = (kind: "sc" | "hdc" | "dc" | "tr", ...counts: number[]): Piece => ({
    construction: "round",
    rows: counts.map((n, i) => ({ id: `${i}`, blocks: [plainBlock(kind, n)] })),
  })
  const radius = (p: { x: number; z: number }) => Math.hypot(p.x, p.z) / sp
  // no jumps where the parts of the strand meet (the tails' own points,
  // at either end, are drawn loosely, a spline smoothing them)
  const continuous = (path: { x: number; y: number; z: number }[]) => {
    for (let i = 4; i < path.length - 4; i++) {
      const step = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, path[i].z - path[i - 1].z)
      expect(step).toBeLessThan(0.7 * sp)
    }
  }

  it("works round 1 into the ring while it's still open, before the tail is pulled", () => {
    for (const n of [1, 6]) {
      const paths = roundYarnPaths(evaluatePiece(plainRounds("sc", n)))
      expect(paths).toHaveLength(1)
      const path = paths[0]
      // the tail comes in from outside the loop, and the working yarn
      // leaves the last stitch outward too
      expect(radius(path[0])).toBeGreaterThan(OPEN_RING_RADIUS * 1.5)
      expect(radius(path[path.length - 1])).toBeGreaterThan(OPEN_RING_RADIUS * 1.3)
      // the loop is all there, at its open size, bare where there are no
      // stitches yet
      const onRing = path.filter((p) => Math.abs(radius(p) - OPEN_RING_RADIUS) < 0.02 && Math.abs(p.y) < 0.02 * sp)
      expect(onRing.length).toBeGreaterThan(40)
      continuous(path)
    }
  })

  it("grows the open ring to fit more stitches than it holds", () => {
    const path = roundYarnPaths(evaluatePiece(plainRounds("dc", 20)))[0]
    const ring = Math.max(...path.filter((p) => Math.abs(p.y) < 0.02 * sp).map(radius))
    expect(ring).toBeGreaterThan(OPEN_RING_RADIUS * 1.2)
    continuous(path)
  })

  it("pulls the ring shut once the next round has stitches, round 1 hanging off its tails below", () => {
    const paths = roundYarnPaths(evaluatePiece(plainRounds("sc", 6, 12)))
    expect(paths).toHaveLength(1)
    const path = paths[0]
    expect(path[0].y).toBeLessThan(-2 * sp)
    expect(path[path.length - 1].y).toBeLessThan(-2 * sp)
    const angles = new Set(path.map((p) => Math.floor(((Math.atan2(-p.z, p.x) + Math.PI) / (2 * Math.PI)) * 12)))
    expect(angles.size).toBe(12)
    expect(Math.min(...path.map(radius))).toBeLessThan(ringRadius(6))
  })

  it("keeps the cinched round 1 continuous for counts it borrows the settled shape of", () => {
    for (const [kind, n] of [["sc", 9], ["dc", 16], ["hdc", 11]] as const) {
      const path = roundYarnPaths(evaluatePiece(plainRounds(kind, n, n)))[0]
      expect(path.length).toBeGreaterThan(n * 20)
      continuous(path)
    }
  })

  it("cinches the ring with nothing in it when round 1 isn't plain", () => {
    const path = roundYarnPaths(evaluatePiece(placeholderRound(6)))[0]
    const ringPart = path.filter((p) => Math.abs(p.y) < 0.01 * sp)
    expect(ringPart.length).toBeGreaterThan(20)
    for (const p of ringPart) expect(Math.hypot(p.x, p.z)).toBeCloseTo(ringRadius(6) * sp, 6)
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
