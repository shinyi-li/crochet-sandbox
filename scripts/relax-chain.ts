// Generates the chain stitch shape baked into src/chainStitch.ts.
//
//   npx vite-node scripts/relax-chain.ts
//
// Hand-placing control points can get a chain's topology right (each
// loop's legs pulled up through the end of the loop before it), but not
// its proportions: real chain yarn is thick relative to the stitch and
// sits snug against itself. So this starts from a hand-placed seed with
// thin yarn, then repeatedly thickens the yarn while letting strands that
// touch push each other apart, the way real yarn settles when a chain is
// pulled snug. Moves are small each step so no strand can pass through
// another, which keeps the seed's topology intact. A weak pull back
// toward the symmetric seed shape stops the strand twisting into a
// two-ply rope, keeping the front of the chain a row of even V's.
//
// The chain repeats one stitch per unit along x, so only one stitch is
// relaxed, against copies of itself shifted ±1 and ±2 stitches.
import * as THREE from "three"

// One stitch in local units (1 = one stitch length): x along the chain,
// y across its face, z toward the viewer.
const SEED: [number, number, number][] = [
  // first leg, rising from the back through the previous loop's end
  [-0.1, 0.12, -0.24],
  [0.08, 0.12, -0.08],
  [0.3, 0.12, 0.16],
  [0.65, 0.36, 0.18],
  // this loop's own end, which the next stitch's legs pass through
  [1.05, 0.4, 0.08],
  [1.38, 0.2, -0.02],
  [1.5, 0, -0.06],
  [1.38, -0.2, -0.02],
  [1.05, -0.4, 0.08],
  // second leg, back down through the previous loop's end, then a hairpin
  [0.65, -0.36, 0.18],
  [0.3, -0.12, 0.16],
  [0.08, -0.12, -0.08],
  [-0.06, -0.1, -0.24],
  // back bump, behind this stitch, to where the next one starts
  [0.1, -0.02, -0.34],
  [0.5, 0.06, -0.36],
]

const SAMPLES = 60
const SEED_RADIUS = 0.095 // what the seed clears comfortably
const TARGET_RADIUS = 0.15
const SPREAD_Y = 1.3 // room for the thicker yarn, across the face
const SPREAD_Z = 1.5 // and front to back
const TENSION = 0.03
const SHAPE_PULL = 0.05
const ITERATIONS = 6000

// Sample the seed's middle stitch, from a run of five, so its ends blend
// smoothly into its neighbors.
const seedRun: THREE.Vector3[] = []
for (let i = 0; i < 5; i++) for (const [x, y, z] of SEED) seedRun.push(new THREE.Vector3(x + i, y, z))
const seedCurve = new THREE.CatmullRomCurve3(seedRun)
const t0 = (2 * SEED.length) / (seedRun.length - 1)
const t1 = (3 * SEED.length) / (seedRun.length - 1)

let points: THREE.Vector3[] = []
for (let k = 0; k < SAMPLES; k++) {
  const p = seedCurve.getPoint(t0 + ((t1 - t0) * k) / SAMPLES)
  points.push(new THREE.Vector3(p.x - 2, p.y * SPREAD_Y, p.z * SPREAD_Z))
}
const shape = points.map((p) => p.clone())

// Point k of the endless chain: a sample of this stitch, shifted along by
// however many whole stitches k is away from it.
const strand = (k: number) => {
  const p = points[((k % SAMPLES) + SAMPLES) % SAMPLES].clone()
  p.x += Math.floor(k / SAMPLES)
  return p
}

for (let it = 0; it < ITERATIONS; it++) {
  const radius = SEED_RADIUS + (TARGET_RADIUS - SEED_RADIUS) * Math.min(1, it / (ITERATIONS * 0.6))

  points = points.map((p, k) =>
    p
      .clone()
      .lerp(strand(k - 1).add(strand(k + 1)).multiplyScalar(0.5), TENSION)
      .lerp(shape[k], SHAPE_PULL)
  )

  // Push apart anything closer than one yarn width, skipping each
  // point's own immediate neighbors along the strand.
  const segment = points[0].distanceTo(strand(1))
  const skip = Math.ceil((2.2 * radius) / segment)
  const push = points.map(() => new THREE.Vector3())
  for (let k = 0; k < SAMPLES; k++) {
    for (let g = -2 * SAMPLES; g < 3 * SAMPLES; g++) {
      if (Math.abs(g - k) <= skip) continue
      const q = strand(g)
      const d = points[k].distanceTo(q)
      if (d < 2 * radius) push[k].add(points[k].clone().sub(q).normalize().multiplyScalar((2 * radius - d) / 2))
    }
  }
  points.forEach((p, k) => p.add(push[k]))
}

const f = (n: number) => (Math.abs(n) < 0.0005 ? "0" : n.toFixed(3))
console.log(points.map((p) => `  [${f(p.x)}, ${f(p.y)}, ${f(p.z)}],`).join("\n"))
