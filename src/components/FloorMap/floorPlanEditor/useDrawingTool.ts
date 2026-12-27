import { useCallback, useMemo, type Dispatch, type SetStateAction } from 'react'
import type { FloorElement, Geometry } from '../../../types'
import type { FloorElementInput } from '../../../api/floorElements'
import { closestPointOnPath, distance, snapToGrid, type Point } from '../geometry'
import { elementHitTest } from '../floorElements'
import { COLUMN_DEFAULT_RADIUS_M, STREET_DEFAULT_WIDTH_M } from '../floorElementStyles'
import { snapStreetPoint } from './streetSnap'
import { snapWallPoint, wallOutcome, type WallSnap } from './wallSnap'
import {
  TOOL_SHAPE,
  LENGTH_SNAP_M,
  type ColumnSetup,
  type DraftState,
  type EditorTool,
  type StreetSetup,
} from './types'

export interface UseDrawingToolArgs {
  tool: EditorTool
  setToolState: Dispatch<SetStateAction<EditorTool>>
  draft: DraftState | null
  setDraft: Dispatch<SetStateAction<DraftState | null>>
  elements: FloorElement[]
  gridStepM: number
  snapEnabled: boolean
  boundaryRing: Point[] | null
  columnSetup: ColumnSetup
  streetSetup: StreetSetup
  onCreate: (input: FloorElementInput) => void
  setSelectedElementId: Dispatch<SetStateAction<string | null>>
}

