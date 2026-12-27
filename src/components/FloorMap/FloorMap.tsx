import { useEffect, useLayoutEffect, useRef } from 'react'
import * as d3 from 'd3'
import type { FloorElement, Spot } from '../../types'
import { FILL_GRID_PATTERN_ID, GRID_STROKE, gridStrokeOn, ZOOM_SCALE_EXTENT } from './floorElementStyles'
import { bboxOfElement } from './floorElements'
import { bboxOfSpots, unionBbox, type Bbox, type Point } from './geometry'
import { canRotate } from './rotation'
import type { FloorPlanEditorBag } from './useFloorPlanEditor'
import type { SpotRowToolBag } from './useSpotRowTool'
import { useSpaceHeld } from './useSpaceHeld'
import { drawChrome } from './floorMap/chrome'
import { drawOverlay } from './floorMap/overlay'
import { renderElementsLayer } from './floorMap/elementsLayer'
import { bindHitLayer } from './floorMap/hitLayer'
import { createSelectionDrag } from './floorMap/selection'
import { renderSpotsLayer } from './floorMap/spotsLayer'
import type { ViewBox } from './floorMap/types'

const PADDING_M = 3
const MIN_VIEW_W_M = 40
const MIN_VIEW_H_M = 28

interface FloorMapProps {
  spots: Spot[]
  elements?: FloorElement[]
  selectedSpotIds?: ReadonlySet<string>
  selectedElementIds?: ReadonlySet<string>
  showScaleBar?: boolean
  showGrid?: boolean
  gridStepM?: number
  fitToken?: number
  /** Dragging anywhere moves the map instead of using the current tool. */
  panMode?: boolean
  onSpotClick?: (spot: Spot, event: MouseEvent) => void
  /** A spot that wasn't selected started being dragged. */
  onSpotDragStart?: (spot: Spot) => void
  onSpotDragEnd?: (spot: Spot, posX: number, posY: number) => void
  onElementClick?: (element: FloorElement, event: MouseEvent) => void
  /** An element that wasn't selected started being dragged. */
  onElementDragStart?: (element: FloorElement) => void
  /** Drag-end of a multi-selection (spots and/or elements), as one shared offset in meters. */
  onSelectionDragEnd?: (dx: number, dy: number) => void
  /** The selection was turned by this many degrees with its handle. */
  onSelectionRotateEnd?: (deg: number) => void
  onMarqueeSelect?: (spotIds: string[], elementIds: string[], additive: boolean) => void
  onCanvasClick?: () => void
  editor?: FloorPlanEditorBag
  spotRowTool?: SpotRowToolBag
  className?: string
}

