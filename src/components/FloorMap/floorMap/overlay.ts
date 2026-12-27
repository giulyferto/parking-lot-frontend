import * as d3 from 'd3'
import type { FloorElement, Spot } from '../../../types'
import {
  EDIT_HANDLE_FILL,
  EDIT_HANDLE_RADIUS_PX,
  MAP_FONT,
  RUBBER_BAND_STROKE,
  RULER_STROKE,
  WALL_MAGNET_PX,
} from '../floorElementStyles'
import { distance, formatMeters, insertVertex, setVertex, uprightTurn, type Point } from '../geometry'
import { renderElement } from '../floorElements'
import { streetSetupStyle, streetSetupWidth } from '../floorPlanEditor/types'
import type { FloorPlanEditorBag } from '../useFloorPlanEditor'
import { rotationCenter, selectionBox, snapTurn } from '../rotation'
import type { SpotRowToolBag } from '../useSpotRowTool'
import { SPOT_SELECTED_STROKE } from '../spotColors'

function polyD(pts: Point[], close: boolean): string {
  if (pts.length === 0) return ''
  const [h, ...rest] = pts
  return `M${h[0]},${h[1]}` + rest.map((p) => `L${p[0]},${p[1]}`).join('') + (close ? 'Z' : '')
}

export interface RotatorCtx {
  spots: Spot[]
  elements: FloorElement[]
  onRotateEnd: (deg: number) => void
}

export interface DrawOverlayCtx {
  /** The selection to offer a turning handle for, if it can be turned. */
  rotator?: RotatorCtx | null
  editor?: FloorPlanEditorBag
  spotRowTool?: SpotRowToolBag
  cursor: Point | null
  boundary?: FloorElement
  viewToPx: number
  pxToMeters: (px: number, k: number) => number
}

