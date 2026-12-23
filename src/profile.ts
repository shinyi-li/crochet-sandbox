import type { RowResult } from "./evaluate"
import { OPEN_RING_RADIUS, roundRings } from "./roundProfile"

// Neither of these claims to be anyone's real gauge. There's no yarn or
// hook chosen here, just a fixed assumption used consistently so the
// preview reads as a believable, proportionate shape rather than an exact
// measurement of anything.
export const STITCHES_PER_INCH_ASSUMED = 4
export const SCENE_UNITS_PER_INCH = 0.5

export interface ProfilePoint {
  x: number
  y: number
}

// For round pieces: where each round's tops sit, as (radius, height),
// starting from the magic ring the piece is worked out of. See roundRings
// (src/roundProfile.ts) for how a round's stitch count and height place
// it: lying flat while it increases enough, turning down into a wall when
// it doesn't. Rounds hang down from the ring, so heights are negative.
// Empty rows contribute no ring, since nothing was actually worked there.
export function latheProfile(results: RowResult[]): ProfilePoint[] {
  const sp = SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED
  const { ring, rounds } = roundRings(results)
  const points: ProfilePoint[] = [{ x: ring * sp, y: 0 }]
  for (const r of rounds) points.push({ x: r.r * sp, y: r.y * sp })
  // A single point can't be revolved into anything; pad it to a thin sliver
  // rather than let the geometry degenerate.
  if (points.length < 2) points.push({ x: 0.001, y: -0.001 })
  return points
}

export interface FlatSlab {
  width: number
  height: number
  centerY: number
}

// For flat pieces: each row becomes a thin horizontal slab, stacked up by
// height, width taken directly from its stitch count rather than divided
// into a radius, since nothing is wrapping into a circle here.
export function flatSlabs(results: RowResult[]): FlatSlab[] {
  const slabs: FlatSlab[] = []
  let y = 0
  for (const r of results) {
    const widthInches = r.stitchCount / STITCHES_PER_INCH_ASSUMED
    const heightInches = r.height / STITCHES_PER_INCH_ASSUMED
    const width = Math.max(widthInches * SCENE_UNITS_PER_INCH, 0.001)
    const height = heightInches * SCENE_UNITS_PER_INCH
    slabs.push({ width, height, centerY: y + height / 2 })
    y += height
  }
  return slabs
}

// The overall size of the piece so far, used to frame the camera: the
// widest point across (a diameter for round, a width for flat), and how
// far it reaches down and up (`bottom` and `bottom + height`). A flat
// piece starts from its chain, a stitch spacing below row 1; a round one
// hangs down from its magic ring, tails and all.
// `openRing`: round 1 is drawn worked into the ring before it's pulled
// shut (see roundYarnPaths), so the open loop sets the size.
export function pieceExtent(
  results: RowResult[],
  construction: "round" | "flat",
  openRing = false
): { across: number; height: number; bottom: number } {
  const sp = SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED
  if (construction === "round") {
    const { rounds } = roundRings(results)
    // the open ring and its tails, before any stitches
    if (rounds.length === 0) return { across: 8.5 * sp, height: 3 * sp, bottom: -1.5 * sp }
    // round 1 on the ring before it's pulled shut: the open loop, its
    // tails, and the stitches hanging round it
    if (openRing && rounds.length === 1) {
      const ring = Math.max(OPEN_RING_RADIUS, (rounds[0].result.stitchCount + 3) / (2 * Math.PI))
      const hang = rounds[0].result.height
      return { across: Math.max(7, 2 * (ring + 1.2)) * sp, height: (2 + hang) * sp, bottom: -(1 + hang) * sp }
    }
    const points = latheProfile(results)
    const maxRadius = Math.max(...points.map((p) => p.x)) + 0.6 * sp
    const lowest = Math.min(...points.map((p) => p.y), -2.7 * sp)
    return { across: maxRadius * 2, height: 0.6 * sp - lowest, bottom: lowest }
  }
  if (results.length === 0) return { across: 0.5, height: 0.5, bottom: -sp }
  const totalHeight = (results[results.length - 1].cumulativeHeight / STITCHES_PER_INCH_ASSUMED) * SCENE_UNITS_PER_INCH
  const slabs = flatSlabs(results)
  const maxWidth = Math.max(...slabs.map((s) => s.width), 0.001)
  return { across: maxWidth, height: totalHeight + sp, bottom: -sp }
}
