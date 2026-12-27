import { useCallback, type Dispatch, type SetStateAction } from 'react'
import { createSpot, deleteSpot, updateSpotLayout } from '../../../api/spots'
import type { SpotLayoutInput } from '../../../api/spots'
import { createFloorElement, deleteFloorElement, updateFloorElement } from '../../../api/floorElements'
import type { FloorElementInput } from '../../../api/floorElements'
import { translateGeometry } from '../../../components/FloorMap/geometry'
import { canRotate, rotateElement, rotateSpot, rotationCenter } from '../../../components/FloorMap/rotation'
import type { FloorElement, Spot } from '../../../types'
import type { UndoStackBag } from '../useUndoStack'

function layoutOf(s: Spot): SpotLayoutInput {
  return { posX: s.posX, posY: s.posY, width: s.width, height: s.height, rotation: s.rotation }
}

/**
 * Actions on the mixed spot + element multi-selection. Each one is a single
 * undo entry covering both kinds, so undoing a group move, turn or delete restores
 * the whole selection at once.
 */
export function useSelectionActions({
  floorId,
  setSpots,
  setElements,
  undoStack,
  reload,
}: {
  floorId: string | undefined
  setSpots: Dispatch<SetStateAction<Spot[]>>
  setElements: Dispatch<SetStateAction<FloorElement[]>>
  undoStack: UndoStackBag
  reload: () => void
}) {
  // `spotsAfter` / `elementsAfter` are the same items, in the same order, as
  // they should end up.
  const transformSelection = useCallback(
    async (
      spots: Spot[],
      elements: FloorElement[],
      spotsAfter: Spot[],
      elementsAfter: FloorElement[],
    ) => {
      const apply = (toSpots: Spot[], toElements: FloorElement[]) =>
        Promise.all([
          ...toSpots.map((s) => updateSpotLayout(s.id, layoutOf(s))),
          ...toElements.map((e, i) =>
            updateFloorElement(e.id, {
              geometry: e.geometry,
              ...(elements[i].style !== elementsAfter[i].style && { style: e.style }),
            }),
          ),
        ])

      const spotById = new Map(spotsAfter.map((s) => [s.id, s]))
      const elementById = new Map(elementsAfter.map((e) => [e.id, e]))
      setSpots((prev) =>
        prev.map((s) => (spotById.has(s.id) ? { ...s, ...layoutOf(spotById.get(s.id)!) } : s)),
      )
      setElements((prev) => prev.map((e) => elementById.get(e.id) ?? e))
      try {
        await apply(spotsAfter, elementsAfter)
      } catch {
        reload()
        return
      }
      undoStack.push({
        undo: async () => {
          await apply(spots, elements)
          reload()
        },
        redo: async () => {
          await apply(spotsAfter, elementsAfter)
          reload()
        },
      })
      reload()
    },
    [setSpots, setElements, undoStack, reload],
  )

  const moveSelection = useCallback(
    async (spots: Spot[], elements: FloorElement[], dx: number, dy: number) => {
      if ((dx === 0 && dy === 0) || spots.length + elements.length === 0) return
      await transformSelection(
        spots,
        elements,
        spots.map((s) => ({ ...s, posX: s.posX + dx, posY: s.posY + dy })),
        elements.map((e) => ({ ...e, geometry: translateGeometry(e.geometry, dx, dy) })),
      )
    },
    [transformSelection],
  )

  const rotateSelection = useCallback(
    async (spots: Spot[], elements: FloorElement[], deg: number) => {
      if (deg % 360 === 0 || !canRotate(spots, elements)) return
      const center = rotationCenter(spots, elements)
      await transformSelection(
        spots,
        elements,
        spots.map((s) => rotateSpot(s, center, deg)),
        elements.map((e) => rotateElement(e, center, deg)),
      )
    },
    [transformSelection],
  )

  const deleteSelection = useCallback(
    async (spots: Spot[], elements: FloorElement[]) => {
      if (!floorId || spots.length + elements.length === 0) return
      const spotSnapshots = spots.map((s) => ({
        code: s.code,
        vehicleType: s.vehicleType,
        layout: layoutOf(s),
      }))
      const elementSnapshots: FloorElementInput[] = elements.map((e) => ({
        kind: e.kind,
        geometry: e.geometry,
        style: e.style,
        z: e.z,
      }))
      await Promise.all([
        ...spots.map((s) => deleteSpot(s.id)),
        ...elements.map((e) => deleteFloorElement(e.id)),
      ])
      let spotIds: string[] = []
      let elementIds: string[] = []
      undoStack.push({
        undo: async () => {
          const [createdSpots, createdElements] = await Promise.all([
            Promise.all(
              spotSnapshots.map((s) => createSpot(floorId, { code: s.code, vehicleType: s.vehicleType })),
            ),
            Promise.all(elementSnapshots.map((input) => createFloorElement(floorId, input))),
          ])
          await Promise.all(
            createdSpots.map((c, i) => updateSpotLayout(c.id, spotSnapshots[i].layout)),
          )
          spotIds = createdSpots.map((c) => c.id)
          elementIds = createdElements.map((c) => c.id)
          reload()
        },
        redo: async () => {
          await Promise.all([
            ...spotIds.map((id) => deleteSpot(id)),
            ...elementIds.map((id) => deleteFloorElement(id)),
          ])
          spotIds = []
          elementIds = []
          reload()
        },
      })
      reload()
    },
    [floorId, undoStack, reload],
  )

  return { moveSelection, rotateSelection, deleteSelection }
}
