import type { Geometry, Spot, VehicleType } from '../../types'

/** [x, y] in meters, floor-local. */
export type Point = [number, number]

export interface Bbox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

export function snapToGrid(p: Point, stepM: number): Point {
  if (!stepM || stepM <= 0) return p
  return [Math.round(p[0] / stepM) * stepM, Math.round(p[1] / stepM) * stepM]
}

/** Adjusts a one-axis move so whichever edge (lo or hi) is nearer a grid line lands on it. */
function snapAxis(delta: number, lo: number, hi: number, stepM: number): number {
  const toGrid = (edge: number) => Math.round((edge + delta) / stepM) * stepM - edge
  const byLo = toGrid(lo)
  const byHi = toGrid(hi)
  return Math.abs(byHi - delta) < Math.abs(byLo - delta) ? byHi : byLo
}

/**
 * Adjusts a move of (dx, dy) so that `box` lands with its nearest vertical and
 * nearest horizontal edge on the grid. Whatever is moved shares the adjusted
 * offset, so shapes and spacing are preserved.
 */
export function snapBoxMove(box: Bbox, dx: number, dy: number, stepM: number): Point {
  if (!stepM || stepM <= 0) return [dx, dy]
  return [snapAxis(dx, box.minX, box.maxX, stepM), snapAxis(dy, box.minY, box.maxY, stepM)]
}

/** Same as `snapBoxMove`, for a single point. */
export function snapMove([x, y]: Point, dx: number, dy: number, stepM: number): Point {
  return snapBoxMove({ minX: x, minY: y, maxX: x, maxY: y }, dx, dy, stepM)
}

/** Total length of a polyline / polygon ring (ring is not auto-closed). */
export function polylineLength(coords: Point[]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) total += distance(coords[i - 1], coords[i])
  return total
}

/** Degrees of turn per straight piece when an arc is flattened. */
const ARC_STEP_RAD = (4 * Math.PI) / 180

/**
 * The polyline with every inner corner replaced by an arc of `radiusM`,
 * flattened to short pieces so drawing, bbox and hit-testing share one shape.
 * Where a stretch is too short for the radius, that corner's arc shrinks to
 * fit: neighbouring corners share a stretch half and half.
 */
