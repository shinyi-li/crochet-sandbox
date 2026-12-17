# Crochet sandbox

A playful 3D visualizer for freehanding a crochet piece: drag or tap stitch blocks to build it row by row and watch the shape grow live, no finished pattern required. The point isn't to produce something you could actually crochet from, it's to answer "what would this look like" before committing yarn to an idea you're still playing with.

## How it relates to the pattern generator

A deliberately separate project, not a mode bolted onto [crochet-pattern-generator](https://github.com/shinyi-li/crochet-pattern-generator), since the two have different jobs and different feels. That one generates a real, shoppable pattern from a shape and reads as a cozy craft tool. This one is closer to a toy, exploratory and game-like, with no materials, gauge, or finished size to worry about. The two aren't code-sharing siblings, but this one borrows one proven idea from the other: a row is a sequence of typed stitch operations, the same shape as the pattern generator's own stitch graph, just authored by hand instead of compiled from geometry.

## The interaction model

- Build rows by adding stitch blocks to them, no "Generate" step: the 3D view updates live as blocks get added.
- A block separates which stitch (single crochet, half double, double, treble) from how it shapes (how many stitches it consumes from the row before it, and how many it produces), since increase and decrease are shaping choices that apply to any stitch type, not stitch types of their own.
- Flags, phrased as nudges rather than hard errors, for: a row's blocks not using up everything the row before it left; a row's blocks asking for more stitches than exist; a row more than doubling or less than halving in one step.

## The 3D view

- Two real construction modes, not one collapsed into the other: round pieces revolve into a stack of rings, inferring each row's effective radius from its stitch count via the same circumference math the pattern generator uses, just in reverse. Flat pieces grow as an actual flat sheet. A revolved flat panel would render as a tube, not a scarf, so this distinction has to stay.
- Each row's height in the preview reflects which stitch it used, not a flat constant: half double, double, and treble crochet are each roughly 1.3x, 2x, and 3x the height of single crochet.
- Free rotation by dragging, plus preset buttons for front, side, and top views.
- Matte or shiny surface, simple geometry, no individual fiber modeling. The point is reading as "crocheted," not photorealistic yarn.
- An ambient, gentle sway built from a handful of damped-spring control points along the piece (down the ring stack for round, across the sheet for flat), rather than a plain cosmetic animation, specifically so a future "poke it" interaction is just a new force applied at the nearest control point, not a different system. Applied mainly to flat, fabric-like pieces like scarves, since that reads as realistic draping. Round, amigurumi-style blobs stay closer to rigid, since the same sway reads as unintentional jiggle there rather than fabric behavior.

## Deliberately deferred

- Hook size, yarn weight, and color as customization layers, once the basics work.
- True interactive poke-and-deform touch input, which the spring-based sway above is built to support later without a rewrite.
- True cloth or soft-body physics, a real, buildable upgrade from the spring-based sway, just a much bigger lift, worth treating as its own future project rather than part of this one.
- True per-fiber yarn rendering: production-VFX-grade work, probably never worth pursuing here.

## Planned build order

1. The row-and-block data model, plus the live stitch-count math and the flagging logic, checkable as plain numbers before any 3D work starts.
2. The live, continuously-updating 3D preview, both construction modes.
3. The ambient spring-based sway, on flat pieces.
4. The playful visual pass: fonts, color-coded stitch blocks, friendly flag wording.

## Technology candidates

- Frontend: React via Next.js, in TypeScript, matching the sibling project
- 3D: Three.js via React Three Fiber, with @react-three/drei for orbit controls and camera presets
- Block editing: a focused drag-and-drop library like dnd-kit, or an even simpler tap-to-add palette as a first cut
- Look: a soft, pastel, rounded aesthetic with a friendly font pairing (something like Fredoka for headings, Nunito or Quicksand for body text), and color-coded stitch blocks by type, distinct from the pattern generator's warm-craft look
