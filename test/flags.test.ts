import { describe, expect, it } from "vitest"
import { flagsForRow } from "../src/flags"
import { decreaseBlock, increaseBlock, plainBlock } from "../src/types"
import type { Row } from "../src/types"

function row(...blocks: Row["blocks"]): Row {
  return { id: "test", blocks }
}

describe("flagsForRow", () => {
  it("flags an empty row", () => {
    expect(flagsForRow(row(), 10)).toEqual([{ level: "info", message: "This row is empty." }])
  })

  it("gives the first row a free pass, even if it would otherwise look odd", () => {
    expect(flagsForRow(row(increaseBlock("sc", 20)), 0)).toEqual([])
  })

  it("has no flags when a row consistently uses up the previous row's stitches", () => {
    expect(flagsForRow(row(plainBlock("sc", 10)), 10)).toEqual([])
  })

  it("flags a row that under-uses the previous row's stitches", () => {
    const flags = flagsForRow(row(plainBlock("sc", 8)), 10)
    expect(flags.some((f) => f.message.includes("only uses 8 of the 10"))).toBe(true)
  })

  it("flags a row that asks for more stitches than exist", () => {
    const flags = flagsForRow(row(plainBlock("sc", 12)), 10)
    expect(flags.some((f) => f.message.includes("asks for 12 stitches"))).toBe(true)
  })

  it("flags more than doubling in one row", () => {
    // 11 increases from a row of 10 produces 22, which is past double.
    const flags = flagsForRow(row(increaseBlock("sc", 11)), 10)
    expect(flags.some((f) => f.message.includes("big jump"))).toBe(true)
  })

  it("flags less than halving in one row", () => {
    // 10 decreases from a row of 22 produces 10, which is under half of 22.
    const flags = flagsForRow(row(decreaseBlock("sc", 10)), 22)
    expect(flags.some((f) => f.message.includes("big drop"))).toBe(true)
  })

  it("does not flag exactly doubling", () => {
    const flags = flagsForRow(row(increaseBlock("sc", 10)), 10)
    expect(flags.some((f) => f.message.includes("big jump"))).toBe(false)
  })
})
