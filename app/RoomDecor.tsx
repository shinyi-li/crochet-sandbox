"use client"

import { useState } from "react"
import type { Theme } from "./theme"
import { PlantAndCandle, Polaroids, WallClock, YarnBasketWithCat } from "./RoomProps"

// Everything here is decoration drawn in plain SVG. Colors come from CSS
// variables (see globals.css), so the day/night switch recolors it all
// without re-rendering.

// Server and browser can disagree on Math.sin's last digit, which breaks
// hydration; round anything computed before it reaches an attribute.
const r2 = (n: number) => Math.round(n * 100) / 100

// A pothos-style heart leaf, pointing down from its stem at (0, 0).
const LEAF = "M0 0 C -7 -1 -11 7 0 16 C 11 7 7 -1 0 0 Z"

export function Leaf({ x, y, angle, size, shade }: { x: number; y: number; angle: number; size: number; shade: 1 | 2 }) {
  return (
    <g transform={`translate(${r2(x)} ${r2(y)}) rotate(${angle}) scale(${size})`}>
      <path d={LEAF} fill={`var(--leaf-${shade})`} />
      <path d="M0 1 L0 12" stroke="var(--leaf-vein)" strokeWidth={0.9} strokeLinecap="round" fill="none" />
    </g>
  )
}

// Points along a cubic bezier, for hanging leaves off a drawn stem.
type P = [number, number]
function bezier(p0: P, p1: P, p2: P, p3: P, t: number): P {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]
}

export function TrailingStem({ from, c1, c2, to, leaves, size = 1 }: { from: P; c1: P; c2: P; to: P; leaves: number; size?: number }) {
  const d = `M${from[0]} ${from[1]} C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${to[0]} ${to[1]}`
  return (
    <>
      <path d={d} stroke="var(--stem)" strokeWidth={1.6} fill="none" strokeLinecap="round" />
      {Array.from({ length: leaves }, (_, i) => {
        const t = (i + 1) / (leaves + 0.3)
        const [x, y] = bezier(from, c1, c2, to, t)
        const side = i % 2 === 0 ? 1 : -1
        return <Leaf key={i} x={x} y={y} angle={side * 38} size={r2(size * (0.75 + 0.3 * Math.sin(i * 1.7) ** 2))} shade={i % 3 === 0 ? 2 : 1} />
      })}
    </>
  )
}

// Deterministic "random" so the server and browser draw identical lights.
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Dot = { x: number; y: number; delay: number; duration: number; big: boolean }

function lightDot(d: Dot, i: number, glowId: string) {
  const timing = { animationDelay: `${r2(d.delay)}s`, animationDuration: `${r2(d.duration)}s` }
  return (
    <g key={i}>
      <circle className="fl-glow" cx={r2(d.x)} cy={r2(d.y)} r={d.big ? 7 : 5.5} fill={`url(#${glowId})`} style={timing} />
      <circle className="fl-dot" cx={r2(d.x)} cy={r2(d.y)} r={d.big ? 1.9 : 1.5} style={timing} />
    </g>
  )
}

function GlowDef({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={id}>
        <stop offset="0%" stopColor="var(--bulb-glow)" stopOpacity={0.9} />
        <stop offset="45%" stopColor="var(--bulb-glow)" stopOpacity={0.35} />
        <stop offset="100%" stopColor="var(--bulb-glow)" stopOpacity={0} />
      </radialGradient>
    </defs>
  )
}

// Fairy lights: hair-thin copper wire with tiny warm LEDs, a few loose
// strands draped unevenly across the top so they cross and tangle a little.
const LIGHTS_WIDTH = 1400
function FairyLights() {
  const rand = seeded(7)
  const wires: string[] = []
  const dots: Dot[] = []
  const strands = [
    { y: 4, sag: 26, span: 260, offset: -40 },
    { y: 2, sag: 40, span: 340, offset: -150 },
    { y: 6, sag: 16, span: 190, offset: -90 },
  ]
  for (const st of strands) {
    let xa = st.offset
    const parts = [`M${xa} ${st.y}`]
    while (xa < LIGHTS_WIDTH) {
      const span = st.span * (0.75 + 0.5 * rand())
      const sag = st.sag * (0.7 + 0.6 * rand())
      const xb = xa + span
      parts.push(`Q${(xa + xb) / 2} ${st.y + 2 * sag} ${xb} ${st.y}`)
      // LEDs every 14 to 24px along the swag, nudged so they never line up.
      let x = xa + 6 + rand() * 10
      while (x < xb - 4) {
        const t = (x - xa) / span
        dots.push({ x, y: st.y + 4 * sag * t * (1 - t), delay: rand() * 5, duration: 2.2 + rand() * 3.5, big: rand() < 0.2 })
        x += 14 + rand() * 10
      }
      xa = xb
    }
    wires.push(parts.join(" "))
  }
  return (
    <svg className="fairy-lights" viewBox={`0 0 ${LIGHTS_WIDTH} 110`} preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <GlowDef id="fl-glow-top" />
      {wires.map((d, i) => (
        <path key={i} d={d} className="fl-wire" fill="none" />
      ))}
      {dots.map((d, i) => lightDot(d, i, "fl-glow-top"))}
    </svg>
  )
}

