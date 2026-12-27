import type { FloorElement } from '../../../types'
import { distance, type Point } from '../geometry'
import { LENGTH_SNAP_M } from './types'

/** What a wall point stuck to: a corner / wall end, a wall's length, or neither. */
export interface WallSnap {
  point: Point
  kind: 'corner' | 'edge' | 'free'
}

interface WallSnapOptions {
  /** Where the wall being drawn starts; null before its first click. */
  anchor: Point | null
  /** Magnet reach in meters (a fixed distance on screen, so it shrinks as you zoom in). */
  tolM: number
  /** Grid step in meters; 0 = off. */
  gridStepM: number
}

type Segment = [Point, Point]
export type WallSource = Pick<FloorElement, 'kind' | 'geometry'>

function wallSegments(elements: WallSource[]): Segment[] {
  const segments: Segment[] = []
  for (const { kind, geometry: g } of elements) {
    if (kind !== 'BOUNDARY' && kind !== 'WALL') continue
    if (g.type === 'Point') continue
    const pts = g.type === 'Polygon' ? [...g.coordinates, g.coordinates[0]] : g.coordinates
    for (let i = 1; i < pts.length; i++) {
      if (distance(pts[i - 1], pts[i]) > 1e-6) segments.push([pts[i - 1], pts[i]])
    }
  }
  return segments
}

function directionOf([a, b]: Segment): Point {
  const len = distance(a, b)
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
}

/** `p` projected onto the segment, clamped to its ends. */
function projectOnto(p: Point, seg: Segment): Point {
  const [a, b] = seg
  const [ux, uy] = directionOf(seg)
  const t = Math.max(0, Math.min(distance(a, b), (p[0] - a[0]) * ux + (p[1] - a[1]) * uy))
  return [a[0] + ux * t, a[1] + uy * t]
}

/** Where the infinite line through `o` along `dir` crosses the segment, if it does. */
function crossing(o: Point, dir: Point, seg: Segment): Point | null {
  const [a, b] = seg
  const [ux, uy] = directionOf(seg)
  const det = dir[0] * uy - dir[1] * ux
  if (Math.abs(det) < 1e-6) return null
  const along = (dir[0] * (o[1] - a[1]) - dir[1] * (o[0] - a[0])) / det
  if (along < -1e-6 || along > distance(a, b) + 1e-6) return null
  return [a[0] + ux * along, a[1] + uy * along]
}

