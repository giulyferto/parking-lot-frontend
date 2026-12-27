import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getFloor } from '../../api/floors'
import { listSpots } from '../../api/spots'
import { listFloorElements } from '../../api/floorElements'
import { FloorMap } from '../../components/FloorMap/FloorMap'
import { useFloorPlanEditor, type EditorTool } from '../../components/FloorMap/useFloorPlanEditor'
import { isTyping } from '../../components/FloorMap/floorPlanEditor/useKeyboardShortcuts'
import { canRotate } from '../../components/FloorMap/rotation'
import { useSpotRowTool } from '../../components/FloorMap/useSpotRowTool'
import { useUndoStack } from './useUndoStack'
import { AddSpotForm, SelectionPanel, SpotEditor } from './floorEditorPage/SpotPanels'
import { CalibratePanel } from './floorEditorPage/CalibratePanel'
import { CanvasControls } from './floorEditorPage/CanvasControls'
import { ElementEditor } from './floorEditorPage/ElementEditor'
import { ElementList } from './floorEditorPage/ElementList'
import { Section, TextButton } from './floorEditorPage/inspector'
import { PanHandle, SelectHandle, ToolHint, ToolStrip } from './floorEditorPage/Toolbar'
import { SpotRowPanel } from './floorEditorPage/SpotRowPanel'
import { useFloorElementActions } from './floorEditorPage/useFloorElementActions'
import { useSelectionActions } from './floorEditorPage/useSelectionActions'
import { useSpotActions } from './floorEditorPage/useSpotActions'
import type { Floor, FloorElement, Spot, SpotStatus } from '../../types'

