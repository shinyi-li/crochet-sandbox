import { describe, expect, it } from "vitest"
import { evaluatePiece } from "../src/evaluate"
import { increaseBlock, plainBlock } from "../src/types"
import type { Piece } from "../src/types"

describe("evaluatePiece", () => {
  it("carries the previous row's stitch count forward for flagging", () => {
    const piece: Piece = {
      construction: "round",
      rows: [
        { id: "1", blocks: [plainBlock("sc", 6)] },
        { id: "2", blocks: [increaseBlock("sc", 6)] }, // 6 -> 12, exactly doubling, no flag
        { id: "3", blocks: [plainBlock("sc", 8)] }, // only uses 8 of the 12 stitches, should flag
      ],
    }
    const results = evaluatePiece(piece)
    expect(results.map((r) => r.stitchCount)).toEqual([6, 12, 8])
    expect(results[0].flags).toEqual([])
    expect(results[1].flags).toEqual([])
    expect(results[2].flags.some((f) => f.message.includes("only uses 8 of the 12"))).toBe(true)
  })

  it("accumulates height row by row", () => {
    const piece: Piece = {
      construction: "flat",
      rows: [
        { id: "1", blocks: [plainBlock("sc", 10)] },
        { id: "2", blocks: [plainBlock("dc", 10)] },
        { id: "3", blocks: [plainBlock("sc", 10)] },
      ],
    }
    const results = evaluatePiece(piece)
    // sc height 1, dc height 2, sc height 1: cumulative 1, 3, 4
    expect(results.map((r) => r.cumulativeHeight)).toEqual([1, 3, 4])
  })

  it("returns an empty result for a piece with no rows", () => {
    expect(evaluatePiece({ construction: "round", rows: [] })).toEqual([])
  })
})