export function drawOverlay(
  overlay: d3.Selection<SVGGElement, unknown, null, undefined>,
  viewport: d3.Selection<SVGGElement, unknown, null, undefined>,
  dragContainer: SVGGElement,
  k: number,
  ctx: DrawOverlayCtx,
): void {
  overlay.selectAll('*').remove()
  const { editor, spotRowTool, cursor, boundary, viewToPx, pxToMeters } = ctx
  if (!editor) return
  const handleR = pxToMeters(EDIT_HANDLE_RADIUS_PX, k)
  const magnetM = pxToMeters(WALL_MAGNET_PX, k)
  const d = editor.draft

  // Ghost of the street at its real width. Before the first click there's no
  // direction yet, so a disc shows how wide it will be.
  if (editor.tool === 'street' && cursor) {
    const widthM = streetSetupWidth(editor.streetSetup)
    const end = editor.snapDraftPoint(cursor, magnetM)
    const placed = d?.mode === 'shape' ? d.vertices : []
    const last = placed[placed.length - 1]
    const line = last && distance(last, end) < 1e-4 ? placed : [...placed, end]
    if (line.length >= 2) {
      const ghost: FloorElement = {
        id: 'street-ghost',
        floorId: '',
        kind: 'STREET',
        geometry: { type: 'LineString', coordinates: line },
        style: streetSetupStyle(editor.streetSetup),
      }
      overlay
        .selectAll<SVGGElement, FloorElement>('g.ghost')
        .data([ghost])
        .join('g')
        .attr('class', 'ghost')
        .attr('opacity', 0.65)
        .call(renderElement, { effectivePxPerMeter: viewToPx * k, interactive: false })
    } else {
      overlay
        .append('circle')
        .attr('cx', end[0])
        .attr('cy', end[1])
        .attr('r', widthM / 2)
        .attr('fill', 'rgba(100,116,139,0.25)')
        .attr('stroke', RUBBER_BAND_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4 3')
        .style('vector-effect', 'non-scaling-stroke')
      const font = pxToMeters(12, k)
      overlay
        .append('text')
        .attr('x', end[0])
        .attr('y', end[1] + widthM / 2 + font * 1.1)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('font-family', MAP_FONT)
        .attr('font-size', font)
        .attr('font-weight', 700)
        .attr('fill', RUBBER_BAND_STROKE)
        .attr('stroke', 'rgba(255,255,255,0.9)')
        .attr('stroke-width', font * 0.24)
        .style('paint-order', 'stroke')
        .text(`${formatMeters(widthM)} wide`)
    }
  }

  if (d?.mode === 'shape') {
    const cur = cursor ? editor.snapDraftPoint(cursor, magnetM) : null
    const preview = cur ? [...d.vertices, cur] : d.vertices
    if (preview.length >= 2) {
      overlay
        .append('path')
        .attr('d', polyD(preview, d.geomType === 'Polygon' && preview.length > 2))
        .attr('fill', d.geomType === 'Polygon' ? 'rgba(37,99,235,0.08)' : 'none')
        .attr('stroke', RUBBER_BAND_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4 3')
        .style('vector-effect', 'non-scaling-stroke')

      const font = pxToMeters(12, k)
      const off = pxToMeters(11, k)
      for (let i = 1; i < preview.length; i++) {
        const a = preview[i - 1]
        const b = preview[i]
        const len = distance(a, b)
        if (len < 1e-4) continue
        const nx = -(b[1] - a[1]) / len
        const ny = (b[0] - a[0]) / len
        const live = i === preview.length - 1 && !!cur
        overlay
          .append('text')
          .attr('x', (a[0] + b[0]) / 2 + nx * off)
          .attr('y', (a[1] + b[1]) / 2 + ny * off)
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'central')
          .attr('font-family', MAP_FONT)
          .attr('font-size', font)
          .attr('font-weight', live ? 700 : 600)
          .attr('fill', live ? RUBBER_BAND_STROKE : 'rgba(37,99,235,0.6)')
          .attr('stroke', 'rgba(255,255,255,0.9)')
          .attr('stroke-width', font * 0.24)
          .style('paint-order', 'stroke')
          .text(formatMeters(len))
      }
    }
    overlay
      .selectAll('circle.dv')
      .data(d.vertices)
      .enter()
      .append('circle')
      .attr('class', 'dv')
      .attr('cx', (p) => p[0])
      .attr('cy', (p) => p[1])
      .attr('r', handleR)
      .attr('fill', EDIT_HANDLE_FILL)
    // Hollow ring at the pending next point.
    if (cur) {
      overlay
        .append('circle')
        .attr('cx', cur[0])
        .attr('cy', cur[1])
        .attr('r', handleR * 1.5)
        .attr('fill', 'none')
        .attr('stroke', RUBBER_BAND_STROKE)
        .attr('stroke-width', 1.5)
        .style('vector-effect', 'non-scaling-stroke')
    }
  }

  // Show what the wall or parking row tool is about to stick to, also before the first click:
  // a filled square on a corner or wall end, a filled dot along a wall.
  const sticky =
    editor.tool === 'wall' ? editor.snapWall : spotRowTool?.active ? spotRowTool.snapPoint : null
  if (sticky && cursor) {
    const { point, kind } = sticky(cursor, magnetM)
    if (kind !== 'free') {
      const r = handleR * 1.4
      overlay
        .append('rect')
        .attr('x', point[0] - r)
        .attr('y', point[1] - r)
        .attr('width', r * 2)
        .attr('height', r * 2)
        .attr('rx', kind === 'edge' ? r : 0)
        .attr('fill', RUBBER_BAND_STROKE)
        .attr('stroke', '#fff')
        .attr('stroke-width', 1.5)
        .style('vector-effect', 'non-scaling-stroke')
    }
  }

  if (ctx.rotator && editor.tool === 'select') drawRotator(overlay, viewport, dragContainer, k, ctx, ctx.rotator)

  const sel = editor.selectedElement
  if (sel && editor.tool === 'select') {
    const coords = sel.geometry.type === 'Point' ? [sel.geometry.coordinates] : sel.geometry.coordinates
    const isPoint = sel.geometry.type === 'Point'
    const handles = overlay
      .selectAll('circle.sv')
      .data(coords.map((c, i) => ({ c: c as Point, i })))
      .enter()
      .append('circle')
      .attr('class', 'sv')
      .attr('data-element', sel.id)
      .attr('cx', (h) => h.c[0])
      .attr('cy', (h) => h.c[1])
      .attr('r', handleR * 1.15)
      .attr('fill', '#fff')
      .attr('stroke', EDIT_HANDLE_FILL)
      .attr('stroke-width', 2)
      .style('vector-effect', 'non-scaling-stroke')
      .style('pointer-events', 'all')
      .style('cursor', 'pointer')
    const elLayer = viewport.select<SVGGElement>('g.elements')
    const renderLive = (geom: typeof sel.geometry) =>
      elLayer
        .selectAll<SVGGElement, FloorElement>('g.element')
        .filter((el) => el.id === sel.id)
        .datum({ ...sel, geometry: geom })
        .call(renderElement, {
          effectivePxPerMeter: viewToPx * k,
          selectedId: sel.id,
          interactive: true,
          boundary,
        })
    let vertexMoved = false
    const vertexDrag = d3
      .drag<SVGCircleElement, { c: Point; i: number }>()
      .container(dragContainer)
      .on('start', (event) => {
        event.sourceEvent.stopPropagation()
        vertexMoved = false
      })
      .on('drag', function (event, h) {
        vertexMoved = true
        overlay.selectAll('circle.mv, g.rotator').attr('display', 'none')
        const p = editor.snapVertex(sel, [event.x, event.y])
        d3.select(this).attr('cx', p[0]).attr('cy', p[1])
        renderLive(setVertex(sel.geometry, isPoint ? 0 : h.i, p))
      })
      .on('end', (event, h) => {
        // A plain click must not pull an off-grid vertex onto the grid.
        if (vertexMoved) editor.endVertexDrag(sel.id, isPoint ? 0 : h.i, [event.x, event.y])
      })
    handles.call(vertexDrag)

    // Streets bend: dragging the middle of a stretch pulls out a new corner.
    if (sel.kind === 'STREET' && sel.geometry.type === 'LineString') {
      const mids = coords.slice(1).map((c, i) => ({
        p: [(coords[i][0] + c[0]) / 2, (coords[i][1] + c[1]) / 2] as Point,
        i,
      }))
      let midMoved = false
      const midDrag = d3
        .drag<SVGCircleElement, { p: Point; i: number }>()
        .container(dragContainer)
        .on('start', (event) => {
          event.sourceEvent.stopPropagation()
          midMoved = false
        })
        .on('drag', function (event, h) {
          midMoved = true
          overlay.select('g.rotator').attr('display', 'none')
          const p = editor.snapVertex(sel, [event.x, event.y])
          d3.select(this).attr('cx', p[0]).attr('cy', p[1])
          renderLive(insertVertex(sel.geometry, h.i, p))
        })
        .on('end', (event, h) => {
          if (midMoved) editor.endVertexInsert(sel.id, h.i, [event.x, event.y])
        })
      overlay
        .selectAll<SVGCircleElement, { p: Point; i: number }>('circle.mv')
        .data(mids)
        .enter()
        .append('circle')
        .attr('class', 'sv mv')
        .attr('data-element', sel.id)
        .attr('cx', (h) => h.p[0])
        .attr('cy', (h) => h.p[1])
        .attr('r', handleR)
        .attr('fill', EDIT_HANDLE_FILL)
        .attr('fill-opacity', 0.45)
        .attr('stroke', '#fff')
        .attr('stroke-width', 1.5)
        .style('vector-effect', 'non-scaling-stroke')
        .style('pointer-events', 'all')
        .style('cursor', 'pointer')
        .call(midDrag)
    }
  }

  if (d?.mode === 'ruler') {
    const [a, b] = d.points
    overlay
      .append('line')
      .attr('class', 'ruler')
      .attr('x1', a[0])
      .attr('y1', a[1])
      .attr('x2', b[0])
      .attr('y2', b[1])
      .attr('stroke', RULER_STROKE)
      .attr('stroke-width', 2)
      .style('vector-effect', 'non-scaling-stroke')
    const font = pxToMeters(12, k)
    overlay
      .append('text')
      .attr('class', 'ruler-label')
      .attr('x', (a[0] + b[0]) / 2)
      .attr('y', (a[1] + b[1]) / 2 - font)
      .attr('text-anchor', 'middle')
      .attr('font-family', MAP_FONT)
      .attr('font-size', font)
      .attr('fill', RULER_STROKE)
      .attr('stroke', 'rgba(255,255,255,0.9)')
      .attr('stroke-width', font * 0.22)
      .style('paint-order', 'stroke')
      .text(formatMeters(distance(a, b)))
    const ends = overlay
      .selectAll('circle.re')
      .data([0, 1] as const)
      .enter()
      .append('circle')
      .attr('class', 're')
      .attr('cx', (i) => d.points[i][0])
      .attr('cy', (i) => d.points[i][1])
      .attr('r', handleR * 1.3)
      .attr('fill', '#fff')
      .attr('stroke', RULER_STROKE)
      .attr('stroke-width', 2)
      .style('vector-effect', 'non-scaling-stroke')
      .style('pointer-events', 'all')
      .style('cursor', 'pointer')
    const rulerDrag = d3
      .drag<SVGCircleElement, 0 | 1>()
      .container(dragContainer)
      .on('start', (event) => event.sourceEvent.stopPropagation())
      .on('drag', function (event, i) {
        d3.select(this).attr('cx', event.x).attr('cy', event.y)
        overlay
          .select('line.ruler')
          .attr(i === 0 ? 'x1' : 'x2', event.x)
          .attr(i === 0 ? 'y1' : 'y2', event.y)
      })
      .on('end', (event, i) => editor.moveRulerEnd(i, [event.x, event.y]))
    ends.call(rulerDrag)
  }

  // "Parking row" tool: dashed baseline + a dashed preview rect per stall,
  // plus draggable baseline endpoints once the row is placed. Mirrors the
  // ruler above; all sizes are meters, strokes non-scaling.
  const rt = spotRowTool
  if (rt?.active && rt.baseline) {
    const { p0, p1 } = rt.baseline
    const g = overlay.append('g').attr('class', 'row-preview')
    const rowFont = pxToMeters(12, k)
    // The line only guides the drawing: a placed row is just its bays.
    if (rt.phase === 'drawing') {
      g.append('line')
        .attr('x1', p0[0])
        .attr('y1', p0[1])
        .attr('x2', p1[0])
        .attr('y2', p1[1])
        .attr('stroke', SPOT_SELECTED_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4 3')
        .style('vector-effect', 'non-scaling-stroke')
      // The count goes across the line from the bays, clear of their codes.
      const mid: Point = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
      const lineLen = distance(p0, p1) || 1
      const across: Point = [-(p1[1] - p0[1]) / lineLen, (p1[0] - p0[0]) / lineLen]
      const bay = rt.placements[0]
      const baySide = bay
        ? Math.sign((bay.posX - p0[0]) * across[0] + (bay.posY - p0[1]) * across[1]) || 1
        : 1
      g.append('text')
        .attr('x', mid[0] - across[0] * baySide * rowFont * 2)
        .attr('y', mid[1] - across[1] * baySide * rowFont * 1.4)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('font-family', MAP_FONT)
        .attr('font-size', rowFont)
        .attr('fill', SPOT_SELECTED_STROKE)
        .attr('stroke', 'rgba(255,255,255,0.9)')
        .attr('stroke-width', rowFont * 0.22)
        .style('paint-order', 'stroke')
        .text(`${rt.placements.length} ${rt.placements.length === 1 ? 'bay' : 'bays'}`)
    }
    // The preview stays until the floor's own bays take over, so nothing blinks.
    if (rt.phase === 'drawing' || !rt.landed) {
      g.selectAll<SVGRectElement, (typeof rt.placements)[number]>('rect.row-cell')
        .data(rt.placements)
        .enter()
        .append('rect')
        .attr('class', 'row-cell')
        .attr('transform', (p) => `translate(${p.posX},${p.posY}) rotate(${p.rotation})`)
        .attr('x', (p) => -p.width / 2)
        .attr('y', (p) => -p.height / 2)
        .attr('width', (p) => p.width)
        .attr('height', (p) => p.height)
        .attr('rx', 0.15)
        .attr('fill', 'rgba(37,99,235,0.08)')
        .attr('stroke', SPOT_SELECTED_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4 3')
        .style('vector-effect', 'non-scaling-stroke')
      g.selectAll<SVGTextElement, (typeof rt.placements)[number]>('text.row-code')
        .data(rt.placements)
        .enter()
        .append('text')
        .attr('class', 'row-code')
        .attr(
          'transform',
          (p) => `translate(${p.posX},${p.posY}) rotate(${p.rotation + uprightTurn(p.rotation)})`,
        )
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('font-family', MAP_FONT)
        .attr('font-size', pxToMeters(11, k))
        .attr('font-weight', 700)
        .attr('fill', SPOT_SELECTED_STROKE)
        .attr('stroke', 'rgba(255,255,255,0.9)')
        .attr('stroke-width', rowFont * 0.24)
        .style('paint-order', 'stroke')
        .text((p) => p.code)
    }
    if (rt.phase === 'ready' && rt.ends) {
      const pts = rt.ends
      const rowEnds = g
        .selectAll<SVGCircleElement, 0 | 1>('circle.rb')
        .data([0, 1] as const)
        .enter()
        .append('circle')
        .attr('class', 'rb')
        .attr('cx', (i) => pts[i][0])
        .attr('cy', (i) => pts[i][1])
        .attr('r', handleR * 1.3)
        .attr('fill', '#fff')
        .attr('stroke', SPOT_SELECTED_STROKE)
        .attr('stroke-width', 2)
        .style('vector-effect', 'non-scaling-stroke')
        .style('pointer-events', 'all')
        .style('cursor', 'pointer')
      let endMoved = false
      const rowDrag = d3
        .drag<SVGCircleElement, 0 | 1>()
        .container(dragContainer)
        .on('start', (event) => {
          event.sourceEvent.stopPropagation()
          endMoved = false
        })
        .on('drag', function (event, i) {
          endMoved = true
          const p = rt.snapEnd(i, [event.x, event.y], magnetM)
          d3.select(this).attr('cx', p[0]).attr('cy', p[1])
          const fixed = pts[i === 0 ? 1 : 0]
          g.selectAll('line.row-drag')
            .data([0])
            .join('line')
            .attr('class', 'row-drag')
            .attr('x1', fixed[0])
            .attr('y1', fixed[1])
            .attr('x2', p[0])
            .attr('y2', p[1])
            .attr('stroke', SPOT_SELECTED_STROKE)
            .attr('stroke-width', 1.5)
            .attr('stroke-dasharray', '4 3')
            .style('vector-effect', 'non-scaling-stroke')
        })
        .on('end', (event, i) => {
          g.selectAll('line.row-drag').remove()
          if (endMoved) rt.moveBaselineEnd(i, [event.x, event.y], magnetM)
        })
      rowEnds.call(rowDrag)
    }
  }
}

/** The round handle above a selection: drag it around to turn the whole selection. */
function drawRotator(
  overlay: d3.Selection<SVGGElement, unknown, null, undefined>,
  viewport: d3.Selection<SVGGElement, unknown, null, undefined>,
  dragContainer: SVGGElement,
  k: number,
  { pxToMeters }: DrawOverlayCtx,
  { spots, elements, onRotateEnd }: RotatorCtx,
): void {
  const box = selectionBox(spots, elements)
  if (!box) return
  const px = (n: number) => pxToMeters(n, k)
  const center = rotationCenter(spots, elements)
  const [cx, cy] = center
  const home: Point = [cx, box.minY - px(30)]
  // One bay sticks to round angles of its own; a group, to round turns.
  const single = spots.length === 1 && elements.length === 0 ? spots[0] : null
  const base = single?.rotation ?? 0

  const g = overlay.append('g').attr('class', 'rotator')
  const stem = g
    .append('line')
    .attr('x1', cx)
    .attr('y1', box.minY)
    .attr('x2', home[0])
    .attr('y2', home[1])
    .attr('stroke', RUBBER_BAND_STROKE)
    .attr('stroke-width', 1.5)
    .style('vector-effect', 'non-scaling-stroke')
  const label = g
    .append('text')
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-family', MAP_FONT)
    .attr('font-size', px(13))
    .attr('font-weight', 700)
    .attr('fill', RUBBER_BAND_STROKE)
    .attr('stroke', 'rgba(255,255,255,0.95)')
    .attr('stroke-width', px(3.5))
    .style('paint-order', 'stroke')
  const at = ([x, y]: Point) => `translate(${x},${y}) scale(${px(1)})`
  const knob = g
    .append('g')
    .attr('class', 'rotator-knob')
    .attr('transform', at(home))
    .style('pointer-events', 'all')
    .style('cursor', 'grab')
  knob.append('title').text('Drag to rotate')
  knob
    .append('circle')
    .attr('r', 10)
    .attr('fill', '#fff')
    .attr('stroke', RUBBER_BAND_STROKE)
    .attr('stroke-width', 1.5)
  knob
    .append('path')
    .attr('d', 'M4.2,-1.8 A4.6,4.6 0 1 0 4.4,1.4 M4.8,-5 L4.4,-1.6 L1,-2')
    .attr('fill', 'none')
    .attr('stroke', RUBBER_BAND_STROKE)
    .attr('stroke-width', 1.5)
    .attr('stroke-linecap', 'round')
    .attr('stroke-linejoin', 'round')

  const spotIds = new Set(spots.map((s) => s.id))
  const elementIds = new Set(elements.map((e) => e.id))
  const preview = (deg: number) => {
    const turn = `rotate(${deg}, ${cx}, ${cy})`
    viewport
      .selectAll<SVGGElement, Spot>('g.spot')
      .filter((s) => spotIds.has(s.id))
      .attr('transform', (s) => `${turn} translate(${s.posX}, ${s.posY}) rotate(${s.rotation})`)
    viewport
      .selectAll<SVGGElement, FloorElement>('g.element')
      .filter((e) => elementIds.has(e.id))
      .attr('transform', deg === 0 ? null : turn)
    overlay.selectAll('circle.sv').attr('transform', turn)
  }

  let deg = 0
  const angleAt = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI
  knob.call(
    d3
      .drag<SVGGElement, unknown>()
      .container(dragContainer)
      .on('start', (event) => {
        event.sourceEvent.stopPropagation()
        deg = 0
      })
      .on('drag', (event) => {
        // The handle starts straight up from the center, at -90 degrees.
        const raw = ((((angleAt(event.x, event.y) + 90) % 360) + 540) % 360) - 180
        deg = snapTurn(raw, base)
        preview(deg)
        const p: Point = [event.x, event.y]
        knob.attr('transform', at(p))
        stem.attr('x1', cx).attr('y1', cy).attr('x2', p[0]).attr('y2', p[1])
        const shown = single ? (((base + deg) % 360) + 360) % 360 : deg
        label
          .attr('x', p[0])
          .attr('y', p[1] - px(20))
          .text(`${!single && deg > 0 ? '+' : ''}${Math.round(shown * 10) / 10}°`)
      })
      .on('end', () => {
        if (deg !== 0) {
          onRotateEnd(deg)
          return
        }
        preview(0)
        knob.attr('transform', at(home))
        stem.attr('x1', cx).attr('y1', box.minY).attr('x2', home[0]).attr('y2', home[1])
        label.text('')
      }),
  )
}