export function useDrawingTool(args: UseDrawingToolArgs) {
  const {
    tool,
    setToolState,
    draft,
    setDraft,
    elements,
    gridStepM,
    snapEnabled,
    boundaryRing,
    columnSetup,
    streetSetup,
    onCreate,
    setSelectedElementId,
  } = args

  const snap = useCallback(
    (p: Point): Point => (snapEnabled ? snapToGrid(p, gridStepM) : p),
    [snapEnabled, gridStepM],
  )

  const lastWall = draft?.mode === 'shape' ? draft.lastWall : undefined
  const wallSources = useMemo(
    () =>
      lastWall
        ? [
            ...elements,
            { kind: 'WALL' as const, geometry: { type: 'LineString' as const, coordinates: lastWall } },
          ]
        : elements,
    [elements, lastWall],
  )

  const snapWall = useCallback(
    (worldRaw: Point, magnetM: number): WallSnap =>
      snapWallPoint(worldRaw, wallSources, {
        anchor: draft?.mode === 'shape' ? (draft.vertices[draft.vertices.length - 1] ?? null) : null,
        tolM: magnetM,
        gridStepM: snapEnabled ? gridStepM : 0,
      }),
    [wallSources, draft, snapEnabled, gridStepM],
  )

  const snapDraftPoint = useCallback(
    (worldRaw: Point, magnetM: number): Point => {
      if (tool === 'wall') return snapWall(worldRaw, magnetM).point
      if (tool === 'entrance') {
        return boundaryRing ? closestPointOnPath(worldRaw, boundaryRing, true).point : worldRaw
      }
      if (snapEnabled && gridStepM > 0 && tool !== 'street') return snapToGrid(worldRaw, gridStepM)
      const anchor =
        draft?.mode === 'shape' && draft.vertices.length > 0
          ? draft.vertices[draft.vertices.length - 1]
          : null
      if (tool === 'street') {
        return snapStreetPoint(worldRaw, {
          anchor,
          ring: boundaryRing,
          gridStepM: snapEnabled ? gridStepM : 0,
        })
      }
      if (!anchor) return worldRaw
      const dx = worldRaw[0] - anchor[0]
      const dy = worldRaw[1] - anchor[1]
      const len = Math.hypot(dx, dy)
      if (len < 1e-9) return worldRaw
      const snapped = Math.round(len / LENGTH_SNAP_M) * LENGTH_SNAP_M
      const scale = snapped / len
      return [anchor[0] + dx * scale, anchor[1] + dy * scale]
    },
    [tool, snapWall, boundaryRing, snapEnabled, gridStepM, draft],
  )

  const commitShape = useCallback(
    (d: DraftState | null) => {
      if (!d || d.mode !== 'shape') return
      if (d.vertices.length < (d.geomType === 'Polygon' ? 3 : 2)) return
      const geometry: Geometry =
        d.geomType === 'Polygon'
          ? { type: 'Polygon', coordinates: d.vertices }
          : { type: 'LineString', coordinates: d.vertices }
      onCreate({ kind: d.kind, geometry })
      setDraft(null)
      if (d.kind === 'BOUNDARY') setToolState('select')
    },
    [onCreate, setDraft, setToolState],
  )

  const canvasClick = useCallback(
    (worldRaw: Point, magnetM: number) => {
      const world = snap(worldRaw)
      if (tool === 'select') {
        const tol = gridStepM > 0 ? gridStepM / 2 : 0.5
        setSelectedElementId(elementHitTest(elements, worldRaw, tol)?.id ?? null)
        return
      }
      if (tool === 'column') {
        onCreate({
          kind: 'COLUMN',
          geometry: { type: 'Point', coordinates: world },
          style: {
            shape: columnSetup.shape,
            radiusM: columnSetup.sizeM > 0 ? columnSetup.sizeM / 2 : COLUMN_DEFAULT_RADIUS_M,
          },
        })
        return
      }
      if (tool === 'calibrate') {
        setDraft((prev) =>
          prev?.mode === 'ruler'
            ? { mode: 'ruler', points: [prev.points[0], worldRaw] }
            : { mode: 'ruler', points: [worldRaw, worldRaw] },
        )
        return
      }
      const shape = TOOL_SHAPE[tool]
      if (!shape) return
      if (tool === 'entrance' && !boundaryRing) {
        window.alert('Draw the outer boundary first - an entrance is placed on it.')
        return
      }
      const existing = draft?.mode === 'shape' ? draft.vertices : []
      const pt = snapDraftPoint(worldRaw, magnetM)
      // Walls only need to ignore a double-click's second press; a coarser
      // limit would refuse short walls the magnet makes easy to draw.
      const eps = tool === 'wall' ? magnetM * 0.4 : Math.max(gridStepM * 0.5, 0.25)
      const last = existing[existing.length - 1]
      if (last && distance(pt, last) < eps) return
      if (shape.geomType === 'Polygon' && existing.length >= 3 && distance(pt, existing[0]) < eps) {
        onCreate({ kind: shape.kind, geometry: { type: 'Polygon', coordinates: existing } })
        setDraft(null)
        if (shape.kind === 'BOUNDARY') setToolState('select')
        return
      }
      const vertices = [...existing, pt]
      if (tool === 'entrance' && vertices.length === 2) {
        onCreate({ kind: 'ENTRANCE', geometry: { type: 'LineString', coordinates: vertices } })
        setDraft(null)
        return
      }
      if (tool === 'street' && vertices.length === 2) {
        onCreate({
          kind: 'STREET',
          geometry: { type: 'LineString', coordinates: vertices },
          style: { widthM: streetSetup.widthM > 0 ? streetSetup.widthM : STREET_DEFAULT_WIDTH_M },
        })
        setDraft(null)
        setToolState('select')
        return
      }
      if (tool === 'wall' && vertices.length === 2) {
        const outcome = wallOutcome(vertices[0], pt, wallSources)
        if (outcome === 'duplicate') return
        onCreate({ kind: 'WALL', geometry: { type: 'LineString', coordinates: vertices } })
        if (outcome === 'closes') {
          // The walls now form a closed loop - finish, as closing the boundary does.
          setDraft(null)
          setToolState('select')
          return
        }
        setDraft({ mode: 'shape', ...shape, vertices: [pt], lastWall: [vertices[0], pt] })
        return
      }
      setDraft({ mode: 'shape', ...shape, vertices })
    },
    [
      tool,
      snap,
      snapDraftPoint,
      gridStepM,
      elements,
      wallSources,
      draft,
      boundaryRing,
      columnSetup,
      streetSetup,
      onCreate,
      setDraft,
      setSelectedElementId,
      setToolState,
    ],
  )

  const canvasDblClick = useCallback(() => {
    if (tool === 'wall') setDraft(null)
    else commitShape(draft)
  }, [tool, setDraft, commitShape, draft])

  return { snap, snapDraftPoint, snapWall, canvasClick, canvasDblClick, commitShape }
}
