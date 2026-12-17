import { rowInputCount, rowOutputCount } from "./stitchMath"
import type { Row } from "./types"

export type FlagLevel = "info" | "warning"

export interface Flag {
  level: FlagLevel
  message: string
}

// Friendly nudges, not hard errors: the point of this tool is letting
// someone try something unusual and see what happens, not gatekeeping
// them. previousCount is 0 for the first row, which has nothing before it
// to compare against, so it only ever gets the empty-row check.
export function flagsForRow(row: Row, previousCount: number): Flag[] {
  if (row.blocks.length === 0) {
    return [{ level: "info", message: "This row is empty." }]
  }

  if (previousCount === 0) {
    return []
  }

  const flags: Flag[] = []
  const input = rowInputCount(row)
  const output = rowOutputCount(row)

  if (input < previousCount) {
    flags.push({
      level: "warning",
      message: `This only uses ${input} of the ${previousCount} stitches from the row before it.`,
    })
  } else if (input > previousCount) {
    flags.push({
      level: "warning",
      message: `This asks for ${input} stitches, but the row before it only has ${previousCount}.`,
    })
  }

  if (output > previousCount * 2) {
    flags.push({ level: "warning", message: "That's a big jump, more than double the row before it." })
  } else if (output < Math.ceil(previousCount / 2)) {
    flags.push({ level: "warning", message: "That's a big drop, less than half the row before it." })
  }

  return flags
}