export function FloorEditorPage() {
  const { floorId } = useParams<{ floorId: string }>()
  const [floor, setFloor] = useState<Floor | null>(null)
  const [spots, setSpots] = useState<Spot[]>([])
  const [elements, setElements] = useState<FloorElement[]>([])
  const [selectedSpotIds, setSelectedSpotIds] = useState<Set<string>>(() => new Set())
  const selectedSpots = useMemo(
    () => spots.filter((s) => selectedSpotIds.has(s.id)),
    [spots, selectedSpotIds],
  )
  const [selectedElementIds, setSelectedElementIds] = useState<Set<string>>(() => new Set())
  const selectedElements = useMemo(
    () => elements.filter((e) => selectedElementIds.has(e.id)),
    [elements, selectedElementIds],
  )
  const selectionSize = selectedSpots.length + selectedElements.length

  const [gridStepM, setGridStepM] = useState(1)
  const [snapEnabled, setSnapEnabled] = useState(false)
  const [showGrid, setShowGrid] = useState(false)
  const [showScaleBar, setShowScaleBar] = useState(true)
  const [fitToken, setFitToken] = useState(0)
  const [setupOpen, setSetupOpen] = useState(false)
  const [panMode, setPanMode] = useState(false)

  const reload = useCallback(() => {
    if (!floorId) return
    getFloor(floorId).then(setFloor)
    listSpots(floorId).then(setSpots)
    listFloorElements(floorId).then(setElements)
  }, [floorId])

  useEffect(() => reload(), [reload])

  const undoStack = useUndoStack({ isBlocked: () => spotActions.spotRowBusyRef.current })

  const spotActions = useSpotActions({ floorId, spots, setSpots, undoStack, reload })
  const {
    handleDragEnd,
    handleSetStatusMany,
    handleCreateSpot,
    handleCommitRow,
    handleRenumber,
    spotRowBusyRef,
    spotRowResetRef,
    spotRowPhaseRef,
  } = spotActions

  const { onCreate, onUpdate, onDelete, onRescale } = useFloorElementActions({
    floorId,
    elements,
    setElements,
    undoStack,
    reload,
  })

  const { moveSelection, rotateSelection, deleteSelection } = useSelectionActions({
    floorId,
    setSpots,
    setElements,
    undoStack,
    reload,
  })

  const editor = useFloorPlanEditor({
    elements,
    gridStepM: snapEnabled ? gridStepM : 0,
    snapEnabled,
    onCreate,
    onUpdate,
    onDelete,
    onRescale,
  })

  const clearSelection = useCallback(() => {
    setSelectedSpotIds(new Set())
    setSelectedElementIds(new Set())
  }, [])

  // The editor's single "being edited" element (vertex handles, style panel)
  // is separate from the multi-selection; a shift-click or shift-marquee folds
  // it into the multi-selection so it isn't silently dropped.
  const takeEditedElement = useCallback((): string | null => {
    const id = editor.selectedElementId
    if (id) editor.selectElement(null)
    return id
  }, [editor])

  const selectOnlySpot = useCallback(
    (spot: Spot) => {
      editor.selectElement(null)
      setSelectedElementIds(new Set())
      setSelectedSpotIds(new Set([spot.id]))
    },
    [editor],
  )

  const selectOnlyElement = useCallback(
    (element: FloorElement) => {
      clearSelection()
      editor.selectElement(element.id)
    },
    [editor, clearSelection],
  )

  const handleSpotClick = useCallback(
    (spot: Spot, event: MouseEvent) => {
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        const edited = takeEditedElement()
        if (edited) setSelectedElementIds((prev) => new Set(prev).add(edited))
        setSelectedSpotIds((prev) => toggled(prev, spot.id))
        return
      }
      selectOnlySpot(spot)
    },
    [selectOnlySpot, takeEditedElement],
  )

  const handleElementClick = useCallback(
    (element: FloorElement, event: MouseEvent) => {
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        const edited = takeEditedElement()
        if (edited === element.id) return
        setSelectedElementIds((prev) => {
          const next = toggled(prev, element.id)
          if (edited) next.add(edited)
          return next
        })
        return
      }
      selectOnlyElement(element)
    },
    [selectOnlyElement, takeEditedElement],
  )

  const handleMarqueeSelect = useCallback(
    (spotIds: string[], elementIds: string[], additive: boolean) => {
      if (!additive) {
        if (spotIds.length === 0 && elementIds.length === 1) {
          clearSelection()
          editor.selectElement(elementIds[0])
          return
        }
        editor.selectElement(null)
        setSelectedSpotIds(new Set(spotIds))
        setSelectedElementIds(new Set(elementIds))
        return
      }
      const edited = takeEditedElement()
      setSelectedSpotIds((prev) => new Set([...prev, ...spotIds]))
      setSelectedElementIds((prev) => new Set([...prev, ...elementIds, ...(edited ? [edited] : [])]))
    },
    [editor, takeEditedElement, clearSelection],
  )

  const handleSelectionDragEnd = useCallback(
    (dx: number, dy: number) => void moveSelection(selectedSpots, selectedElements, dx, dy),
    [moveSelection, selectedSpots, selectedElements],
  )

  // What a turn applies to: the multi-selection, or the element being edited.
  const turnElements = useMemo(
    () => (editor.selectedElement ? [...selectedElements, editor.selectedElement] : selectedElements),
    [editor.selectedElement, selectedElements],
  )
  const rotatable = editor.tool === 'select' && canRotate(selectedSpots, turnElements)
  const handleRotate = useCallback(
    (deg: number) => void rotateSelection(selectedSpots, turnElements, deg),
    [rotateSelection, selectedSpots, turnElements],
  )

  useEffect(() => {
    if (!rotatable) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'r' || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      e.preventDefault()
      handleRotate(e.shiftKey ? -90 : 90)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [rotatable, handleRotate])

  const handleDeleteSelection = useCallback(() => {
    void deleteSelection(selectedSpots, selectedElements)
    clearSelection()
  }, [deleteSelection, selectedSpots, selectedElements, clearSelection])

  const setTool = useCallback(
    (t: EditorTool) => {
      editor.setTool(t)
      if (t !== 'select') clearSelection()
      setSetupOpen(false)
      setPanMode(false)
    },
    [editor, clearSelection],
  )

  useEffect(() => {
    if (editor.tool !== 'select' || editor.selectedElementId || selectionSize === 0) return
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.key === 'Escape') {
        clearSelection()
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        handleDeleteSelection()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editor.tool, editor.selectedElementId, selectionSize, clearSelection, handleDeleteSelection])

  const spotRow = useSpotRowTool({
    active: editor.tool === 'spotRow',
    gridStepM: snapEnabled ? gridStepM : 0,
    snapEnabled,
    spots,
    elements,
    onCommitRow: handleCommitRow,
  })

  useEffect(() => {
    spotRowBusyRef.current = spotRow.busy
  }, [spotRow.busy, spotRowBusyRef])

  useEffect(() => {
    spotRowResetRef.current = spotRow.resetSession
  }, [spotRow.resetSession, spotRowResetRef])

  useEffect(() => {
    spotRowPhaseRef.current = spotRow.phase
  }, [spotRow.phase, spotRowPhaseRef])

  const listedAsSelected = useMemo(
    () =>
      editor.selectedElementId
        ? new Set([...selectedElementIds, editor.selectedElementId])
        : selectedElementIds,
    [editor.selectedElementId, selectedElementIds],
  )

  // The editor for whatever gets selected opens at the top of the sidebar, so
  // bring it into view when the list below had been scrolled.
  const asideRef = useRef<HTMLElement | null>(null)
  const inspecting =
    editor.selectedElementId ?? (selectionSize > 0 ? [...selectedSpotIds, ...selectedElementIds][0] : null)
  useEffect(() => {
    if (inspecting) asideRef.current?.scrollTo({ top: 0 })
  }, [inspecting])

  const boundaryExists = useMemo(() => elements.some((e) => e.kind === 'BOUNDARY'), [elements])

  if (!floor) {
    return <div className="px-6 py-6 font-sign text-xs text-slate-400">Loading…</div>
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div>
          <Link
            to={`/admin/parking-lots/${floor.parkingLotId}`}
            className="text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            ← Back to floors
          </Link>
          <h1 className="mt-0.5 font-display text-xl font-semibold tracking-tight text-slate-900">
            {floor.name}
            <span className="ml-2 font-sign text-xs text-slate-400">
              Plan &amp; layout
            </span>
          </h1>
        </div>
        <Link
          to={`/admin/floors/${floor.id}/rates`}
          className="mt-0.5 shrink-0 text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          Rate plans →
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <div className="flex min-h-[55vh] min-w-0 flex-col gap-2 p-4 md:min-h-0 md:flex-1 sm:p-6">
          <ToolStrip
            tool={editor.tool}
            onPick={setTool}
            onFit={() => setFitToken((n) => n + 1)}
            boundaryExists={boundaryExists}
            undoStack={undoStack}
            rowBusy={spotRow.busy}
            spotRow={spotRow}
            editor={editor}
            setupOpen={setupOpen}
            onSetupOpenChange={setSetupOpen}
          />
          <div className="deck-grid relative h-full min-h-[24rem] w-full overflow-hidden rounded-xl border border-slate-200 md:min-h-0">
            {spots.length === 0 && elements.length === 0 && editor.tool === 'select' ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center">
                <p className="text-sm font-medium text-slate-600">Empty floor</p>
                <p className="text-sm text-slate-400">
                  Draw the outer boundary with the tools above, or add a bay from the panel.
                </p>
              </div>
            ) : (
              <>
                <FloorMap
                  spots={spots}
                  elements={elements}
                  selectedSpotIds={selectedSpotIds}
                  selectedElementIds={selectedElementIds}
                  showGrid={showGrid}
                  showScaleBar={showScaleBar}
                  gridStepM={gridStepM}
                  fitToken={fitToken}
                  panMode={panMode}
                  editor={editor}
                  spotRowTool={spotRow}
                  onSpotClick={handleSpotClick}
                  onSpotDragStart={selectOnlySpot}
                  onSpotDragEnd={handleDragEnd}
                  onElementClick={handleElementClick}
                  onElementDragStart={selectOnlyElement}
                  onSelectionDragEnd={handleSelectionDragEnd}
                  onSelectionRotateEnd={handleRotate}
                  onMarqueeSelect={handleMarqueeSelect}
                  onCanvasClick={clearSelection}
                />
                <SelectHandle
                  active={editor.tool === 'select' && !panMode}
                  editing={editor.tool === 'select' && !panMode && editor.selectedElementId != null}
                  onClick={() => setTool('select')}
                />
                <PanHandle active={panMode} onClick={() => setPanMode((on) => !on)} />
              </>
            )}
            <ToolHint tool={editor.tool} />
          </div>
        </div>

        <aside
          ref={asideRef}
          aria-label="Plan inspector"
          className="w-full shrink-0 border-t border-slate-200 bg-white md:w-[22rem] md:overflow-y-auto md:border-l md:border-t-0"
        >
          <CanvasControls
            showGrid={showGrid}
            onShowGrid={setShowGrid}
            snapEnabled={snapEnabled}
            onSnapEnabled={setSnapEnabled}
            showScaleBar={showScaleBar}
            onShowScaleBar={setShowScaleBar}
            gridStepM={gridStepM}
            onGridStepM={setGridStepM}
          />

          {editor.tool === 'spotRow' ? (
            <SpotRowPanel
              tool={spotRow}
              onDone={() => setTool('select')}
              onEditSetup={() => setSetupOpen(true)}
            />
          ) : editor.tool === 'calibrate' ? (
            <CalibratePanel editor={editor} />
          ) : editor.selectedElement ? (
            <ElementEditor
              key={editor.selectedElement.id}
              editor={editor}
              element={editor.selectedElement}
              onRotate={rotatable ? handleRotate : undefined}
            />
          ) : selectedSpots.length === 1 && selectedElements.length === 0 ? (
            <SpotEditor
              // Remounted when the plan changes its size or angle, so the fields follow.
              key={[
                selectedSpots[0].id,
                selectedSpots[0].width,
                selectedSpots[0].height,
                selectedSpots[0].rotation,
              ].join()}
              spot={selectedSpots[0]}
              onClose={clearSelection}
              onChanged={reload}
              pushUndo={undoStack.push}
            />
          ) : selectionSize > 0 ? (
            <SelectionPanel
              spots={selectedSpots}
              elements={selectedElements}
              onClose={clearSelection}
              onSetStatus={(status: SpotStatus) => handleSetStatusMany(selectedSpots, status)}
              onRotate={handleRotate}
              onDelete={handleDeleteSelection}
            />
          ) : null}

          <Section title="On the plan">
            <ElementList
              elements={elements}
              selectedIds={listedAsSelected}
              onSelect={(id) => {
                setTool('select')
                clearSelection()
                editor.selectElement(id)
              }}
              onDelete={editor.deleteElement}
            />
          </Section>

          <Section
            title={spots.length > 0 ? `Bays (${spots.length})` : 'Bays'}
            action={
              spots.length > 0 && (
                <TextButton
                  tone="accent"
                  disabled={spotRow.busy || undoStack.busy}
                  onClick={() => {
                    if (editor.tool === 'spotRow') setTool('select')
                    void handleRenumber()
                  }}
                >
                  Renumber
                </TextButton>
              )
            }
          >
            <AddSpotForm onCreate={handleCreateSpot} />
            <p className="mt-3 text-[13px] leading-relaxed text-slate-500">
              To add many at once, use Parking row. To edit several, drag a box around them or
              Shift-click.
            </p>
          </Section>
        </aside>
      </div>
    </div>
  )
}

function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}
