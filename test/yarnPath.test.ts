import { describe, expect, it } from "vitest"
import { chainYarnPath } from "../src/yarnPath"

const ALONG = { x: 1, y: 0, z: 0 }
const PERP_A = { x: 0, y: 1, z: 0 }
const PERP_B = { x: 0, y: 0, z: 1 }
const ORIGIN = { x: 0, y: 0, z: 0 }

describe("chainYarnPath", () => {
  it("starts exactly at the given start point", () => {
    const points = chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 3, 1)
    expect(points[0]).toEqual(ORIGIN)
  })

  it("advances along the given direction by roughly linkCount * spacing", () => {
    const points = chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 4, 0.5)
    const last = points[points.length - 1]
    expect(last.x).toBeCloseTo(4 * 0.5, 5)
  })

  it("produces more points for more links, at a consistent density", () => {
    const short = chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 2, 1, 10)
    const long = chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 6, 1, 10)
    expect(long.length).toBeGreaterThan(short.length)
    expect(short.length).toBe(21) // 2 links * 10 points/link + 1
  })

  it("stays within a bounded wobble off the straight line, not drifting away", () => {
    // Link spacing of 1 gives a coil radius of 0.5, so the farthest the
    // path should ever swing off-axis is twice that; this just checks
    // it doesn't grow unbounded over many links, not an exact bound.
    const points = chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 5, 1)
    for (const p of points) {
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1)
      expect(Math.abs(p.z)).toBeLessThanOrEqual(1)
    }
  })

  it("returns nothing for zero or negative links", () => {
    expect(chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, 0, 1)).toHaveLength(0)
    expect(chainYarnPath(ORIGIN, ALONG, PERP_A, PERP_B, -2, 1)).toHaveLength(0)
  })

  it("starts from an arbitrary offset point, not just the origin", () => {
    const start = { x: 2, y: 3, z: -1 }
    const points = chainYarnPath(start, ALONG, PERP_A, PERP_B, 2, 1)
    expect(points[0]).toEqual(start)
  })
})
