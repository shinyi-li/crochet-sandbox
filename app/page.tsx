"use client"

import dynamic from "next/dynamic"
import { useRef, useState } from "react"
import { evaluatePiece } from "../src/evaluate"
import { makeBlock, sameBlockKind } from "../src/types"
import type { Block, Construction, Piece, Row, Shape, StitchType } from "../src/types"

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

function describeBlock(b: Block): string {
  const shapeLabel =
    b.stitch === "ch" || (b.into === 1 && b.out === 1)
      ? ""
      : b.into === 1 && b.out === 2
        ? " inc"
        : b.into === 2 && b.out === 1
          ? " dec"
          : ` (${b.into}\u2192${b.out})`
  return `${b.stitch}${shapeLabel} \u00d7${b.repeat}`
}

export default function Home() {
  const [piece, setPiece] = useState<Piece>({ construction: "round", rows: [newRow()] })
  const [activeRowId, setActiveRowIdState] = useState<string>(piece.rows[0].id)
  // A ref alongside the state: state drives re-renders, but a burst of
  // clicks faster than React's render cycle would otherwise read a stale
  // activeRowId from the closure. The ref is always current immediately.
  const activeRowIdRef = useRef(activeRowId)

  function setActiveRowId(id: string) {
    activeRowIdRef.current = id
    setActiveRowIdState(id)
  }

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
    <main className="page">
      <h1>Crochet sandbox</h1>
      <p className="subtitle">Tap in stitches, build it up row by row, and see what you get. No set pattern needed.</p>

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
                return isLast ? (
                  <button
                    key={i}
                    className={`chip stitch-${b.stitch}`}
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
                  <span key={i} className={`chip stitch-${b.stitch}`}>
                    {describeBlock(b)}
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
        <PiecePreview results={results} construction={piece.construction} />
        <p className="preview-hint">Drag to rotate. This is a stylized guess at proportions, not a measured pattern.</p>
      </div>
      </div>
    </main>
  )
}
