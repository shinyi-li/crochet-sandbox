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
  // Where this stitch's post reaches down to: the row below for most
  // stitches, the magic circle center or a foundation chain stitch for
  // the first row. Null only for the foundation chain itself, which has
  // nothing underneath it.
  postTo: Vec3 | null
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
  // Starts at the magic circle itself: a single point at the center,
  // height 0, which is exactly what every first-round stitch's post
  // should reach down to.
  let prevRadius = 0
  let prevY = 0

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
      // Straight down at the same angle, transitioning from this row's
      // radius to the row below's: follows the piece's taper rather than
      // assuming a constant radius, so a post leans outward on a
      // widening round the same way a real stitch would.
      const postTo: Vec3 = { x: prevRadius * outward.x, y: prevY, z: prevRadius * outward.z }
      placements.push({
        position: { x: radius * outward.x, y, z: radius * outward.z },
        outward,
        along,
        postTo,
      })
    }

    prevRadius = radius
    prevY = y
  })
  return placements
}

export function flatStitchPlacements(results: RowResult[]): StitchPlacement[] {
  const placements: StitchPlacement[] = []
  let y = 0
  // The foundation chain sits one stitch-spacing below row 1, which is
  // what row 1 actually works into, rather than floating with nothing
  // underneath it.
  let prevY = -stitchSpacing()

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
          postTo: { x, y: prevY, z: 0 },
        })
      }
      prevY = centerY
    }

    y += rowHeight
  })
  return placements
}

// The chain every flat piece starts from, which row 1 above is worked
// into. Matches row 1's stitch count and width one-to-one, the ordinary
// assumption for a straight-edged piece. Has no post of its own: it's
// the foundation everything else connects to, not connected to anything
// further down.
export function foundationChainPlacements(results: RowResult[]): StitchPlacement[] {
  const firstRow = results.find((r) => r.stitchCount > 0)
  if (!firstRow) return []

  const widthInches = firstRow.stitchCount / STITCHES_PER_INCH_ASSUMED
  const width = widthInches * SCENE_UNITS_PER_INCH
  const stitchWidth = width / firstRow.stitchCount
  const y = -stitchSpacing()

  const placements: StitchPlacement[] = []
  for (let k = 0; k < firstRow.stitchCount; k++) {
    const x = -width / 2 + stitchWidth * (k + 0.5)
    placements.push({
      position: { x, y, z: 0 },
      outward: { x: 0, y: 0, z: 1 },
      along: { x: 1, y: 0, z: 0 },
      postTo: null,
    })
  }
  return placements
}

// The constant stitch spacing every placement above is built from, so the
// renderer can size a single shared stitch geometry once rather than
// guessing, or recomputing it per row.
export function stitchSpacing(): number {
  return SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED
}
