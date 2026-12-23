import { OPEN_RING_SHAPES } from "./openRingShapes"
import { RING_SHAPES } from "./ringShapes"
import { OPEN_CROSS_S, openRingStrand, openRound, openTail, RING_V, RING_W, ringPoint, roundOne, startTail, TAIL_FIXED, TAIL_JOIN_S } from "./roundProfile"
import type { RoundOne, V3 } from "./roundProfile"
import { STITCH_SHAPES } from "./stitchShapes"
import type { WorkedStitch } from "./stitchShapes"
import type { Vec3 } from "./yarnPath"

// Round 1 settled into the cinched ring for `stitches` of `kind`: the
// stitch count itself if scripts/relax-ring.ts settled that one cleanly,
// or the nearest that it did, which bends round a slightly different
// circle but is otherwise the same stitch.
function settled(kind: WorkedStitch, stitches: number) {
  const byCount = RING_SHAPES[kind]
  if (!byCount) return null
  const counts = Object.keys(byCount).map(Number)
  if (counts.length === 0) return null
  const nearest = counts.reduce((a, b) => (Math.abs(b - stitches) < Math.abs(a - stitches) ? b : a))
  return { count: nearest, ...byCount[nearest] }
}

export function canDrawRoundOne(kind: WorkedStitch, stitches: number): boolean {
  return stitches > 0 && settled(kind, stitches) !== null
}

// Where the ring's end leaves it for the starting chain, in the first
// stitch's frame (it runs once round from TAIL_JOIN_S, clockwise, to
// here): everything further along than this is the ring itself.
const RING_LEAVE_S = 1.35

// One continuous strand for round 1 worked into a magic ring, centered on
// `center` with the right side facing +y: the tail up out of the middle,
// the cinched ring under every stitch, the starting chain, the stitches
// counterclockwise round the ring, and the working yarn.
export function roundOneYarnPath(center: Vec3, spacing: number, kind: WorkedStitch, stitches: number): Vec3[] {
  const shapes = settled(kind, stitches)
  if (!shapes || stitches <= 0) return []
  const r1 = roundOne(kind, stitches)
  const stored = roundOne(kind, shapes.count)
  const toScene = ([x, y, z]: V3): Vec3 => ({ x: center.x + x * spacing, y: center.y + y * spacing, z: center.z + z * spacing })
  const place = (stitch: number, [s, v, w]: V3) => toScene(ringPoint(r1, [s + stitch, v, w]))

  const points: Vec3[] = startTail(r1).slice(0, TAIL_FIXED).map(toScene)
  // The ring part of the start goes once round; settled for another count,
  // it's stretched to go once round this one.
  const stretch = (r1.around - (RING_LEAVE_S - TAIL_JOIN_S)) / (stored.around - (RING_LEAVE_S - TAIL_JOIN_S))
  for (const [s, v, w] of shapes.start) points.push(place(0, [s > RING_LEAVE_S ? RING_LEAVE_S + (s - RING_LEAVE_S) * stretch : s, v, w]))
  const shape = STITCH_SHAPES[kind]
  for (let j = 0; j < stitches; j++) {
    for (let k = j === 0 ? shape.begin : 0; k < shapes.stitch.length; k++) points.push(place(j, shapes.stitch[k]))
  }
  // and the working yarn off the last stitch, hanging down on the wrong
  // side
  const last = points[points.length - 1]
  for (const d of [0.5, 1.1, 1.7, 2.3]) points.push({ x: last.x * (1 - 0.06 * d), y: last.y - d * spacing, z: last.z * (1 - 0.06 * d) })
  return points
}

