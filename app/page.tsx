"use client"

import dynamic from "next/dynamic"
import { useRef, useState } from "react"
import { evaluatePiece } from "../src/evaluate"
import { makeBlock, sameBlockKind } from "../src/types"
import type { Block, Construction, Piece, Row, Shape, StitchType } from "../src/types"
import { DeskNook, RoomDecor, RoomFloor } from "./RoomDecor"
import { useTheme } from "./theme"

// react-three-fiber touches browser-only internals that break Next's
// server-side prerendering pass, even inside a "use client" component, so
// it has to be loaded client-only rather than imported directly.
const PiecePreview = dynamic(() => import("./PiecePreview").then((m) => m.PiecePreview), { ssr: false })

const STITCH_TYPES: StitchType[] = ["sc", "hdc", "dc", "tr"]
const SHAPES: { shape: Shape; label: string }[] = [
  { shape: "plain", label: "plain" },
  { shape: "increase", label: "inc" },
  { shape: "decrease", label: "dec" },
]

function newRow(): Row {
  return { id: crypto.randomUUID(), blocks: [] }
}

// Most stitches one block can hold when its count is typed in. Far more
// than a hand-made row needs, low enough that the 3D view stays smooth.
const MAX_REPEAT = 99

function describeBlock(b: Block): string {
  const shapeLabel =
    b.stitch === "ch" || (b.into === 1 && b.out === 1)
      ? ""
      : b.into === 1 && b.out === 2
        ? " inc"
        : b.into === 2 && b.out === 1
          ? " dec"
          : ` (${b.into}\u2192${b.out})`
  return `${b.stitch}${shapeLabel}`
}

