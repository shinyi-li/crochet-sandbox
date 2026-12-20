"use client"

import { useState } from "react"
import type { Theme } from "./theme"

// Everything here is decoration drawn in plain SVG. Colors come from CSS
// variables (see globals.css), so the day/night switch recolors it all
// without re-rendering.

// A pothos-style heart leaf, pointing down from its stem at (0, 0).
const LEAF = "M0 0 C -7 -1 -11 7 0 16 C 11 7 7 -1 0 0 Z"

function Leaf({ x, y, angle, size, shade }: { x: number; y: number; angle: number; size: number; shade: 1 | 2 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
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

function TrailingStem({ from, c1, c2, to, leaves, size = 1 }: { from: P; c1: P; c2: P; to: P; leaves: number; size?: number }) {
  const d = `M${from[0]} ${from[1]} C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${to[0]} ${to[1]}`
  return (
    <>
      <path d={d} stroke="var(--stem)" strokeWidth={1.6} fill="none" strokeLinecap="round" />
      {Array.from({ length: leaves }, (_, i) => {
        const t = (i + 1) / (leaves + 0.3)
        const [x, y] = bezier(from, c1, c2, to, t)
        const side = i % 2 === 0 ? 1 : -1
        return <Leaf key={i} x={x} y={y} angle={side * 38} size={size * (0.75 + 0.3 * Math.sin(i * 1.7) ** 2)} shade={i % 3 === 0 ? 2 : 1} />
      })}
    </>
  )
}

// A string of fairy lights swagged across the top of the room.
const SWAG_WIDTH = 150
const SWAG_COUNT = 8
const SAG = 34
function FairyLights() {
  const wire: string[] = ["M0 6"]
  const bulbs: { x: number; y: number; delay: number }[] = []
  for (let s = 0; s < SWAG_COUNT; s++) {
    const x0 = s * SWAG_WIDTH
    wire.push(`Q${x0 + SWAG_WIDTH / 2} ${6 + SAG * 2} ${x0 + SWAG_WIDTH} 6`)
    for (const t of [0.18, 0.39, 0.61, 0.82]) {
      // Quadratic from (x0, 6) through control (mid, 6 + 2*SAG) to (x0+w, 6).
      const y = 6 + 2 * SAG * 2 * t * (1 - t)
      bulbs.push({ x: x0 + SWAG_WIDTH * t, y, delay: ((s * 4 + t * 10) * 0.37) % 3 })
    }
  }
  return (
    <svg className="fairy-lights" viewBox={`0 0 ${SWAG_WIDTH * SWAG_COUNT} 90`} preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <radialGradient id="bulb-glow">
          <stop offset="0%" stopColor="var(--bulb-glow)" stopOpacity={0.85} />
          <stop offset="100%" stopColor="var(--bulb-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <path d={wire.join(" ")} stroke="var(--wire)" strokeWidth={1.2} fill="none" />
      {bulbs.map((b, i) => (
        <g key={i} transform={`translate(${b.x} ${b.y})`}>
          <circle className="bulb-glow" r={13} cy={6} fill="url(#bulb-glow)" style={{ animationDelay: `${b.delay}s` }} />
          <rect x={-1.8} y={-1} width={3.6} height={3.5} rx={0.8} fill="var(--bulb-cap)" />
          <ellipse className="bulb" cy={6} rx={3.2} ry={4.2} style={{ animationDelay: `${b.delay}s` }} />
        </g>
      ))}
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
      <FairyLights />
      <HangingVine side="left" />
      <HangingVine side="right" />
    </>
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
      <svg viewBox="0 0 260 200" className="desk-nook-svg">
        <defs>
          <linearGradient id="lamp-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--beam)" stopOpacity={0.55} />
            <stop offset="100%" stopColor="var(--beam)" stopOpacity={0} />
          </linearGradient>
        </defs>

        <polygon className="lamp-beam" points="150,80 192,80 236,140 76,140" fill="url(#lamp-beam)" />

        <rect x={4} y={140} width={252} height={9} rx={3} fill="var(--wood)" />
        <rect x={10} y={149} width={240} height={3} rx={1.5} fill="var(--wood-dark)" />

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
      </svg>
    </div>
  )
}
