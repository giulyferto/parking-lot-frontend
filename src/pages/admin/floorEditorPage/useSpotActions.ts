import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react'
import {
  createSpot,
  deleteSpot,
  updateSpotCodes,
  updateSpotLayout,
  updateSpotStatus,
} from '../../../api/spots'
import type { SpotInput, SpotLayoutInput } from '../../../api/spots'
import type { SpotRowPlacement } from '../../../components/FloorMap/geometry'
import type { CommittedBay } from '../../../components/FloorMap/useSpotRowTool'
import { renumberPlan } from '../../../components/FloorMap/spotNumbering'
import { STALL_DIMENSIONS_BY_VEHICLE } from '../../../components/FloorMap/spotDimensions'
import type { Spot, SpotStatus } from '../../../types'
import type { UndoCommand, UndoStackBag } from '../useUndoStack'

function layoutOf(p: SpotRowPlacement): SpotLayoutInput {
  return { posX: p.posX, posY: p.posY, width: p.width, height: p.height, rotation: p.rotation }
}

export function useSpotActions({
  floorId,
  spots,
  setSpots,
  undoStack,
  reload,
}: {
  floorId: string | undefined
  spots: Spot[]
  setSpots: Dispatch<SetStateAction<Spot[]>>
  undoStack: UndoStackBag
  reload: () => void
}) {
  const spotRowBusyRef = useRef(false)
  const spotRowResetRef = useRef<() => void>(() => {})
  const spotRowPhaseRef = useRef<'idle' | 'drawing' | 'ready'>('idle')

  const handleDragEnd = useCallback(
    async (spot: Spot, posX: number, posY: number) => {
      const before: SpotLayoutInput = {
        posX: spot.posX,
        posY: spot.posY,
        width: spot.width,
        height: spot.height,
        rotation: spot.rotation,
      }
      const after: SpotLayoutInput = { ...before, posX, posY }
      // Optimistic: any re-render before reload() lands (undo push, the click
      // after the drag) would otherwise redraw the spot at its old position.
      setSpots((prev) => prev.map((s) => (s.id === spot.id ? { ...s, posX, posY } : s)))
      try {
        await updateSpotLayout(spot.id, after)
      } catch {
        reload()
        return
      }
      undoStack.push({
        undo: async () => {
          await updateSpotLayout(spot.id, before)
          reload()
        },
        redo: async () => {
          await updateSpotLayout(spot.id, after)
          reload()
        },
      })
      reload()
    },
    [reload, setSpots, undoStack],
  )

  const handleSetStatusMany = useCallback(
    async (targets: Spot[], status: SpotStatus) => {
      const eligible = targets.filter((s) => s.status !== 'OCCUPIED')
      await Promise.all(eligible.map((s) => updateSpotStatus(s.id, status)))
      reload()
    },
    [reload],
  )

  const handleCreateSpot = useCallback(
    async (input: SpotInput) => {
      if (!floorId) return
      try {
        const created = await createSpot(floorId, input)
        const dims = STALL_DIMENSIONS_BY_VEHICLE[input.vehicleType]
        if (created && created.id) {
          const n = spots.length
          const layout: SpotLayoutInput = {
            posX: (n % 8) * (dims.width + 0.6),
            posY: Math.floor(n / 8) * (dims.height + 0.6),
            width: dims.width,
            height: dims.height,
            rotation: 0,
          }
          await updateSpotLayout(created.id, layout)
          let currentId = created.id
          undoStack.push({
            undo: async () => {
              await deleteSpot(currentId)
              reload()
            },
            redo: async () => {
              const recreated = await createSpot(floorId, input)
              currentId = recreated.id
              await updateSpotLayout(currentId, layout)
              reload()
            },
          })
        }
      } catch {
        window.alert('Could not create that bay (the code may already be in use).')
      }
      reload()
    },
    [floorId, spots.length, reload, undoStack],
  )

  const handleCommitRow = useCallback(
    async (placements: SpotRowPlacement[], previous: CommittedBay[]): Promise<CommittedBay[]> => {
      if (!floorId) return []
      // The row's bays are updated in place; only a new vehicle type, which
      // the API can't change, means recreating them.
      const reusable = previous.every((b) => b.placement.vehicleType === placements[0]?.vehicleType)
      const kept = reusable ? previous.slice(0, placements.length) : []
      await Promise.all(previous.slice(kept.length).map((b) => deleteSpot(b.id).catch(() => {})))

      const renames = kept
        .map((b, i) => ({ id: b.id, from: b.placement.code, code: placements[i].code }))
        .filter((r) => r.from !== r.code)
        .map(({ id, code }) => ({ id, code }))
      try {
        if (renames.length) await updateSpotCodes(floorId, renames)
        await Promise.all(kept.map((b, i) => updateSpotLayout(b.id, layoutOf(placements[i]))))
      } catch {
        window.alert('Could not update that row. Try again, or undo it and draw it once more.')
        reload()
        return kept
      }

      const succeeded: CommittedBay[] = kept.map((b, i) => ({ id: b.id, placement: placements[i] }))
      const failed: string[] = []
      for (const p of placements.slice(kept.length)) {
        try {
          const created = await createSpot(floorId, { code: p.code, vehicleType: p.vehicleType })
          if (created && created.id) {
            await updateSpotLayout(created.id, layoutOf(p))
            succeeded.push({ id: created.id, placement: p })
          }
        } catch {
          failed.push(p.code)
        }
      }
      const createdIds = succeeded.map((e) => e.id)
      if (succeeded.length > 0) {
        let currentIds = createdIds
        const redoPlacements = succeeded.map((e) => e.placement)
        const command: UndoCommand = {
          undo: async () => {
            await Promise.all(currentIds.map((id) => deleteSpot(id).catch(() => {})))
            currentIds = []
            if (spotRowPhaseRef.current !== 'drawing') spotRowResetRef.current()
            reload()
          },
          redo: async () => {
            const ids: string[] = []
            for (const p of redoPlacements) {
              const created = await createSpot(floorId, { code: p.code, vehicleType: p.vehicleType })
              if (created?.id) {
                await updateSpotLayout(created.id, layoutOf(p))
                ids.push(created.id)
              }
            }
            currentIds = ids
            reload()
          },
        }
        if (previous.length === 0) undoStack.push(command)
        else undoStack.replaceTop(command)
      }
      reload()
      if (failed.length) {
        window.alert(
          `Created ${createdIds.length} of ${placements.length} bays. Failed (duplicate code?): ${failed.join(', ')}.`,
        )
      }
      return succeeded
    },
    [floorId, reload, undoStack],
  )

  const handleRenumber = useCallback(async () => {
    if (!floorId) return
    const changes = renumberPlan(spots)
    if (changes.length === 0) {
      window.alert('The numbering has no gaps - nothing to change.')
      return
    }
    const sample = changes
      .slice(0, 6)
      .map((c) => `${c.spot.code} → ${c.code}`)
      .join('\n')
    const more = changes.length > 6 ? `\n… and ${changes.length - 6} more` : ''
    const occupied = changes.filter((c) => c.spot.status === 'OCCUPIED').length
    const warning = occupied
      ? `\n\n${occupied} of them ${occupied === 1 ? 'has a car' : 'have cars'} parked right now.`
      : ''
    if (!window.confirm(`Change the code of ${changes.length} bays?\n\n${sample}${more}${warning}`)) return
    const before = changes.map((c) => ({ id: c.spot.id, code: c.spot.code }))
    const after = changes.map((c) => ({ id: c.spot.id, code: c.code }))
    try {
      await updateSpotCodes(floorId, after)
    } catch {
      window.alert('Could not renumber the floor. No code was changed.')
      reload()
      return
    }
    undoStack.push({
      undo: async () => {
        await updateSpotCodes(floorId, before)
        reload()
      },
      redo: async () => {
        await updateSpotCodes(floorId, after)
        reload()
      },
    })
    reload()
  }, [floorId, spots, reload, undoStack])

  return {
    handleDragEnd,
    handleSetStatusMany,
    handleCreateSpot,
    handleCommitRow,
    handleRenumber,
    spotRowBusyRef,
    spotRowResetRef,
    spotRowPhaseRef,
  }
}