export default function Home() {
  const [piece, setPiece] = useState<Piece>({ construction: "round", rows: [newRow()] })
  const [activeRowId, setActiveRowIdState] = useState<string>(piece.rows[0].id)
  // A ref alongside the state: state drives re-renders, but a burst of
  // clicks faster than React's render cycle would otherwise read a stale
  // activeRowId from the closure. The ref is always current immediately.
  const activeRowIdRef = useRef(activeRowId)
  // Which chip's count is being typed into, and what has been typed so far.
  const [editing, setEditingState] = useState<{ rowId: string; index: number; draft: string } | null>(null)
  // Mirrored in a ref so Enter/Escape followed by the input's blur (which
  // can fire as it unmounts) commits at most once: a second commit of "0"
  // would delete the next block too.
  const editingRef = useRef(editing)

  function setEditing(next: typeof editing) {
    editingRef.current = next
    setEditingState(next)
  }

  function setActiveRowId(id: string) {
    activeRowIdRef.current = id
    setActiveRowIdState(id)
  }

  const [theme, toggleTheme] = useTheme()

  const results = evaluatePiece(piece)
  const widest = results.length > 0 ? Math.max(...results.map((r) => r.stitchCount)) : 0

  function setConstruction(construction: Construction) {
    setPiece((p) => ({ ...p, construction }))
  }

  function addBlockToActiveRow(stitch: StitchType, shape: Shape) {
    const targetRowId = activeRowIdRef.current
    setPiece((p) => ({
      ...p,
      rows: p.rows.map((row) => {
        if (row.id !== targetRowId) return row
        const blocks = [...row.blocks]
        const last = blocks[blocks.length - 1]
        const candidate = makeBlock(stitch, shape, 1)
        if (last && sameBlockKind(last, candidate)) {
          blocks[blocks.length - 1] = { ...last, repeat: last.repeat + 1 }
        } else {
          blocks.push(candidate)
        }
        return { ...row, blocks }
      }),
    }))
  }

  function removeLastBlock(rowId: string) {
    setPiece((p) => ({
      ...p,
      rows: p.rows.map((row) => {
        if (row.id !== rowId) return row
        const blocks = [...row.blocks]
        const last = blocks[blocks.length - 1]
        if (!last) return row
        if (last.repeat > 1) {
          blocks[blocks.length - 1] = { ...last, repeat: last.repeat - 1 }
        } else {
          blocks.pop()
        }
        return { ...row, blocks }
      }),
    }))
  }

  // Typed counts: 0 removes the block, anything else is clamped to
  // 1..MAX_REPEAT, and text that isn't a number leaves the count alone.
  function setBlockRepeat(rowId: string, index: number, typed: string) {
    const n = Number.parseInt(typed, 10)
    if (!Number.isFinite(n)) return
    setPiece((p) => ({
      ...p,
      rows: p.rows.map((row) => {
        if (row.id !== rowId || !row.blocks[index]) return row
        const blocks = [...row.blocks]
        if (n <= 0) blocks.splice(index, 1)
        else blocks[index] = { ...blocks[index], repeat: Math.min(MAX_REPEAT, n) }
        return { ...row, blocks }
      }),
    }))
  }

  function commitEditing() {
    const current = editingRef.current
    if (current) setBlockRepeat(current.rowId, current.index, current.draft)
    setEditing(null)
  }

  function addRow() {
    const row = newRow()
    setPiece((p) => ({ ...p, rows: [...p.rows, row] }))
    setActiveRowId(row.id)
  }

  function duplicateRow(rowId: string) {
    const idx = piece.rows.findIndex((r) => r.id === rowId)
    const source = piece.rows[idx]
    if (!source) return
    const copy: Row = { id: crypto.randomUUID(), blocks: source.blocks.map((b) => ({ ...b })) }
    const rows = [...piece.rows]
    rows.splice(idx + 1, 0, copy)
    setPiece((p) => ({ ...p, rows }))
    setActiveRowId(copy.id)
  }

  function deleteRow(rowId: string) {
    const idx = piece.rows.findIndex((r) => r.id === rowId)
    const remaining = piece.rows.filter((r) => r.id !== rowId)
    const finalRows = remaining.length > 0 ? remaining : [newRow()]
    setPiece((p) => ({ ...p, rows: finalRows }))
    if (rowId === activeRowId) {
      setActiveRowId(finalRows[Math.min(idx, finalRows.length - 1)].id)
    }
  }

  return (
    <>
    <RoomDecor />
    <main className="page">
      <header className="room-header">
        <div>
          <h1>Crochet sandbox</h1>
          <p className="subtitle">Tap in stitches, build it up row by row, and see what you get. No set pattern needed.</p>
        </div>
        <DeskNook theme={theme} onToggle={toggleTheme} />
      </header>

      <div className="layout">
      <div className="editor-column">
      <div className="card">
        <div className="field">
          <label>Shape</label>
          <div className="toggle-group">
            <button
              className={piece.construction === "round" ? "toggle active" : "toggle"}
              onClick={() => setConstruction("round")}
            >
              Round
            </button>
            <button
              className={piece.construction === "flat" ? "toggle active" : "toggle"}
              onClick={() => setConstruction("flat")}
            >
              Flat
            </button>
          </div>
        </div>
      </div>

      <div className="card palette">
        <div className="palette-group">
          <span className="palette-label">ch</span>
          <div className="palette-buttons">
            <button className="chip-button stitch-ch" onClick={() => addBlockToActiveRow("ch", "plain")}>
              chain
            </button>
          </div>
        </div>
        {STITCH_TYPES.map((stitch) => (
          <div key={stitch} className="palette-group">
            <span className="palette-label">{stitch}</span>
            <div className="palette-buttons">
              {SHAPES.map(({ shape, label }) => (
                <button
                  key={shape}
                  className={`chip-button stitch-${stitch}`}
                  onClick={() => addBlockToActiveRow(stitch, shape)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="summary">
        {results.length} row{results.length === 1 ? "" : "s"} built, {widest} stitches at the widest point.
      </p>

      <div className="rows">
        {results.map(({ row, index, stitchCount, flags }) => (
          <div
            key={row.id}
            className={row.id === activeRowId ? "row-strip active" : "row-strip"}
            onClick={() => setActiveRowId(row.id)}
          >
            <div className="row-header">
              <span className="row-number">Row {index + 1}</span>
              <span className="row-count">{stitchCount} sts</span>
              <button
                className="icon-button"
                title="Duplicate this row"
                onClick={(e) => {
                  e.stopPropagation()
                  duplicateRow(row.id)
                }}
              >
                &#10697;
              </button>
              <button
                className="icon-button"
                title="Delete this row"
                onClick={(e) => {
                  e.stopPropagation()
                  deleteRow(row.id)
                }}
              >
                &times;
              </button>
            </div>

            <div className="chips">
              {row.blocks.length === 0 && <span className="empty-hint">tap the palette above to add stitches</span>}
              {row.blocks.map((b, i) => {
                const isLast = i === row.blocks.length - 1
                const isEditing = editing?.rowId === row.id && editing.index === i
                return (
                  <span key={i} className={`chip stitch-${b.stitch}`}>
                    {isLast ? (
                      <button
                        className="chip-label"
                        title="Tap to remove one"
                        onClick={(e) => {
                          e.stopPropagation()
                          setActiveRowId(row.id)
                          removeLastBlock(row.id)
                        }}
                      >
                        {describeBlock(b)}
                      </button>
                    ) : (
                      <span className="chip-label">{describeBlock(b)}</span>
                    )}
                    {isEditing ? (
                      <input
                        className="chip-count-input"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_REPEAT}
                        aria-label={`How many ${describeBlock(b)}`}
                        autoFocus
                        value={editing.draft}
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitEditing()
                          else if (e.key === "Escape") setEditing(null)
                        }}
                        onBlur={commitEditing}
                      />
                    ) : (
                      <button
                        className="chip-count"
                        title="Tap to type how many"
                        onClick={(e) => {
                          e.stopPropagation()
                          setActiveRowId(row.id)
                          setEditing({ rowId: row.id, index: i, draft: String(b.repeat) })
                        }}
                      >
                        &times;{b.repeat}
                      </button>
                    )}
                  </span>
                )
              })}
            </div>

            {flags.length > 0 && (
              <div className="flags">
                {flags.map((f, i) => (
                  <span key={i} className={`flag flag-${f.level}`}>
                    {f.message}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <button className="button" onClick={addRow}>
        + Add row
      </button>
      </div>

      <div className="preview-column">
        <PiecePreview results={results} construction={piece.construction} night={theme === "night"} />
        <p className="preview-hint">Drag to rotate. This is a stylized guess at proportions, not a measured pattern.</p>
      </div>
      </div>
      <RoomFloor />
    </main>
    </>
  )
}
