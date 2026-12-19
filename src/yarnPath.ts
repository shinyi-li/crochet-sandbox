import { CHAIN_STITCH } from "./chainStitch"
import { LEAN, leanAt } from "./stitchLean"
import { CHAIN_TURNS, STITCH_SHAPES, TURNS } from "./stitchShapes"
import type { WorkedStitch } from "./stitchShapes"

export type { WorkedStitch }
export { CHAIN_STITCH }

export interface Vec3 {
  x: number
  y: number
  z: number
}

// Yarn thickness as a fraction of one chain stitch's length. Real chain
// yarn is chunky next to the stitch it makes, roughly a third of its
// length across, which is what makes a chain read as snug loops rather
// than loose rings.
export const YARN_RADIUS_FRACTION = 0.15

// The loose end left over from the slip knot the chain started with. It
// carries on from where a previous back bump would have come in, then
// hangs down and away from the chain's start.
const START_TAIL: [number, number, number][] = [
  [-0.93, -2.3, -0.05],
  [-0.88, -1.98, -0.06],
  [-0.83, -1.66, -0.07],
  [-0.81, -1.4, -0.08],
  [-0.8, -1.15, -0.1],
  [-0.79, -0.9, -0.13],
  [-0.75, -0.62, -0.2],
  [-0.68, -0.36, -0.3],
  [-0.58, -0.14, -0.4],
  [-0.46, 0.02, -0.46],
  [-0.32, 0.11, -0.47],
  [-0.2, 0.145, -0.42],
]

// The working yarn, coming off the back of the last loop toward the ball,
// which is where the next stitch would be pulled from. Local to the last
// stitch, continuing on from its back bump instead of rising into another
// stitch's leg.
const END_TAIL: [number, number, number][] = [
  [0.91, 0.16, -0.38],
  [1.03, 0.16, -0.41],
  [1.17, 0.14, -0.47],
  [1.33, 0.07, -0.53],
  [1.5, -0.06, -0.56],
  [1.69, -0.26, -0.51],
  [1.85, -0.52, -0.41],
  [1.95, -0.82, -0.31],
  [2.0, -1.12, -0.24],
  [2.02, -1.42, -0.2],
  [2.04, -1.7, -0.18],
  [2.09, -2.0, -0.17],
  [2.15, -2.32, -0.16],
]

export const POINTS_PER_STITCH = CHAIN_STITCH.length
export const START_TAIL_POINTS = START_TAIL.length
export const END_TAIL_POINTS = END_TAIL.length

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

// Control points for one continuous strand of yarn through a run of
// chain stitches, tails included, meant to be swept into a single smooth
// tube. `start` is where the first stitch begins; `faceAxis` is the
// direction the V's spread in, and also "up", so the tails hang down
// along its opposite; the chain's front faces along × faceAxis.
export function chainYarnPath(
  start: Vec3,
  along: Vec3,
  faceAxis: Vec3,
  linkCount: number,
  linkSpacing: number
): Vec3[] {
  if (linkCount <= 0) return []

  const front = normalize(cross(along, faceAxis))
  const points: Vec3[] = []
  const place = (stitchIndex: number, [u, v, w]: [number, number, number]) => {
    const a = (stitchIndex + u) * linkSpacing
    const b = v * linkSpacing
    const c = w * linkSpacing
    points.push({
      x: start.x + along.x * a + faceAxis.x * b + front.x * c,
      y: start.y + along.y * a + faceAxis.y * b + front.y * c,
      z: start.z + along.z * a + faceAxis.z * b + front.z * c,
    })
  }

  for (const p of START_TAIL) place(0, p)
  for (let i = 0; i < linkCount; i++) for (const p of CHAIN_STITCH) place(i, p)
  for (const p of END_TAIL) place(linkCount - 1, p)

  return points
}

type Local = [number, number, number]

// How rows of worked stitches sit relative to each other and to the
// chain, in stitch widths. A flat piece is turned at the end of every row,
// so each row is the one below it rotated half a turn about the vertical:
// stitch j of a row is worked into stitch (count - 1 - j) of the row below,
// and in the unit frame (s, v, w) of src/stitchShapes.ts the row below
// sits at (ROW_SHIFT - s, v - its height, -w). Row 1 is worked into the
// chain the same way, one loop at a time back along it, with chain loop
// k's point (x, y, z) at s = CHAIN_SHIFT - (x + k), v = y - CHAIN_DROP.
// scripts/relax-stitches.ts settles the stitch shapes against exactly these.
// Every stitch leans a little (src/stitchLean.ts) so that its bottom and
// head both sit midway, at s = ROW_SHIFT / 2, which the turned rows above
// and below center on too: that's what keeps a piece of equal rows
// stacking straight up instead of zigzagging from side to side. Row 1's
// bottom leans with the rest, so the chain shifts by the same LEAN.
export const ROW_SHIFT = 0.95
export const CHAIN_SHIFT = 0.9 + LEAN
export const CHAIN_DROP = 0.2

