import { describe, expect, it } from "vitest"
import { chainYarnPath } from "../src/yarnPath"

const ALONG = { x: 1, y: 0, z: 0 }
const SWING_AXIS = { x: 0, y: 1, z: 0 }
const ORIGIN = { x: 0, y: 0, z: 0 }

describe("chainYarnPath", () => {
  it("starts exactly at the given start point", () => {
    const points = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 3, 1)
    expect(points[0]).toEqual(ORIGIN)
  })

  it("advances along the given direction by roughly linkCount * spacing", () => {
    const points = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 4, 0.5)
    const last = points[points.length - 1]
    expect(last.x).toBeCloseTo(4 * 0.5, 5)
  })

  it("produces more points for more links, at a consistent density", () => {
    const short = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 2, 1, 10)
    const long = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 6, 1, 10)
    expect(long.length).toBeGreaterThan(short.length)
    expect(short.length).toBe(21) // 2 links * 10 points/link + 1
  })

  it("stays within a bounded swing off the centerline, not drifting away", () => {
    // Link spacing of 1 gives a swing amplitude of 0.45, so the path
    // should never stray further than that; this just checks it doesn't
    // grow unbounded over many links, not an exact bound.
    const points = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 5, 1)
    for (const p of points) {
      expect(Math.abs(p.y)).toBeLessThanOrEqual(0.45 + 1e-9)
    }
  })

  it("alternates sides from one link to the next, which is what gives the braid its V pattern", () => {
    const points = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 2, 1, 16)
    const firstLinkPeak = points[8] // s = 0.5, middle of link 1
    const secondLinkPeak = points[24] // s = 1.5, middle of link 2
    expect(firstLinkPeak.y).toBeGreaterThan(0)
    expect(secondLinkPeak.y).toBeLessThan(0)
  })

  it("stays flat: never swings off the plane containing along and swingAxis", () => {
    const points = chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 4, 1)
    for (const p of points) {
      expect(p.z).toBe(0)
    }
  })

  it("returns nothing for zero or negative links", () => {
    expect(chainYarnPath(ORIGIN, ALONG, SWING_AXIS, 0, 1)).toHaveLength(0)
    expect(chainYarnPath(ORIGIN, ALONG, SWING_AXIS, -2, 1)).toHaveLength(0)
  })

  it("starts from an arbitrary offset point, not just the origin", () => {
    const start = { x: 2, y: 3, z: -1 }
    const points = chainYarnPath(start, ALONG, SWING_AXIS, 2, 1)
    expect(points[0]).toEqual(start)
  })
})
