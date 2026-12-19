// How a worked stitch leans so a flat piece stacks straight.
//
// A stitch's head lies along the top of the row reaching forward, toward
// the next stitch, whose legs are pulled up through its tip; its post
// stands back where it was worked. Left that way, every row would sit a
// little ahead of its own posts, and since the work turns at the end of
// every row, that would put each row a little to one side of the one
// below and then the other: a piece that zigzags up instead of standing
// straight. Real yarn gives, and the stitches settle over one another.
//
// So in a stitch's unit frame (see src/stitchShapes.ts) everything is
// shifted along the row by leanAt(height, v): the post forward by LEAN,
// the head back by LEAN. An upright stitch's yarn sits about LEAN behind
// the middle all the way up its post and about LEAN ahead of it in its
// head, so this centers every height of every stitch on s = ROW_SHIFT / 2,
// which is where the turned rows above and below center too.
//
// The switch happens across the narrow band where the head's legs rise
// into it, just below the next row's hole, and mirrored just below this
// row's own hole: there, this row's bottom has to shift exactly as the
// head of the row below it does, so that every strand at a given height,
// whichever row it belongs to, moves together and nothing that passes
// through something else stops doing so.
export const LEAN = 0.3

// The band, relative to a hole: from this far below it to this far above.
const BELOW = 0.25
const ABOVE = 0.05

const step = (x: number) => {
  const t = Math.min(1, Math.max(0, (x + BELOW) / (BELOW + ABOVE)))
  return t * t * (3 - 2 * t)
}

export function leanAt(height: number, v: number): number {
  // -1 below this row's hole (the row below's head), +1 up the post, -1
  // from the next row's hole up (this row's head)
  return LEAN * (2 * step(v) - 1 - 2 * step(v - height))
}
