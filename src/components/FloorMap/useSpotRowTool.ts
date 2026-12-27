import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FloorElement, Spot, VehicleType } from '../../types'
import { isTyping } from './floorPlanEditor/useKeyboardShortcuts'
import { snapWallPoint, type WallSnap } from './floorPlanEditor/wallSnap'
import {
  computeSpotRow,
  distance,
  spotRowCapacity,
  type Point,
  type SpotRowPlacement,
} from './geometry'
import { countFreeBays, rowMagnets, rowSurroundings } from './rowPlacement'
import { STALL_DIMENSIONS_BY_VEHICLE, type RowParkAngle } from './spotDimensions'
import { firstFreeRun, usedNumbers } from './spotNumbering'

type Side = 'left' | 'right'

export interface SpotRowParams {
  angleDeg: RowParkAngle
  stallWidthM: number
  stallDepthM: number
  vehicleType: VehicleType
  /** Used when autoFill is off. */
  count: number
  /** Fill the whole baseline with as many stalls as fit. */
  autoFill: boolean
  flip: boolean
  codePrefix: string
  /** First number to try; null = the lowest one where the whole row fits. */
  codeStart: number | null
  /** Zero-pad the number to this width; 0 = off. */
  codePad: number
  /** Number the bays from the row's second end back to its first. */
  reverseCodes: boolean
}

/** A bay of the current row that exists on the floor. */
export interface CommittedBay {
  id: string
  placement: SpotRowPlacement
}

export interface SpotRowToolBag {
  active: boolean
  params: SpotRowParams
  setParams: (patch: Partial<SpotRowParams>) => void
  baseline: { p0: Point; p1: Point } | null
  phase: 'idle' | 'drawing' | 'ready'
  /** Live preview placements, recomputed from the baseline + params. */
  placements: SpotRowPlacement[]
  /** The number the row starts at, after skipping the ones in use. */
  startNumber: number
  /** How many stalls fit along the current baseline (0 when none drawn). */
  capacity: number
  /** Unused baseline length after the placed stalls, meters. */
  leftoverM: number
  /** True once the row exists on the floor. */
  committed: boolean
  /** True when the floor already matches the preview. */
  synced: boolean
  /** True once the floor's own bays show the row, so the preview can step aside. */
  landed: boolean
  /** The placed row's two ends along the line - p1 is where the last bay stops. */
  ends: [Point, Point] | null
  /** Where a click would land and what it sticks to; `magnetM` is its reach in meters. */
  snapPoint: (world: Point, magnetM: number) => WallSnap
  /** The same for one end of the placed row, squared against the other end. */
  snapEnd: (which: 0 | 1, world: Point, magnetM: number) => Point
  canvasClick: (world: Point, magnetM: number) => void
  handlePointerMove: (world: Point, magnetM: number) => void
  moveBaselineEnd: (which: 0 | 1, world: Point, magnetM: number) => void
  /** Puts the bays on the other side of the line, for this row only. */
  switchSide: () => void
  /** Saves anything pending and lets go of the row, leaving its bays in place. */
  finish: () => Promise<void>
  /** Deletes any bays already persisted for this row and resets the tool. */
  cancel: () => Promise<void>
  /**
   * Clears the local draft without touching the backend - for when the bays
   * were already removed by something outside the tool (a Cmd+Z undoing this
   * same row), so the preview doesn't linger over bays that no longer exist.
   */
  resetSession: () => void
  busy: boolean
}

interface Draft {
  p0: Point
  p1: Point
  complete: boolean
  side: Side
  /** The user picked the side, so stop choosing it for them. */
  sideLocked: boolean
}

/** Pause after the last tweak before a placed row is saved again. */
const SAVE_DELAY_MS = 450
/** A press this soon after the closing one is the rest of a double-click. */
const DOUBLE_CLICK_MS = 350

const DEFAULT_PARAMS: SpotRowParams = {
  angleDeg: 90,
  stallWidthM: STALL_DIMENSIONS_BY_VEHICLE.CAR.width,
  stallDepthM: STALL_DIMENSIONS_BY_VEHICLE.CAR.height,
  vehicleType: 'CAR',
  count: 10,
  autoFill: true,
  flip: false,
  codePrefix: '',
  codeStart: null,
  codePad: 2,
  reverseCodes: false,
}