// The working yarn after the last stitch: it carries on down behind the
// row the way it would toward another stitch, then hangs away down
// behind the work, local to that last stitch. Taller stitches end higher
// up, so the first few points are raised to meet them.
const END_TAIL_LOCAL: Local[] = [
  [0.98, 0.5, -0.9],
  [1.02, 0.38, -1.18],
  [1.06, 0.05, -1.34],
  [1.1, -0.5, -1.38],
  [1.14, -1.15, -1.38],
  [1.16, -1.8, -1.38],
  [1.18, -2.3, -1.38],
]
const TAIL_RAISE = [0.85, 0.55, 0.25]
const endTail = (height: number): Local[] =>
  END_TAIL_LOCAL.map(([s, v, w], i) => {
    const raised = v + (height - 1) * (TAIL_RAISE[i] ?? 0)
    // (hanging below the row it keeps the post's lean, not the row below's)
    return [s + leanAt(height, Math.max(raised, 0.05)), raised, w]
  })

// How many points of a flat piece's strand come after its last stitch:
// the rest of that stitch's path down behind, then the tail.
export function flatEndTailPoints(kind: WorkedStitch): number {
  const shape = STITCH_SHAPES[kind]
  return shape.stitch.length - 1 - shape.legsTo + END_TAIL_LOCAL.length
}

export interface YarnRow {
  kind: WorkedStitch
  count: number
}

// One continuous strand for a flat piece: a chain of `stitches` loops,
// then rows of worked stitches, each worked back along the one before it
// after turning, ending in the working yarn. Every row but the last is
// `stitches` wide, and the last may be part-way across, which is how a
// row in progress looks, stitch by stitch from where the last one left
// off. The chain starts at `start` and runs along +x with its front
// facing +z, like chainYarnPath.
//
// The chain is drawn with one loop more than there are stitches, the
// loop left on the hook, which isn't worked into: row 1 starts in the
// second loop from the hook, and that last loop stands up at the end of
// the chain as row 1's turning chain (with more chain loops on it for
// taller stitches), the loop row 1's first head is pulled through. Every
// later row starts the same way, with chain loops pulled up through the
// last row's last head (chain 1, 2 or 3, turn).
export function flatYarnPath(start: Vec3, spacing: number, stitches: number, rows: YarnRow[]): Vec3[] {
  if (stitches <= 0) return []
  const n = stitches
  const sp = spacing

  const chainPt = (loop: number, [x, y, z]: Local): Vec3 => ({
    x: start.x + (loop + x) * sp,
    y: start.y + y * sp,
    z: start.z + z * sp,
  })
  const points: Vec3[] = []
  for (const p of START_TAIL) points.push(chainPt(0, p))
  for (let loop = 0; loop < n; loop++) for (const p of CHAIN_STITCH) points.push(chainPt(loop, p))
  const worked = rows.map((r) => ({ kind: r.kind, count: Math.min(r.count, n) })).filter((r) => r.count > 0)
  if (worked.length === 0) {
    for (const p of END_TAIL) points.push(chainPt(n - 1, p))
    return points
  }

  // Row 1 runs back along the chain, right to left, its front facing the
  // same way as the chain's; row 2 is row 1 turned half a turn about the
  // vertical, and so on, alternating. Each row's hole sits on top of all
  // the rows below it.
  const firstX = start.x + (n - 1 + CHAIN_SHIFT) * sp
  const secondX = firstX - (n - 1 + ROW_SHIFT) * sp
  const holeY = start.y + CHAIN_DROP * sp
  const base: number[] = []
  worked.reduce((height, r, i) => {
    base[i] = height
    return height + STITCH_SHAPES[r.kind].height
  }, 0)
  const rowPt = (row: number, stitch: number, [s, v, w]: Local): Vec3 => {
    const dir = row % 2 === 0 ? -1 : 1
    return {
      x: (row % 2 === 0 ? firstX : secondX) + dir * (stitch + s) * sp,
      y: holeY + (base[row] + v) * sp,
      z: start.z - dir * w * sp,
    }
  }
  // Each stitch as worked into what's below it: the chain, a row of the
  // same stitch, or a row of a different one.
  const unit = (row: number) => {
    const kind = worked[row].kind
    const shape = STITCH_SHAPES[kind]
    if (row === 0) return shape.onChain
    const below = worked[row - 1].kind
    return below === kind ? shape.stitch : shape.on[below]!
  }
  const rowRun = (row: number, stitch: number, from: number, to: number) =>
    unit(row)
      .slice(from, to + 1)
      .map((p) => rowPt(row, stitch, p))

  worked.forEach(({ kind, count }, row) => {
    const shape = STITCH_SHAPES[kind]
    if (row === 0) points.push(...CHAIN_TURNS[kind].map((p) => rowPt(0, 0, p)))
    else points.push(...TURNS[`${worked[row - 1].kind}>${kind}`].map((p) => rowPt(row - 1, n, p)))
    const last = unit(row).length - 1
    for (let j = 0; j < count; j++) {
      points.push(...rowRun(row, j, j === 0 ? shape.begin : 0, j === count - 1 ? shape.legsTo : last))
    }
  })
  const lastRow = worked.length - 1
  const lastStitch = worked[lastRow].count - 1
  const shape = STITCH_SHAPES[worked[lastRow].kind]
  points.push(...rowRun(lastRow, lastStitch, shape.legsTo + 1, unit(lastRow).length - 1))
  points.push(...endTail(shape.height).map((p) => rowPt(lastRow, lastStitch, p)))
  return points
}
