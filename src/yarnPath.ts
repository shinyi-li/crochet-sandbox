export interface Vec3 {
  x: number
  y: number
  z: number
}

function add(a: Vec3, b: Vec3, scaleB = 1): Vec3 {
  return { x: a.x + b.x * scaleB, y: a.y + b.y * scaleB, z: a.z + b.z * scaleB }
}

// Rotations of the coil per chain link. More than one tightens the
// pitch (how far the path advances per full turn), which is what makes
// neighboring wraps of the tube actually touch instead of leaving a gap
// between them.
const ROTATIONS_PER_LINK = 2

// Traces one continuous piece of yarn through a run of chain stitches,
// meant to be fed into a single tube rather than built from separate
// touching primitives, which is what actually reads as one strand
// instead of a row of beads with seams between them.
//
// This is a plain helix, not an attempt at simulating a real
// loop-pulled-through-loop chain. A first attempt used two
// perpendicular sine waves (a Lissajous weave) to suggest a braid, but
// that curve crosses over itself once per link, and a tube can only
// close that crossing into a solid shape if its radius is larger than
// the gap at the pinch point, which left a visible hole. A helix never
// crosses itself, so there's no pinch point to begin with: as long as
// the tube's thickness is comparable to how far it advances per turn,
// neighboring wraps overlap cleanly on their own.
export function chainYarnPath(
  start: Vec3,
  along: Vec3,
  perpA: Vec3,
  perpB: Vec3,
  linkCount: number,
  linkSpacing: number,
  pointsPerLink = 16
): Vec3[] {
  if (linkCount <= 0) return []

  const totalSteps = Math.max(2, Math.round(linkCount * pointsPerLink))
  const coilRadius = linkSpacing * 0.5
  const points: Vec3[] = []

  for (let i = 0; i <= totalSteps; i++) {
    const s = i / pointsPerLink // progress measured in "link" units
    const angle = 2 * Math.PI * ROTATIONS_PER_LINK * s
    // Offset so the curve starts exactly at `start`: a plain cos/sin
    // traces a circle centered on the axis, not one that passes through
    // it, so cos is shifted down by its own starting value.
    const waveA = coilRadius * (Math.cos(angle) - 1)
    const waveB = coilRadius * Math.sin(angle)
    let point = add(start, along, s * linkSpacing)
    point = add(point, perpA, waveA)
    point = add(point, perpB, waveB)
    points.push(point)
  }

  return points
}
