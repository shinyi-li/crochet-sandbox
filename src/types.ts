export type StitchType = "sc" | "hdc" | "dc" | "tr"

// How tall one row of this stitch is, relative to single crochet. Roughly
// matches real proportions: half double is a little taller, double is
// about twice as tall, treble about three times.
export const STITCH_HEIGHT: Record<StitchType, number> = {
  sc: 1,
  hdc: 1.3,
  dc: 2,
  tr: 3,
}

export const STITCH_LABEL: Record<StitchType, string> = {
  sc: "single crochet",
  hdc: "half double",
  dc: "double crochet",
  tr: "treble crochet",
}

// A block names which stitch, and separately how it shapes: how many
// stitches of the row before it this consumes ("into"), and how many it
// produces ("out"). Increase and decrease are shaping choices that apply
// to any stitch, not stitch types of their own, so "2 dc in next st" is
// just dc with into: 1, out: 2, the same shaping as the sc version.
export interface Block {
  stitch: StitchType
  into: number
  out: number
  repeat: number
}

export function plainBlock(stitch: StitchType, repeat = 1): Block {
  return { stitch, into: 1, out: 1, repeat }
}

export function increaseBlock(stitch: StitchType, repeat = 1): Block {
  return { stitch, into: 1, out: 2, repeat }
}

export function decreaseBlock(stitch: StitchType, repeat = 1): Block {
  return { stitch, into: 2, out: 1, repeat }
}

export type Shape = "plain" | "increase" | "decrease"

export function makeBlock(stitch: StitchType, shape: Shape, repeat = 1): Block {
  switch (shape) {
    case "plain":
      return plainBlock(stitch, repeat)
    case "increase":
      return increaseBlock(stitch, repeat)
    case "decrease":
      return decreaseBlock(stitch, repeat)
  }
}

// Two blocks are the same kind of thing for tap-to-build-up purposes if
// they'd read the same in the row, same stitch and same shaping, just
// possibly a different repeat count.
export function sameBlockKind(a: Block, b: Block): boolean {
  return a.stitch === b.stitch && a.into === b.into && a.out === b.out
}

export interface Row {
  id: string
  blocks: Block[]
}

export type Construction = "round" | "flat"

export interface Piece {
  construction: Construction
  rows: Row[]
}
