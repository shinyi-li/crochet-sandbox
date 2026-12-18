export interface Vec3 {
  x: number
  y: number
  z: number
}

function add(a: Vec3, b: Vec3, scaleB = 1): Vec3 {
  return { x: a.x + b.x * scaleB, y: a.y + b.y * scaleB, z: a.z + b.z * scaleB }
}

// Traces one continuous piece of yarn through a run of chain stitches,
// meant to be fed into a single tube rather than built from separate
// touching primitives, which is what actually reads as one strand
// instead of a row of beads with seams between them. Real chain fabric
// looks like a braid from the front and a line of linked bumps from the
// back; this approximates that with two perpendicular sine waves at a
// 1:2 frequency ratio as the path advances, a plain Lissajous weave
// rather than an attempt at a literal loop-through-loop simulation.
export function chainYarnPath(
  start: Vec3,
  along: Vec3,
  perpA: Vec3,
  perpB: Vec3,
  linkCount: number,
  linkSpacing: number,
  pointsPerLink = 10
): Vec3[] {
  if (linkCount <= 0) return []

  const totalSteps = Math.max(2, Math.round(linkCount * pointsPerLink))
  const amplitudeA = linkSpacing * 0.55
  const amplitudeB = linkSpacing * 0.4
  const points: Vec3[] = []

  for (let i = 0; i <= totalSteps; i++) {
    const s = i / pointsPerLink // progress measured in "link" units
    const waveA = amplitudeA * Math.sin(Math.PI * s)
    const waveB = amplitudeB * Math.sin(2 * Math.PI * s)
    let point = add(start, along, s * linkSpacing)
    point = add(point, perpA, waveA)
    point = add(point, perpB, waveB)
    points.push(point)
  }

  return points
}