export function roundCorners(pts: Point[], radiusM: number): Point[] {
  if (pts.length < 3 || !(radiusM > 0)) return pts
  const out: Point[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]
    const inLen = distance(a, b)
    const outLen = distance(b, c)
    if (inLen < 1e-9 || outLen < 1e-9) continue
    const u: Point = [(b[0] - a[0]) / inLen, (b[1] - a[1]) / inLen]
    const v: Point = [(c[0] - b[0]) / outLen, (c[1] - b[1]) / outLen]
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
    const half = Math.tan(Math.abs(turn) / 2)
    // Straight on, or doubling back on itself: nothing to round.
    if (Math.abs(turn) < 1e-3 || Math.abs(turn) > Math.PI - 1e-3) {
      out.push(b)
      continue
    }
    const cut = Math.min(
      radiusM * half,
      i === 1 ? inLen : inLen / 2,
      i === pts.length - 2 ? outLen : outLen / 2,
    )
    const r = cut / half
    const side = Math.sign(turn)
    const start: Point = [b[0] - u[0] * cut, b[1] - u[1] * cut]
    const center: Point = [start[0] - u[1] * side * r, start[1] + u[0] * side * r]
    const from = Math.atan2(start[1] - center[1], start[0] - center[0])
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / ARC_STEP_RAD))
    for (let s = 0; s <= steps; s++) {
      const t = from + (turn * s) / steps
      out.push([center[0] + Math.cos(t) * r, center[1] + Math.sin(t) * r])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** The polyline shifted sideways by `offsetM`, keeping its distance around bends. */
export function offsetLine(pts: Point[], offsetM: number): Point[] {
  const clean = pts.filter((p, i) => i === 0 || distance(p, pts[i - 1]) > 1e-6)
  if (clean.length < 2) return clean
  const normals = clean.slice(1).map((b, i): Point => {
    const a = clean[i]
    const len = distance(a, b)
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
  })
  return clean.map((p, i) => {
    const m = normals[Math.max(i - 1, 0)]
    const n = normals[Math.min(i, normals.length - 1)]
    // Miter: longer at a bend, capped so a near U-turn doesn't shoot off.
    const scale = offsetM / Math.max(1 + m[0] * n[0] + m[1] * n[1], 0.25)
    return [p[0] + (m[0] + n[0]) * scale, p[1] + (m[1] + n[1]) * scale]
  })
}

/** Absolute area of an implicitly-closed ring (shoelace). */
export function polygonArea(ring: Point[]): number {
  if (ring.length < 3) return 0
  let sum = 0
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % n]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

/**
 * Closest point to `p` on a polyline. With `closed`, the segment from the last
 * vertex back to the first is considered too (i.e. treat `coords` as a ring).
 * Returns the projected point and its distance from `p`.
 */
export function closestPointOnPath(
  p: Point,
  coords: Point[],
  closed = false,
): { point: Point; dist: number } {
  const n = coords.length
  if (n === 0) return { point: p, dist: Infinity }
  if (n === 1) return { point: coords[0], dist: distance(p, coords[0]) }
  let best = coords[0]
  let bestD = Infinity
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const a = coords[i]
    const b = coords[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len2 = dx * dx + dy * dy
    let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2
    t = Math.max(0, Math.min(1, t))
    const q: Point = [a[0] + t * dx, a[1] + t * dy]
    const d = distance(p, q)
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  return { point: best, dist: bestD }
}

export function polygonCentroid(ring: Point[]): Point {
  if (ring.length === 0) return [0, 0]
  let x = 0
  let y = 0
  for (const [px, py] of ring) {
    x += px
    y += py
  }
  return [x / ring.length, y / ring.length]
}

function coordList(g: Geometry): Point[] {
  return g.type === 'Point' ? [g.coordinates] : g.coordinates
}

export function bboxOfGeometry(g: Geometry): Bbox {
  const pts = coordList(g)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY }
}

/** Spot extent as drawn: posX/posY is the center, rotation is in degrees. */
export function bboxOfSpots(spots: Spot[]): Bbox | null {
  if (spots.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of spots) {
    const rad = (s.rotation * Math.PI) / 180
    const cos = Math.abs(Math.cos(rad))
    const sin = Math.abs(Math.sin(rad))
    const halfW = (s.width * cos + s.height * sin) / 2
    const halfH = (s.width * sin + s.height * cos) / 2
    minX = Math.min(minX, s.posX - halfW)
    minY = Math.min(minY, s.posY - halfH)
    maxX = Math.max(maxX, s.posX + halfW)
    maxY = Math.max(maxY, s.posY + halfH)
  }
  return { minX, minY, maxX, maxY }
}

/** First vertex (a column's center) - the point that snaps to the grid. */
export function geometryAnchor(g: Geometry): Point {
  return coordList(g)[0]
}

export function bboxOfSpot(s: Spot): Bbox {
  const halfW = s.width / 2
  const halfH = s.height / 2
  return { minX: s.posX - halfW, minY: s.posY - halfH, maxX: s.posX + halfW, maxY: s.posY + halfH }
}

export function bboxesIntersect(a: Bbox, b: Bbox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

export function unionBbox(boxes: (Bbox | null | undefined)[]): Bbox | null {
  const present = boxes.filter((b): b is Bbox => !!b && Number.isFinite(b.minX))
  if (present.length === 0) return null
  return present.reduce((acc, b) => ({
    minX: Math.min(acc.minX, b.minX),
    minY: Math.min(acc.minY, b.minY),
    maxX: Math.max(acc.maxX, b.maxX),
    maxY: Math.max(acc.maxY, b.maxY),
  }))
}

export function niceScaleBarLength(spanM: number): number {
  const target = Math.max(spanM * 0.18, 0.1)
  const pow = Math.pow(10, Math.floor(Math.log10(target)))
  const candidates = [1, 2, 5, 10].map((m) => m * pow)
  let best = candidates[0]
  for (const c of candidates) if (c <= target) best = c
  return best
}

function mapCoords(g: Geometry, fn: (p: Point) => Point): Geometry {
  if (g.type === 'Point') return { type: 'Point', coordinates: fn(g.coordinates) }
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(fn) }
  return { type: 'LineString', coordinates: g.coordinates.map(fn) }
}

export function translateGeometry(g: Geometry, dx: number, dy: number): Geometry {
  return mapCoords(g, ([x, y]) => [x + dx, y + dy])
}

export function setVertex(g: Geometry, i: number, p: Point): Geometry {
  if (g.type === 'Point') return { type: 'Point', coordinates: p }
  const next = g.coordinates.slice()
  if (i < 0 || i >= next.length) return g
  next[i] = p
  return g.type === 'Polygon'
    ? { type: 'Polygon', coordinates: next }
    : { type: 'LineString', coordinates: next }
}

/** Adds a vertex to a polyline between vertices `i` and `i + 1`. */
export function insertVertex(g: Geometry, i: number, p: Point): Geometry {
  if (g.type !== 'LineString') return g
  return { type: 'LineString', coordinates: g.coordinates.toSpliced(i + 1, 0, p) }
}

export function minVertices(g: Geometry): number {
  if (g.type === 'Polygon') return 3
  if (g.type === 'LineString') return 2
  return 1
}

export function removeVertex(g: Geometry, i: number): Geometry {
  if (g.type === 'Point') return g
  if (g.coordinates.length <= minVertices(g)) return g
  const next = g.coordinates.slice()
  if (i < 0 || i >= next.length) return g
  next.splice(i, 1)
  return g.type === 'Polygon'
    ? { type: 'Polygon', coordinates: next }
    : { type: 'LineString', coordinates: next }
}

export function formatMeters(m: number): string {
  if (m >= 100) return `${Math.round(m)} m`
  if (m >= 10) return `${m.toFixed(1)} m`
  return `${m.toFixed(2)} m`
}

export interface SpotRowSpec {
  p0: Point
  p1: Point
  angleDeg: number
  stallWidthM: number
  stallDepthM: number
  count: number
  side: 'left' | 'right'
  flip: boolean
  codePrefix: string
  codeStart: number
  codePad: number
  /** Number from the far end of the line back to p0. */
  reverseCodes?: boolean
  vehicleType: VehicleType
}

export interface SpotRowPlacement {
  posX: number
  posY: number
  width: number
  height: number
  rotation: number
  code: string
  vehicleType: VehicleType
}

function normalizeDeg(d: number): number {
  return ((d % 360) + 360) % 360
}

/** Extra turn that keeps a bay's code from being drawn upside down. */
export function uprightTurn(rotationDeg: number): 0 | 180 {
  return Math.cos((rotationDeg * Math.PI) / 180) < -1e-6 ? 180 : 0
}

export function spotRowCapacity(
  p0: Point,
  p1: Point,
  angleDeg: number,
  stallWidthM: number,
): number {
  const L = distance(p0, p1)
  const sinPhi = Math.max(Math.sin((angleDeg * Math.PI) / 180), 1e-3)
  const pitch = stallWidthM / sinPhi
  if (pitch <= 0) return 0
  return Math.max(0, Math.floor(L / pitch + 1e-6))
}

export function computeSpotRow(spec: SpotRowSpec): SpotRowPlacement[] {
  const { p0, p1 } = spec
  const L = distance(p0, p1)
  if (L < 1e-6 || spec.count < 1) return []

  const ux = (p1[0] - p0[0]) / L
  const uy = (p1[1] - p0[1]) / L
  const phi = (spec.angleDeg * Math.PI) / 180
  const sinPhi = Math.max(Math.sin(phi), 1e-3)
  const pitch = spec.stallWidthM / sinPhi // centre-to-centre spacing along the baseline

  const sideSign = spec.side === 'left' ? 1 : -1
  const nx = -uy * sideSign
  const ny = ux * sideSign

  const lean = (Math.PI / 2 - phi) * (spec.flip ? -1 : 1) * sideSign
  const cos = Math.cos(lean)
  const sin = Math.sin(lean)
  const dirX = nx * cos - ny * sin 
  const dirY = nx * sin + ny * cos
  const rotationDeg = normalizeDeg((Math.atan2(dirY, dirX) * 180) / Math.PI - 90)

  const out: SpotRowPlacement[] = []
  for (let k = 0; k < spec.count; k++) {
    const along = (k + 0.5) * pitch 
    const baseX = p0[0] + ux * along
    const baseY = p0[1] + uy * along
    const num = spec.codeStart + (spec.reverseCodes ? spec.count - 1 - k : k)
    out.push({
      posX: baseX + dirX * (spec.stallDepthM / 2),
      posY: baseY + dirY * (spec.stallDepthM / 2),
      width: spec.stallWidthM,
      height: spec.stallDepthM,
      rotation: rotationDeg,
      code:
        spec.codePrefix +
        (spec.codePad > 0 ? String(num).padStart(spec.codePad, '0') : String(num)),
      vehicleType: spec.vehicleType,
    })
  }
  return out
}

export function geometrySummary(g: Geometry): string {
  if (g.type === 'Point') return 'Point'
  if (g.type === 'Polygon') {
    return `Polygon · ${g.coordinates.length} pts · ${Math.round(polygonArea(g.coordinates))} m²`
  }
  return `Line · ${formatMeters(polylineLength(g.coordinates))}`
}
