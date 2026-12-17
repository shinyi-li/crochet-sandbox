import { describe, expect, it } from "vitest"
import { rowHeight, rowInputCount, rowOutputCount } from "../src/stitchMath"
import { decreaseBlock, increaseBlock, plainBlock } from "../src/types"
import type { Row } from "../src/types"

function row(...blocks: Row["blocks"]): Row {
  return { id: "test", blocks }
}

describe("rowInputCount / rowOutputCount", () => {
  it("a plain row consumes and produces the same count", () => {
    const r = row(plainBlock("sc", 10))
    expect(rowInputCount(r)).toBe(10)
    expect(rowOutputCount(r)).toBe(10)
  })

  it("the classic 'sc 2, inc' round: 18 into, 24 out, over 6 repeats", () => {
    const r = row(plainBlock("sc", 2), increaseBlock("sc"))
    // one repetition of the pair is 2 into + 1 into = 3 into, 2 out + 2 out = 4 out;
    // six repetitions of that pair would be a separate block each, so build it that way:
    const sixPairs = row(
      ...Array.from({ length: 6 }, () => [plainBlock("sc", 2), increaseBlock("sc")]).flat()
    )
    expect(rowInputCount(sixPairs)).toBe(18)
    expect(rowOutputCount(sixPairs)).toBe(24)
    // sanity check the single-pair arithmetic used above
    expect(rowInputCount(r)).toBe(3)
    expect(rowOutputCount(r)).toBe(4)
  })

  it("decreases consume more than they produce", () => {
    const r = row(decreaseBlock("sc", 6))
    expect(rowInputCount(r)).toBe(12)
    expect(rowOutputCount(r)).toBe(6)
  })

  it("mixed stitch types in one row sum correctly", () => {
    const r = row(plainBlock("dc", 4), increaseBlock("tr", 2))
    expect(rowInputCount(r)).toBe(4 + 2)
    expect(rowOutputCount(r)).toBe(4 + 4)
  })

  it("an empty row consumes and produces nothing", () => {
    expect(rowInputCount(row())).toBe(0)
    expect(rowOutputCount(row())).toBe(0)
  })
})

describe("rowHeight", () => {
  it("a plain single crochet row has height 1", () => {
    expect(rowHeight(row(plainBlock("sc", 10)))).toBe(1)
  })

  it("takes the tallest stitch when a row mixes stitch types", () => {
    expect(rowHeight(row(plainBlock("sc", 5), plainBlock("dc", 1)))).toBe(2)
  })

  it("falls back to single-crochet height for an empty row", () => {
    expect(rowHeight(row())).toBe(1)
  })
})
