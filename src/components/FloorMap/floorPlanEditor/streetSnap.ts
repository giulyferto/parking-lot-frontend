import { distance, snapToGrid, type Point } from '../geometry'
import { LENGTH_SNAP_M } from './types'

/** How far off a guide the pointer may be, seen from the street's start, and still follow it. */
const GUIDE_TOLERANCE_RAD = (6 * Math.PI) / 180

const roundTo = (v: number, step: number) => Math.round(v / step) * step

/**
 * Where a click with the street tool lands. Each stretch locks onto horizontal,
 * vertical, the direction of a perimeter side, or square to the stretch before
 * it when it nearly follows one. The tolerance is an angle, not a distance, so
 * long streets straighten as easily as short ones.
 */
export function snapStreetPoint(
  raw: Point,
  {
    anchor,
    previous,
    ring,
    gridStepM,
    stillM,
  }: {
    /** The last point placed. */
    anchor: Point | null
    /** The one before it, if any. */
    previous: Point | null
    ring: Point[] | null
    gridStepM: number
    /** Closer than this to `anchor` counts as the same spot, so a double-click adds no point. */
    stillM: number
  },
): Point {
  if (!anchor) return snapToGrid(raw, gridStepM)
  const dx = raw[0] - anchor[0]
  const dy = raw[1] - anchor[1]
  const len = Math.hypot(dx, dy)
  if (len <= Math.max(stillM, 1e-9)) return anchor

  const guides: Point[] = [
    [1, 0],
    [0, 1],
  ]
  ring?.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const side = distance(a, b)
    if (side > 1e-6) guides.push([(b[0] - a[0]) / side, (b[1] - a[1]) / side])
  })

  if (previous && distance(previous, anchor) > 1e-6) {
    const d = distance(previous, anchor)
    const ux = (anchor[0] - previous[0]) / d
    const uy = (anchor[1] - previous[1]) / d
    guides.push([ux, uy], [-uy, ux])
  }

  let guide: Point | null = null
  let best = GUIDE_TOLERANCE_RAD
  for (const g of guides) {
    const off = Math.asin(Math.min(1, Math.abs(dx * g[1] - dy * g[0]) / len))
    if (off < best) {
      best = off
      guide = g
    }
  }

  if (!guide) {
    if (gridStepM > 0) return snapToGrid(raw, gridStepM)
    const scale = roundTo(len, LENGTH_SNAP_M) / len
    return [anchor[0] + dx * scale, anchor[1] + dy * scale]
  }
  const [gx, gy] = guide
  if (gridStepM > 0 && gy === 0) return [roundTo(raw[0], gridStepM), anchor[1]]
  if (gridStepM > 0 && gx === 0) return [anchor[0], roundTo(raw[1], gridStepM)]
  const t = roundTo(dx * gx + dy * gy, LENGTH_SNAP_M)
  return [anchor[0] + gx * t, anchor[1] + gy * t]
}