function stallCount(p0: Point, p1: Point, params: SpotRowParams): number {
  // Half-typed sizes would otherwise ask for thousands of slivers.
  if (params.stallWidthM < 0.5 || params.stallDepthM < 0.5) return 0
  return params.autoFill
    ? Math.max(1, spotRowCapacity(p0, p1, params.angleDeg, params.stallWidthM))
    : Math.max(0, Math.floor(params.count))
}

function buildPlacements(
  { p0, p1, side }: Pick<Draft, 'p0' | 'p1' | 'side'>,
  params: SpotRowParams,
  codeStart: number,
): SpotRowPlacement[] {
  return computeSpotRow({
    p0,
    p1,
    angleDeg: params.angleDeg,
    stallWidthM: params.stallWidthM,
    stallDepthM: params.stallDepthM,
    count: stallCount(p0, p1, params),
    side,
    flip: params.flip,
    codePrefix: params.codePrefix,
    codeStart,
    codePad: Math.max(0, Math.floor(params.codePad)),
    reverseCodes: params.reverseCodes,
    vehicleType: params.vehicleType,
  })
}

const otherSide = (side: Side): Side => (side === 'left' ? 'right' : 'left')

/**
 * State machine for the "Parking row" editor tool: first click drops p0, the
 * pointer drags p1 live, the second click fixes the line and the row is saved.
 * It stays selected afterwards, and whatever changes - an endpoint, the side,
 * any parameter - is saved again by itself after a short pause, updating the
 * same bays through `onCommitRow`.
 *
 * The side is chosen for the user: the one where more bays fit inside the
 * perimeter without sitting on something, until they switch it themselves.
 *
 * Kept separate from useFloorPlanEditor because bays are a different entity from
 * FloorElements with their own persistence path. The active-tool flag still
 * lives in useFloorPlanEditor (EditorTool union); this hook only reacts to it.
 */