// A curtain of light strands hanging straight down the wall at each side,
// like the ones in a cozy bedroom window.
function FairyCurtain({ side }: { side: "left" | "right" }) {
  const rand = seeded(side === "left" ? 11 : 23)
  const wires: string[] = []
  const dots: Dot[] = []
  for (let k = 0; k < 7; k++) {
    const x0 = 8 + k * 17 + rand() * 6
    const length = 130 + rand() * 170
    const wiggle = 2 + rand() * 3
    const phase = rand() * 6
    const at = (y: number) => x0 + wiggle * Math.sin(y / 38 + phase)
    const pts: string[] = []
    for (let y = 0; y <= length; y += 10) pts.push(`${at(y).toFixed(1)} ${y}`)
    wires.push(`M${pts.join(" L")}`)
    let y = 10 + rand() * 12
    while (y < length) {
      dots.push({ x: at(y), y, delay: rand() * 5, duration: 2.2 + rand() * 3.5, big: rand() < 0.2 })
      y += 15 + rand() * 9
    }
  }
  const id = `fl-glow-${side}`
  return (
    <svg className={`fairy-curtain fairy-curtain-${side}`} viewBox="0 0 130 480" aria-hidden="true">
      <GlowDef id={id} />
      {wires.map((d, i) => (
        <path key={i} d={d} className="fl-wire" fill="none" />
      ))}
      {dots.map((d, i) => lightDot(d, i, id))}
    </svg>
  )
}

// Pothos hanging down from the ceiling in the room's top corners.
function HangingVine({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`hanging-vine hanging-vine-${side}`} viewBox="0 0 110 320" aria-hidden="true">
      <g className="sway">
        <TrailingStem from={[50, 0]} c1={[40, 90]} c2={[70, 170]} to={[52, 300]} leaves={11} size={1.15} />
        <TrailingStem from={[56, 0]} c1={[80, 60]} c2={[78, 120]} to={[86, 190]} leaves={6} size={0.95} />
        <TrailingStem from={[46, 0]} c1={[20, 50]} c2={[22, 100]} to={[18, 150]} leaves={5} size={0.9} />
      </g>
    </svg>
  )
}

export function RoomDecor() {
  return (
    <>
      <div className="lamp-glow" aria-hidden="true" />
      <FairyCurtain side="left" />
      <FairyCurtain side="right" />
      <FairyLights />
      <HangingVine side="left" />
      <HangingVine side="right" />
      <WallClock />
      <Polaroids />
      <div className="corner-prop corner-left">
        <YarnBasketWithCat />
      </div>
      <div className="corner-prop corner-right">
        <PlantAndCandle />
      </div>
    </>
  )
}

// On screens too narrow for the wall corners, the basket, cat, plant and
// candle sit on a strip of floor below the editor instead.
export function RoomFloor() {
  return (
    <div className="room-floor" aria-hidden="true">
      <YarnBasketWithCat />
      <PlantAndCandle />
    </div>
  )
}