function nearest(p: Point, candidates: (Point | null)[], maxDist = Infinity): Point | null {
  let best: Point | null = null
  let bestD = maxDist
  for (const c of candidates) {
    if (!c) continue
    const d = distance(p, c)
    if (d <= bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

const roundTo = (v: number, step: number) => Math.round(v / step) * step

/** Directions a wall from `anchor` tends to follow: the axes, plus square to a wall it starts on. */
function guideDirections(anchor: Point, segments: Segment[]): Point[] {
  const dirs: Point[] = [
    [1, 0],
    [0, 1],
  ]
  for (const seg of segments) {
    if (distance(anchor, projectOnto(anchor, seg)) > 1e-3) continue
    const [ux, uy] = directionOf(seg)
    dirs.push([ux, uy], [-uy, ux])
  }
  return dirs
}

const samePoint = (a: Point, b: Point) => distance(a, b) < 1e-3

/**
 * What placing a wall from `from` to `to` would do: `duplicate` an existing
 * wall, `closes` a loop because existing walls already join both ends, or
 * just extend the run (`open`). The perimeter doesn't count as a wall here.
 */
export function wallOutcome(
  from: Point,
  to: Point,
  elements: WallSource[],
): 'duplicate' | 'closes' | 'open' {
  const walls = wallSegments(elements.filter((e) => e.kind === 'WALL'))
  const joins = ([a, b]: Segment, p: Point, q: Point) =>
    (samePoint(a, p) && samePoint(b, q)) || (samePoint(a, q) && samePoint(b, p))
  if (walls.some((w) => joins(w, from, to))) return 'duplicate'

  const reached: Point[] = [from]
  const pending = new Set(walls)
  for (let i = 0; i < reached.length; i++) {
    if (samePoint(reached[i], to)) return 'closes'
    for (const w of pending) {
      const [a, b] = w
      if (samePoint(a, reached[i])) reached.push(b)
      else if (samePoint(b, reached[i])) reached.push(a)
      else continue
      pending.delete(w)
    }
  }
  return 'open'
}

/**
 * Where a click with the wall tool lands. In order: a corner or wall end, a
 * point along the perimeter or another wall (keeping the new wall square when
 * it nearly is), a straight guide from the start point, then the grid.
 */
export function snapWallPoint(
  raw: Point,
  elements: WallSource[],
  { anchor, tolM, gridStepM }: WallSnapOptions,
): WallSnap {
  const segments = wallSegments(elements)

  const corner = nearest(raw, segments.flat(), tolM)
  if (corner) return { point: corner, kind: 'corner' }

  const guides = anchor ? guideDirections(anchor, segments) : []

  const onEdge = nearest(
    raw,
    segments.map((s) => projectOnto(raw, s)),
    tolM,
  )
  if (onEdge) {
    const seg = segments.find((s) => distance(onEdge, projectOnto(onEdge, s)) < 1e-9)!
    const [a] = seg
    const [ux, uy] = directionOf(seg)
    // Foot of the perpendicular too, so a wall can meet a slanted one squarely.
    const square = anchor
      ? nearest(
          onEdge,
          [...guides.map((g) => crossing(anchor, g, seg)), crossing(anchor, [-uy, ux], seg)],
          tolM,
        )
      : null
    if (square) return { point: square, kind: 'edge' }
    if (gridStepM > 0) {
      const onGrid = nearest(onEdge, [
        crossing([roundTo(onEdge[0], gridStepM), 0], [0, 1], seg),
        crossing([0, roundTo(onEdge[1], gridStepM)], [1, 0], seg),
      ])
      return { point: onGrid ?? onEdge, kind: 'edge' }
    }
    const t = Math.min(roundTo(distance(a, onEdge), LENGTH_SNAP_M), distance(a, seg[1]))
    return { point: [a[0] + ux * t, a[1] + uy * t], kind: 'edge' }
  }

  if (anchor) {
    // Never reach past half a cell, or nearby grid lines would be unreachable.
    const reach = gridStepM > 0 ? Math.min(tolM, gridStepM / 2) : tolM
    const dx = raw[0] - anchor[0]
    const dy = raw[1] - anchor[1]
    let guide: Point | null = null
    let bestOff = reach
    for (const g of guides) {
      const off = Math.abs(dx * g[1] - dy * g[0])
      if (off < bestOff) {
        bestOff = off
        guide = g
      }
    }
    if (guide) {
      const [gx, gy] = guide
      if (gridStepM > 0 && gy === 0) return { point: [roundTo(raw[0], gridStepM), anchor[1]], kind: 'free' }
      if (gridStepM > 0 && gx === 0) return { point: [anchor[0], roundTo(raw[1], gridStepM)], kind: 'free' }
      const t = roundTo(dx * gx + dy * gy, LENGTH_SNAP_M)
      return { point: [anchor[0] + gx * t, anchor[1] + gy * t], kind: 'free' }
    }
    if (gridStepM <= 0) {
      const len = Math.hypot(dx, dy)
      if (len < 1e-9) return { point: raw, kind: 'free' }
      const scale = roundTo(len, LENGTH_SNAP_M) / len
      return { point: [anchor[0] + dx * scale, anchor[1] + dy * scale], kind: 'free' }
    }
  }
  if (gridStepM > 0) {
    return { point: [roundTo(raw[0], gridStepM), roundTo(raw[1], gridStepM)], kind: 'free' }
  }
  return { point: raw, kind: 'free' }
}
