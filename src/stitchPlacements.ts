import type { RowResult } from "./evaluate"
import type { Row } from "./types"
import { SCENE_UNITS_PER_INCH, STITCHES_PER_INCH_ASSUMED } from "./profile"
import { chainYarnPath, flatYarnPath } from "./yarnPath"
import type { Vec3, WorkedStitch, YarnRow } from "./yarnPath"

export type { Vec3 }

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

// A row made only of chain stitches. It isn't worked into anything below,
// so it has no loops or posts of its own to place: it's drawn as a chain,
// one continuous strand of yarn, instead.
export function isChainRow(row: Row): boolean {
  return row.blocks.length > 0 && row.blocks.every((b) => b.stitch === "ch")
}

interface FlatRow {
  result: RowResult
  // Counted from the first row worked into the starting chain, not
  // counting a starting chain row itself, so brick offsets line up the
  // same whether that chain is automatic or one the piece began with.
  rowIndex: number
  centerY: number
}

// Where each non-empty row of a flat piece sits. The chain a flat piece
// starts from sits one stitch-spacing below row 1, which is what row 1
// actually works into. If the piece's first row is itself a run of
// chains, that row IS that starting chain: it takes the same spot rather
// than stacking a second chain on top of an automatic one, and the rows
// above it land exactly where they would on the automatic one.
function flatRowLayout(results: RowResult[]): FlatRow[] {
  const rows: FlatRow[] = []
  const foundationY = -stitchSpacing()
  let y = 0
  let first = true
  let skipped = 0

  results.forEach((r, index) => {
    const rowHeight = (r.height / STITCHES_PER_INCH_ASSUMED) * SCENE_UNITS_PER_INCH
    if (r.stitchCount > 0 && first && isChainRow(r.row)) {
      rows.push({ result: r, rowIndex: -1, centerY: foundationY })
      first = false
      skipped = index + 1
      return
    }
    if (r.stitchCount > 0) {
      rows.push({ result: r, rowIndex: index - skipped, centerY: y + rowHeight / 2 })
      first = false
    }
    y += rowHeight
  })
  return rows
}

// The stitch a row is made of, if it's all one worked stitch with no
// increases or decreases: the rows modeled as real yarn so far.
function plainRowStitch(row: Row): WorkedStitch | null {
  const first = row.blocks[0]?.stitch
  if (!first || first === "ch") return null
  const plain = row.blocks.every((b) => b.stitch === first && b.into === 1 && b.out === 1)
  return plain ? first : null
}

// How much of a flat piece is drawn as one continuous strand of yarn:
// its starting chain, plus the plain rows that follow it (each all one
// stitch, single, half double, double or treble, with no shaping),
// which is everything modeled stitch by stitch so far. Every one of those
// rows is as wide as the chain, except that the last may still be part
// way across: a row being built stitch by stitch. Rows past that fall
// back to placeholder loops and posts.
interface FlatYarnPlan {
  stitches: number
  rows: YarnRow[]
}

function flatYarnPlan(layout: FlatRow[]): FlatYarnPlan | null {
  const startsWithChain = layout.length > 0 && layout[0].rowIndex < 0
  const worked = startsWithChain ? layout.slice(1) : layout
  if (worked.length === 0) return null
  const stitches = startsWithChain ? layout[0].result.stitchCount : worked[0].result.stitchCount
  const rows: YarnRow[] = []
  for (const { result } of worked) {
    const count = result.stitchCount
    const kind = plainRowStitch(result.row)
    if (!kind || count > stitches) break
    rows.push({ kind, count })
    if (count < stitches) break
  }
  if (rows.length === 0) return null
  return { stitches, rows }
}

function rowWidth(stitchCount: number): number {
  return (stitchCount / STITCHES_PER_INCH_ASSUMED) * SCENE_UNITS_PER_INCH
}

export function flatStitchPlacements(results: RowResult[]): StitchPlacement[] {
  const placements: StitchPlacement[] = []
  let prevY = -stitchSpacing()
  const layout = flatRowLayout(results)
  const plan = flatYarnPlan(layout)
  const firstWorked = layout.findIndex((l) => l.rowIndex >= 0)

  layout.forEach(({ result: r, rowIndex, centerY }, i) => {
    const inYarn = plan !== null && i >= firstWorked && i < firstWorked + plan.rows.length
    if (!isChainRow(r.row) && !inYarn) {
      const width = rowWidth(r.stitchCount)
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
    }
    prevY = centerY
  })
  return placements
}

function chainAt(centerY: number, stitchCount: number): Vec3[] {
  const width = rowWidth(stitchCount)
  const start: Vec3 = { x: -width / 2, y: centerY, z: 0 }
  return chainYarnPath(start, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, stitchCount, width / stitchCount)
}

// Every chain in a flat piece, each as one continuous yarn path rather
// than discrete placements, since a chain is one strand of yarn, not a
// row of separate beads. That's each row made only of chains, plus the
// starting chain row 1 is worked into when the piece doesn't begin with
// chains of its own, sized one-to-one with row 1, the ordinary
// assumption for a straight-edged piece.
//
// When plain rows of worked stitches follow that chain, they're the same strand:
// the chain and those rows come back as one path, built stitch by stitch
// from where the chain left off, turning at the end of each row.
export function flatChainPaths(results: RowResult[]): Vec3[][] {
  const layout = flatRowLayout(results)
  if (layout.length === 0) return []

  const paths: Vec3[][] = []
  const plan = flatYarnPlan(layout)
  const first = layout[0].result
  if (plan) {
    const width = rowWidth(plan.stitches)
    paths.push(flatYarnPath({ x: -width / 2, y: -stitchSpacing(), z: 0 }, stitchSpacing(), plan.stitches, plan.rows))
  } else if (!isChainRow(first.row)) {
    paths.push(chainAt(-stitchSpacing(), first.stitchCount))
  }
  layout.forEach(({ result, centerY }, i) => {
    if (!isChainRow(result.row)) return
    if (i === 0 && plan) return
    paths.push(chainAt(centerY, result.stitchCount))
  })
  return paths
}

// The constant stitch spacing every placement above is built from, so the
// renderer can size a single shared stitch geometry once rather than
// guessing, or recomputing it per row.
export function stitchSpacing(): number {
  return SCENE_UNITS_PER_INCH / STITCHES_PER_INCH_ASSUMED
}