export function useSpotRowTool(opts: {
  active: boolean
  gridStepM: number
  snapEnabled: boolean
  spots: Spot[]
  elements: FloorElement[]
  /** Makes the floor match `placements`, reusing the row's `previous` bays. */
  onCommitRow: (placements: SpotRowPlacement[], previous: CommittedBay[]) => Promise<CommittedBay[]>
}): SpotRowToolBag {
  const { active, gridStepM, snapEnabled, spots, elements, onCommitRow } = opts

  const [params, setParamsState] = useState<SpotRowParams>(DEFAULT_PARAMS)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [committed, setCommitted] = useState<CommittedBay[]>([])
  /** What was last sent to be saved, to tell whether the preview has moved on. */
  const [savedKey, setSavedKey] = useState<string | null>(null)
  /** The automatic start in use, so editing a placed row doesn't renumber it. */
  const [savedStart, setSavedStart] = useState<{ prefix: string; start: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const completedAtRef = useRef(0)

  // Everything on the floor except this row's own bays. Matched by code too:
  // right after a save the list may still hold the bays it just replaced.
  const otherSpots = useMemo(() => {
    const ids = new Set(committed.map((b) => b.id))
    const codes = new Set(committed.map((b) => b.placement.code))
    return spots.filter((s) => !ids.has(s.id) && !codes.has(s.code))
  }, [spots, committed])

  const surroundings = useMemo(() => rowSurroundings(elements, otherSpots), [elements, otherSpots])
  const magnets = useMemo(() => rowMagnets(elements, otherSpots), [elements, otherSpots])

  const snapFrom = useCallback(
    (anchor: Point | null, world: Point, magnetM: number): WallSnap =>
      snapWallPoint(world, magnets, {
        anchor,
        tolM: magnetM,
        gridStepM: snapEnabled ? gridStepM : 0,
      }),
    [magnets, snapEnabled, gridStepM],
  )

  const snapPoint = useCallback(
    (world: Point, magnetM: number) =>
      snapFrom(draft && !draft.complete ? draft.p0 : null, world, magnetM),
    [snapFrom, draft],
  )

  const snapEnd = useCallback(
    (which: 0 | 1, world: Point, magnetM: number): Point =>
      snapFrom(draft ? (which === 0 ? draft.p1 : draft.p0) : null, world, magnetM).point,
    [snapFrom, draft],
  )

  const withBestSide = useCallback(
    (d: Draft): Draft => {
      if (d.sideLocked) return d
      const free = (side: Side) =>
        countFreeBays(buildPlacements({ ...d, side }, params, 1), surroundings)
      const other = otherSide(d.side)
      // Only a strictly better side wins, so a tie doesn't make it flicker.
      return free(other) > free(d.side) ? { ...d, side: other } : d
    },
    [params, surroundings],
  )

  const setParams = useCallback((patch: Partial<SpotRowParams>) => {
    setParamsState((prev) => {
      const next = { ...prev, ...patch }
      // Switching vehicle type re-seeds the stall footprint to that type's standard.
      if (patch.vehicleType && patch.vehicleType !== prev.vehicleType) {
        const dims = STALL_DIMENSIONS_BY_VEHICLE[patch.vehicleType]
        next.stallWidthM = dims.width
        next.stallDepthM = dims.height
      }
      return next
    })
    // A start typed by hand replaces the automatic one, now and once cleared.
    if (patch.codeStart !== undefined) setSavedStart(null)
  }, [])

  const count = draft ? stallCount(draft.p0, draft.p1, params) : 0

  const startNumber = useMemo(() => {
    const used = usedNumbers(
      otherSpots.map((s) => s.code),
      params.codePrefix,
    )
    if (params.codeStart != null) return firstFreeRun(used, count, params.codeStart)
    if (savedStart?.prefix === params.codePrefix && firstFreeRun(used, count, savedStart.start) === savedStart.start) {
      return savedStart.start
    }
    return firstFreeRun(used, count)
  }, [otherSpots, params.codePrefix, params.codeStart, savedStart, count])

  const placements = useMemo(
    () => (draft ? buildPlacements(draft, params, startNumber) : []),
    [draft, params, startNumber],
  )
  const placementsKey = useMemo(() => JSON.stringify(placements), [placements])
  const synced = savedKey === placementsKey

  const baseline = useMemo(
    () => (draft ? { p0: draft.p0, p1: draft.p1 } : null),
    [draft],
  )

  const leftoverM = useMemo(() => {
    if (!baseline) return 0
    const sinPhi = Math.max(Math.sin((params.angleDeg * Math.PI) / 180), 1e-3)
    const pitch = params.stallWidthM / sinPhi
    return Math.max(0, distance(baseline.p0, baseline.p1) - placements.length * pitch)
  }, [baseline, params.angleDeg, params.stallWidthM, placements.length])

  const ends = useMemo((): [Point, Point] | null => {
    if (!baseline) return null
    const { p0, p1 } = baseline
    const len = distance(p0, p1)
    const used = len > 0 && placements.length > 0 ? (len - leftoverM) / len : 1
    return [p0, [p0[0] + (p1[0] - p0[0]) * used, p0[1] + (p1[1] - p0[1]) * used]]
  }, [baseline, leftoverM, placements.length])

  const landed = useMemo(() => {
    const byCode = new Map(spots.map((s) => [s.code, s]))
    return placements.every((p) => {
      const s = byCode.get(p.code)
      return (
        !!s &&
        distance([s.posX, s.posY], [p.posX, p.posY]) < 1e-3 &&
        s.width === p.width &&
        s.height === p.height &&
        Math.abs(s.rotation - p.rotation) < 1e-3
      )
    })
  }, [spots, placements])

  const forget = useCallback(() => {
    setDraft(null)
    setCommitted([])
    setSavedKey(null)
    setSavedStart(null)
  }, [])

  const persist = useCallback(async () => {
    setBusy(true)
    // Marked as saved up front: if it fails, retrying the same row on a loop
    // wouldn't help, and the next change saves again anyway.
    setSavedKey(placementsKey)
    if (params.codeStart == null) setSavedStart({ prefix: params.codePrefix, start: startNumber })
    try {
      setCommitted(await onCommitRow(placements, committed))
    } finally {
      setBusy(false)
    }
  }, [placements, placementsKey, params.codeStart, params.codePrefix, startNumber, committed, onCommitRow])

  const pending = !!draft?.complete && !synced && placements.length > 0

  // Saves the row when its line is completed, and again whenever it changes.
  useEffect(() => {
    if (!active || !pending || busy) return
    const timer = window.setTimeout(() => void persist(), committed.length > 0 ? SAVE_DELAY_MS : 0)
    return () => window.clearTimeout(timer)
  }, [active, pending, busy, persist, committed.length])

  const canvasClick = useCallback(
    (world: Point, magnetM: number) => {
      // The row before this one is still being saved.
      if (busy || pending) return
      if (!draft || draft.complete) {
        if (performance.now() - completedAtRef.current < DOUBLE_CLICK_MS) return
        const p = snapPoint(world, magnetM).point
        forget()
        setDraft({ p0: p, p1: p, complete: false, side: draft?.side ?? 'left', sideLocked: false })
        return
      }
      const p1 = snapPoint(world, magnetM).point
      if (distance(draft.p0, p1) < magnetM * 0.4) return
      completedAtRef.current = performance.now()
      setDraft(withBestSide({ ...draft, p1, complete: true }))
    },
    [busy, pending, draft, snapPoint, forget, withBestSide],
  )

  const handlePointerMove = useCallback(
    (world: Point, magnetM: number) => {
      if (!draft || draft.complete) return
      setDraft(withBestSide({ ...draft, p1: snapPoint(world, magnetM).point }))
    },
    [draft, snapPoint, withBestSide],
  )

  const moveBaselineEnd = useCallback(
    (which: 0 | 1, world: Point, magnetM: number) => {
      if (!draft) return
      const p = snapEnd(which, world, magnetM)
      // The far end is where the last bay stops, not where the line was clicked,
      // or the unused rest of the line could turn into an extra bay.
      const p1 = ends?.[1] ?? draft.p1
      setDraft(withBestSide(which === 0 ? { ...draft, p0: p, p1 } : { ...draft, p1: p }))
    },
    [draft, ends, snapEnd, withBestSide],
  )

  const switchSide = useCallback(() => {
    setDraft((prev) => prev && { ...prev, side: otherSide(prev.side), sideLocked: true })
  }, [])

  const phase: SpotRowToolBag['phase'] = !draft ? 'idle' : draft.complete ? 'ready' : 'drawing'

  const capacity = useMemo(
    () =>
      baseline
        ? spotRowCapacity(baseline.p0, baseline.p1, params.angleDeg, params.stallWidthM)
        : 0,
    [baseline, params.angleDeg, params.stallWidthM],
  )

  const finish = useCallback(async () => {
    if (busy) return
    if (pending) await persist()
    forget()
  }, [busy, pending, persist, forget])

  const cancel = useCallback(async () => {
    if (busy) return
    if (committed.length) {
      setBusy(true)
      try {
        await onCommitRow([], committed)
      } finally {
        setBusy(false)
      }
    }
    forget()
  }, [busy, committed, onCommitRow, forget])

  // Leaving the tool (or the editor switching tools) clears any half-drawn row
  // so a stale start point can't be reused on the next activation. Whatever was
  // already persisted stays on the floor - only the explicit delete removes
  // bays. Same tool-change-reset shape as MapPage's floor-change reset
  // (an accepted set-state-in-effect in this codebase).
  useEffect(() => {
    if (!active) forget()
  }, [active, forget])

  // Esc drops a half-drawn line, or lets go of a finished row. F switches side.
  useEffect(() => {
    if (!active || !draft) return
    function onKeyDown(e: KeyboardEvent) {
      if (isTyping(e.target)) return
      if (e.key === 'Escape') void finish()
      else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) switchSide()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, draft, finish, switchSide])

  return useMemo(
    () => ({
      active,
      params,
      setParams,
      baseline,
      phase,
      placements,
      startNumber,
      capacity,
      leftoverM,
      committed: committed.length > 0,
      synced,
      landed,
      ends,
      snapPoint,
      snapEnd,
      canvasClick,
      handlePointerMove,
      moveBaselineEnd,
      switchSide,
      finish,
      cancel,
      resetSession: forget,
      busy,
    }),
    [
      active,
      params,
      setParams,
      baseline,
      phase,
      placements,
      startNumber,
      capacity,
      leftoverM,
      committed.length,
      synced,
      landed,
      ends,
      snapPoint,
      snapEnd,
      canvasClick,
      handlePointerMove,
      moveBaselineEnd,
      switchSide,
      finish,
      cancel,
      forget,
      busy,
    ],
  )
}
