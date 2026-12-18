export interface Vec3 {
  x: number
  y: number
  z: number
}

function add(a: Vec3, b: Vec3, scaleB = 1): Vec3 {
  return { x: a.x + b.x * scaleB, y: a.y + b.y * scaleB, z: a.z + b.z * scaleB }
}

// How far each link swings off the centerline, as a fraction of how far
// it advances per link. Reference photos of a real chain, whether lying
// on a flat surface or held taut, show it reading as flat: every loop's
// lean sits in essentially one plane, alternating side to side, which is
// the "braid" look. It is not a tube coiling through 3D space.
const SWING_FRACTION = 0.45

// Traces one continuous piece of yarn through a run of chain stitches,
// meant to be fed into a single tube rather than built from separate
// touching primitives, which is what actually reads as one strand
// instead of a row of beads with seams between them.
//
// Two earlier curve families got the shape wrong. A two-perpendicular-
// sine weave (aiming straight for a 3D braid) crosses over itself once
// per link, and a tube only closes that crossing into a solid shape if
// its radius exceeds the gap at the pinch point, which left a visible
// hole. A plain helix fixed the hole (a helix never crosses itself) but
// turned out to be the wrong shape entirely: it reads as a round coil or
// spring, and a real chain reads as flat. This version swings off the
// centerline along a single axis only, alternating sign every link
// (sin(pi*s) does that on its own, without resetting per link), so the
// whole path stays in one plane, which is also why it can't cross
// itself the way the two-axis weave did, without needing a helix's
// roundness to dodge the problem.
export function chainYarnPath(
  start: Vec3,
  along: Vec3,
  swingAxis: Vec3,
  linkCount: number,
  linkSpacing: number,
  pointsPerLink = 16
): Vec3[] {
  if (linkCount <= 0) return []

  const totalSteps = Math.max(2, Math.round(linkCount * pointsPerLink))
  const amplitude = linkSpacing * SWING_FRACTION
  const points: Vec3[] = []

  for (let i = 0; i <= totalSteps; i++) {
    const s = i / pointsPerLink // progress measured in "link" units
    const swing = amplitude * Math.sin(Math.PI * s)
    let point = add(start, along, s * linkSpacing)
    point = add(point, swingAxis, swing)
    points.push(point)
  }

  return points
}