export function FloorMap({
  spots,
  elements,
  selectedSpotIds,
  selectedElementIds,
  showScaleBar,
  showGrid,
  gridStepM,
  fitToken,
  panMode,
  onSpotClick,
  onSpotDragStart,
  onSpotDragEnd,
  onElementClick,
  onElementDragStart,
  onSelectionDragEnd,
  onSelectionRotateEnd,
  onMarqueeSelect,
  onCanvasClick,
  editor,
  spotRowTool,
  className,
}: FloorMapProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const frozenVbRef = useRef<ViewBox | null>(null)
  const cursorRef = useRef<Point | null>(null)
  const lastFitRef = useRef<number | undefined>(undefined)
  const wasDraftingRef = useRef(false)

  // While panning, a transparent sheet covers the map so drags reach the
  // svg's zoom behavior instead of the bays, elements or drawing tool.
  const spaceHeld = useSpaceHeld(svgRef, !!editor)
  const panning = !!panMode || spaceHeld
  const panningRef = useRef(panning)
  useLayoutEffect(() => {
    panningRef.current = panning
  }, [panning])

  useEffect(() => {
    const svgEl = svgRef.current
    if (!svgEl) return
    const svg = d3.select(svgEl)
    const paintRank = (k: FloorElement['kind']) =>
      k === 'BOUNDARY' ? 0 : k === 'ENTRANCE' ? 2 : k === 'LABEL' ? 3 : 1
    const els = (elements ?? []).slice().sort((a, b) => paintRank(a.kind) - paintRank(b.kind))
    const selectMode = !editor || editor.tool === 'select'
    const step = gridStepM && gridStepM > 0 ? gridStepM : 5

    const boundary = els.find((e) => e.kind === 'BOUNDARY')
    const box: Bbox = unionBbox([
      bboxOfSpots(spots),
      ...els.map(bboxOfElement),
    ]) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 }

    const drafting = !!editor?.draft || (!!spotRowTool?.active && !!spotRowTool.baseline)
    let vb: ViewBox
    if (drafting && frozenVbRef.current) {
      vb = frozenVbRef.current
    } else {
      // Center on the content's midpoint, so the minimum view size adds its
      // slack evenly on every side.
      const w = Math.max(box.maxX - box.minX, MIN_VIEW_W_M) + PADDING_M * 2
      const h = Math.max(box.maxY - box.minY, MIN_VIEW_H_M) + PADDING_M * 2
      vb = {
        x: (box.minX + box.maxX) / 2 - w / 2,
        y: (box.minY + box.maxY) / 2 - h / 2,
        w,
        h,
      }
      frozenVbRef.current = vb
    }
    svg.attr('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`)

    const clientW = svgEl.clientWidth || 1
    const viewToPx = clientW / vb.w // px per meter at zoom k=1
    const pxToMeters = (px: number, k: number) => px / (viewToPx * k)

    const viewport = svg.select<SVGGElement>('g.viewport')
    const viewportNode = viewport.node()
    if (!viewportNode) return
    const dragContainer: SVGGElement = viewportNode
    const overlay = viewport.select<SVGGElement>('g.overlay')
    const chrome = svg.select<SVGGElement>('g.chrome')

    const redrawChrome = (k: number) => drawChrome(chrome, vb, viewToPx, showScaleBar, k)
    const turnSpots = spots.filter((s) => selectedSpotIds?.has(s.id))
    const turnElements = els.filter(
      (e) => selectedElementIds?.has(e.id) || e.id === editor?.selectedElementId,
    )
    const rotator =
      onSelectionRotateEnd && canRotate(turnSpots, turnElements)
        ? { spots: turnSpots, elements: turnElements, onRotateEnd: onSelectionRotateEnd }
        : null
    const redrawOverlay = (k: number) =>
      drawOverlay(overlay, viewport, dragContainer, k, {
        editor,
        spotRowTool,
        cursor: cursorRef.current,
        rotator,
        boundary,
        viewToPx,
        pxToMeters,
      })

    // Pan/zoom. Recreated each run so its closures see fresh props; the
    // transform itself lives on the DOM node and survives re-runs.
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent(ZOOM_SCALE_EXTENT)
      .filter((event: Event) => {
        if (event.type === 'wheel') return true
        if (event.type === 'dblclick') return false
        if (panningRef.current || (event as MouseEvent).button === 1) return true
        return !editor || editor.tool === 'select'
      })
      .on('zoom', (event) => {
        viewport.attr('transform', event.transform.toString())
        redrawChrome(event.transform.k)
        redrawOverlay(event.transform.k)
      })
    svg.call(zoom).on('dblclick.zoom', null)

    // Re-fit when the caller bumps fitToken, and also right after a draw/
    // calibrate draft ends - the frozen viewBox is gone, so snap the (possibly
    // zoomed-out) transform back to the fresh fit instead of leaving content
    // stranded off-screen.
    const draftJustEnded = wasDraftingRef.current && !drafting
    wasDraftingRef.current = drafting
    if (fitToken !== lastFitRef.current || draftJustEnded) {
      lastFitRef.current = fitToken
      svg.call(zoom.transform, d3.zoomIdentity)
    }
    const k0 = d3.zoomTransform(svgEl).k || 1
    viewport.attr('transform', d3.zoomTransform(svgEl).toString())

    const gpad = Math.max(vb.w, vb.h)
    svg.select('#meter-grid').attr('width', step).attr('height', step)
    svg.select('#meter-grid path.grid-cell').attr('d', `M${step},0 L0,0 L0,${step}`)
    svg.select(`#${FILL_GRID_PATTERN_ID}`).attr('width', step).attr('height', step)
    svg
      .select(`#${FILL_GRID_PATTERN_ID} path.grid-cell`)
      .attr('d', `M${step},0 L0,0 L0,${step}`)
      .attr('stroke', gridStrokeOn(boundary?.style?.fill))
      .attr('display', showGrid ? null : 'none')
    svg
      .select('rect.grid-fill')
      .attr('x', vb.x - gpad)
      .attr('y', vb.y - gpad)
      .attr('width', vb.w + gpad * 2)
      .attr('height', vb.h + gpad * 2)
      .attr('display', showGrid ? null : 'none')

    svg
      .select('rect.pan-sheet')
      .attr('x', vb.x - gpad * 10)
      .attr('y', vb.y - gpad * 10)
      .attr('width', vb.w + gpad * 20)
      .attr('height', vb.h + gpad * 20)

    const selection = createSelectionDrag(viewport, selectedSpotIds, selectedElementIds, onSelectionDragEnd)

    renderElementsLayer(viewport, dragContainer, els, {
      effectivePxPerMeter: viewToPx * k0,
      editor,
      boundary,
      selection,
      onElementClick,
      onElementDragStart,
    })

    const hit = viewport.select<SVGRectElement>('rect.hit')
    bindHitLayer(hit, overlay, dragContainer, viewportNode, svgEl, {
      vb,
      spots,
      elements: els,
      pxToMeters,
      cursorRef,
      redrawOverlay,
      editor,
      spotRowTool,
      onMarqueeSelect,
      onCanvasClick,
    })

    renderSpotsLayer(viewport, dragContainer, spots, {
      selection,
      selectMode,
      labelFont: 11 / (viewToPx * k0),
      snapStepM: editor?.gridStepM ?? 0,
      onSpotClick,
      onSpotDragStart,
      onSpotDragEnd,
    })

    redrawChrome(k0)
    redrawOverlay(k0)
  }, [
    spots,
    elements,
    selectedSpotIds,
    selectedElementIds,
    showScaleBar,
    showGrid,
    gridStepM,
    fitToken,
    onSpotClick,
    onSpotDragStart,
    onSpotDragEnd,
    onElementClick,
    onElementDragStart,
    onSelectionDragEnd,
    onSelectionRotateEnd,
    onMarqueeSelect,
    onCanvasClick,
    editor,
    spotRowTool,
  ])

  return (
    <svg ref={svgRef} className={className ?? 'h-full w-full'}>
      <defs>
        <filter id="spot-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0.05" stdDeviation="0.06" floodColor="#0f172a" floodOpacity="0.14" />
        </filter>
        <pattern id="meter-grid" patternUnits="userSpaceOnUse" width={5} height={5}>
          <path
            className="grid-cell"
            d="M5,0 L0,0 L0,5"
            fill="none"
            stroke={GRID_STROKE}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </pattern>
        <pattern id={FILL_GRID_PATTERN_ID} patternUnits="userSpaceOnUse" width={5} height={5}>
          <path
            className="grid-cell"
            d="M5,0 L0,0 L0,5"
            fill="none"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            display="none"
          />
        </pattern>
      </defs>
      <g className="viewport">
        <rect className="grid-fill" fill="url(#meter-grid)" display="none" />
        <rect className="hit" fill="transparent" style={{ pointerEvents: 'none' }} />
        <g className="elements" />
        <g className="spots" />
        <g className="overlay" style={{ pointerEvents: 'none' }} />
      </g>
      <g className="chrome" style={{ pointerEvents: 'none' }} />
      <rect
        className="pan-sheet cursor-grab active:cursor-grabbing"
        fill="transparent"
        display={panning ? undefined : 'none'}
      />
    </svg>
  )
}
