import { flagsForRow } from "./flags"
import type { Flag } from "./flags"
import { rowHeight, rowOutputCount } from "./stitchMath"
import type { Piece, Row } from "./types"

export interface RowResult {
  row: Row
  index: number
  stitchCount: number
  height: number
  cumulativeHeight: number
  flags: Flag[]
}

// Walks every row once, carrying forward the previous row's stitch count
// and the running height, so the UI and the eventual 3D preview can both
// read straight from this instead of recomputing it themselves.
export function evaluatePiece(piece: Piece): RowResult[] {
  const results: RowResult[] = []
  let previousCount = 0
  let cumulativeHeight = 0

  for (let index = 0; index < piece.rows.length; index++) {
    const row = piece.rows[index]
    const stitchCount = rowOutputCount(row)
    const height = rowHeight(row)
    const flags = flagsForRow(row, previousCount)

    cumulativeHeight += height
    results.push({ row, index, stitchCount, height, cumulativeHeight, flags })
    previousCount = stitchCount
  }

  return results
}
