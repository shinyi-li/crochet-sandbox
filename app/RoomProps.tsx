"use client"

import { useEffect, useState } from "react"

// Server and browser can disagree on Math.sin's last digit, which breaks
// hydration; round anything trig-derived before it reaches an attribute.
const r2 = (n: number) => Math.round(n * 100) / 100

// Props that fill the room around the editor. All plain SVG colored through
// CSS variables, so day and night restyle them without re-rendering. None of
// them use SVG gradients: the basket and plant are drawn twice (wall corners
// on wide screens, a floor strip on narrow ones) and a gradient defined in a
// hidden copy stops painting in the visible one.

// A wall clock that keeps the real time, for the "one more row" feeling.
export function WallClock() {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    setNow(new Date())
    const id = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(id)
  }, [])

  // Hands only after mount, so the server's markup doesn't disagree with the
  // browser's clock.
  const minutes = now ? now.getMinutes() + now.getSeconds() / 60 : 0
  const hours = now ? (now.getHours() % 12) + minutes / 60 : 0

  return (
    <svg className="wall-clock" viewBox="0 0 100 112" role="img" aria-label={now ? `Wall clock showing ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Wall clock"}>
      <line x1={50} y1={0} x2={50} y2={10} stroke="var(--cord)" strokeWidth={1} />
      <circle cx={50} cy={10} r={2} fill="var(--wood-dark)" />
      <circle cx={50} cy={60} r={44} fill="var(--wood)" />
      <circle cx={50} cy={60} r={38} fill="var(--paper)" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        const r1 = i % 3 === 0 ? 29 : 32
        return (
          <line
            key={i}
            x1={r2(50 + Math.sin(a) * r1)}
            y1={r2(60 - Math.cos(a) * r1)}
            x2={r2(50 + Math.sin(a) * 35)}
            y2={r2(60 - Math.cos(a) * 35)}
            stroke="var(--ink)"
            strokeWidth={i % 3 === 0 ? 2.2 : 1.2}
            strokeLinecap="round"
          />
        )
      })}
      {now && (
        <>
          <line x1={50} y1={60} x2={50} y2={40} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" transform={`rotate(${hours * 30} 50 60)`} />
          <line x1={50} y1={60} x2={50} y2={32} stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" transform={`rotate(${minutes * 6} 50 60)`} />
        </>
      )}
      <circle cx={50} cy={60} r={3} fill="var(--accent)" />
    </svg>
  )
}

// One polaroid of a finished project, clipped to the twine with a peg.
function Polaroid({ x, y, tilt, children }: { x: number; y: number; tilt: number; children: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <rect x={-19} y={0} width={38} height={46} rx={1.5} fill="var(--paper)" stroke="var(--paper-edge)" strokeWidth={0.8} />
      <svg x={-16} y={3} width={32} height={32} viewBox="-16 -16 32 32" overflow="hidden">
        {children}
      </svg>
      <path d="M-10 40 C -5 38, 2 42, 10 39" stroke="var(--text-muted)" strokeWidth={0.8} fill="none" opacity={0.6} />
      <rect x={-2.5} y={-6} width={5} height={11} rx={1.2} fill="var(--wood)" />
      <line x1={0} y1={-5} x2={0} y2={4} stroke="var(--wood-dark)" strokeWidth={0.7} />
    </g>
  )
}

export function Polaroids() {
  return (
    <svg className="polaroids" viewBox="0 0 160 110" role="img" aria-label="Polaroids of finished crochet projects pinned on twine">
      <path d="M-4 12 Q 80 30 164 12" stroke="var(--twine)" strokeWidth={1.2} fill="none" />
      {/* A granny square. */}
      <Polaroid x={28} y={17} tilt={-7}>
        <rect x={-16} y={-16} width={32} height={32} fill="var(--photo-bg-1)" />
        <rect x={-13} y={-13} width={26} height={26} rx={1.5} fill="var(--ch)" />
        <rect x={-10} y={-10} width={20} height={20} rx={1.5} fill="var(--sc)" />
        <rect x={-6.5} y={-6.5} width={13} height={13} rx={1.5} fill="var(--hdc)" />
        <rect x={-3} y={-3} width={6} height={6} rx={1} fill="var(--tr)" />
      </Polaroid>
      {/* A little amigurumi bear. */}
      <Polaroid x={80} y={21} tilt={4}>
        <rect x={-16} y={-16} width={32} height={32} fill="var(--photo-bg-2)" />
        <ellipse cx={0} cy={13} rx={10} ry={6} fill="var(--bear)" />
        <circle cx={-7} cy={-8} r={3.6} fill="var(--bear)" />
        <circle cx={7} cy={-8} r={3.6} fill="var(--bear)" />
        <circle cx={0} cy={0} r={9.5} fill="var(--bear)" />
        <ellipse cx={0} cy={3} rx={4} ry={3} fill="var(--bear-snout)" />
        <circle cx={-3.5} cy={-2} r={1} fill="#2e2a24" />
        <circle cx={3.5} cy={-2} r={1} fill="#2e2a24" />
        <circle cx={0} cy={2} r={0.9} fill="#2e2a24" />
      </Polaroid>
      {/* A striped scarf. */}
      <Polaroid x={132} y={17} tilt={-3}>
        <rect x={-16} y={-16} width={32} height={32} fill="var(--photo-bg-1)" />
        <g transform="rotate(-35)">
          {[-12, -6, 0, 6, 12].map((y, i) => (
            <rect key={y} x={-24} y={y - 3} width={48} height={6} fill={["var(--tr)", "var(--ch)", "var(--dc)", "var(--ch)", "var(--tr)"][i]} />
          ))}
        </g>
      </Polaroid>
    </svg>
  )
}

function YarnBall({ cx, cy, r, color, line }: { cx: number; cy: number; r: number; color: string; line: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <path
        d={`M${cx - r * 0.85} ${cy - r * 0.3} C ${cx - r * 0.3} ${cy - r * 0.9}, ${cx + r * 0.5} ${cy - r * 0.7}, ${cx + r * 0.85} ${cy}
            M${cx - r * 0.9} ${cy + r * 0.2} C ${cx - r * 0.2} ${cy - r * 0.5}, ${cx + r * 0.6} ${cy - r * 0.2}, ${cx + r * 0.8} ${cy + r * 0.5}
            M${cx - r * 0.6} ${cy + r * 0.7} C ${cx - r * 0.1} ${cy + r * 0.1}, ${cx + r * 0.4} ${cy + r * 0.2}, ${cx + r * 0.5} ${cy + r * 0.85}`}
        stroke={line}
        strokeWidth={1.3}
        fill="none"
        strokeLinecap="round"
      />
    </g>
  )
}

// A wicker basket of yarn, and a ginger cat asleep beside it.
export function YarnBasketWithCat() {
  return (
    <svg className="yarn-basket" viewBox="0 0 210 160" role="img" aria-label="A basket of yarn with a cat asleep beside it">
      <ellipse cx={108} cy={152} rx={100} ry={5} fill="var(--floor-shadow)" />

      <YarnBall cx={124} cy={86} r={15} color="var(--sc)" line="var(--yarn-line-sc)" />
      <YarnBall cx={154} cy={80} r={16} color="var(--ch)" line="var(--yarn-line-ch)" />
      <YarnBall cx={180} cy={89} r={13} color="var(--tr)" line="var(--yarn-line-tr)" />
      <path d="M156 92 L186 46 a 3.5 3.5 0 0 1 5 4" stroke="var(--hook)" strokeWidth={3.5} fill="none" strokeLinecap="round" />
      <path d="M101 98 L199 98 L190 150 L110 150 Z" fill="var(--wicker)" />
      {[108, 118, 128, 138].map((y) => (
        <path key={y} d={`M${103 + (y - 98) * 0.17} ${y} L${197 - (y - 98) * 0.17} ${y}`} stroke="var(--wicker-dark)" strokeWidth={1.2} />
      ))}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <path key={i} d={`M${114 + i * 11} 100 L${116 + i * 10} 148`} stroke="var(--wicker-dark)" strokeWidth={0.8} opacity={0.6} />
      ))}
      <rect x={97} y={92} width={106} height={9} rx={4.5} fill="var(--wicker-dark)" />
      <path d="M186 98 C 204 104, 208 132, 196 152" stroke="var(--tr)" strokeWidth={2} fill="none" strokeLinecap="round" />

      <g className="cat">
        <g className="cat-breathe">
          <path d="M90 140 C 100 154, 40 158, 20 146" stroke="var(--cat)" strokeWidth={9} fill="none" strokeLinecap="round" />
          <ellipse cx={58} cy={128} rx={38} ry={21} fill="var(--cat)" />
          <path d="M50 110 C 54 118, 54 130, 50 140 M64 109 C 68 118, 68 132, 64 143 M78 114 C 81 122, 81 132, 78 140" stroke="var(--cat-stripe)" strokeWidth={3} fill="none" strokeLinecap="round" />
          <path d="M20 146 C 26 150, 36 152, 44 151" stroke="var(--cat-light)" strokeWidth={6} fill="none" strokeLinecap="round" />
        </g>
        <path d="M14 112 L16 94 L28 106 Z" fill="var(--cat)" />
        <path d="M30 104 L42 94 L42 110 Z" fill="var(--cat)" />
        <path d="M17 108 L18 99 L24 105 Z M33 104 L39 99 L39 107 Z" fill="var(--cat-inner)" />
        <circle cx={28} cy={120} r={16} fill="var(--cat)" />
        <ellipse cx={28} cy={127} rx={8} ry={5} fill="var(--cat-light)" />
        <path d="M18 120 q 3.5 3 7 0 M31 120 q 3.5 3 7 0" stroke="var(--cat-dark)" strokeWidth={1.4} fill="none" strokeLinecap="round" />
        <path d="M26.5 124 L29.5 124 L28 126 Z" fill="var(--cat-nose)" />
        <g className="zzz">
          <text x={44} y={98}>z</text>
          <text x={52} y={88}>z</text>
          <text x={61} y={77}>z</text>
        </g>
      </g>
    </svg>
  )
}

// A snake plant in a ceramic pot, and a jar candle on a stack of books
// that lights itself when the lamp goes on.
export function PlantAndCandle() {
  const leaves = [
    { a: -24, h: 1.0, s: 1 },
    { a: -10, h: 1.3, s: 2 },
    { a: 2, h: 1.45, s: 1 },
    { a: 14, h: 1.2, s: 2 },
    { a: 27, h: 0.95, s: 1 },
    { a: -2, h: 0.9, s: 2 },
  ]
  return (
    <svg className="plant-candle" viewBox="0 0 200 230" role="img" aria-label="A potted snake plant and a candle on a stack of books">
      <ellipse cx={104} cy={222} rx={94} ry={5} fill="var(--floor-shadow)" />

      {leaves.map((l, i) => (
        <g key={i} transform={`translate(150 158) rotate(${l.a}) scale(1 ${l.h})`}>
          <path d="M0 0 C -10 -40 -8 -78 0 -100 C 8 -78 10 -40 0 0 Z" fill={`var(--leaf-${l.s})`} />
          <path d="M0 -4 C -2 -40 -1 -70 0 -92" stroke="var(--leaf-vein)" strokeWidth={1.2} fill="none" />
        </g>
      ))}
      <path d="M120 156 L180 156 L173 220 L127 220 Z" fill="var(--pot-2)" />
      <rect x={116} y={150} width={68} height={10} rx={3} fill="var(--pot-2-rim)" />
      <path d="M123 180 L177 180" stroke="var(--pot-2-band)" strokeWidth={4} />

      <rect x={14} y={204} width={86} height={16} rx={2} fill="var(--book-1)" />
      <rect x={20} y={190} width={76} height={14} rx={2} fill="var(--book-3)" />
      <rect x={16} y={178} width={80} height={12} rx={2} fill="var(--book-2)" />
      <path d="M18 212 L96 212 M24 197 L92 197 M20 184 L92 184" stroke="var(--book-line)" strokeWidth={1} />

      <g className="candle">
        <ellipse className="candle-glow" cx={56} cy={140} rx={30} ry={30} />
        <rect x={42} y={146} width={28} height={32} rx={5} fill="var(--jar)" />
        <rect x={44} y={156} width={24} height={20} rx={3} fill="var(--wax)" />
        <line x1={56} y1={156} x2={56} y2={149} stroke="var(--ink)" strokeWidth={1.2} />
        <path className="candle-flame" d="M56 134 C 60 141, 60 146, 56 148 C 52 146, 52 141, 56 134 Z" />
        <rect x={42} y={146} width={28} height={4} rx={2} fill="var(--jar-rim)" />
      </g>
    </svg>
  )
}
