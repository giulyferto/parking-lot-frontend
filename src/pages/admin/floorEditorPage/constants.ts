import type { EditorTool } from '../../../components/FloorMap/useFloorPlanEditor'
import type { ColumnShape, VehicleType } from '../../../types'

export const VEHICLE_TYPES: VehicleType[] = ['CAR', 'MOTORCYCLE', 'EV', 'HANDICAP']

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  CAR: 'Car',
  MOTORCYCLE: 'Motorcycle',
  EV: 'Electric',
  HANDICAP: 'Accessible',
}

export function columnSizeLabel(shape: ColumnShape): string {
  return shape === 'square' ? 'Side (m)' : 'Diameter (m)'
}

// `select` is not in this strip - it's the floating arrow button pinned to the
// floor plan itself (see SelectHandle), so the default/idle tool sits on the
// canvas the way it does in a drawing app, not in the row of draw tools.
export const TOOLS: Array<[EditorTool, string]> = [
  ['boundary', 'Boundary'],
  ['column', 'Column'],
  ['wall', 'Wall'],
  ['street', 'Street'],
  ['entrance', 'Entrance'],
  ['spotRow', 'Parking row'],
  ['calibrate', 'Calibrate'],
]

export const TOOL_HINT: Record<EditorTool, string> = {
  select: '',
  boundary: 'Click each corner · click the first point or press Enter to close · Esc cancels',
  wall: 'Click both ends of a wall — it sticks to the boundary and other walls · keep clicking to chain the next one · closing the loop finishes · Esc stops',
  street: 'Click the start, each corner and the end · double-click or press Enter to finish · Esc cancels',
  column: 'Click to drop a column',
  entrance: 'Draw the boundary first · then click the two ends of the opening — it snaps onto the wall',
  spotRow: 'Click the two ends of the row — it sticks to walls and other bays · F switches side · Esc finishes',
  calibrate: 'Click two points across a distance you know, then enter it on the right',
}