// A little shelf by the title: a potted pothos, a yarn ball with its hook,
// and a desk lamp whose pull cord switches the room between day and night.
export function DeskNook({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const [pulled, setPulled] = useState(false)
  const lampOn = theme === "night"

  function pull() {
    setPulled(true)
    window.setTimeout(() => setPulled(false), 350)
    onToggle()
  }

  return (
    <div className="desk-nook">
      <svg viewBox="0 0 400 200" className="desk-nook-svg">
        <defs>
          <linearGradient id="lamp-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--beam)" stopOpacity={0.55} />
            <stop offset="100%" stopColor="var(--beam)" stopOpacity={0} />
          </linearGradient>
        </defs>

        <polygon className="lamp-beam" points="290,80 332,80 376,140 196,140" fill="url(#lamp-beam)" />

        <rect x={4} y={140} width={392} height={9} rx={3} fill="var(--wood)" />
        <rect x={10} y={149} width={380} height={3} rx={1.5} fill="var(--wood-dark)" />
        <path d="M40 152 L40 166 L56 152 Z M344 152 L344 166 L360 152 Z" fill="var(--wood-dark)" />

        {/* Pattern books with a mug of tea on top. */}
        <rect x={10} y={130} width={78} height={10} rx={1.5} fill="var(--book-1)" />
        <rect x={16} y={120} width={68} height={10} rx={1.5} fill="var(--book-2)" />
        <rect x={12} y={111} width={72} height={9} rx={1.5} fill="var(--book-3)" />
        <path d="M14 135 L84 135 M20 125 L80 125 M16 115.5 L80 115.5" stroke="var(--book-line)" strokeWidth={1} />
        <g className="steam">
          <path d="M40 84 C 36 78, 44 74, 40 66" />
          <path d="M50 82 C 46 75, 55 71, 50 62" />
        </g>
        <path d="M58 94 C 70 94, 70 106, 58 106" stroke="var(--mug)" strokeWidth={3.5} fill="none" />
        <rect x={32} y={88} width={28} height={23} rx={4} fill="var(--mug)" />
        <ellipse cx={46} cy={89} rx={13} ry={2.4} fill="var(--tea)" />
        <path d="M52 89 L56 101" stroke="var(--cord)" strokeWidth={0.8} />
        <rect x={53.5} y={100} width={6} height={7} rx={1} fill="var(--tea-tag)" />

        <g transform="translate(118 0)">

        <g className="sway-slow">
          <TrailingStem from={[52, 110]} c1={[70, 118]} c2={[74, 150]} to={[66, 192]} leaves={6} size={0.8} />
        </g>
        <path d="M24 112 L58 112 L53 140 L29 140 Z" fill="var(--pot)" />
        <rect x={20} y={106} width={42} height={8} rx={2} fill="var(--pot-rim)" />
        <Leaf x={34} y={106} angle={160} size={1} shade={1} />
        <Leaf x={44} y={106} angle={195} size={1.15} shade={2} />
        <Leaf x={40} y={106} angle={140} size={0.85} shade={2} />
        <Leaf x={48} y={106} angle={220} size={0.9} shade={1} />

        <path d="M112 136 C 126 143, 138 137, 152 141" stroke="var(--yarn-ball)" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        <circle cx={100} cy={124} r={16} fill="var(--yarn-ball)" />
        <path
          d="M87 116 C 95 108, 108 110, 114 120 M85 125 C 95 115, 110 118, 115 130 M89 133 C 96 124, 107 126, 111 136 M96 108 C 92 118, 94 132, 102 140"
          stroke="var(--yarn-line)"
          strokeWidth={1.4}
          fill="none"
          strokeLinecap="round"
        />
        <path d="M92 116 L120 86 a 3 3 0 0 1 4 4" stroke="var(--hook)" strokeWidth={3} fill="none" strokeLinecap="round" />
        <circle cx={132} cy={130} r={10} fill="var(--yarn-ball-2)" />
        <path d="M124 126 C 129 121, 137 122, 141 129 M123 133 C 129 127, 137 129, 140 136" stroke="var(--yarn-line-2)" strokeWidth={1.2} fill="none" strokeLinecap="round" />
        </g>

        <g transform="translate(140 0)">

        <g
          className="lamp"
          role="switch"
          aria-checked={lampOn}
          aria-label="Desk lamp: switch between day and night"
          tabIndex={0}
          onClick={pull}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              pull()
            }
          }}
        >
          <title>{lampOn ? "Pull the cord to turn the lamp off" : "Pull the cord to turn the lamp on"}</title>
          {/* A generous invisible hit area so the thin arm and cord are easy to tap. */}
          <rect x={136} y={36} width={104} height={106} fill="transparent" />
          <ellipse cx={204} cy={139} rx={22} ry={4} fill="var(--lamp-metal-dark)" />
          <rect x={190} y={130} width={28} height={9} rx={3} fill="var(--lamp-metal)" />
          <path d="M204 132 L218 88 L174 52" stroke="var(--lamp-metal)" strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={218} cy={88} r={3.5} fill="var(--lamp-metal-dark)" />
          <circle className="lamp-bulb" cx={171} cy={79} r={6} />
          <path className="lamp-shade" d="M158 52 L184 52 L194 80 L148 80 Z" />
          <path d="M148 80 L194 80" stroke="var(--shade-trim)" strokeWidth={3} strokeLinecap="round" />
          <g className={pulled ? "cord pulled" : "cord"}>
            <line x1={188} y1={80} x2={188} y2={104} stroke="var(--cord)" strokeWidth={1.2} />
            <circle cx={188} cy={106} r={3} fill="var(--cord-bead)" />
          </g>
        </g>
        </g>
      </svg>
    </div>
  )
}
