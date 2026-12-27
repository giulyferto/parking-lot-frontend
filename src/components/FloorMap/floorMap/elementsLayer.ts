import * as d3 from 'd3'
import type { FloorElement } from '../../../types'
import { renderElement } from '../floorElements'
import { geometryAnchor, snapMove, type Point } from '../geometry'
import type { FloorPlanEditorBag } from '../useFloorPlanEditor'
import type { SelectionDrag } from './selection'

export interface ElementsLayerCtx {
  effectivePxPerMeter: number
  editor?: FloorPlanEditorBag
  boundary?: FloorElement
  selection: SelectionDrag
  onElementClick?: (element: FloorElement, event: MouseEvent) => void
  /** An unselected element started moving. */
  onElementDragStart?: (element: FloorElement) => void
}

type DragNode = SVGGElement & { __dx?: number; __dy?: number; __grouped?: boolean; __moved?: boolean }

export function renderElementsLayer(
  viewport: d3.Selection<SVGGElement, unknown, null, undefined>,
  dragContainer: SVGGElement,
  els: FloorElement[],
  ctx: ElementsLayerCtx,
): void {
  const { effectivePxPerMeter, editor, boundary, selection, onElementClick, onElementDragStart } = ctx
  const elJoin = viewport
    .select<SVGGElement>('g.elements')
    .selectAll<SVGGElement, FloorElement>('g.element')
    .data(els, (d) => d.id)
  elJoin.exit().remove()
  const elMerged = elJoin.enter().append('g').attr('class', 'element').merge(elJoin)
  // A drag leaves its preview translate on the node; the committed geometry
  // arriving here is what replaces it.
  elMerged.attr('transform', null)
  elMerged.style('pointer-events', editor && editor.tool === 'select' ? 'auto' : 'none')
  renderElement(elMerged, {
    effectivePxPerMeter,
    selectedId: editor?.selectedElementId,
    strokePreview: editor?.strokePreview,
    selectedIds: selection.elementIds,
    interactive: !!editor,
    boundary,
  })
  if (editor && editor.tool === 'select') {
    elMerged.style('cursor', 'move').on('click', (event: MouseEvent, d) => {
      event.stopPropagation()
      if (onElementClick) onElementClick(d, event)
      else editor.selectElement(d.id)
    })
    // Entrances sit on the boundary wall, not on the grid, so they move freely.
    const snapped = (d: FloorElement, dx: number, dy: number): Point =>
      d.kind === 'ENTRANCE' || (dx === 0 && dy === 0)
        ? [dx, dy]
        : snapMove(geometryAnchor(d.geometry), dx, dy, editor.gridStepM)
    const bodyDrag = d3
      .drag<SVGGElement, FloorElement>()
      .container(dragContainer)
      .on('start', function (event, d) {
        event.sourceEvent.stopPropagation()
        const node = this as DragNode
        node.__dx = 0
        node.__dy = 0
        node.__moved = false
        node.__grouped = selection.isGroupMember(d.id)
        if (node.__grouped) selection.setDragging(true)
      })
      .on('drag', function (event, d) {
        const node = this as DragNode
        if (!node.__moved) {
          node.__moved = true
          const selected = d.id === editor.selectedElementId || selection.elementIds.has(d.id)
          if (!selected) onElementDragStart?.(d)
        }
        const dx = (node.__dx ?? 0) + event.dx
        const dy = (node.__dy ?? 0) + event.dy
        // Keep the raw offset; snapping it would swallow slow drags.
        node.__dx = dx
        node.__dy = dy
        viewport.select('g.overlay g.rotator').attr('display', 'none')
        const [sx, sy] = snapped(d, dx, dy)
        if (node.__grouped) selection.preview(sx, sy)
        else {
          d3.select(this).attr('transform', `translate(${sx},${sy})`)
          // The vertex handles live in the overlay, not in this node. Matched by
          // id because the selection may have changed when this drag started.
          viewport
            .selectAll(`g.overlay circle.sv[data-element="${d.id}"]`)
            .attr('transform', `translate(${sx},${sy})`)
        }
      })
      .on('end', function (_event, d) {
        const node = this as DragNode
        const [dx, dy] = snapped(d, node.__dx ?? 0, node.__dy ?? 0)
        const grouped = node.__grouped
        viewport.select('g.overlay g.rotator').attr('display', null)
        node.__dx = 0
        node.__dy = 0
        node.__grouped = false
        if (grouped) {
          selection.setDragging(false)
          if (dx !== 0 || dy !== 0) selection.commit?.(dx, dy)
        } else {
          editor.endElementDrag(d.id, dx, dy)
        }
      })
    elMerged.call(bodyDrag)
  } else {
    elMerged.on('.drag', null).on('click', null).style('cursor', null)
  }
}
