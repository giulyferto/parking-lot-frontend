import { linePoints, pathDForGeometry, streetWidth } from '../../../components/FloorMap/floorElements'
import { COLUMN_DEFAULT_RADIUS_M, ELEMENT_COLORS } from '../../../components/FloorMap/floorElementStyles'
import type { Bbox } from '../../../components/FloorMap/geometry'
import type { FloorElement } from '../../../types'

const HIGHLIGHT = '#2563eb'

/**
 * The floor in miniature with one element picked out, so two entrances or a
 * dozen walls can be told apart by where they are.
 */
export function ElementThumb({
  element,
  boundary,
  box,
}: {
  element: FloorElement
  boundary?: FloorElement
  box: Bbox
}) {
  const span = Math.max(box.maxX - box.minX, box.maxY - box.minY, 1)
  const pad = span * 0.06
  const viewBox = [
    box.minX - pad,
    box.minY - pad,
    box.maxX - box.minX + pad * 2,
    box.maxY - box.minY + pad * 2,
  ].join(' ')
  const g = element.geometry
  const line = { fill: 'none', vectorEffect: 'non-scaling-stroke' as const }

  return (
    <svg viewBox={viewBox} className="h-9 w-11 shrink-0" aria-hidden="true">
      {boundary && (
        <path
          d={pathDForGeometry(boundary.geometry, true)}
          {...line}
          fill={element === boundary ? (element.style?.fill ?? '#f1f5f9') : '#f1f5f9'}
          stroke={
            element === boundary
              ? (element.style?.stroke ?? ELEMENT_COLORS.BOUNDARY.stroke)
              : '#cbd5e1'
          }
          strokeWidth={element === boundary ? 2 : 1}
        />
      )}
      {element !== boundary &&
        (g.type === 'Point' ? (
          <circle
            cx={g.coordinates[0]}
            cy={g.coordinates[1]}
            r={Math.max(element.style?.radiusM ?? COLUMN_DEFAULT_RADIUS_M, span * 0.05)}
            fill={HIGHLIGHT}
          />
        ) : element.kind === 'STREET' && g.type === 'LineString' ? (
          <path
            d={pathDForGeometry({ type: 'LineString', coordinates: linePoints(element) }, false)}
            fill="none"
            stroke={HIGHLIGHT}
            strokeWidth={Math.max(streetWidth(element), span * 0.05)}
            strokeLinejoin="round"
          />
        ) : (
          <path
            d={pathDForGeometry(g, g.type === 'Polygon')}
            {...line}
            stroke={HIGHLIGHT}
            strokeWidth={3}
            strokeLinecap="round"
          />
        ))}
    </svg>
  )
}
