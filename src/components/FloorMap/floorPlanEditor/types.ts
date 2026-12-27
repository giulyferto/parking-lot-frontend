import type { ColumnShape, FloorElement, FloorElementKind, FloorElementStyle } from '../../../types'
import type { FloorElementInput, FloorElementPatch } from '../../../api/floorElements'
import { STREET_LANE_WIDTH_M } from '../floorElementStyles'
import type { Point } from '../geometry'
import type { WallSnap } from './wallSnap'

export type EditorTool =
  | 'select'
  | 'boundary'
  | 'column'
  | 'wall'
  | 'street'
  | 'entrance'
  | 'calibrate'
  | 'spotRow'

/** Tool -> the element kind + geometry shape it draws. `select`/`column`/`calibrate` absent. */
export const TOOL_SHAPE: Partial<
  Record<EditorTool, { kind: FloorElementKind; geomType: 'Polygon' | 'LineString' }>
> = {
  boundary: { kind: 'BOUNDARY', geomType: 'Polygon' },
  wall: { kind: 'WALL', geomType: 'LineString' },
  street: { kind: 'STREET', geomType: 'LineString' },
  entrance: { kind: 'ENTRANCE', geomType: 'LineString' },
}

/**
 * Length increment (meters) the in-progress segment snaps to when grid snap is
 * off. A raw pixel cursor can't be placed between e.g. 3.97 m and 4.01 m when
 * zoomed out, so exact measurements would be unreachable without this.
 */
export const LENGTH_SNAP_M = 0.05

/** What the next column dropped by the `column` tool looks like. `sizeM` is diameter / side. */
export interface ColumnSetup {
  shape: ColumnShape
  sizeM: number
}

/** What the next street drawn by the `street` tool looks like. */
export interface StreetSetup {
  lanes: number
  /** Total width; null = suggested from the number of lanes. */
  widthM: number | null
  /** Curve radius along the centerline; null = same as the width. */
  radiusM: number | null
}

export function streetSetupWidth({ lanes, widthM }: StreetSetup): number {
  return widthM && widthM > 0 ? widthM : lanes * STREET_LANE_WIDTH_M
}

/** The style a street drawn with this setup is saved (and previewed) with. */
export function streetSetupStyle(setup: StreetSetup): FloorElementStyle {
  return {
    lanes: setup.lanes,
    widthM: streetSetupWidth(setup),
    ...(setup.radiusM != null && { radiusM: setup.radiusM }),
  }
}

export type DraftState =
  | {
      mode: 'shape'
      kind: FloorElementKind
      geomType: 'Polygon' | 'LineString'
      vertices: Point[]
      /** Wall tool only: the wall just placed, which `elements` may not include until it reloads. */
      lastWall?: [Point, Point]
    }
  | { mode: 'ruler'; points: [Point, Point] }

export interface UseFloorPlanEditorOptions {
  elements: FloorElement[]
  gridStepM: number
  snapEnabled: boolean
  onCreate: (input: FloorElementInput) => void
  onUpdate: (id: string, patch: FloorElementPatch) => void
  onDelete: (id: string) => void
  onRescale: (factor: number) => void
}

export interface FloorPlanEditorBag {
  tool: EditorTool
  setTool: (t: EditorTool) => void
  draft: DraftState | null
  selectedElementId: string | null
  selectedElement: FloorElement | null
  /** True while the selected element's stroke color is being picked. */
  strokePreview: boolean
  setStrokePreview: (on: boolean) => void
  rulerLengthM: number | null
  columnSetup: ColumnSetup
  setColumnSetup: (patch: Partial<ColumnSetup>) => void
  streetSetup: StreetSetup
  setStreetSetup: (patch: Partial<StreetSetup>) => void
  snapEnabled: boolean
  gridStepM: number
  /**
   * Where a click while drawing actually lands: grid snap when it's on,
   * otherwise the pending segment's length snapped to `LENGTH_SNAP_M` so exact
   * measurements are reachable at any zoom. Used for the live draw preview.
   */
  snapDraftPoint: (worldRaw: Point, magnetM: number) => Point
  /** The wall tool's landing point and what it stuck to; `magnetM` is its reach in meters. */
  snapWall: (worldRaw: Point, magnetM: number) => WallSnap
  /** Pointer -> world (meters) from FloorMap's hit rect. */
  canvasClick: (world: Point, magnetM: number) => void
  canvasDblClick: () => void
  selectElement: (id: string | null) => void
  /** Commit a whole-element move (drag end). */
  endElementDrag: (id: string, dx: number, dy: number) => void
  /** Where a dragged vertex lands: on the wall for entrances, else grid-snapped when snap is on. */
  snapVertex: (el: FloorElement, worldRaw: Point) => Point
  /** Commit a single-vertex move (drag end). */
  endVertexDrag: (id: string, vertexIndex: number, world: Point) => void
  /** Commit a new vertex dragged out of the stretch between `segmentIndex` and the next vertex. */
  endVertexInsert: (id: string, segmentIndex: number, world: Point) => void
  /** Commit a ruler endpoint move (drag end). */
  moveRulerEnd: (which: 0 | 1, world: Point) => void
  commitCalibration: (actualLengthM: number) => void
  removeVertex: (vertexIndex: number) => void
  updateSelectedStyle: (patch: Partial<FloorElementStyle>) => void
  deleteSelected: () => void
  deleteElement: (id: string) => void
  cancelDraft: () => void
}
