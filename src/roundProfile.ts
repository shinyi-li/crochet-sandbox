import type { RowResult } from "./evaluate"
import type { WorkedStitch } from "./stitchShapes"
import { STITCH_HEIGHT } from "./types"

// The shape of a piece worked in rounds, starting from a magic ring.
//
// A magic ring is a loop of yarn with the tail crossed under the working
// yarn. Round 1 is worked into the middle of it, every stitch wrapping
// round the ring strand (and the tail lying beside it), then the tail is
// pulled to cinch the ring shut. Most patterns chain 1 first, which
// doesn't count as a stitch; taller stitches chain more.
//
// Lengths here are in stitch widths, like the stitch shapes. The ring lies
// flat in the y = 0 plane with the right side of the work facing up (+y),
// and rounds go out from it and down, the way amigurumi hang from the
// ring they start at, so the camera sees the right side.

// Where the ring strand passes through a round-1 stitch, in the stitch's
// own frame (s along the round, v up the stitch, w toward its front): the
// opening the stitch's base wraps round, found as the line through it
// farthest from all of the stitch's yarn (about one yarn width clear),
// which is also where the chain's top strand runs for row 1 of a flat
// piece.
export const RING_V = 0.36
export const RING_W = 0.26

// How many chain loops start round 1 (none of them counting as a
// stitch), and how much of the ring's circumference they take up between
// the last stitch and the first.
export const START_LINKS: Record<WorkedStitch, number> = { sc: 1, hdc: 1, dc: 2, tr: 3 }
export const startGap = (kind: WorkedStitch) => (START_LINKS[kind] === 1 ? 0.7 : 1)

// A cinched ring can only close until the stitches' legs, two per stitch,
// pack shoulder to shoulder inside it (squashed a little, as soft yarn
// does), so the more stitches there are the bigger the ring stays; round
// about ten it starts leaving a hole, as crocheters find.
export const ringRadius = (stitches: number) => 0.45 + 0.07 * stitches

// Round 1's tops may stretch this much past one stitch width each before
// the round would rather cup than lie flat.
const ROUND_ONE_STRETCH = 1.45

// Round 1's size and shape, from its height and stitch count and the
// starting chain's share of the circle.
export function firstRound(height: number, stitches: number, gap: number) {
  const around = stitches + gap
  const ring = ringRadius(stitches)
  const reach = height - RING_V
  const wanted = (ROUND_ONE_STRETCH * around) / (2 * Math.PI) - ring
  const cup = Math.acos(Math.min(1, Math.max(0, wanted / reach)))
  return { around, ring, cup, top: { r: ring + reach * Math.cos(cup), y: -reach * Math.sin(cup) } }
}

export interface RoundOne {
  kind: WorkedStitch
  stitches: number
  // the stitch count plus the starting chain's share of the circle
  around: number
  ring: number
  // how far round 1 tips down from flat, radians (0 lies flat)
  cup: number
  height: number
  // where round 1's tops end up: radius out from the center, and height
  // (negative: below the ring)
  top: { r: number; y: number }
}

export function roundOne(kind: WorkedStitch, stitches: number): RoundOne {
  const height = STITCH_HEIGHT[kind]
  return { kind, stitches, height, ...firstRound(height, stitches, startGap(kind)) }
}

// Where each round's tops sit, out from the center and down from the
// ring, and which way its stitches stand (`up`, a unit (radius, height)
// direction from the round below). Each round stands its own height
// along the fabric from the last, and wants one stitch width per stitch
// round its circumference (give or take ROUND_STRETCH), plus the share of
// the ring's own opening that round 1 started with: so adding about 2 pi
// stitch heights' worth of stitches a round (6 single crochet, 12 double)
// keeps it flat, fewer curves it down, none makes a straight wall, and
// taking stitches away draws it back in.
// How far a later round's stitches will stretch to lie flat: enough for
// the 6 single crochet a round that crocheters increase by for a flat
// circle (2 pi of them would be exactly enough without stretching).
const ROUND_STRETCH = 1.06

export interface RoundRing {
  result: RowResult
  r: number
  y: number
  up: [number, number]
  from: { r: number; y: number }
}

export function roundRings(results: RowResult[]): { ring: number; rounds: RoundRing[] } {
  const rounds: RoundRing[] = []
  let ring = 0
  let offset = 0
  for (const result of results) {
    const n = result.stitchCount
    const H = result.height
    if (n <= 0) continue
    const prev = rounds[rounds.length - 1]
    if (!prev) {
      const f = firstRound(H, n, H >= STITCH_HEIGHT.dc ? 1 : 0.7)
      ring = f.ring
      offset = f.top.r - n / (2 * Math.PI)
      rounds.push({ result, r: f.top.r, y: f.top.y, up: [Math.cos(f.cup), -Math.sin(f.cup)], from: { r: ring, y: 0 } })
      continue
    }
    const target = (n * ROUND_STRETCH) / (2 * Math.PI) + offset
    const dr = Math.min(H, Math.max(-H, target - prev.r))
    const dy = -Math.sqrt(Math.max(0, H * H - dr * dr))
    rounds.push({ result, r: prev.r + dr, y: prev.y + dy, up: [dr / H, dy / H], from: { r: prev.r, y: prev.y } })
  }
  return { ring, rounds }
}

export type V3 = [number, number, number]

