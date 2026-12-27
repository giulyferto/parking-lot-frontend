import type { FloorElement, Geometry, Spot } from '../../types'
import { bboxOfElement } from './floorElements'
import { bboxOfSpots, polygonCentroid, unionBbox, type Bbox, type Point } from './geometry'

export function rotatePoint([x, y]: Point, [cx, cy]: Point, deg: number): Point {
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = x - cx
  const dy = y - cy
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
}

const normalizeDeg = (deg: number) => {
  const d = Math.round((((deg % 360) + 360) % 360) * 1e4) / 1e4
  return d === 360 ? 0 : d
}

function rotateGeometry(g: Geometry, center: Point, deg: number): Geometry {
  if (g.type === 'Point') return { type: 'Point', coordinates: rotatePoint(g.coordinates, center, deg) }
  return { ...g, coordinates: g.coordinates.map((p) => rotatePoint(p, center, deg)) }
}

export function rotateSpot(s: Spot, center: Point, deg: number): Spot {
  const [posX, posY] = rotatePoint([s.posX, s.posY], center, deg)
  return { ...s, posX, posY, rotation: normalizeDeg(s.rotation + deg) }
}

export function rotateElement(el: FloorElement, center: Point, deg: number): FloorElement {
  const geometry = rotateGeometry(el.geometry, center, deg)
  // A square column is a point plus a size, so it carries its own angle.
  if (el.kind !== 'COLUMN' || el.style?.shape !== 'square') return { ...el, geometry }
  const rotationDeg = normalizeDeg((el.style.rotationDeg ?? 0) + deg)
  return { ...el, geometry, style: { ...el.style, rotationDeg } }
}

/**
 * Turning needs something with a direction. On its own, an entrance follows
 * its wall and a round column or a label looks the same at any angle.
 */
export function canRotate(spots: Spot[], elements: FloorElement[]): boolean {
  if (spots.length + elements.length !== 1) return spots.length + elements.length > 1
  const el = elements[0]
  if (!el) return true
  if (el.kind === 'COLUMN') return el.style?.shape === 'square'
  return el.kind !== 'ENTRANCE' && el.kind !== 'LABEL'
}

/**
 * The point a selection turns around: the average of its items' centers.
 * Unlike the middle of the bounding box it doesn't shift as the selection
 * turns, so turning back lands exactly where it started.
 */
export function rotationCenter(spots: Spot[], elements: FloorElement[]): Point {
  return polygonCentroid([
    ...spots.map((s): Point => [s.posX, s.posY]),
    ...elements.map(({ geometry: g }) =>
      g.type === 'Point' ? g.coordinates : polygonCentroid(g.coordinates),
    ),
  ])
}

export function selectionBox(spots: Spot[], elements: FloorElement[]): Bbox | null {
  return unionBbox([bboxOfSpots(spots), ...elements.map(bboxOfElement)])
}

/** Whole degrees, sticking to multiples of 15 when close. `base` is the item's own angle. */
export function snapTurn(deg: number, base: number): number {
  const angle = base + deg
  const step = Math.round(angle / 15) * 15
  return (Math.abs(angle - step) <= 3 ? step : Math.round(angle)) - base
}
