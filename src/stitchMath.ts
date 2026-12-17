import { STITCH_HEIGHT } from "./types"
import type { Row } from "./types"

// How many stitches this row consumes from the row before it.
export function rowInputCount(row: Row): number {
  return row.blocks.reduce((sum, b) => sum + b.into * b.repeat, 0)
}

// How many stitches this row produces: its resulting stitch count.
export function rowOutputCount(row: Row): number {
  return row.blocks.reduce((sum, b) => sum + b.out * b.repeat, 0)
}

// A row's height is set by its tallest stitch; mixing stitch heights
// within one row is allowed, it just takes up the height of the tallest
// one used. An empty row still takes up a baseline single-crochet height
// rather than collapsing to nothing.
export function rowHeight(row: Row): number {
  if (row.blocks.length === 0) return STITCH_HEIGHT.sc
  return Math.max(...row.blocks.map((b) => STITCH_HEIGHT[b.stitch]))
}
