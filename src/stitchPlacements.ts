import type { RowResult } from "./evaluate"
import { SCENE_UNITS_PER_INCH, STITCHES_PER_INCH_ASSUMED } from "./profile"

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface StitchPlacement {
  position: Vec3
  // Unit vector pointing away from the piece, the direction a stitch's
  // loop should mostly face so it reads as sitting on the surface.
  outward: Vec3
  // Unit vector along the row, toward the next stitch, used to orient
  // the loop's tilt consistently rather than randomly.
  along: Vec3
}

// One placement per actual stitch in the row, not per row: this is what
// lets the preview show individual loops rather than one smooth surface.
// Round pieces place stitches evenly around each row's circle; flat
// pieces place them evenly across each row's width. A spacing this
// constant falls out of inverting the same fixed-gauge assumption used
// for the circumference math elsewhere, which is why one stitch size
// works for the whole piece without scaling row by row.
export function roundStitchPlacements(results: RowResult[]): StitchPlacement[] {
  const placements: StitchPlacement[] = []
  results.forEach((r, rowIndex) => {
    if (r.stitchCount <= 0) return
    const radiusInches = r.stitchCount / (2 * Math.PI * STITCHES_PER_INCH_ASSUMED)
    const heightInches = r.cumulativeHeight / STITCHES_PER_INCH_ASSUMED
    const radius = radiusInches * SCENE_UNITS_PER_INCH
    const y = heightInches * SCENE_UNITS_PER_INCH
    // A stitch inserts into the stitch below it, which centers it over the
    // gap between two stitches of the row beneath, not stacked directly on
    // top of one. Alternating a half-stitch rotation every other row is
    // what produces that brick-like nesting instead of a plain grid.
    const brickOffset = (rowIndex % 2) * (Math.PI / r.stitchCount)

    for (let k = 0; k < r.stitchCount; k++) {
      const angle = (2 * Math.PI * k) / r.stitchCount + brickOffset
      const outward: Vec3 = { x: Math.cos(angle), y: 0, z: Math.sin(angle) }
      const along: Vec3 = { x: -Math.sin(angle), y: 0, z: Math.cos(angle) }
      placements.push({
        position: { x: radius * outward.x, y, z: radius * outward.z },
        outward,
        along,
      })
    }
  })
  return placements
}

export function flatStitchPlacements(results: RowResult[]): StitchPlacement[] {
  const placements: StitchPlacement[] = []
  let y = 0
  results.forEach((r, rowIndex) => {
    const heightInches = r.height / STITCHES_PER_INCH_ASSUMED
    const rowHeight = heightInches * SCENE_UNITS_PER_INCH
    const centerY = y + rowHeight / 2

    if (r.stitchCount > 0) {
      const widthInches = r.stitchCount / STITCHES_PER_INCH_ASSUMED
      const width = widthInches * SCENE_UNITS_PER_INCH
      const stitchWidth = width / r.stitchCount
      // Same brick nesting as the round case, just a sideways half-stitch
      // shift instead of a rotation.
      const brickOffset = (rowIndex % 2) * (stitchWidth / 2)
      for (let k = 0; k < r.stitchCount; k++) {
        const x = -width / 2 + stitchWidth * (k + 0.5) + brickOffset
        placements.push({
          position: { x, y: centerY, z: 0 },
          outward: { x: 0, y: 0, z: 1 },
          along: { x: 1, y: 0, z: 0 },
        })
      }
    }

    y += rowHeight
  })
  return placements
}

// The constant stitch spacing every placement above is built from, so the
// renderer can size a single shared stitch geometry once rather than
// guessing, or recomputing it per row.
export function stitchSpacing(): number {
  return SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED
}
