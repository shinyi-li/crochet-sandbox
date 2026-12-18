import { describe, expect, it } from "vitest"
import { decreaseBlock, increaseBlock, makeBlock, plainBlock, sameBlockKind } from "../src/types"

describe("block constructors", () => {
  it("builds a plain block as 1 into, 1 out", () => {
    expect(plainBlock("sc", 3)).toEqual({ stitch: "sc", into: 1, out: 1, repeat: 3 })
  })

  it("builds an increase as 1 into, 2 out, for any stitch", () => {
    expect(increaseBlock("dc")).toEqual({ stitch: "dc", into: 1, out: 2, repeat: 1 })
  })

  it("builds a decrease as 2 into, 1 out, for any stitch", () => {
    expect(decreaseBlock("hdc")).toEqual({ stitch: "hdc", into: 2, out: 1, repeat: 1 })
  })

  it("makeBlock dispatches to the right shape", () => {
    expect(makeBlock("tr", "increase", 2)).toEqual({ stitch: "tr", into: 1, out: 2, repeat: 2 })
  })

  it("builds a chain as 0 into, 1 out, unlike every worked stitch", () => {
    expect(plainBlock("ch", 4)).toEqual({ stitch: "ch", into: 0, out: 1, repeat: 4 })
  })
})

describe("sameBlockKind", () => {
  it("treats same stitch and shaping as the same kind regardless of repeat", () => {
    expect(sameBlockKind(plainBlock("sc", 1), plainBlock("sc", 5))).toBe(true)
  })

  it("treats a different stitch as a different kind", () => {
    expect(sameBlockKind(plainBlock("sc"), plainBlock("dc"))).toBe(false)
  })

  it("treats a different shape as a different kind even with the same stitch", () => {
    expect(sameBlockKind(plainBlock("sc"), increaseBlock("sc"))).toBe(false)
  })
})