// The ring cinched with nothing drawn as yarn in it yet (round 1 is made
// of something not drawn as yarn), for the stitches drawn there to sit on.
export function cinchedRingPath(center: Vec3, spacing: number, ring: number): Vec3[] {
  const r1 = { ring, around: 6, cup: 0 } as RoundOne
  const toScene = ([x, y, z]: V3): Vec3 => ({ x: center.x + x * spacing, y: center.y + y * spacing, z: center.z + z * spacing })
  const points = startTail(r1).map(toScene)
  const steps = 48
  for (let i = 0; i <= steps; i++) points.push(toScene(ringPoint(r1, [TAIL_JOIN_S - ((r1.around - 0.25) * i) / steps, RING_V, RING_W])))
  const leave = ringPoint(r1, [TAIL_JOIN_S + 0.4, RING_V + 0.4, RING_W + 0.3])
  points.push(toScene(leave))
  return points
}

// The magic ring before it's pulled shut, centered on `center` with the
// right side facing +y. With nothing in it yet: the loop, the tail coming
// in under the X and the working yarn going out over it toward the ball.
export function openMagicRingPath(center: Vec3, spacing: number): Vec3[] {
  const r1 = openRound("sc", 0)
  const toScene = sceneOf(center, spacing)
  const turn = facingCamera(r1, 0)
  const out: V3[] = [...openTail(), ...openRingStrand(r1)]
  // the working yarn: the tail's way in, mirrored across the X
  for (const [s, v, w] of [...openTail()].reverse()) out.push([2 * OPEN_CROSS_S - s, v, 2 * RING_W - w])
  return out.map(([s, v, w]) => toScene(ringPoint(r1, [s + turn, v, w])))
}

// How far along to turn the open ring so what's been worked so far (the
// X, the chain and the stitches) faces the default camera, the way you'd
// hold the work up to look at it.
const CAMERA_ANGLE = -Math.PI / 4

function facingCamera(r1: RoundOne, stitches: number) {
  return (CAMERA_ANGLE * r1.around) / (2 * Math.PI) - (OPEN_CROSS_S + stitches) / 2
}

export function canDrawOpenRoundOne(kind: WorkedStitch, stitches: number): boolean {
  return stitches > 0 && OPEN_RING_SHAPES[kind] !== undefined
}

// Round 1 being worked into the open ring: the tail in under the X, the
// ring once round, the working yarn over the X and caught up through the
// ring into the starting chain, then each stitch in turn along the ring,
// wrapped round it, and the working yarn off the last one.
export function openRoundOnePath(center: Vec3, spacing: number, kind: WorkedStitch, stitches: number): Vec3[] {
  const shapes = OPEN_RING_SHAPES[kind]
  if (!shapes || stitches <= 0) return []
  const r1 = openRound(kind, stitches)
  const toScene = sceneOf(center, spacing)
  const turn = facingCamera(r1, stitches)
  const place = (stitch: number, [s, v, w]: V3) => toScene(ringPoint(r1, [s + stitch + turn, v, w]))
  const points: Vec3[] = [...openTail(), ...openRingStrand(r1)].map((p) => place(0, p))
  for (const p of shapes.start) points.push(place(0, p))
  const shape = STITCH_SHAPES[kind]
  for (let j = 0; j < stitches; j++) {
    for (let k = j === 0 ? shape.begin : 0; k < shapes.stitch.length; k++) points.push(place(j, shapes.stitch[k]))
  }
  // and the working yarn off the last stitch, out away from the ring and
  // up toward the hook and the ball
  const last = points[points.length - 1]
  const th = (2 * Math.PI * (stitches + 0.15 + turn)) / r1.around
  const out = { x: Math.cos(th), z: -Math.sin(th) }
  for (const d of [0.45, 1, 1.6, 2.2]) {
    points.push({ x: last.x + out.x * d * spacing, y: last.y + 0.25 * d * spacing, z: last.z + out.z * d * spacing })
  }
  return points
}

function sceneOf(center: Vec3, spacing: number) {
  return ([x, y, z]: V3): Vec3 => ({ x: center.x + x * spacing, y: center.y + y * spacing, z: center.z + z * spacing })
}
