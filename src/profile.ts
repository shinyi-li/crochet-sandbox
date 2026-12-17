import type { RowResult } from "./evaluate"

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

// For round pieces: each row's stitch count becomes a circumference,
// which becomes a radius, the same circumference math the pattern
// generator uses, just run in reverse. Starts at a single point, the
// magic circle, and simply ends wherever the last row left off, open
// rather than forced closed, since an in-progress piece may not be
// tapered shut yet. Empty rows contribute no ring, since nothing was
// actually worked there.
export function latheProfile(results: RowResult[]): ProfilePoint[] {
  const points: ProfilePoint[] = [{ x: 0, y: 0 }]
  for (const r of results) {
    if (r.stitchCount <= 0) continue
    const radiusInches = r.stitchCount / (2 * Math.PI * STITCHES_PER_INCH_ASSUMED)
    const heightInches = r.cumulativeHeight / STITCHES_PER_INCH_ASSUMED
    points.push({ x: radiusInches * SCENE_UNITS_PER_INCH, y: heightInches * SCENE_UNITS_PER_INCH })
  }
  // A single point can't be revolved into anything; pad it to a thin sliver
  // rather than let the geometry degenerate.
  if (points.length < 2) {
    points.push({ x: 0.001, y: 0.001 })
  }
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
// widest point across (a diameter for round, a width for flat) and the
// total height.
export function pieceExtent(results: RowResult[], construction: "round" | "flat"): { across: number; height: number } {
  if (results.length === 0) return { across: 0.5, height: 0.5 }
  const totalHeight = (results[results.length - 1].cumulativeHeight / STITCHES_PER_INCH_ASSUMED) * SCENE_UNITS_PER_INCH
  if (construction === "round") {
    const points = latheProfile(results)
    const maxRadius = Math.max(...points.map((p) => p.x))
    return { across: maxRadius * 2, height: totalHeight }
  }
  const slabs = flatSlabs(results)
  const maxWidth = Math.max(...slabs.map((s) => s.width), 0.001)
  return { across: maxWidth, height: totalHeight }
}