// From a round-1 stitch's own frame into the round's: stitch `s` goes
// counterclockwise round the ring seen from the front (right-handed
// crocheters work right to left), its height running out from the ring
// and tipping down by the round's cup, its front facing up and out.
export function ringPoint(r1: RoundOne, [s, v, w]: V3): V3 {
  const th = (2 * Math.PI * s) / r1.around
  const dv = v - RING_V
  const dw = w - RING_W
  const c = Math.cos(r1.cup)
  const sn = Math.sin(r1.cup)
  const radius = r1.ring + dv * c + dw * sn
  const y = -dv * sn + dw * c
  return [radius * Math.cos(th), y, -radius * Math.sin(th)]
}

// The other way: a point of the round back into a stitch's frame, `near`
// telling which turn of the ring it's on (the s it should be close to).
export function ringLocal(r1: RoundOne, [x, y, z]: V3, near: number): V3 {
  let s = (Math.atan2(-z, x) * r1.around) / (2 * Math.PI)
  while (s - near > r1.around / 2) s -= r1.around
  while (near - s > r1.around / 2) s += r1.around
  const a = Math.hypot(x, z) - r1.ring
  const c = Math.cos(r1.cup)
  const sn = Math.sin(r1.cup)
  return [s, RING_V + a * c - y * sn, RING_W + a * sn + y * c]
}

// Round 1 starts with the tail coming up out of the middle of the ring on
// the wrong side to where it joins the ring, `TAIL_JOIN_S` along in the
// first stitch's frame, between the first and second stitches' bases.
// From its loose end, in the round.
export const TAIL_JOIN_S = 0.85
// How many of startTail's points, from the loose end, are fixed; the rest
// are settled with the start of the round (src/ringShapes.ts).
export const TAIL_FIXED = 3

export function startTail(r1: { ring: number; around: number; cup: number }): V3[] {
  const join = ringPoint(r1 as RoundOne, [TAIL_JOIN_S, RING_V, RING_W])
  const dir = [join[0] / r1.ring, join[2] / r1.ring]
  const p = (r: number, y: number): V3 => [dir[0] * r, y, dir[1] * r]
  return [p(0.05, -2.4), p(0.07, -1.8), p(0.1, -1.2), p(0.15 * r1.ring, -0.7), p(0.35 * r1.ring, -0.32), p(0.65 * r1.ring, -0.08)]
}

// ---------------------------------------------------------------------
// The magic ring before it's pulled shut. Round 1 is worked into the
// ring while it's still an open loop: each stitch goes into the middle,
// pulls a loop up from under the ring and finishes over it, so the
// stitches sit side by side along the loop, each wrapped round it, with
// the rest of the loop bare back round to the X where the working yarn
// crosses over the tail. Only once the round is done is the tail pulled
// to close it (src/ringPath.ts draws that once the next round starts).
//
// Along the open ring, one stitch width of `s` is one stitch width of
// the ring itself (around = its circumference), and the ring only grows
// past its usual size when there are too many stitches to fit, leaving
// room for the start and some bare loop either way.
export const OPEN_RING_RADIUS = 1.8
// where the working yarn crosses over the tail, in the first stitch's
// frame: just before the starting chain
export const OPEN_CROSS_S = -1.15
const OPEN_BARE = 1.6
// how much the stitches' tops spread apart, standing out from the ring,
// before they'd rather tip down round it
const OPEN_HEAD_STRETCH = 1.15

export function openRound(kind: WorkedStitch, stitches: number): RoundOne {
  const height = STITCH_HEIGHT[kind]
  const ring = Math.max(OPEN_RING_RADIUS, (stitches - OPEN_CROSS_S + OPEN_BARE) / (2 * Math.PI))
  const around = 2 * Math.PI * ring
  const reach = height - RING_V
  const cup = Math.acos(Math.min(1, ((OPEN_HEAD_STRETCH - 1) * ring) / reach))
  return { kind, stitches, height, around, ring, cup, top: { r: ring + reach * Math.cos(cup), y: -reach * Math.sin(cup) } }
}

// The open ring's own strand, in the first stitch's frame: from where the
// tail comes in, just past the X, once round clockwise (against the way
// the stitches go, under every one of them), and up over the tail at the
// X. The tail passes under there, the ring's end over it.
const CROSS_LIFT = 0.17

export function openRingStrand(r1: RoundOne, spacing = 0.1): V3[] {
  const from = OPEN_CROSS_S + r1.around
  const steps = Math.ceil(r1.around / spacing)
  const out: V3[] = []
  for (let i = 0; i <= steps; i++) {
    const s = from - (r1.around * i) / steps
    const t = Math.min(1, (from - s) / 0.7)
    const u = Math.min(1, (s - OPEN_CROSS_S) / 0.7)
    const lift = -CROSS_LIFT * (1 - t) * (1 - t) + CROSS_LIFT * (1 - u) * (1 - u)
    out.push([s, RING_V, RING_W + lift])
  }
  return out
}

// The tail, from its loose end out beyond the ring, in to where it
// passes under the X and becomes the ring.
export function openTail(): V3[] {
  const s = OPEN_CROSS_S + 0.0
  return [
    [s + 1.25, RING_V + 2.3, RING_W - 0.05],
    [s + 0.9, RING_V + 1.6, RING_W - 0.1],
    [s + 0.5, RING_V + 0.85, RING_W - 0.15],
    [s + 0.18, RING_V + 0.3, RING_W - CROSS_LIFT],
  ]
}
