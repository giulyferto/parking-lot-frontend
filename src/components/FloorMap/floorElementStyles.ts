import { rgb } from 'd3'
import type { FloorElementKind } from '../../types'

/**
 * Fill + stroke per floor-plan element kind - the single source of truth for the
 * D3 element layer and the editor's element list (mirrors spotColors.ts).
 * Light-theme only. ENTRANCE blue is the editor-accent family (same as
 * SPOT_SELECTED_STROKE), deliberately not one of the four status colors.
 */
export const ELEMENT_COLORS: Record<FloorElementKind, { fill: string; stroke: string }> = {
  BOUNDARY: { fill: 'none', stroke: '#0F172A' }, // slate-900 poché - drawn as a solid wall band (BOUNDARY_WALL_THICKNESS_M), like an exterior wall on a real plan
  COLUMN: { fill: '#334155', stroke: '#F8FAFC' }, // solid slate-700, near-white edge
  WALL: { fill: 'none', stroke: '#475569' }, // slate-600 interior wall
  STREET: { fill: '#CBD5E1', stroke: '#94A3B8' }, // asphalt, for the public road and internal aisles alike
  ENTRANCE: { fill: '#2563EB', stroke: '#2563EB' }, // blue opening rectangle on the boundary wall + caption
  LABEL: { fill: '#0F172A', stroke: 'rgba(255,255,255,0.85)' }, // text + halo
}

/** Screen-px stroke weights, applied together with vector-effect: non-scaling-stroke. */
export const ELEMENT_STROKE_WIDTH: Record<FloorElementKind, number> = {
  BOUNDARY: 2.5,
  COLUMN: 1,
  WALL: 1.75,
  STREET: 1,
  ENTRANCE: 2,
  LABEL: 3,
}

/** Street centerline dash, in meters. */
export const ELEMENT_DASH: Partial<Record<FloorElementKind, string>> = {
  STREET: '3 3',
}

export const ELEMENT_LABELS: Record<FloorElementKind, string> = {
  BOUNDARY: 'Boundary',
  COLUMN: 'Column',
  WALL: 'Wall',
  STREET: 'Street',
  ENTRANCE: 'Entrance',
  LABEL: 'Label',
}

// Real-world default sizes (meters) - used when style.widthM / radiusM are absent.
export const BOUNDARY_WALL_THICKNESS_M = 0.3 // exterior perimeter wall poché band width
export const STREET_DEFAULT_WIDTH_M = 7
export const STREET_EDGE_M = 0.15 // edge line, drawn inside the street's width
export const STREET_LANE_WIDTH_M = 3.5 // suggested width per lane
export const STREET_TWO_LANE_MIN_WIDTH_M = 5 // streets without style.lanes count as two lanes from here
export const COLUMN_DEFAULT_RADIUS_M = 0.3

// Editor / map chrome.
export const GRID_STROKE = 'rgba(148,163,184,0.35)' // slate-400 @ low alpha
/** Grid repeated over the boundary's fill; its lines contrast with the fill color. */
export const FILL_GRID_PATTERN_ID = 'meter-grid-on-fill'
const GRID_STROKE_ON_LIGHT = 'rgba(15,23,42,0.18)'
const GRID_STROKE_ON_DARK = 'rgba(255,255,255,0.35)'
export function gridStrokeOn(fill: string | undefined): string {
  const c = rgb(fill ?? '#ffffff')
  const luma = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b
  return luma < 128 ? GRID_STROKE_ON_DARK : GRID_STROKE_ON_LIGHT
}
/** Text on the plan - same face as --font-sign. */
export const MAP_FONT = 'Overpass, "Public Sans", ui-sans-serif, sans-serif'
export const SCALE_BAR_COLOR = '#0F172A'
export const EDIT_HANDLE_FILL = '#2563EB'
export const EDIT_HANDLE_RADIUS_PX = 4
/** On-screen reach of the wall tool's magnet to corners, the perimeter and other walls. */
export const WALL_MAGNET_PX = 12
export const RUBBER_BAND_STROKE = '#2563EB'
export const RULER_STROKE = '#2563EB'
// Wheel-zoom range [min k, max k]. min 0.1 = zoom out to ~10x the fitted view
// (on a near-empty floor, whose viewBox is clamped to MIN_VIEW_W_M, that's
// ~460 m across - enough to lay out a whole lot before any boundary exists).
export const ZOOM_SCALE_EXTENT: [number, number] = [0.1, 20]
