import type { FloorElement, Spot } from '../../types'
import { BOUNDARY_WALL_THICKNESS_M, COLUMN_DEFAULT_RADIUS_M } from './floorElementStyles'
import { linePoints, pointInRing, streetWidth } from './floorElements'
import type { WallSource } from './floorPlanEditor/wallSnap'
import { distance, offsetLine, type Point, type SpotRowPlacement } from './geometry'

type Bay = Pick<SpotRowPlacement, 'posX' | 'posY' | 'width' | 'height' | 'rotation'>

/** Overlaps up to this deep count as touching: neighbours share an edge. */
const TOUCH_M = 0.05

function bayCorners({ posX, posY, width, height, rotation }: Bay): Point[] {
  const rad = (rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as Point[]
  ).map(([sx, sy]) => {
    const x = (sx * width) / 2
    const y = (sy * height) / 2
    return [posX + x * cos - y * sin, posY + x * sin + y * cos]
  })
}

/** Separating-axis test for convex shapes; a two-point shape is a segment. */
function overlaps(a: Point[], b: Point[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i]
      const q = shape[(i + 1) % shape.length]
      const len = distance(p, q)
      if (len < 1e-9) continue
      const nx = -(q[1] - p[1]) / len
      const ny = (q[0] - p[0]) / len
      const span = (pts: Point[]) => {
        const d = pts.map(([x, y]) => x * nx + y * ny)
        return [Math.min(...d), Math.max(...d)]
      }
      const [minA, maxA] = span(a)
      const [minB, maxB] = span(b)
      if (maxA <= minB + TOUCH_M || maxB <= minA + TOUCH_M) return false
    }
  }
  return true
}

function segments(pts: Point[], closed: boolean): Point[][] {
  const line = closed ? [...pts, pts[0]] : pts
  return line.slice(1).map((p, i) => [line[i], p])
}

export interface RowSurroundings {
  /** The perimeter, if drawn - bays belong inside it. */
  ring: Point[] | null
  /** Convex shapes a bay shouldn't sit on. */
  obstacles: Point[][]
}

export function rowSurroundings(elements: FloorElement[], spots: Spot[]): RowSurroundings {
  let ring: Point[] | null = null
  const obstacles = spots.map(bayCorners)
  for (const el of elements) {
    const g = el.geometry
    if (el.kind === 'BOUNDARY' && g.type === 'Polygon') {
      ring = g.coordinates
      obstacles.push(...segments(g.coordinates, true))
    } else if (el.kind === 'WALL' && g.type === 'LineString') {
      obstacles.push(...segments(g.coordinates, false))
    } else if (el.kind === 'COLUMN' && g.type === 'Point') {
      const size = (el.style?.radiusM ?? COLUMN_DEFAULT_RADIUS_M) * 2
      const [posX, posY] = g.coordinates
      obstacles.push(bayCorners({ posX, posY, width: size, height: size, rotation: el.style?.rotationDeg ?? 0 }))
    } else if (el.kind === 'STREET' && g.type === 'LineString') {
      const width = streetWidth(el)
      for (const [a, b] of segments(linePoints(el), false)) {
        obstacles.push(
          bayCorners({
            posX: (a[0] + b[0]) / 2,
            posY: (a[1] + b[1]) / 2,
            width: distance(a, b),
            height: width,
            rotation: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
          }),
        )
      }
    }
  }
  return { ring, obstacles }
}

/** How many of the bays land inside the perimeter without sitting on anything. */
export function countFreeBays(bays: Bay[], { ring, obstacles }: RowSurroundings): number {
  return bays.filter((bay) => {
    if (ring && !pointInRing([bay.posX, bay.posY], ring)) return false
    const corners = bayCorners(bay)
    return !obstacles.some((o) => overlaps(corners, o))
  }).length
}

/** The perimeter's inner face, so a row against it doesn't sit under the wall. */
function innerFace(ring: Point[], wallM: number): Point[] {
  let doubleArea = 0
  ring.forEach(([x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]
    doubleArea += x * ny - nx * y
  })
  const wrapped = [ring[ring.length - 1], ...ring, ring[0]]
  return offsetLine(wrapped, (Math.sign(doubleArea) * wallM) / 2).slice(1, -1)
}

/** What the ends of a row stick to: the perimeter's inner face, walls and other bays. */
export function rowMagnets(elements: FloorElement[], spots: Spot[]): WallSource[] {
  const magnets: WallSource[] = []
  for (const el of elements) {
    if (el.kind === 'WALL') magnets.push(el)
    if (el.kind === 'BOUNDARY' && el.geometry.type === 'Polygon') {
      const wallM = el.style?.widthM ?? BOUNDARY_WALL_THICKNESS_M
      const coordinates = innerFace(el.geometry.coordinates, wallM)
      magnets.push({ kind: 'BOUNDARY', geometry: { type: 'Polygon', coordinates } })
    }
  }
  for (const spot of spots) {
    const corners = bayCorners(spot)
    magnets.push({
      kind: 'WALL',
      geometry: { type: 'LineString', coordinates: [...corners, corners[0]] },
    })
  }
  return magnets
}
